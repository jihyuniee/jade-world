'use strict';
const {Pool}=require('pg');
const {createHash,timingSafeEqual,randomInt,randomUUID,randomBytes}=require('node:crypto');
const {rank,startTie,closeTie,safeTie}=require('../lib/tiebreak');
const themes=require('../lib/themes');

const pool=new Pool({connectionString:process.env.JADE_DATABASE_URL,max:3,idleTimeoutMillis:12000,connectionTimeoutMillis:8000});
pool.on('error',()=>{});

const MISSIONS=['walk','photo','fourcut','talk'];
const TEAM_COUNT=6;
const AI_STALE_MS=5*60000;
const TIE_COUNTDOWN_MS=5000,TIE_ANSWER_MS=25000;
const PHOTO_MAX=1200000,FOURCUT_MAX=2400000;
// A released seat keeps its row (votes, comments) but nobody can authenticate with it until the name is picked again.
const RELEASED='0'.repeat(64);
// Sticky notes live in the comment table, marked by a control character that user input can never contain:
// chr(1)+topic+chr(1)+text. This needs no change to the production database.
const TOPICS=['common','year','word'],NOTE_MAX=60,NOTES_EACH=10;
const IS_NOTE='left(body,1)=chr(1)',IS_COMMENT='left(body,1)<>chr(1)';
const plain=s=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f]/g,' ').trim():'';

// ---------- helpers ----------
const sha=s=>createHash('sha256').update(String(s)).digest('hex');
const eq=(a,b)=>typeof a==='string'&&a.length>0&&typeof b==='string'&&b.length>0&&timingSafeEqual(Buffer.from(sha(a)),Buffer.from(sha(b)));
const error=(status,message)=>Object.assign(Error(message),{status});
const isUuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);
const isToken=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const cleanName=s=>typeof s==='string'?s.normalize('NFKC').trim().replace(/[\u0000-\u001f\u007f]/g,'').replace(/\s+/g,' ').slice(0,30):'';
const modeOf=s=>s==='practice'?'practice':s==='demo'?'demo':'field';
const aiReady=()=>!!process.env.JADE_IMAGE_API_KEY;
function groupNum(v){const n=Number(v);if(!Number.isInteger(n)||n<1||n>100)throw error(400,'조 번호를 확인해 주세요.');return n}
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
function jpeg(v,max){
 if(typeof v!=='string'||v.length>max||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v))throw error(400,'사진을 다시 선택해 주세요. (JPG 형식 또는 크기 오류)');
 const b=Buffer.from(v.slice(23),'base64');
 if(b.length<4||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)throw error(400,'사진 형식이 올바르지 않습니다.');
 return v;
}
async function tx(fn){
 const c=await pool.connect();
 try{await c.query('BEGIN');const out=await fn(c);await c.query('COMMIT');return out}
 catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}
 finally{c.release()}
}

// ---------- reads ----------
async function getState(c,m,lock=false){
 const s=(await c.query('SELECT * FROM jw_event WHERE mode=$1'+(lock?' FOR UPDATE':''),[m])).rows[0];
 if(!s)throw error(503,'행사 정보를 준비하고 있습니다.');return s;
}
async function getPerson(c,b,m,required=true){
 if(isUuid(b.id)&&isToken(b.token)){
  const p=(await c.query('SELECT id,name,number,voted_for,token_hash FROM jw_person WHERE id=$1 AND mode=$2',[b.id,m])).rows[0];
  if(p&&p.token_hash!==RELEASED&&eq(sha(b.token),p.token_hash))return p;
 }
 if(!required)return null;
 throw error(403,'참가 정보를 다시 확인해 주세요. 이름을 다시 선택하면 이어서 참여할 수 있습니다.');
}
const getRoster=async(c,m)=>m!=='field'?[]:(await c.query('SELECT name,team_number AS number,is_captain AS captain,included FROM jw_expected_roster WHERE mode=$1 ORDER BY sort_order,name',[m])).rows;
// Never select the photo columns here: one row can be several megabytes.
const GROUP_COLS="xmin::text AS revision,number,theme,done,shared,team_share,download_allowed,ai_consent,approved,generation,attempts,started_at,result_kind,fourcut_shared,(fourcut_photo IS NOT NULL) AS has_fourcut,(photo IS NOT NULL) AS has_photo,(result IS NOT NULL) AS has_result";
async function getGroup(c,m,n){
 const g=(await c.query(`SELECT ${GROUP_COLS} FROM jw_group WHERE mode=$1 AND number=$2`,[m,n])).rows[0];
 if(!g)throw error(404,'조가 없습니다.');return g;
}
async function load(c,m,state){
 const s=state||await getState(c,m);
 const people=(await c.query('SELECT id,name,number,voted_for,(token_hash<>$2) AS connected FROM jw_person WHERE mode=$1 ORDER BY created_at,id',[m,RELEASED])).rows;
 const roster=await getRoster(c,m);
 const planned=s.phase!=='lobby'&&roster.some(r=>r.included&&r.number!=null);
 const joined=people.filter(p=>p.connected);
 const membersOf=n=>planned
  ?roster.filter(r=>r.included&&r.number===n).map(r=>({name:r.name,captain:r.captain,connected:joined.some(p=>p.name===r.name)}))
  :joined.filter(p=>p.number===n).map(p=>({name:p.name,captain:false,connected:true}));
 const groups=(await c.query(`SELECT ${GROUP_COLS} FROM jw_group WHERE mode=$1 ORDER BY number`,[m])).rows
  .map(g=>({...g,members:membersOf(g.number),votes:people.filter(p=>p.voted_for===g.number).length}))
  .filter(g=>g.members.length||g.done.length);
 for(const g of groups)if(!g.members.some(x=>x.captain)&&g.members[0])g.members[0].captain=true;
 return {s,people,joined,roster,planned,groups,expected:roster.filter(r=>r.included)};
}
const scoreRows=d=>d.groups.map(g=>({number:g.number,score:g.done.length*100,votes:g.votes}));
const votable=g=>g.shared&&g.approved&&g.has_result;
const canFinish=d=>{const active=d.groups.filter(g=>g.members.some(x=>x.connected)||g.done.length);return d.s.phase==='play'&&active.length>=2&&active.every(g=>g.done.length===MISSIONS.length)&&!d.groups.some(g=>g.generation==='running')};
// Team lead = the captain, or the earliest connected member while the captain is not connected.
function leadOf(d,n){
 const g=d.groups.find(x=>x.number===n);if(!g)return null;
 const captain=g.members.find(x=>x.captain);
 return d.joined.find(p=>p.number===n&&p.name===captain?.name)||d.joined.find(p=>p.number===n)||null;
}
const isLead=(d,p)=>!!p&&p.number!=null&&leadOf(d,p.number)?.id===p.id;
const tiePlayers=(d,tie)=>d.joined.filter(p=>!tie?.players||tie.players.includes(p.id));

