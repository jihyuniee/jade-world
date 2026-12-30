'use strict';
const {Pool}=require('pg');
const {createHash,timingSafeEqual}=require('node:crypto');
const G=require('../public/game.js');
const pool=new Pool({connectionString:process.env.JADE_DATABASE_URL,max:3,idleTimeoutMillis:12000,connectionTimeoutMillis:8000});
pool.on('error',()=>{});
const sha=s=>createHash('sha256').update(String(s)).digest('hex');
const equal=(a,b)=>typeof b==='string'&&b.length>0&&timingSafeEqual(Buffer.from(sha(a||'')),Buffer.from(sha(b)));
const err=(status,message)=>Object.assign(Error(message),{status});
const uid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);
const validToken=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const slotOK=s=>typeof s==='string'&&(G.quests.some(q=>q.id===s&&['booth','photo','final','coop'].includes(q.type))||s==='booth'||G.zones.some(z=>s==='zone:'+z.name));
const modeOf=s=>s==='demo'?'demo':'field';
const photoLimit=1200000;
function cleanName(s){return typeof s==='string'?s.trim().replace(/[\u0000-\u001f\u007f]/g,'').slice(0,24):''}
function scoreOf(done){return G.quests.reduce((n,q)=>n+(done.includes(q.id)?q.xp:0),0)}
function levelOf(done){return G.level({done:Object.fromEntries(done.map(id=>[id,true]))})}
async function owned(client,id,token,lock=false){
 if(!uid(id)||!validToken(token))throw err(401,'조 인증 정보가 없습니다.');
 const r=await client.query('SELECT id, token_hash, name, mode, code, done, score, distance, archived, verified FROM jade_teams WHERE id=$1'+(lock?' FOR UPDATE':''),[id]), t=r.rows[0];
 if(!t||!equal(sha(token),t.token_hash))throw err(401,'조 인증이 일치하지 않습니다.');
 if(t.archived)throw err(409,'운영자가 이 조를 보관 처리했습니다.');
 return t;
}
function photoData(s){if(typeof s!=='string'||s.length>photoLimit||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(s))throw err(400,'JPG 사진 크기 또는 형식이 올바르지 않습니다.');const b=Buffer.from(s.slice(23),'base64');if(b.length<4||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)throw err(400,'올바른 JPG 사진을 선택해 주세요.');return s}
async function handle(req,res){
 res.setHeader('Cache-Control','no-store, max-age=0');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Robots-Tag','noindex,nofollow');
 if(req.method!=='POST')return res.status(405).json({error:'POST 요청만 허용됩니다.'});
 if(!process.env.JADE_DATABASE_URL||!process.env.JADE_EVENT_CODE||!process.env.JADE_ADMIN_KEY)return res.status(503).json({error:'운영 설정을 준비하고 있습니다.'});
 let b=req.body;
 try{if(typeof b==='string')b=JSON.parse(b);if(!b||typeof b!=='object'||Array.isArray(b))throw err(400,'잘못된 요청입니다.');
 const admin=equal(req.headers['x-jade-admin'],process.env.JADE_ADMIN_KEY);
 const event=equal(String(req.headers['x-jade-event']||'').trim().toUpperCase(),process.env.JADE_EVENT_CODE);
 if(!admin&&!event)throw err(401,'행사 코드 또는 관리자 비밀번호를 확인해 주세요.');
 const a=b.action;
 if(a==='status'){const s=(await pool.query('SELECT registration_open FROM jade_settings WHERE id=1')).rows[0];return res.json({ok:true,admin,registrationOpen:s.registration_open})}
 if(a==='register'){
  if(!event)throw err(403,'행사 코드로 참가해 주세요.');
  const name=cleanName(b.name),m=modeOf(b.mode);
  if(!name||!uid(b.id)||!validToken(b.token)||!G.validCode(b.code)||!['leaf','fox','owl'].includes(b.guardian))throw err(400,'조 등록 정보를 확인해 주세요.');
  const existing=(await pool.query('SELECT token_hash,archived FROM jade_teams WHERE id=$1',[b.id])).rows[0];
  if(existing){if(!equal(sha(b.token),existing.token_hash)||existing.archived)throw err(409,'이미 사용 중인 조입니다.');return res.json({ok:true})}
  const settings=(await pool.query('SELECT registration_open FROM jade_settings WHERE id=1')).rows[0];if(!settings.registration_open&&m==='field')throw err(409,'현장 참가 등록이 마감되었습니다.');
  // Bound total active entries while keeping rehearsal independent.
  const count=Number((await pool.query('SELECT count(*) FROM jade_teams WHERE mode=$1 AND NOT archived',[m])).rows[0].count);
  if(count>=150)throw err(409,'조 등록 한도에 도달했습니다. 운영자에게 문의하세요.');
  try{await pool.query('INSERT INTO jade_teams(id,token_hash,name,mode,guardian,code) VALUES($1,$2,$3,$4,$5,$6)',[b.id,sha(b.token),name,m,b.guardian,b.code])}
  catch(e){if(e.code==='23505')throw err(409,'조 코드가 겹쳤습니다. 다시 등록해 주세요.');throw e}
  return res.json({ok:true});
 }
 if(a==='sync'){
  if(!event)throw err(403,'행사 코드가 필요합니다.');
  if(!Array.isArray(b.done)||b.done.length>9||b.done.some(x=>typeof x!=='string'||!G.quests.some(q=>q.id===x)))throw err(400,'미션 정보를 확인해 주세요.');
  const c=await pool.connect();try{await c.query('BEGIN');const t=await owned(c,b.id,b.token,true);const done=[...t.done];
   const wanted=new Set(b.done);for(const q of G.quests){if(!wanted.has(q.id)||done.includes(q.id))continue;
    if(levelOf(done)<q.level)throw err(409,'이전 레벨부터 미션을 완료해 주세요.');
    if(q.id==='coop'&&t.mode==='field'){
     const other=(await c.query('SELECT id FROM jade_teams WHERE mode=$1 AND code=$2 AND NOT archived AND id<>$3',[t.mode,String(b.coopCode||'').toUpperCase(),t.id])).rows[0];if(!other)throw err(400,'다른 현장 조의 코드를 확인해 주세요.');
    }
    done.push(q.id);
   }
   const score=scoreOf(done),distance=Math.max(t.distance,Math.min(100000,Math.max(0,Math.floor(Number(b.distance)||0))));
   const verified=[...new Set([...(t.verified||[]),...(Array.isArray(b.verified)?b.verified.filter(x=>G.zones.some(z=>z.name===x)):[])])];
   await c.query('UPDATE jade_teams SET done=$2,score=$3,distance=$4,verified=$5,scored_at=CASE WHEN done<>$2 THEN now() ELSE scored_at END,updated_at=now() WHERE id=$1',[t.id,JSON.stringify(done),score,distance,verified]);
   await c.query('COMMIT');return res.json({ok:true,score,done,level:levelOf(done)});
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 if(a==='verify-code'){
  const t=await owned(pool,b.id,b.token);
  if(t.mode==='demo')return res.json({ok:G.validCode(b.code)&&b.code!==t.code});
  const r=await pool.query('SELECT id FROM jade_teams WHERE mode=$1 AND code=$2 AND NOT archived AND id<>$3',[t.mode,String(b.code||'').toUpperCase(),t.id]);return res.json({ok:!!r.rows.length})
 }
 if(a==='upload'){
  if(!event)throw err(403,'행사 코드가 필요합니다.');
  const t=await owned(pool,b.id,b.token);if(!slotOK(b.slot)||typeof b.revision!=='string'||!b.revision||b.revision.length>80)throw err(400,'사진 정보가 올바르지 않습니다.');
  if(b.sample===true&&t.mode!=='demo')throw err(400,'현장 조에는 연습용 사진을 등록할 수 없습니다.');
  if(b.consent!==true&&b.sample!==true)throw err(400,'사진 저장 동의가 필요합니다.');
  const jpeg=photoData(b.jpeg);
  await pool.query('INSERT INTO jade_photos(team_id,slot,jpeg,shared,sample,revision) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(team_id,slot) DO UPDATE SET jpeg=EXCLUDED.jpeg,shared=EXCLUDED.shared,sample=EXCLUDED.sample,revision=EXCLUDED.revision,created_at=now() WHERE jade_photos.revision<>EXCLUDED.revision',[t.id,b.slot,jpeg,b.shared===true,b.sample===true,b.revision]);
  return res.json({ok:true});
 }
 if(a==='unshare'){const t=await owned(pool,b.id,b.token);if(!slotOK(b.slot))throw err(400,'사진을 확인해 주세요.');await pool.query('UPDATE jade_photos SET shared=false WHERE team_id=$1 AND slot=$2',[t.id,b.slot]);return res.json({ok:true})}
 if(a==='board'){
  const m=modeOf(b.mode);const includeArchived=admin&&b.archived===true;
  const rows=(await pool.query(`SELECT t.id,t.name,t.mode,t.guardian,t.done,t.score,t.distance,t.archived,t.created_at,t.scored_at,t.updated_at,(SELECT count(*)::int FROM jade_photos p WHERE p.team_id=t.id AND ($3 OR p.shared)) AS photo_count FROM jade_teams t WHERE t.mode=$1 AND ($2 OR NOT t.archived) ORDER BY t.archived ASC,t.score DESC,jsonb_array_length(t.done) DESC,t.scored_at ASC,t.id LIMIT 200`,[m,includeArchived,admin])).rows;
  let rank=0;const teams=rows.map(t=>({id:t.id,name:t.name,mode:t.mode,guardian:t.guardian,score:t.score,level:levelOf(t.done),completed:t.done.length,rank:t.archived?null:++rank,photoCount:t.photo_count,updatedAt:t.updated_at,scoredAt:t.scored_at,...(admin?{done:t.done,distance:t.distance,archived:t.archived,createdAt:t.created_at}:{})}));
  const settings=(await pool.query('SELECT registration_open FROM jade_settings WHERE id=1')).rows[0];
  return res.json({ok:true,teams,registrationOpen:settings.registration_open,serverTime:new Date().toISOString()});
 }
 if(a==='gallery'){
  const m=modeOf(b.mode);const filter=uid(b.teamId)?b.teamId:null;const page=Math.min(100,Math.max(0,Math.floor(Number(b.page)||0)));
  const photos=(await pool.query(`SELECT p.team_id,p.slot,p.shared,p.sample,p.revision,p.created_at,t.name,t.mode,t.archived FROM jade_photos p JOIN jade_teams t ON t.id=p.team_id WHERE t.mode=$1 AND ($2::uuid IS NULL OR t.id=$2) AND ($3 OR (p.shared AND NOT t.archived)) ORDER BY p.created_at DESC,p.team_id,p.slot LIMIT 49 OFFSET $4`,[m,filter,admin,page*48])).rows;
  return res.json({ok:true,photos:photos.slice(0,48).map(p=>({teamId:p.team_id,slot:p.slot,shared:p.shared,sample:p.sample,revision:p.revision,createdAt:p.created_at,name:p.name,mode:p.mode,archived:p.archived})),more:photos.length>48})
 }
 if(a==='photo'){
  if(!uid(b.teamId)||!slotOK(b.slot))throw err(404,'사진이 없습니다.');
  const p=(await pool.query('SELECT p.jpeg FROM jade_photos p JOIN jade_teams t ON t.id=p.team_id WHERE p.team_id=$1 AND p.slot=$2 AND ($3 OR (p.shared AND NOT t.archived))',[b.teamId,b.slot,admin])).rows[0];if(!p)throw err(404,'사진을 볼 수 없습니다.');return res.json({ok:true,jpeg:p.jpeg});
 }
 if(!admin)throw err(403,'관리자 권한이 필요합니다.');
 if(a==='archive'){if(!uid(b.teamId))throw err(400,'조를 확인해 주세요.');await pool.query('UPDATE jade_teams SET archived=$2,updated_at=now() WHERE id=$1',[b.teamId,b.archived===true]);return res.json({ok:true});}
 if(a==='registration'){await pool.query('UPDATE jade_settings SET registration_open=$1 WHERE id=1',[b.open===true]);return res.json({ok:true})}
 if(a==='hide-photo'){if(!uid(b.teamId)||!slotOK(b.slot))throw err(400,'사진을 확인해 주세요.');await pool.query('UPDATE jade_photos SET shared=false WHERE team_id=$1 AND slot=$2',[b.teamId,b.slot]);return res.json({ok:true})}
 throw err(404,'지원하지 않는 요청입니다.');
 }catch(e){if(!e.status)console.error('jade API error',e.code||e.name);return res.status(e.status||500).json({error:e.status?e.message:'서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'})}
}
module.exports=handle;
