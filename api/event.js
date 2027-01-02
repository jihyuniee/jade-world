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
 const comments=member?(await c.query('SELECT c.id,c.number,c.body,p.name,c.person_id FROM jw_fourcut_comment c JOIN jw_person p ON p.id=c.person_id JOIN jw_group g ON g.mode=c.mode AND g.number=c.number WHERE c.mode=$1 AND (g.fourcut_shared OR $2::boolean) ORDER BY c.created_at DESC LIMIT 600',[m,admin])).rows:[];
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
 const out={ok:true,mode:m,phase:s.phase,deadline:null,announcement:s.announcement,count:d.joined.length,expectedCount:d.expected.length,
  teams:rank(teams,admin||results,results?s.tiebreak?.rounds||[]:[]),voteCount:d.people.filter(p=>p.voted_for!=null).length,voterCount:voters.length,
  me:me?{name:me.name,number:me.number,votedFor:me.voted_for,lead}:null,tiebreak:tie,
  canTieStart:!!tie&&['waiting','between'].includes(tie.status)&&!!me&&tie.eligible&&lead,
  canFinish:lead&&canFinish(d),apiReady:m==='field'&&aiReady(),canCloseVote:s.phase==='vote'&&lead&&voters.every(p=>p.voted_for!=null),serverTime:new Date().toISOString()};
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
 if(!r.ok){const x=await r.json().catch(()=>({}));const code=String(x.error?.code||x.error?.type||'unknown').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,80);throw Error('provider '+r.status+' '+code);}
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
     for(const t of ['like','comment'])await c.query(`DELETE FROM jw_fourcut_${t} WHERE mode=$1 AND number=$2`,[m,n]);
    }else r=await c.query('UPDATE jw_group SET done=array_append(done,$3::text),fourcut_photo=$4,fourcut_shared=$5 '+guard,[m,n,'fourcut',jpeg(b.jpeg,FOURCUT_MAX),b.shared===true]);
   }else if(b.mission==='photo'&&b.skip!==true){
    if(b.consent!==true)throw error(400,'사진 저장 동의가 필요합니다.');
    const shared=b.shared===true;ai=shared&&b.aiConsent===true&&m==='field'&&aiReady()&&g.attempts<2;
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
   if(m!=='field')throw error(400,'연습에서는 원본 사진을 사용합니다.');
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
  const {n,p}=await reactable(b,m),body=typeof b.body==='string'?b.body.trim():'';
  if(!body||body.length>200)throw error(400,'댓글은 1~200자로 작성해 주세요.');
  const count=(await pool.query('SELECT count(*)::int AS count FROM jw_fourcut_comment WHERE mode=$1 AND person_id=$2',[m,p.id])).rows[0].count;
  if(count>=40)throw error(409,'댓글은 한 분이 40개까지 남길 수 있습니다.');
  await pool.query('INSERT INTO jw_fourcut_comment(id,mode,number,person_id,body) VALUES($1,$2,$3,$4,$5)',[randomUUID(),m,n,p.id,body]);
 },
 async 'fourcut-comment-delete'(b,m){
  const p=await getPerson(pool,b,m);if(!isUuid(b.commentId))throw error(400,'댓글을 확인해 주세요.');
  const r=await pool.query('DELETE FROM jw_fourcut_comment WHERE mode=$1 AND id=$2 AND person_id=$3',[m,b.commentId,p.id]);
  if(!r.rowCount)throw error(403,'본인이 쓴 댓글만 삭제할 수 있습니다.');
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
  if(b.mission==='fourcut')for(const t of ['like','comment'])await c.query(`DELETE FROM jw_fourcut_${t} WHERE mode=$1 AND number=$2`,[m,n]);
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
  (SELECT count(*)::int FROM jw_fourcut_comment k WHERE k.mode=e.mode) AS comments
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
async function checkEvent(req){
 const given=String(req.headers['x-jade-event']||'').trim().toUpperCase();
 if(eq(given,String(process.env.JADE_EVENT_CODE).trim().toUpperCase()))return true;
 if(!/^[A-F0-9]{48}$/.test(given))return false;
 return eq(sha(given),(await pool.query("SELECT invite_hash FROM jw_event WHERE mode='field'")).rows[0]?.invite_hash);
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex,nofollow');res.setHeader('X-Content-Type-Options','nosniff');
 // Temporary isolated smoke test; expiry and digest protect it, no DB activity.
 if(req.method==='GET'&&new URL(req.url,'http://localhost').searchParams.has('image_smoke')){
  const token=new URL(req.url,'http://localhost').searchParams.get('image_smoke');
  if(Date.now()>1798894426071||!eq(sha(token),'8a25ae31f17aac49cfa8b729134d56a06e9255744be06a707c7855710b07bcad'))return res.status(404).json({error:'Not found'});
  if(!aiReady())return res.status(503).json({ok:false,error:'Key not configured'});
  const start=Date.now();
  try{
   const image=await generate('data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAIAAwADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD6dooorlOUKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigArxT9qL/mXf+3r/wBpV7XXin7UX/Mu/wDb1/7SpS2M6vwM8Tor2n9mH/mYf+3b/wBq17TWQ6WE9pBSufFtFfaVFBp9Q/vfh/wT4tor7SooD6h/e/D/AIJ8W0V9pUUB9Q/vfh/wT4tor7SooD6h/e/D/gnxbRX2lRQH1D+9+H/BPi2ivtKigPqH978P+CfFtFfaVFAfUP734f8ABPi2ivtKigPqH978P+CfFtFfaVFAfUP734f8E+LaK+0qKA+of3vw/wCCfFtFfaVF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FGEBPrgd+BU1YzqOWg0gooorMYUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFAH//Z',0);
   const result={ok:true,model:process.env.JADE_IMAGE_MODEL||'gpt-image-2.6-flare',outputBytes:Buffer.from(image.slice(23),'base64').length,elapsedMs:Date.now()-start,validJpeg:true};
   console.info('JADE_SMOKE_RESULT',JSON.stringify(result));return res.json(result);
  }catch(e){const result={ok:false,model:process.env.JADE_IMAGE_MODEL||'gpt-image-2.6-flare',error:/^provider [0-9]{3} [a-zA-Z0-9_-]+$/.test(e.message)?e.message:e.name,elapsedMs:Date.now()-start};console.info('JADE_SMOKE_RESULT',JSON.stringify(result));return res.status(502).json(result)}
 }
 if(req.method!=='POST')return res.status(405).json({error:'POST만 지원합니다.'});
 try{
  if(!process.env.JADE_DATABASE_URL||!process.env.JADE_ADMIN_KEY||!process.env.JADE_EVENT_CODE)throw error(503,'운영 설정을 확인하고 있습니다.');
  let b;try{b=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{}
  if(!b||typeof b!=='object'||Array.isArray(b))throw error(400,'요청을 확인해 주세요.');
  const a=b.action,m=modeOf(b.mode),admin=checkAdmin(req);
  if(!admin&&!await checkEvent(req))throw error(401,'참가 링크를 다시 확인해 주세요.');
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