// ---------- team plan ----------
function validatePlan(roster,raw,connected=[]){
 if(!Array.isArray(raw)||raw.length!==roster.length||raw.some(x=>!x||typeof x.name!=='string'))throw error(400,'참가 명단이 변경되었습니다. 새로고침 후 다시 편성해 주세요.');
 const map=new Map(raw.map(x=>[x.name,x]));
 if(map.size!==roster.length||roster.some(x=>!map.has(x.name)))throw error(400,'참가 명단을 확인해 주세요.');
 const plan=roster.map(x=>{
  const r=map.get(x.name),included=r.included!==false;
  if(!included&&connected.includes(x.name))throw error(400,x.name+' 선생님은 이미 접속했습니다. 먼저 접속을 해제해 주세요.');
  return {name:x.name,included,number:included?groupNum(r.number):null,captain:included&&r.captain===true};
 });
 const numbers=[...new Set(plan.filter(x=>x.included).map(x=>x.number))].sort((a,b)=>a-b);
 if(numbers.length<2||numbers.some((n,i)=>n!==i+1))throw error(400,'팀은 1조부터 연속된 번호로 2개 이상 편성해 주세요.');
 for(const n of numbers)if(plan.filter(x=>x.included&&x.number===n&&x.captain).length!==1)throw error(400,n+'조 팀장을 한 명 지정해 주세요.');
 return plan;
}
function autoPlan(roster){
 const people=shuffle(roster.filter(r=>r.included));
 if(people.length<2)throw error(400,'두 명 이상 참여해야 합니다.');
 const count=Math.min(TEAM_COUNT,Math.max(2,Math.round(people.length/4)));
 return [...roster.filter(r=>!r.included).map(r=>({name:r.name,included:false,number:null,captain:false})),
  ...people.map((r,i)=>({name:r.name,included:true,number:i%count+1,captain:i<count}))];
}
async function writePlan(c,m,plan){
 await c.query('UPDATE jw_expected_roster r SET team_number=p.number,is_captain=p.captain,included=p.included FROM jsonb_to_recordset($2::jsonb) AS p(name text,number integer,captain boolean,included boolean) WHERE r.mode=$1 AND r.name=p.name',[m,JSON.stringify(plan)]);
}
async function ensureGroups(c,m,numbers){
 const used=(await c.query('SELECT number,theme FROM jw_group WHERE mode=$1',[m])).rows;
 const free=shuffle(themes.map((_,i)=>i).filter(i=>!used.some(u=>u.theme%themes.length===i)));
 for(const n of numbers){
  if(used.some(u=>u.number===n))continue;
  await c.query('INSERT INTO jw_group(mode,number,theme) VALUES($1,$2,$3)',[m,n,free.length?free.pop():randomInt(themes.length)]);
 }
}
async function applyPlan(c,m,plan){
 await ensureGroups(c,m,[...new Set(plan.filter(r=>r.included).map(r=>r.number))].sort((a,b)=>a-b));
 await c.query('UPDATE jw_person p SET number=r.team_number,voted_for=CASE WHEN p.voted_for=r.team_number THEN NULL ELSE p.voted_for END FROM jw_expected_roster r WHERE p.mode=$1 AND r.mode=p.mode AND r.name=p.name AND p.number IS DISTINCT FROM r.team_number',[m]);
}
async function setPhase(c,m,phase,minutes=null){
 await c.query("UPDATE jw_event SET phase=$2,deadline=CASE WHEN $3::int IS NULL THEN NULL ELSE now()+($3::int*interval '1 minute') END,updated_at=now() WHERE mode=$1",[m,phase,minutes]);
}
async function publishPlan(c,m,d){
 let plan;
 try{plan=validatePlan(d.roster,d.roster)}catch{plan=autoPlan(d.roster)}   // keep a saved plan; otherwise balance into six teams
 await writePlan(c,m,plan);await applyPlan(c,m,plan);await setPhase(c,m,'play');
}

// ---------- automatic progress (replaces the former MC page) ----------
async function saveTie(c,m,tie){await c.query('UPDATE jw_event SET tiebreak=$2::jsonb,updated_at=now() WHERE mode=$1',[m,tie?JSON.stringify(tie):null])}
const useOriginal=(c,m,n,generation)=>c.query("UPDATE jw_group SET result=photo,result_kind='original',generation=$3,approved=true WHERE mode=$1 AND number=$2 AND photo IS NOT NULL",[m,n,generation]);
// Returns the next automatic step, or null. Pure, so that a plain status read can decide without locking.
function nextStep(d,now=Date.now()){
 const {s}=d;
 if(s.phase==='lobby')return d.expected.length>1&&d.joined.length?'publish':null;
 if(s.phase==='drawn'&&d.groups.length&&d.joined.length)return 'play';
 if(s.phase==='play'){
  if(d.groups.some(g=>g.generation==='running'&&now-Date.parse(g.started_at)>AI_STALE_MS))return 'stale-ai';
  return null; // no clock or automatic closure: allow photo selection until teams finish
 }
 if(s.phase==='reveal')return 'vote';
 if(s.phase==='vote'){
  const voters=d.expected.length?d.expected.map(r=>d.joined.find(p=>p.name===r.name)):d.joined;
  const canVote=p=>d.groups.some(g=>votable(g)&&g.number!==p.number);
  const everyone=voters.length>0&&voters.every(p=>p&&(p.voted_for!=null||!canVote(p)));
  return everyone||!d.groups.some(votable)?'results':null;
 }
 if(s.phase==='results'&&s.tiebreak?.status==='open'){
  const eligible=tiePlayers(d,s.tiebreak).filter(p=>s.tiebreak.targets.includes(p.number));
  return now>=Date.parse(s.tiebreak.deadline)||(eligible.length>0&&eligible.every(p=>s.tiebreak.answers[p.id]))?'close-tie':null;
 }
 return null;
}
async function toVote(c,m,d){
 for(const g of d.groups)if(g.has_photo&&g.shared&&!g.has_result)await useOriginal(c,m,g.number,'ready');
 await setPhase(c,m,'vote');
}
async function toResults(c,m,d){await saveTie(c,m,startTie(scoreRows(d)));await setPhase(c,m,'results')}
async function advance(m){
 await tx(async c=>{
  for(let i=0;i<5;i++){
   const d=await load(c,m,await getState(c,m,true)),step=nextStep(d);
   if(!step)return;
   if(step==='publish')await publishPlan(c,m,d);
   if(step==='play')await setPhase(c,m,'play');
   if(step==='stale-ai')for(const g of d.groups)if(g.generation==='running'&&Date.now()-Date.parse(g.started_at)>AI_STALE_MS)await useOriginal(c,m,g.number,'failed');
   if(step==='vote')await toVote(c,m,d);
   if(step==='results')await toResults(c,m,d);
   if(step==='close-tie')await saveTie(c,m,closeTie(d.s.tiebreak,tiePlayers(d,d.s.tiebreak),scoreRows(d),shuffle));
  }
 });
}

