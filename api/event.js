'use strict';
const {Pool}=require('pg');
const {rank,startTie,closeTie,safeTie}=require('../lib/tiebreak');
const {createHash,timingSafeEqual,randomInt,randomUUID}=require('node:crypto');
const pool=new Pool({connectionString:process.env.JADE_DATABASE_URL,max:3,idleTimeoutMillis:12000,connectionTimeoutMillis:8000});
pool.on('error',()=>{});
const themes=[
 ['롤러코스터가 급강하한다!','의자에 앉은 듯 모두 양손으로 안전바를 잡고 놀란 표정을 지어 보세요.','Photorealistic amusement park roller coaster, descending dramatically; naturally adapt the original people into seats, keeping exact faces and expressions.'],
 ['우리가 월드스타가 되었다!','한 분은 스타, 나머지는 팬 또는 경호원처럼 포즈를 취해 보세요.','Photorealistic red carpet premiere, paparazzi, cheering fans and elegant golden lighting.'],
 ['정원에서 공룡을 만났다!','멀리 있는 공룡을 발견한 것처럼 한 방향을 바라보고 놀라 보세요.','Photorealistic lush prehistoric jungle with a friendly dramatic giant dinosaur far behind the group; no injury or violence.'],
 ['달 착륙에 성공했다!','함께 달에 도착한 것처럼 기뻐하고 멋진 포즈를 취해 보세요.','Photorealistic lunar landing with Earth visible, cinematic, spacesuits adapted to original people without obscuring faces.'],
 ['조선시대로 시간 여행을 했다!','왕, 신하, 여행자가 된 것처럼 정중하게 인사하거나 뽐내 보세요.','Photorealistic traditional Korean palace courtyard, historical period costumes, respectful and playful.'],
 ['비밀 요원으로 발탁되었다!','조원끼리 등을 맞대고 영화 포스터처럼 멋진 표정을 지어 보세요.','Photorealistic cinematic secret agent movie scene, stylish dramatic lighting, no weapons or violence.'],
 ['눈 덮인 산 정상에 올랐다!','만세를 하며 정상에 오른 등산객처럼 신나게 웃어 보세요.','Photorealistic snowy mountain summit under a clear blue sky, warm outdoor outfits and jubilant mood.'],
 ['영화제에서 상을 받았다!','상 받은 기쁨을 표현하고 서로 축하해 주세요.','Photorealistic gala awards stage, spotlights and confetti, joyful celebration.']
];
const phaseNames=['lobby','drawn','play','reveal','vote','results'];
const missions=['walk','talk','photo','fourcut'];
const sha=s=>createHash('sha256').update(String(s)).digest('hex');
const eq=(a,b)=>typeof a==='string'&&a.length>0&&typeof b==='string'&&b.length>0&&timingSafeEqual(Buffer.from(sha(a)),Buffer.from(sha(b)));
const error=(status,message)=>Object.assign(Error(message),{status});
const uid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);
const token=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const name=s=>typeof s==='string'?s.normalize('NFKC').trim().replace(/[\u0000-\u001f\u007f]/g,'').replace(/\s+/g,' ').slice(0,30):'';
const mode=s=>s==='practice'?'practice':s==='demo'?'demo':'field';
const apiReady=()=>!!process.env.JADE_IMAGE_API_KEY;
function jpeg(v,max=2500000){if(typeof v!=='string'||v.length>max||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v))throw error(400,'JPG 사진을 다시 선택해 주세요.');const b=Buffer.from(v.slice(23),'base64');if(b.length<4||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)throw error(400,'JPG 사진 형식이 올바르지 않습니다.');return v}
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
async function tx(fn){const c=await pool.connect();try{await c.query('BEGIN');const out=await fn(c);await c.query('COMMIT');return out}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
async function state(c,m,lock=false){return (await c.query('SELECT * FROM jw_event WHERE mode=$1'+(lock?' FOR UPDATE':''),[m])).rows[0]}
async function person(c,b,m,required=true){if(!uid(b.id)||!token(b.token)){if(!required)return null;throw error(401,'먼저 참가 등록해 주세요.')}const p=(await c.query('SELECT id,name,number,voted_for,token_hash FROM jw_person WHERE id=$1 AND mode=$2',[b.id,m])).rows[0];if(!p||!eq(sha(b.token),p.token_hash)){if(!required)return null;throw error(401,'참가 정보가 일치하지 않습니다.')}return p}
async function group(c,m,n){const g=(await c.query('SELECT * FROM jw_group WHERE mode=$1 AND number=$2',[m,n])).rows[0];if(!g)throw error(404,'조가 없습니다.');return g}
function published(s){return ['reveal','vote','results'].includes(s.phase)}
function requirePhase(s,...allowed){if(!allowed.includes(s.phase))throw error(409,'현재 진행 단계에서는 할 수 없습니다.')}
function groupNum(v){const n=Number(v);if(!Number.isInteger(n)||n<1||n>100)throw error(400,'조 번호를 확인해 주세요.');return n}
async function expectedRoster(c,m){return m==='field'?(await c.query('SELECT name,team_number AS number,is_captain AS captain,included FROM jw_expected_roster WHERE mode=$1 ORDER BY sort_order,name',[m])).rows:[]}
function validatePlan(roster,raw,registered=[]){
 if(!Array.isArray(raw)||raw.length!==roster.length||raw.some(x=>!x||typeof x.name!=='string'))throw error(400,'참가 명단이 변경되었습니다. 새로고침 후 다시 편성해 주세요.');
 const map=new Map(raw.map(x=>[x.name,x]));if(map.size!==roster.length||roster.some(x=>!map.has(x.name)))throw error(400,'참가 명단을 확인해 주세요.');
 const plan=roster.map(x=>{const r=map.get(x.name);const included=r.included!==false;if(!included&&registered.includes(x.name))throw error(400,'이미 접속한 참가자는 불참으로 변경할 수 없습니다.');return {name:x.name,included,number:included?groupNum(r.number):null,captain:included&&r.captain===true}});
 const numbers=[...new Set(plan.filter(x=>x.included).map(x=>x.number))].sort((a,b)=>a-b);
 if(numbers.length<2||numbers.some((n,i)=>n!==i+1))throw error(400,'팀은 1조부터 연속된 번호로 2개 이상 편성해 주세요.');
 for(const n of numbers){const members=plan.filter(x=>x.included&&x.number===n);if(members.filter(x=>x.captain).length!==1)throw error(400,n+'조 팀장을 한 명 지정해 주세요.');}
 return plan;
}
async function writePlan(c,m,plan){await c.query('UPDATE jw_expected_roster r SET team_number=p.number,is_captain=p.captain,included=p.included FROM jsonb_to_recordset($2::jsonb) AS p(name text,number integer,captain boolean,included boolean) WHERE r.mode=$1 AND r.name=p.name',[m,JSON.stringify(plan)])}
async function snapshot(c,b,m,admin){
 const s=await state(c,m);const p=await person(c,b,m,false);
 const ps=(await c.query('SELECT id,name,number FROM jw_person WHERE mode=$1 ORDER BY name',[m])).rows;
 const roster=await expectedRoster(c,m),expected=roster.filter(r=>r.included).map(r=>r.name),planned=m==='field'&&s.phase!=='lobby'&&roster.some(r=>r.included&&r.number!=null);
 const memberNames=n=>planned?roster.filter(x=>x.included&&x.number===n).map(x=>x.name):ps.filter(x=>x.number===n).map(x=>x.name);
 const gs=(await c.query(`SELECT g.number,g.theme,g.done,g.shared,g.team_share,g.download_allowed,g.ai_consent,g.approved,g.generation,g.attempts,g.started_at,g.result_kind,g.fourcut_shared,(g.fourcut_photo IS NOT NULL) AS has_fourcut,(g.photo IS NOT NULL) AS has_photo,(g.result IS NOT NULL) AS has_result,(SELECT count(*)::int FROM jw_person p WHERE p.mode=g.mode AND p.voted_for=g.number) AS votes FROM jw_group g WHERE g.mode=$1 ORDER BY g.number`,[m])).rows;
 const reveal=published(s); const results=s.phase==='results';
 const socialAllowed=admin||p?.number!=null;
 const likes=socialAllowed?(await c.query('SELECT number,count(*)::int AS count,COALESCE(bool_or(person_id=$2::uuid),false) AS liked FROM jw_fourcut_like WHERE mode=$1 GROUP BY number',[m,p?.id||null])).rows:[];
 const comments=socialAllowed?(await c.query('SELECT c.id,c.number,c.body,p.name,c.person_id,c.created_at FROM jw_fourcut_comment c JOIN jw_person p ON p.id=c.person_id JOIN jw_group g ON g.mode=c.mode AND g.number=c.number WHERE c.mode=$1 AND (g.fourcut_shared OR $2::boolean) ORDER BY c.created_at DESC LIMIT 600',[m,admin])).rows:[];
 let teams=gs.map(g=>({number:g.number,theme:themes[g.theme%themes.length].slice(0,2),done:g.done,score:g.done.length*100,members:(admin||p?.number===g.number||s.phase==='drawn')?memberNames(g.number):undefined,count:memberNames(g.number).length,captain:(admin||p?.number===g.number||s.phase==='drawn')&&planned?roster.find(x=>x.included&&x.number===g.number&&x.captain)?.name:undefined,publicPhoto:reveal&&g.shared&&g.approved&&g.has_result,downloadAllowed:reveal&&g.shared&&g.approved&&g.has_result&&g.download_allowed,kind:(admin||reveal)?g.result_kind:null,votes:(admin||results)?g.votes:null,...((admin||p?.number===g.number)?{hasFourcut:g.has_fourcut,fourcutShared:g.fourcut_shared}:{}),...(socialAllowed&&g.has_fourcut&&(g.fourcut_shared||admin)?{publicFourcut:g.fourcut_shared,likes:likes.find(l=>l.number===g.number)?.count||0,liked:likes.find(l=>l.number===g.number)?.liked||false,comments:comments.filter(c=>c.number===g.number).slice(0,40).reverse().map(c=>({id:c.id,body:c.body,name:c.name,mine:c.person_id===p?.id}))}:{}),...(admin?{hasPhoto:g.has_photo,hasResult:g.has_result,shared:g.shared,aiConsent:g.ai_consent,approved:g.approved,generation:g.generation,attempts:g.attempts,startedAt:g.started_at}:{}),...(p?.number===g.number?{hasPhoto:g.has_photo,ownPhoto:g.has_photo&&g.team_share,generation:g.generation,hasResult:g.has_result,shared:g.shared}: {})}));
 teams=rank(teams,admin||results,s.tiebreak?.rounds||[]);
 return {ok:true,mode:m,phase:s.phase,deadline:s.deadline,announcement:s.announcement,hostName:m==='field'?s.host_name||null:null,count:ps.length,expectedCount:expected.length,availableNames:((s.phase==='lobby'||planned)&&!p&&!admin&&expected.length)?expected.filter(n=>!ps.some(x=>x.name===n)):undefined,missingNames:admin?expected.filter(n=>!ps.some(x=>x.name===n)):undefined,teamPlan:admin&&s.phase==='lobby'?roster:undefined,planPublished:planned,voteCount:gs.reduce((sum,g)=>sum+g.votes,0),teams,me:p?{name:p.name,number:p.number,votedFor:p.voted_for}:null,tiebreak:safeTie(s.tiebreak,s.tiebreak?await tiePlayers(c,m):ps,p,admin),roster:admin?ps.map(({name,number})=>({name,number})):undefined,apiReady:admin?apiReady():undefined,serverTime:new Date().toISOString()};
}
async function tieTeams(c,m){
 return (await c.query(`SELECT g.number,cardinality(g.done)*100 AS score,(SELECT count(*)::int FROM jw_person p WHERE p.mode=g.mode AND p.voted_for=g.number) AS votes FROM jw_group g WHERE g.mode=$1`,[m])).rows;
}
async function tiePlayers(c,m){
 if(m==='field'){const rows=(await c.query("SELECT COALESCE(p.id::text,'pending:'||r.name) AS id,r.team_number AS number FROM jw_expected_roster r LEFT JOIN jw_person p ON p.mode=r.mode AND p.name=r.name WHERE r.mode=$1 AND r.included AND r.team_number IS NOT NULL",[m])).rows;if(rows.length)return rows;}
 return (await c.query('SELECT id,number FROM jw_person WHERE mode=$1',[m])).rows;
 }
async function saveTie(c,m,tie){await c.query('UPDATE jw_event SET tiebreak=$2::jsonb,updated_at=now() WHERE mode=$1',[m,JSON.stringify(tie)])}
async function settleTie(c,m,s){
 const t=s.tiebreak;if(t?.status!=='open')return false;
 const players=await tiePlayers(c,m),eligible=players.filter(p=>t.targets.includes(p.number));
 if(!eligible.every(p=>t.answers[p.id])&&Date.now()<Date.parse(t.deadline))return false;
 await saveTie(c,m,closeTie(t,players,await tieTeams(c,m)));return true;
}
async function generate(g){
 const form=new FormData(); form.set('model',process.env.JADE_IMAGE_MODEL||'gpt-image-2.6-flare');form.set('image',new Blob([Buffer.from(g.photo.slice(23),'base64')],{type:'image/jpeg'}),'team.jpg');
 form.set('prompt','Edit the uploaded consensual adult group photograph into an amusing, realistic team adventure poster. Preserve the number, faces, approximate age, arrangement and expressions of all visible people; do not add or remove group members, do not sexualize, demean, or alter anyone’s identity. Keep every face visible. '+themes[g.theme%themes.length][2]+' No text, no captions, no logos.');form.set('quality','medium');form.set('output_format','jpeg');form.set('output_compression','65');form.set('n','1');
 const r=await fetch('https://api.openai.com/v1/images/edits',{method:'POST',headers:{Authorization:'Bearer '+process.env.JADE_IMAGE_API_KEY},body:form,signal:AbortSignal.timeout(240000)});
 if(!r.ok)throw Error('provider '+r.status);const data=await r.json();return jpeg('data:image/jpeg;base64,'+data.data?.[0]?.b64_json,3500000);
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex,nofollow');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='POST')return res.status(405).json({error:'POST만 지원합니다.'});
 try{
 if(!process.env.JADE_DATABASE_URL||!process.env.JADE_ADMIN_KEY||!process.env.JADE_EVENT_CODE)throw error(503,'운영 설정을 확인하고 있습니다.');
 let b=req.body;if(typeof b==='string')b=JSON.parse(b);if(!b||typeof b!=='object'||Array.isArray(b))throw error(400,'요청을 확인해 주세요.');
 const m=mode(b.mode),a=b.action,provided=String(req.headers['x-jade-event']||'').trim().toUpperCase();
 const admin=eq(req.headers['x-jade-admin'],process.env.JADE_ADMIN_KEY);let event=eq(provided,process.env.JADE_EVENT_CODE);
 if(!admin&&!event&&m==='field'&&/^[A-F0-9]{48}$/.test(provided)){const r=(await pool.query("SELECT invite_hash FROM jw_event WHERE mode='field'")).rows[0];event=eq(sha(provided),r?.invite_hash);}
 if(!admin&&!event)throw error(401,'참가 링크 또는 관리자 비밀번호를 확인해 주세요.');
 if(a==='status'){
 const s=await state(pool,m);
 if(s.tiebreak?.status==='open'&&Date.now()>=Date.parse(s.tiebreak.deadline))await tx(async c=>settleTie(c,m,await state(c,m,true)));
 return res.json(await snapshot(pool,b,m,admin));
 }
 if(a==='tie-answer'){
 if(!event)throw error(403,'행사 코드가 필요합니다.');
 await tx(async c=>{const s=await state(c,m,true);const t=s.tiebreak;const p=await person(c,b,m);requirePhase(s,'results');
 if(t?.status!=='open'||Date.now()>=Date.parse(t.deadline)||Number(b.round)!==t.rounds.length+1)throw error(409,'이 문제는 마감되었습니다.');
 if(!t.targets.includes(p.number)||!['A','B'].includes(b.choice))throw error(403,'이번 결승 참가 조만 응답할 수 있습니다.');
 if(t.answers[p.id])throw error(409,'이미 선택했습니다.');
 t.answers[p.id]=b.choice;
 const players=await tiePlayers(c,m);
 if(players.filter(x=>t.targets.includes(x.number)).every(x=>t.answers[x.id])) await saveTie(c,m,closeTie(t,players,await tieTeams(c,m)));
 else await saveTie(c,m,t);
 });return res.json({ok:true});
 }
 if(a==='join'){
  if(!event)throw error(403,'참가 링크가 필요합니다.');
  const nm=name(b.name);if(!nm||!uid(b.id)||!token(b.token))throw error(400,'이름을 확인해 주세요.');
  await tx(async c=>{const s=await state(c,m,true);const p=await person(c,b,m,false);if(p)return;
   const roster=await expectedRoster(c,m),r=roster.find(x=>x.included&&x.name===nm);
   if(roster.length&&!r)throw error(400,'참여 명단에 없는 이름입니다. MC에게 문의해 주세요.');
   const planned=roster.some(x=>x.included&&x.number!==null)&&s.phase!=='lobby';
   if(!planned)requirePhase(s,'lobby');else if(!r?.number)throw error(409,'조 편성을 확인해 주세요.');
   const count=Number((await c.query('SELECT count(*) FROM jw_person WHERE mode=$1',[m])).rows[0].count);if(count>=120)throw error(409,'참여 인원이 가득 찼습니다.');
   try{await c.query('INSERT INTO jw_person(id,mode,name,token_hash,number) VALUES($1,$2,$3,$4,$5)',[b.id,m,nm,sha(b.token),planned?r.number:null])}catch(e){if(e.code==='23505')throw error(409,'이미 등록된 이름입니다. 본인 기기로 접속하거나 MC에게 문의해 주세요.');throw e}
  });return res.json({ok:true});
 }
 if(a==='mission'){
  if(!event)throw error(403,'행사 코드가 필요합니다.');await tx(async c=>{const s=await state(c,m,true);requirePhase(s,'play');const p=await person(c,b,m);if(!p.number||!missions.includes(b.mission))throw error(400,'미션을 확인해 주세요.');
  if(b.mission==='fourcut'){
   if(b.consent!==true)throw error(400,'사진 저장 및 MC 열람 동의가 필요합니다.');
   const data=jpeg(b.jpeg,1200000);
   const updated=await c.query("UPDATE jw_group SET done=array_append(done,'fourcut'),fourcut_photo=$3,fourcut_shared=$4 WHERE mode=$1 AND number=$2 AND NOT ('fourcut'=ANY(done))",[m,p.number,data,b.shared===true]);
   if(!updated.rowCount)throw error(409,'이미 네컷 미션을 완료했습니다.');
  }else if(b.mission==='photo'){
   const g=await group(c,m,p.number);if(g.done.includes('photo'))throw error(409,'이미 사진 미션을 완료했습니다.');
   if(b.skip===true){await c.query("UPDATE jw_group SET done=array_append(done,'photo') WHERE mode=$1 AND number=$2",[m,p.number]);return;}
   if(b.consent!==true)throw error(400,'사진 저장 동의가 필요합니다.');
   const data=jpeg(b.jpeg,1200000);
   await c.query("UPDATE jw_group SET done=array_append(done,'photo'),photo=$3,shared=$4,ai_consent=$5,team_share=$6,download_allowed=$7,generation='none',approved=false WHERE mode=$1 AND number=$2",[m,p.number,data,b.shared===true,b.aiConsent===true,b.teamShare===true,b.shared===true&&b.download===true]);
  }else{await c.query('UPDATE jw_group SET done=array_append(done,$3::text) WHERE mode=$1 AND number=$2 AND NOT ($3::text=ANY(done))',[m,p.number,b.mission]);}
 });return res.json({ok:true});
 }
 if(a==='vote'){
 if(!event)throw error(403,'행사 코드가 필요합니다.');await tx(async c=>{const s=await state(c,m,true);requirePhase(s,'vote');const p=await person(c,b,m);if(!p.number)throw error(403,'조 배정 후 투표할 수 있습니다.');const n=groupNum(b.number);if(p.number===n)throw error(400,'우리 조 외의 사진에 투표해 주세요.');const g=await group(c,m,n);if(!g.shared||!g.approved||!g.result)throw error(400,'공개된 사진에만 투표할 수 있습니다.');if(p.voted_for!==null)throw error(409,'이미 한 표를 행사했습니다.');await c.query('UPDATE jw_person SET voted_for=$2 WHERE id=$1',[p.id,n]);});return res.json({ok:true});
 }
 if(a==='fourcut-image'){
  const n=groupNum(b.number);
  const p=admin?null:await person(pool,b,m,false);
  const r=(await pool.query('SELECT fourcut_photo,fourcut_shared FROM jw_group WHERE mode=$1 AND number=$2',[m,n])).rows[0];
  if(!r?.fourcut_photo||(!admin&&(!p?.number||(p.number!==n&&!r.fourcut_shared))))throw error(404,'열람 권한이 있는 네컷만 볼 수 있습니다.');
  return res.json({ok:true,jpeg:r.fourcut_photo,canSave:true});
 }
 if(['fourcut-like','fourcut-comment','fourcut-comment-delete','fourcut-hide'].includes(a)){
  await tx(async c=>{
   const n=groupNum(b.number);await state(c,m,true);const p=admin?null:await person(c,b,m);
   if(!admin&&!p?.number)throw error(403,'조 배정 후 이용할 수 있습니다.');
   const g=(await c.query('SELECT fourcut_shared,(fourcut_photo IS NOT NULL) AS has_photo FROM jw_group WHERE mode=$1 AND number=$2',[m,n])).rows[0];
   if(!g?.has_photo)throw error(404,'네컷 사진이 없습니다.');
   if(a==='fourcut-hide'){
    if(!admin&&p.number!==n)throw error(403,'우리 조 사진만 숨길 수 있습니다.');
    await c.query('UPDATE jw_group SET fourcut_shared=false WHERE mode=$1 AND number=$2',[m,n]);return;
   }
   if(a==='fourcut-comment-delete'){
    if(!uid(b.commentId))throw error(400,'댓글을 확인해 주세요.');
    await c.query('DELETE FROM jw_fourcut_comment WHERE mode=$1 AND number=$2 AND id=$3 AND ($4::boolean OR person_id=$5::uuid)',[m,n,b.commentId,admin,p?.id||null]);return;
   }
   if(admin||!g.fourcut_shared)throw error(403,'참가자가 공개된 사진에만 반응할 수 있습니다.');
   if(a==='fourcut-like'){
    if(b.liked===true)await c.query('INSERT INTO jw_fourcut_like(mode,number,person_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[m,n,p.id]);
    else await c.query('DELETE FROM jw_fourcut_like WHERE mode=$1 AND number=$2 AND person_id=$3',[m,n,p.id]);
   }else{
    const body=typeof b.body==='string'?b.body.trim():'';
    if(!body||body.length>200)throw error(400,'댓글은 1~200자로 작성해 주세요.');
    const count=(await c.query('SELECT count(*)::int AS count FROM jw_fourcut_comment WHERE mode=$1 AND person_id=$2',[m,p.id])).rows[0].count;
    if(count>=40)throw error(409,'댓글 작성 한도에 도달했습니다.');
    await c.query('INSERT INTO jw_fourcut_comment(id,mode,number,person_id,body) VALUES($1,$2,$3,$4,$5)',[randomUUID(),m,n,p.id,body]);
   }
  });return res.json({ok:true});
 }
 if(a==='image'){
  const s=await state(pool,m),g=await group(pool,m,groupNum(b.number)),original=b.original===true;
  if(original&&!admin){const p=await person(pool,b,m,false);if(!p||p.number!==g.number||!g.team_share)throw error(404,'우리 조에서 열람에 동의한 제출 사진만 볼 수 있습니다.');}
  if(!original&&!admin&&(!published(s)||!g.shared||!g.approved))throw error(404,'아직 공개되지 않은 사진입니다.');
  const data=original?g.photo:g.result;if(!data)throw error(404,'사진이 없습니다.');
  return res.json({ok:true,jpeg:data,canSave:admin||(original?g.team_share:g.download_allowed)});
 }
 if(a==='withdraw'){await tx(async c=>{const p=await person(c,b,m);if(!p.number)throw error(400,'조 배정이 필요합니다.');await c.query('UPDATE jw_group SET shared=false,approved=false,download_allowed=false WHERE mode=$1 AND number=$2',[m,p.number]);});return res.json({ok:true});}
 if(!admin)throw error(403,'MC 또는 운영자 권한이 필요합니다.');
 if(['plan-auto','plan-save','plan-publish'].includes(a)){
  if(m!=='field')throw error(400,'현장 팀 편성은 현장 모드에서 설정합니다.');
  await tx(async c=>{const s=await state(c,m,true);requirePhase(s,'lobby');const roster=await expectedRoster(c,m);if(!roster.length)throw error(400,'참가 예정 명단을 먼저 준비해 주세요.');
   const registered=(await c.query('SELECT name FROM jw_person WHERE mode=$1',[m])).rows.map(x=>x.name);
   let plan;
   if(a==='plan-auto'){
    const people=shuffle(roster.filter(r=>r.included)),count=Math.min(people.length,Math.max(2,Math.min(12,Math.round(Number(b.teams)||6))));
    if(people.length<2)throw error(400,'두 명 이상 참여해야 합니다.');
    plan=roster.filter(r=>!r.included).map(r=>({...r,number:null,captain:false}));people.forEach((r,i)=>plan.push({...r,number:i%count+1,captain:i<count}));
   }else plan=validatePlan(roster,b.plan,registered);
   await writePlan(c,m,plan);
   if(a==='plan-publish'){
    const numbers=[...new Set(plan.filter(r=>r.included).map(r=>r.number))].sort((a,b)=>a-b),order=shuffle(themes.map((_,i)=>i));
    for(const [i,n] of numbers.entries())await c.query('INSERT INTO jw_group(mode,number,theme) VALUES($1,$2,$3)',[m,n,order[i%order.length]]);
    await c.query('UPDATE jw_person p SET number=r.team_number FROM jw_expected_roster r WHERE p.mode=$1 AND r.mode=p.mode AND r.name=p.name AND r.included',[m]);
    await c.query("UPDATE jw_event SET phase='drawn',updated_at=now() WHERE mode=$1",[m]);
   }
  });return res.json({ok:true});
 }
 if(a==='roster-add'){if(m!=='field')throw error(400,'현장 명단만 변경할 수 있습니다.');const nm=name(b.name);if(!nm)throw error(400,'이름을 확인해 주세요.');await tx(async c=>{const s=await state(c,m,true);requirePhase(s,'lobby');await c.query('INSERT INTO jw_expected_roster(mode,name,sort_order) SELECT $1,$2,COALESCE(MAX(sort_order),0)+1 FROM jw_expected_roster WHERE mode=$1 ON CONFLICT(mode,name) DO NOTHING',[m,nm]);});return res.json({ok:true});}
 if(a==='tie-start'){
 await tx(async c=>{const s=await state(c,m,true);requirePhase(s,'results');const t=s.tiebreak;
 if(!t||!['waiting','between'].includes(t.status))throw error(409,'결승을 시작할 수 없습니다.');
 t.status='open';t.deadline=new Date(Date.now()+25000).toISOString();t.answers={};await saveTie(c,m,t);
 });return res.json({ok:true});
 }
 if(a==='tie-close'){
 await tx(async c=>{const s=await state(c,m,true);if(!await settleTie(c,m,s))throw error(409,'모두 응답하거나 시간이 끝날 때까지 기다려 주세요.');});return res.json({ok:true});
 }
 if(a==='draw'){
 await tx(async c=>{const s=await state(c,m,true);requirePhase(s,'lobby');if(m==='field'&&(await expectedRoster(c,m)).length)throw error(400,'현장 명단 팀 편성 화면에서 팀을 확정해 주세요.');const participants=(await c.query('SELECT id FROM jw_person WHERE mode=$1',[m])).rows;if(participants.length<2)throw error(400,'두 명 이상 등록해야 추첨할 수 있습니다.');
 const target=Math.min(6,Math.max(4,Number(b.size)||5));let number=Math.max(1,Math.round(participants.length/target));if(participants.length>=2&&number===1&&(participants.length>6||m==='practice'))number=2;
 shuffle(participants);const order=shuffle(themes.map((_,i)=>i));for(let i=0;i<number;i++)await c.query('INSERT INTO jw_group(mode,number,theme) VALUES($1,$2,$3)',[m,i+1,order[i%order.length]]);
 for(let i=0;i<participants.length;i++)await c.query('UPDATE jw_person SET number=$2 WHERE id=$1',[participants[i].id,(i%number)+1]);await c.query("UPDATE jw_event SET phase='drawn',updated_at=now() WHERE mode=$1",[m]);});return res.json({ok:true});
 }
 if(a==='phase'){
 await tx(async c=>{const s=await state(c,m,true);const next=b.phase;if(!phaseNames.includes(next)||phaseNames.indexOf(next)!==phaseNames.indexOf(s.phase)+1||next==='drawn')throw error(409,'진행 순서를 확인해 주세요.');
 if(next==='reveal'){const pending=(await c.query("SELECT count(*)::int AS n FROM jw_group WHERE mode=$1 AND generation='running'",[m])).rows[0].n;if(pending)throw error(409,'사진 생성이 아직 진행 중입니다. 완료 후 공개해 주세요.')}
 if(next==='results'){await saveTie(c,m,startTie(await tieTeams(c,m)));}
 const min=Math.min(120,Math.max(5,Number(b.minutes)||20));await c.query("UPDATE jw_event SET phase=$2,deadline=CASE WHEN $2='play' THEN now()+($3::int*interval '1 minute') ELSE NULL END,updated_at=now() WHERE mode=$1",[m,next,min]);});return res.json({ok:true});
 }
 if(a==='announce'){const msg=typeof b.message==='string'?b.message.trim().slice(0,180):'';await pool.query('UPDATE jw_event SET announcement=$2,updated_at=now() WHERE mode=$1',[m,msg]);return res.json({ok:true});}
 if(a==='hide-public'){const n=groupNum(b.number);await pool.query('UPDATE jw_group SET shared=false,approved=false,download_allowed=false WHERE mode=$1 AND number=$2',[m,n]);return res.json({ok:true});}
 if(a==='prepare'){
 const number=groupNum(b.number);const choice=b.choice;await tx(async c=>{const s=await state(c,m,true);requirePhase(s,'drawn','play');const g=await group(c,m,number);if(g.generation==='running')throw error(409,'사진 생성 중입니다.');if(!g.photo)throw error(400,'원본 사진이 없습니다.');
 if(!g.shared)throw error(400,'전체 공개 동의가 없는 사진입니다.');
 if(choice==='approve'){if(!g.result)throw error(400,'결과 사진이 없습니다.');await c.query("UPDATE jw_group SET approved=true WHERE mode=$1 AND number=$2",[m,number]);}
 else if(choice==='hide')await c.query("UPDATE jw_group SET approved=false WHERE mode=$1 AND number=$2",[m,number]);
 else if(choice==='original')await c.query("UPDATE jw_group SET result=photo,result_kind='original',generation='ready',approved=false WHERE mode=$1 AND number=$2",[m,number]);
 else if(choice==='manual'){const data=jpeg(b.jpeg,1200000);if(!g.ai_consent)throw error(400,'AI 사진 처리 동의가 없습니다.');await c.query("UPDATE jw_group SET result=$3,result_kind='manual',generation='ready',approved=false WHERE mode=$1 AND number=$2",[m,number,data]);}
 else throw error(400,'사진 작업을 확인해 주세요.');});return res.json({ok:true});
 }
 if(a==='generate'){
 const n=groupNum(b.number);if(m!=='field'&&(m!=='practice'||b.confirmPaid!==true))throw error(400,'연습에서는 MC의 유료 AI 생성 확인이 필요합니다. 원본 또는 수동 사진으로 무료 연습할 수 있습니다.');if(!apiReady())throw error(503,'OpenAI API 키를 먼저 설정해 주세요.');
 const g=await tx(async c=>{const s=await state(c,m,true);requirePhase(s,'play');const g=await group(c,m,n);if(!g.photo||!g.ai_consent||!g.shared)throw error(400,'사진 및 AI 처리·공개 동의가 필요합니다.');if(g.generation==='running'||g.attempts>=(m==='field'?2:1)||g.approved)throw error(409,'이미 처리 중이거나 생성 한도에 도달했습니다.');await c.query("UPDATE jw_group SET generation='running',attempts=attempts+1,started_at=now(),approved=false WHERE mode=$1 AND number=$2",[m,n]);return g});
 try{const data=await generate(g);await pool.query("UPDATE jw_group SET result=$3,result_kind='ai',generation='ready' WHERE mode=$1 AND number=$2 AND generation='running'",[m,n,data]);return res.json({ok:true});}catch(e){console.error('image edit failed',e.name,e.message?.slice(0,50));await pool.query("UPDATE jw_group SET generation='failed' WHERE mode=$1 AND number=$2 AND generation='running'",[m,n]);throw error(502,'이미지 생성에 실패했습니다. API 키·잔액·모델 권한을 확인하거나 원본 사진을 사용하세요.');}
 }
 if(a==='recover'){const n=groupNum(b.number);await pool.query("UPDATE jw_group SET generation='failed' WHERE mode=$1 AND number=$2 AND generation='running' AND started_at<now()-interval '5 minutes'",[m,n]);return res.json({ok:true});}
 throw error(404,'지원하지 않는 요청입니다.');
 }catch(e){if(!e.status)console.error('event API',e.code||e.name);return res.status(e.status||500).json({error:e.status?e.message:'서버 연결을 확인해 주세요. 잠시 후 다시 시도해 주세요.'})}
};