// ---------- snapshot ----------
async function snapshot(c,d,b,m,admin){
 const {s}=d,me=admin?null:await getPerson(c,b,m,false);
 const member=admin||me?.number!=null,results=s.phase==='results',shownPhotos=['reveal','vote','results'].includes(s.phase);
 const likes=member?(await c.query('SELECT number,count(*)::int AS count,COALESCE(bool_or(person_id=$2::uuid),false) AS liked FROM jw_fourcut_like WHERE mode=$1 GROUP BY number',[m,me?.id||null])).rows:[];
 const comments=member?(await c.query('SELECT c.id,c.number,c.body,p.name,c.person_id FROM jw_fourcut_comment c JOIN jw_person p ON p.id=c.person_id JOIN jw_group g ON g.mode=c.mode AND g.number=c.number WHERE c.mode=$1 AND left(c.body,1)<>chr(1) AND (g.fourcut_shared OR $2::boolean) ORDER BY c.created_at DESC LIMIT 600',[m,admin])).rows:[];
 const notes=(await c.query('SELECT c.id,c.number,c.body,p.name,c.person_id FROM jw_fourcut_comment c JOIN jw_person p ON p.id=c.person_id WHERE c.mode=$1 AND left(c.body,1)=chr(1) ORDER BY c.created_at,c.id LIMIT 600',[m])).rows;
 const teams=d.groups.map(g=>{
  const own=me?.number===g.number,mine=admin||own,like=likes.find(l=>l.number===g.number);
  const t={number:g.number,revision:g.revision,theme:themes[g.theme%themes.length].slice(0,2),done:g.done,score:g.done.length*100,count:g.members.length,
   connected:g.members.filter(x=>x.connected).length,votes:admin||results?g.votes:null,kind:mine||shownPhotos?g.result_kind:null,
   publicPhoto:shownPhotos&&votable(g),downloadAllowed:shownPhotos&&votable(g)&&g.download_allowed};
  if(member)t.members=g.members;
  if(mine)Object.assign(t,{hasPhoto:g.has_photo,ownPhoto:g.has_photo&&(admin||g.team_share),hasResult:g.has_result,shared:g.shared,approved:g.approved,generation:g.generation,attempts:g.attempts,aiConsent:g.ai_consent,hasFourcut:g.has_fourcut,fourcutShared:g.fourcut_shared});
  if(member&&g.has_fourcut&&(g.fourcut_shared||admin))Object.assign(t,{publicFourcut:g.fourcut_shared,likes:like?.count||0,liked:like?.liked||false,
   comments:comments.filter(x=>x.number===g.number).slice(0,40).reverse().map(x=>({id:x.id,body:x.body,name:x.name,mine:x.person_id===me?.id}))});
  return t;
 });
 const tie=safeTie(s.tiebreak,tiePlayers(d,s.tiebreak),me);
 const lead=m==='field'?isLead(d,me):me?.number!=null;
 const voters=d.joined.filter(p=>p.number!=null&&d.groups.some(g=>votable(g)&&g.number!==p.number));
 const out={ok:true,mode:m,phase:s.phase,deadline:null,announcement:s.announcement,
  board:notes.map(x=>{const [,topic,text]=x.body.split('\u0001');return {id:x.id,topic,text,name:x.name,number:x.number,mine:x.person_id===me?.id}}),count:d.joined.length,expectedCount:d.expected.length,
  teams:rank(teams,admin||results,results?s.tiebreak?.rounds||[]:[]),voteCount:d.people.filter(p=>p.voted_for!=null).length,voterCount:voters.length,
  me:me?{name:me.name,number:me.number,votedFor:me.voted_for,lead}:null,tiebreak:tie,
  canTieStart:!!tie&&['waiting','between'].includes(tie.status)&&!!me&&tie.eligible&&lead,
  canFinish:lead&&canFinish(d),apiReady:(m==='field'||(m==='practice'&&b._mobileQA))&&aiReady(),canCloseVote:s.phase==='vote'&&lead&&voters.every(p=>p.voted_for!=null),serverTime:new Date().toISOString()};
 if(!me&&!admin)out.names=d.expected.map(r=>({name:r.name,joined:d.joined.some(p=>p.name===r.name)}));
 if(admin)Object.assign(out,{apiReady:aiReady(),roster:d.roster.map(r=>({...r,connected:d.joined.some(p=>p.name===r.name)})),joinedNames:d.joined.map(p=>({name:p.name,number:p.number}))});
 return out;
}

// ---------- AI image ----------
async function generate(photo,theme){
 const form=new FormData();
 form.set('model',process.env.JADE_IMAGE_MODEL||'gpt-image-2.6-flare');
 form.set('image',new Blob([Buffer.from(photo.slice(23),'base64')],{type:'image/jpeg'}),'team.jpg');
 form.set('prompt','Edit the uploaded consensual adult group photograph into an amusing, realistic team adventure poster. Preserve the number, faces, approximate age, arrangement and expressions of all visible people; do not add or remove group members, do not sexualize, demean, or alter anyone’s identity. Keep every face visible. '+themes[theme%themes.length][2]+' No text, no captions, no logos.');
 form.set('quality','medium');form.set('output_format','jpeg');form.set('output_compression','65');form.set('n','1');
 const r=await fetch('https://api.openai.com/v1/images/edits',{method:'POST',headers:{Authorization:'Bearer '+process.env.JADE_IMAGE_API_KEY},body:form,signal:AbortSignal.timeout(240000)});
 if(!r.ok)throw Error('provider '+r.status);
 const data=await r.json();return jpeg('data:image/jpeg;base64,'+data.data?.[0]?.b64_json,3500000);
}

// ---------- participant actions ----------
const participant={
 async join(b,m){
  const nm=cleanName(b.name);if(!nm||!isUuid(b.id)||!isToken(b.token))throw error(400,'이름을 확인해 주세요.');
  await tx(async c=>{
   const s=await getState(c,m,true);
   const same=await getPerson(c,b,m,false);if(same){if(same.name!==nm)throw error(409,'이미 다른 이름으로 접속했습니다.');return}   // safe retry after a lost response
   let d=await load(c,m,s),number=null;
   if(d.roster.length){
    if(!d.expected.some(x=>x.name===nm))throw error(400,'참가 명단에 없는 이름입니다.');
    if(s.phase==='lobby'&&d.expected.length>1){await publishPlan(c,m,d);d=await load(c,m)}
    number=d.roster.find(x=>x.name===nm).number;
   }else if(s.phase!=='lobby'){
    const smallest=[...d.groups].sort((x,y)=>x.members.length-y.members.length)[0];number=smallest?.number??null;
   }
   const old=(await c.query('SELECT id,token_hash FROM jw_person WHERE mode=$1 AND name=$2',[m,nm])).rows[0];
   if(old&&old.token_hash===sha(b.token))return;   // retry after the seat was already handed over
   if(old&&old.token_hash!==RELEASED)throw error(409,'이미 다른 휴대폰에서 접속한 이름입니다. 같은 조 선생님의 ‘우리 조’ 화면에서 ‘다시 접속 허용’을 눌러 달라고 해 주세요.');
   if(old){   // same person returning on another phone or browser: keep votes and comments
    await c.query('UPDATE jw_person SET token_hash=$2,number=$3,voted_for=CASE WHEN voted_for=$3 THEN NULL ELSE voted_for END WHERE id=$1',[old.id,sha(b.token),number]);
    return;
   }
   if(d.people.length>=120)throw error(409,'참여 인원이 가득 찼습니다.');
   await c.query('INSERT INTO jw_person(id,mode,name,token_hash,number) VALUES($1,$2,$3,$4,$5)',[b.id,m,nm,sha(b.token),number]);
  });
  const id=(await pool.query('SELECT id FROM jw_person WHERE mode=$1 AND name=$2 AND token_hash=$3',[m,nm,sha(b.token)])).rows[0]?.id;
  return {id};
 },
 async release(b,m){   // free a teammate's (or one's own) name so that it can be picked on another phone
  await tx(async c=>{
   await getState(c,m,true);const p=await getPerson(c,b,m),nm=cleanName(b.name)||p.name;
   const r=await c.query('UPDATE jw_person SET token_hash=$4 WHERE mode=$1 AND name=$2 AND (id=$3 OR (number IS NOT NULL AND number=$5::int))',[m,nm,p.id,RELEASED,p.number]);
   if(!r.rowCount)throw error(403,'같은 조 선생님만 다시 접속을 허용할 수 있습니다.');
  });
 },
 async mission(b,m){
  let ai=false;
  await tx(async c=>{
   const s=await getState(c,m,true);if(s.phase!=='play')throw error(409,s.phase==='drawn'?'아직 미션이 시작되지 않았습니다.':'사진 투표가 시작되어 미션이 마감되었습니다.');
   const p=await getPerson(c,b,m);if(!p.number||!MISSIONS.includes(b.mission))throw error(400,'미션을 확인해 주세요.');
   const n=p.number,g=await getGroup(c,m,n),already=g.done.includes(b.mission),replace=already&&b.replace===true&&['fourcut','photo'].includes(b.mission)&&b.skip!==true;
   if(already&&!replace)throw error(409,'우리 조가 이미 완료한 미션입니다.');
   if(replace&&String(b.revision)!==g.revision)throw error(409,'다른 조원이 사진을 변경했습니다. 새로고침 후 다시 시도해 주세요.');
   if(replace&&b.mission==='photo'&&g.generation==='running')throw error(409,'AI 사진 처리 중입니다. 잠시 기다려 주세요.');
   const guard="WHERE mode=$1 AND number=$2 AND NOT ($3::text=ANY(done))";
   let r;
   if(b.mission==='fourcut'){
    if(b.consent!==true)throw error(400,'사진 저장 동의가 필요합니다.');
    if(replace){r=await c.query('UPDATE jw_group SET fourcut_photo=$3,fourcut_shared=$4 WHERE mode=$1 AND number=$2',[m,n,jpeg(b.jpeg,FOURCUT_MAX),b.shared===true]);
     for(const t of ['like','comment'])await c.query(`DELETE FROM jw_fourcut_${t} WHERE mode=$1 AND number=$2${t==='comment'?' AND '+IS_COMMENT:''}`,[m,n]);
    }else r=await c.query('UPDATE jw_group SET done=array_append(done,$3::text),fourcut_photo=$4,fourcut_shared=$5 '+guard,[m,n,'fourcut',jpeg(b.jpeg,FOURCUT_MAX),b.shared===true]);
   }else if(b.mission==='photo'&&b.skip!==true){
    if(b.consent!==true)throw error(400,'사진 저장 동의가 필요합니다.');
    const shared=b.shared===true;ai=shared&&b.aiConsent===true&&(m==='field'||(m==='practice'&&b._mobileQA))&&aiReady()&&g.attempts<2;
    if(replace){r=await c.query("UPDATE jw_group SET photo=$3,shared=$4,ai_consent=$5,team_share=true,download_allowed=$4,generation=$6,started_at=now(),result=NULL,result_kind=NULL,approved=false WHERE mode=$1 AND number=$2",[m,n,jpeg(b.jpeg,PHOTO_MAX),shared,shared&&b.aiConsent===true,ai&&g.attempts===0?'running':'none']);}else r=await c.query("UPDATE jw_group SET done=array_append(done,$3::text),photo=$4,shared=$5,ai_consent=$6,team_share=true,download_allowed=$5,generation=$7,started_at=now(),result=NULL,result_kind=NULL,approved=false "+guard,[m,n,'photo',jpeg(b.jpeg,PHOTO_MAX),shared,shared&&b.aiConsent===true,ai?'running':'none']);   // reserve the AI slot now so that the vote cannot open before the request arrives
    if(r.rowCount&&shared&&!ai)await useOriginal(c,m,n,'ready');
   }else r=await c.query('UPDATE jw_group SET done=array_append(done,$3::text) '+guard,[m,n,b.mission]);
   if(!r.rowCount)throw error(409,'우리 조가 이미 완료한 미션입니다.');
  });
  return {ai};
 },
 async generate(b,m){
  const job=await tx(async c=>{
   const s=await getState(c,m,true),p=await getPerson(c,b,m);
   if(s.phase!=='play')throw error(409,'사진 투표가 시작되어 미션이 마감되었습니다.');
   if(m!=='field'&&!(m==='practice'&&b._mobileQA))throw error(400,'연습에서는 원본 사진을 사용합니다.');
   if(!aiReady())throw error(503,'AI 사진을 사용할 수 없어 원본 사진으로 진행합니다.');
   const g=await getGroup(c,m,p.number);
   if(!g.has_photo||!g.ai_consent||!g.shared)throw error(400,'사진과 AI 편집·공개 동의가 필요합니다.');
   if(g.generation==='running'&&g.attempts>0)throw error(409,'이미 AI 사진을 만들고 있습니다.');
   if(g.attempts>=2)throw error(409,'AI 사진은 조마다 두 번까지 만들 수 있습니다.');
   await c.query("UPDATE jw_group SET generation='running',attempts=attempts+1,started_at=now() WHERE mode=$1 AND number=$2",[m,p.number]);
   return (await c.query('SELECT number,photo,theme FROM jw_group WHERE mode=$1 AND number=$2',[m,p.number])).rows[0];
  });
  try{
   const data=await generate(job.photo,job.theme);
   await pool.query("UPDATE jw_group SET result=$3,result_kind='ai',generation='ready',approved=true WHERE mode=$1 AND number=$2 AND generation='running'",[m,job.number,data]);
   return {};
  }catch(e){
   console.error('image edit failed',e.name,e.message?.slice(0,50));
   await pool.query("UPDATE jw_group SET result=COALESCE(result,photo),result_kind=COALESCE(result_kind,'original'),generation='failed',approved=true WHERE mode=$1 AND number=$2 AND generation='running'",[m,job.number]);
   return {fallback:true};
  }
 },
 async 'photo-original'(b,m){
  await tx(async c=>{
   const s=await getState(c,m,true),p=await getPerson(c,b,m);if(s.phase!=='play')throw error(409,'사진 투표가 시작되어 바꿀 수 없습니다.');
   const g=await getGroup(c,m,p.number);if(!g.has_photo||!g.shared)throw error(400,'공개할 사진이 없습니다.');
   await useOriginal(c,m,p.number,'ready');
  });
 },
 async 'photo-share'(b,m){   // team-level consent can be given or withdrawn at any time; an operator hide (approved=false) stays in force
  await tx(async c=>{
   await getState(c,m,true);const p=await getPerson(c,b,m),on=b.shared===true;if(!p.number)throw error(403,'조 배정이 필요합니다.');
   if(b.kind==='fourcut')await c.query('UPDATE jw_group SET fourcut_shared=$3 WHERE mode=$1 AND number=$2 AND fourcut_photo IS NOT NULL',[m,p.number,on]);
   else{
    await c.query('UPDATE jw_group SET shared=$3,download_allowed=$3 WHERE mode=$1 AND number=$2 AND photo IS NOT NULL',[m,p.number,on]);
    const g=await getGroup(c,m,p.number);if(on&&g.has_photo&&!g.has_result)await useOriginal(c,m,p.number,'ready');
   }
  });
 },
 async vote(b,m){
  await tx(async c=>{
   const s=await getState(c,m,true);if(s.phase!=='vote')throw error(409,'지금은 투표 시간이 아닙니다.');
   const p=await getPerson(c,b,m);if(!p.number)throw error(403,'조 배정 후 투표할 수 있습니다.');
   const n=groupNum(b.number);if(p.number===n)throw error(400,'우리 조 외의 사진에 투표해 주세요.');
   if(!votable(await getGroup(c,m,n)))throw error(400,'공개된 사진에만 투표할 수 있습니다.');
   if(p.voted_for!==null)throw error(409,'이미 한 표를 행사했습니다.');
   await c.query('UPDATE jw_person SET voted_for=$2 WHERE id=$1 AND voted_for IS NULL',[p.id,n]);
  });
 },
 async 'tie-answer'(b,m){
  await tx(async c=>{
   const s=await getState(c,m,true),t=s.tiebreak,p=await getPerson(c,b,m),now=Date.now();
   if(s.phase!=='results'||t?.status!=='open'||now>=Date.parse(t.deadline)||Number(b.round)!==t.rounds.length+1)throw error(409,'이 문제는 마감되었습니다.');
   if(t.opensAt&&now<Date.parse(t.opensAt))throw error(409,'잠시 후 문제가 열립니다.');
   if(!t.targets.includes(p.number)||(t.players&&!t.players.includes(p.id))||!['A','B'].includes(b.choice))throw error(403,'이번 결승 참가자만 선택할 수 있습니다.');
   if(t.answers[p.id])throw error(409,'이미 선택했습니다.');
   t.answers[p.id]=b.choice;await saveTie(c,m,t);
  });
  await advance(m);
 },
 async 'fourcut-like'(b,m){
  const {n,p}=await reactable(b,m);
  if(b.liked===true)await pool.query('INSERT INTO jw_fourcut_like(mode,number,person_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[m,n,p.id]);
  else await pool.query('DELETE FROM jw_fourcut_like WHERE mode=$1 AND number=$2 AND person_id=$3',[m,n,p.id]);
 },
 async 'fourcut-comment'(b,m){
  const {n,p}=await reactable(b,m),body=plain(b.body);
  if(!body||body.length>200)throw error(400,'댓글은 1~200자로 작성해 주세요.');
  const count=(await pool.query('SELECT count(*)::int AS count FROM jw_fourcut_comment WHERE mode=$1 AND person_id=$2 AND '+IS_COMMENT,[m,p.id])).rows[0].count;
  if(count>=40)throw error(409,'댓글은 한 분이 40개까지 남길 수 있습니다.');
  await pool.query('INSERT INTO jw_fourcut_comment(id,mode,number,person_id,body) VALUES($1,$2,$3,$4,$5)',[randomUUID(),m,n,p.id,body]);
 },
 async 'note-add'(b,m){
  await tx(async c=>{
   await getState(c,m,true);const p=await getPerson(c,b,m),text=plain(b.text);
   if(!p.number)throw error(403,'조 배정 후 붙일 수 있습니다.');
   if(!TOPICS.includes(b.topic))throw error(400,'주제를 확인해 주세요.');
   if(!text||text.length>NOTE_MAX)throw error(400,'포스트잇은 1~'+NOTE_MAX+'자로 적어 주세요.');
   const mine=(await c.query('SELECT body FROM jw_fourcut_comment WHERE mode=$1 AND person_id=$2 AND '+IS_NOTE,[m,p.id])).rows,body='\u0001'+b.topic+'\u0001'+text;
   if(mine.some(x=>x.body===body))return;   // double tap, or a retry after a lost answer
   if(mine.length>=NOTES_EACH)throw error(409,'한 분이 '+NOTES_EACH+'장까지 붙일 수 있습니다. 먼저 붙인 것을 떼어 주세요.');
   await c.query('INSERT INTO jw_fourcut_comment(id,mode,number,person_id,body) VALUES($1,$2,$3,$4,$5)',[randomUUID(),m,p.number,p.id,body]);
  });
 },
 async 'fourcut-comment-delete'(b,m){   // also removes one's own sticky note
  const p=await getPerson(pool,b,m);if(!isUuid(b.commentId))throw error(400,'댓글을 확인해 주세요.');
  const r=await pool.query('DELETE FROM jw_fourcut_comment WHERE mode=$1 AND id=$2 AND person_id=$3',[m,b.commentId,p.id]);
  if(!r.rowCount)throw error(403,'본인이 쓴 글만 지울 수 있습니다.');
 }
};
async function reactable(b,m){
 const n=groupNum(b.number),p=await getPerson(pool,b,m);if(!p.number)throw error(403,'조 배정 후 이용할 수 있습니다.');
 const g=await getGroup(pool,m,n);if(!g.has_fourcut||!g.fourcut_shared)throw error(403,'공개된 사진에만 반응할 수 있습니다.');
 return {n,p};
}

// ---------- progress controls: a team lead (verified on the server) or the operator ----------
const progress={
 async draw(b,m,d,c,who){
  if(d.s.phase!=='lobby'||d.roster.length)throw error(409,'이미 팀이 편성되어 있습니다.');
  if(!who.admin&&!(m!=='field'&&who.p))throw error(403,'권한이 없습니다.');
  if(d.joined.length<2)throw error(400,'두 명 이상 접속해야 팀을 나눌 수 있습니다.');
  const people=shuffle([...d.joined]),count=Math.min(TEAM_COUNT,Math.max(2,Math.round(people.length/5)));
  await ensureGroups(c,m,Array.from({length:count},(_,i)=>i+1));
  for(const [i,p] of people.entries())await c.query('UPDATE jw_person SET number=$2 WHERE id=$1',[p.id,i%count+1]);
  await setPhase(c,m,'play');
 },
 async start(b,m,d,c,who){ // compatibility for older cached clients
  if(d.s.phase==='play')return;
  if(d.s.phase!=='drawn')throw error(409,'이미 미션이 시작되었습니다.');
  await setPhase(c,m,'play');
 },
 async extend(){throw error(409,'이번 행사는 시간 제한 없이 진행합니다.')},
 async 'finish-missions'(b,m,d,c,who){
  if(!canFinish(d))throw error(409,'참여 중인 모든 조의 네 미션과 사진 처리가 완료되었는지 확인해 주세요.');
  await toVote(c,m,d);
 },
 async 'close-vote'(b,m,d,c,who){
  if(d.s.phase!=='vote')throw error(409,'지금은 투표 시간이 아닙니다.');
  const waiting=d.joined.filter(p=>p.number!=null&&p.voted_for==null&&d.groups.some(g=>votable(g)&&g.number!==p.number));
  if(!who.admin&&waiting.length)throw error(409,'아직 '+waiting.length+'명이 투표하지 않았습니다.');
  await toResults(c,m,d);
 },
 async 'tie-start'(b,m,d,c,who){
  const t=d.s.tiebreak;if(d.s.phase!=='results'||!t||!['waiting','between'].includes(t.status))throw error(409,'지금은 결승을 시작할 수 없습니다.');
  if(!who.admin&&!t.targets.includes(who.p.number))throw error(403,'결승에 오른 조의 팀장이 시작할 수 있습니다.');
  const now=Date.now();
  await saveTie(c,m,{...t,status:'open',answers:{},players:d.joined.filter(p=>t.targets.includes(p.number)).map(p=>p.id),opensAt:new Date(now+TIE_COUNTDOWN_MS).toISOString(),deadline:new Date(now+TIE_COUNTDOWN_MS+TIE_ANSWER_MS).toISOString()});
 }
};

// ---------- operator-only actions ----------
const operator={
 async 'plan-auto'(b,m,d,c){
  if(!['lobby','drawn'].includes(d.s.phase)||!d.roster.length)throw error(409,'미션 시작 전에만 자동 편성할 수 있습니다.');
  const plan=autoPlan(d.roster);await writePlan(c,m,plan);if(d.s.phase!=='lobby')await applyPlan(c,m,plan);
 },
 async 'plan-save'(b,m,d,c){
  if(!['lobby','drawn','play'].includes(d.s.phase)||!d.roster.length)throw error(409,'투표가 시작된 뒤에는 편성을 바꿀 수 없습니다.');
  const plan=validatePlan(d.roster,b.plan,d.joined.map(p=>p.name));
  await writePlan(c,m,plan);if(d.s.phase!=='lobby')await applyPlan(c,m,plan);
 },
 async 'roster-add'(b,m,d,c){
  const nm=cleanName(b.name);if(!nm||m!=='field')throw error(400,'이름을 확인해 주세요.');
  if(!['lobby','drawn','play'].includes(d.s.phase))throw error(409,'투표가 시작된 뒤에는 추가할 수 없습니다.');
  if(d.expected.some(r=>r.name===nm))throw error(409,'이미 명단에 있는 이름입니다.');
  const n=b.number?groupNum(b.number):[...d.groups].sort((x,y)=>x.members.length-y.members.length)[0]?.number??null;
  if(d.planned&&!d.groups.some(g=>g.number===n))throw error(400,'조 번호를 확인해 주세요.');
  await c.query('INSERT INTO jw_expected_roster(mode,name,sort_order,team_number) SELECT $1,$2::text,COALESCE(MAX(sort_order),0)+1,$3::int FROM jw_expected_roster WHERE mode=$1 ON CONFLICT(mode,name) DO UPDATE SET included=true,team_number=EXCLUDED.team_number,is_captain=false',[m,nm,d.planned?n:null]);
 },
 async 'person-release'(b,m,d,c){
  const r=await c.query('UPDATE jw_person SET token_hash=$3 WHERE mode=$1 AND name=$2',[m,cleanName(b.name),RELEASED]);if(!r.rowCount)throw error(404,'접속 기록이 없습니다.');
 },
 async finish(b,m,d,c){
  if(d.s.phase!=='play')throw error(409,'미션 진행 중이 아닙니다.');
  if(d.groups.some(g=>g.generation==='running'))throw error(409,'AI 사진을 만드는 중입니다. 잠시 후 다시 눌러 주세요.');
  await toVote(c,m,d);
 },
 async back(b,m,d,c){
  const prev={play:'drawn',reveal:'play',vote:'play',results:'vote'}[d.s.phase];if(!prev)throw error(409,'이전 단계가 없습니다.');
  if(prev==='play'&&d.groups.every(g=>g.done.length>=MISSIONS.length))throw error(409,'모든 조가 미션을 마쳤습니다. 다시 할 미션을 먼저 초기화해 주세요.');
  if(d.s.phase==='results')await saveTie(c,m,null);
  // Everything already submitted stays; the restored phase gets fresh time so that it does not close again at once.
  await setPhase(c,m,prev);
 },
 async announce(b,m,d,c){await c.query('UPDATE jw_event SET announcement=$2,updated_at=now() WHERE mode=$1',[m,typeof b.message==='string'?b.message.trim().slice(0,180):''])},
 async 'photo-hide'(b,m,d,c){
  const n=groupNum(b.number);
  if(b.kind==='fourcut')await c.query('UPDATE jw_group SET fourcut_shared=$3 WHERE mode=$1 AND number=$2',[m,n,b.hidden!==true]);
  else await c.query('UPDATE jw_group SET approved=$3 WHERE mode=$1 AND number=$2',[m,n,b.hidden!==true]);
 },
 async 'mission-reset'(b,m,d,c){   // lets a team redo a wrong submission; also the way to delete a stored photo
  const n=groupNum(b.number);if(!MISSIONS.includes(b.mission))throw error(400,'미션을 확인해 주세요.');
  const extra=b.mission==='photo'?",photo=NULL,result=NULL,result_kind=NULL,generation='none',shared=false,approved=false,ai_consent=false,download_allowed=false":b.mission==='fourcut'?',fourcut_photo=NULL,fourcut_shared=false':'';
  await c.query(`UPDATE jw_group SET done=array_remove(done,$3::text)${extra} WHERE mode=$1 AND number=$2`,[m,n,b.mission]);
  if(b.mission==='fourcut')for(const t of ['like','comment'])await c.query(`DELETE FROM jw_fourcut_${t} WHERE mode=$1 AND number=$2${t==='comment'?' AND '+IS_COMMENT:''}`,[m,n]);
 },
 async 'comment-delete'(b,m,d,c){if(!isUuid(b.commentId))throw error(400,'댓글을 확인해 주세요.');await c.query('DELETE FROM jw_fourcut_comment WHERE mode=$1 AND id=$2',[m,b.commentId])},
 async 'invite-new'(b,m,d,c){
  const code=randomBytes(24).toString('hex').toUpperCase();
  await c.query("UPDATE jw_event SET invite_hash=$1 WHERE mode='field'",[sha(code)]);return {invite:code};
 },
 async reset(b,m,d,c){
  if(b.confirm!=='초기화')throw error(400,'확인 문구를 입력해 주세요.');
  await resetMode(c,m);
 }
};
// Clears activity only. The expected roster, its team plan and the invite link are kept.
async function resetMode(c,m){
 for(const t of ['like','comment'])await c.query(`DELETE FROM jw_fourcut_${t} WHERE mode=$1`,[m]);
 await c.query('UPDATE jw_person SET number=NULL,voted_for=NULL,token_hash=$2 WHERE mode=$1',[m,RELEASED]);
 await c.query("UPDATE jw_group SET done='{}',photo=NULL,fourcut_photo=NULL,fourcut_shared=false,result=NULL,result_kind=NULL,ai_consent=false,shared=false,team_share=false,download_allowed=false,approved=false,generation='none',attempts=0,started_at=NULL WHERE mode=$1",[m]);
 await c.query("UPDATE jw_event SET phase='lobby',deadline=NULL,tiebreak=NULL,announcement='',updated_at=now() WHERE mode=$1",[m]);
}
async function audit(){
 const rows=(await pool.query(`SELECT e.mode,e.phase,
  (SELECT count(*)::int FROM jw_expected_roster r WHERE r.mode=e.mode) AS roster,
  (SELECT count(*)::int FROM jw_expected_roster r WHERE r.mode=e.mode AND r.included) AS included,
  (SELECT count(*)::int FROM jw_person p WHERE p.mode=e.mode AND p.token_hash<>$1) AS people,
  (SELECT count(*)::int FROM jw_person p WHERE p.mode=e.mode AND p.voted_for IS NOT NULL) AS votes,
  (SELECT COALESCE(sum(cardinality(g.done)),0)::int FROM jw_group g WHERE g.mode=e.mode) AS missions,
  (SELECT count(g.photo)::int FROM jw_group g WHERE g.mode=e.mode) AS photos,
  (SELECT count(g.fourcut_photo)::int FROM jw_group g WHERE g.mode=e.mode) AS fourcuts,
  (SELECT count(*)::int FROM jw_fourcut_like l WHERE l.mode=e.mode) AS likes,
  (SELECT count(*)::int FROM jw_fourcut_comment k WHERE k.mode=e.mode AND left(k.body,1)<>chr(1)) AS comments,
  (SELECT count(*)::int FROM jw_fourcut_comment k WHERE k.mode=e.mode AND left(k.body,1)=chr(1)) AS notes
  FROM jw_event e ORDER BY e.mode`,[RELEASED])).rows;
 const people=(await pool.query("SELECT name,number,created_at FROM jw_person WHERE mode='field' AND token_hash<>$1 ORDER BY created_at",[RELEASED])).rows;
 return {audit:rows,fieldPeople:people};
}

// ---------- photos ----------
async function image(b,m,admin){
 const n=groupNum(b.number),me=admin?null:await getPerson(pool,b,m,false),own=me?.number===n;
 if(b.action==='fourcut-image'){
  const r=(await pool.query('SELECT fourcut_shared FROM jw_group WHERE mode=$1 AND number=$2 AND fourcut_photo IS NOT NULL',[m,n])).rows[0];
  if(!r||(!admin&&(!me?.number||(!own&&!r.fourcut_shared))))throw error(404,'볼 수 없는 사진입니다.');
  return {jpeg:(await pool.query('SELECT fourcut_photo AS v FROM jw_group WHERE mode=$1 AND number=$2',[m,n])).rows[0].v,canSave:true};
 }
 const s=await getState(pool,m),g=await getGroup(pool,m,n),original=b.original===true;
 const open=['reveal','vote','results'].includes(s.phase)&&votable(g);
 if(!admin&&!(original?own&&g.team_share:own&&g.has_result||open))throw error(404,'아직 공개되지 않은 사진입니다.');
 const v=(await pool.query(`SELECT ${original?'photo':'result'} AS v FROM jw_group WHERE mode=$1 AND number=$2`,[m,n])).rows[0].v;
 if(!v)throw error(404,'사진이 없습니다.');
 return {jpeg:v,canSave:admin||(original?g.team_share:own||g.download_allowed)};
}

// ---------- entry ----------
const failures=new Map();   // best effort per server instance: slows down guessing of the operator password
function checkAdmin(req){
 const given=req.headers['x-jade-admin'];if(!given)return false;
 const ip=String(req.headers['x-forwarded-for']||'').split(',')[0].trim()||'local',now=Date.now(),f=failures.get(ip);
 if(f&&f.until>now&&f.count>=10)throw error(429,'비밀번호를 여러 번 잘못 입력했습니다. 10분 뒤 다시 시도해 주세요.');
 if(eq(given,process.env.JADE_ADMIN_KEY)){failures.delete(ip);return true}
 if(failures.size>500)failures.clear();
 failures.set(ip,{count:f&&f.until>now?f.count+1:1,until:now+600000});
 throw error(401,'운영 비밀번호를 확인해 주세요.');
}
const MOBILE_QA_EXPIRY=1798896007028;
const mobileQA=(req,m)=>m==='practice'&&Date.now()<MOBILE_QA_EXPIRY&&eq(sha(String(req.headers['x-jade-event']||'').trim().toUpperCase()),'0b81f01dadee361d66221d4d8edb34eebda54333bf0a55e0f60affa8950164ec');
async function checkEvent(req){
 const given=String(req.headers['x-jade-event']||'').trim().toUpperCase();
 if(eq(given,String(process.env.JADE_EVENT_CODE).trim().toUpperCase()))return true;
 if(!/^[A-F0-9]{48}$/.test(given))return false;
 return eq(sha(given),(await pool.query("SELECT invite_hash FROM jw_event WHERE mode='field'")).rows[0]?.invite_hash);
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex,nofollow');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='POST')return res.status(405).json({error:'POST만 지원합니다.'});
 try{
  if(!process.env.JADE_DATABASE_URL||!process.env.JADE_ADMIN_KEY||!process.env.JADE_EVENT_CODE)throw error(503,'운영 설정을 확인하고 있습니다.');
  let b;try{b=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{}
  if(!b||typeof b!=='object'||Array.isArray(b))throw error(400,'요청을 확인해 주세요.');
  const a=b.action,m=modeOf(b.mode),admin=checkAdmin(req);
  const qa=mobileQA(req,m);b._mobileQA=qa;
  if(!admin&&!qa&&!await checkEvent(req))throw error(401,'참가 링크를 다시 확인해 주세요.');
  if(qa&&a==='qa-audit'){
   const out=await audit(),counts=(await pool.query("SELECT mode,count(*)::int AS stored_people FROM jw_person GROUP BY mode ORDER BY mode")).rows;
   const priv=(await pool.query("SELECT has_table_privilege(current_user,'jw_person','DELETE') AS person_delete,has_table_privilege(current_user,'jw_group','DELETE') AS group_delete")).rows[0];
   return res.json({...out,counts,priv});
  }
  if(qa&&a==='qa-clean'){
   if(b.confirm!=='테스트 기록 삭제')throw error(400,'확인 필요');
   const priv=(await pool.query("SELECT has_table_privilege(current_user,'jw_person','DELETE') AS person_delete,has_table_privilege(current_user,'jw_group','DELETE') AS group_delete")).rows[0];
   await tx(async c=>{for(const mode of ['practice','demo']){await getState(c,mode,true);await resetMode(c,mode);if(priv.person_delete)await c.query('DELETE FROM jw_person WHERE mode=$1',[mode]);if(priv.person_delete&&priv.group_delete)await c.query('DELETE FROM jw_group WHERE mode=$1',[mode]);}});
   return res.json({ok:true,...await audit(),counts:(await pool.query("SELECT mode,count(*)::int AS stored_people FROM jw_person GROUP BY mode ORDER BY mode")).rows,priv});
  }
  if(qa&&a==='join'&&!/^QA-모바일-[AB]$/.test(String(b.name||'')))throw error(400,'테스트 이름만 사용 가능합니다.');
  if(a==='status'){
   let d=await load(pool,m);
   if(nextStep(d)){await advance(m);d=await load(pool,m)}
   return res.json(await snapshot(pool,d,b,m,admin));
  }
  if(a==='image'||a==='fourcut-image')return res.json({ok:true,...await image(b,m,admin)});
  const has=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k);
  if(has(participant,a)){
   if(admin)throw error(403,'참가자 화면에서 이용해 주세요.');
   return res.json({ok:true,...await participant[a](b,m)});
  }
  if(a==='audit'){if(!admin)throw error(403,'운영 권한이 필요합니다.');return res.json({ok:true,...await audit()})}
  const practiceReset=a==='reset'&&m!=='field';
  if(has(progress,a)||has(operator,a)){
   const out=await tx(async c=>{
    const d=await load(c,m,await getState(c,m,true)),p=admin?null:await getPerson(c,b,m);
    if(has(operator,a)&&!admin&&!practiceReset)throw error(403,'운영 권한이 필요합니다.');
    if(has(progress,a)&&a!=='draw'&&!admin&&!(m==='field'?isLead(d,p):p.number!=null))throw error(403,'팀장만 진행할 수 있습니다.');
    return await (progress[a]||operator[a])(b,m,d,c,{admin,p});
   });
   return res.json({ok:true,...out});
  }
  throw error(404,'지원하지 않는 요청입니다.');
 }catch(e){
  if(!e.status)console.error('event API',e.code||e.name);
  return res.status(e.status||500).json({error:e.status?e.message:'서버 연결을 확인해 주세요. 잠시 후 다시 시도해 주세요.'});
 }
};
