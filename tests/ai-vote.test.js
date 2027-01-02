'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const H=require('./helper'),{call,who,join,cred,JPEG}=H;
const status=async(p,o)=>(await call('status',p?who(p):{},o)).data;
const expire=sql=>H.query(`UPDATE jw_event SET deadline=now()-interval '${sql}' WHERE mode='field'`);


test('AI: success, provider failure and a stuck request all leave a usable photo',async()=>{
 const {teams}=await H.event(),[a,b,c,d]=[1,2,3,4].map(n=>teams[n][0]);await call('start',who(a));
 const body={mission:'photo',jpeg:JPEG,consent:true,shared:true,aiConsent:true},realFetch=global.fetch,log=console.error;console.error=()=>{};
 try{
  assert.equal((await call('mission',{...who(d),...body})).data.ai,false,'no API key: original at once');
  assert.equal((await status(d)).teams.find(t=>t.number===4).kind,'original');
  process.env.JADE_IMAGE_API_KEY='k';
  assert.equal((await call('mission',{...who(a),...body})).data.ai,true);
  global.fetch=async(url,options)=>{const prompt=options.body.get('prompt');assert.match(prompt,/Never horizontally mirror or flip/);assert.match(prompt,/left-to-right order/);return {ok:true,json:async()=>({data:[{b64_json:'/9j/2Q=='}]})}};
  assert.equal((await call('generate',who(a))).status,200);assert.equal((await status(a)).teams.find(t=>t.number===1).kind,'ai');
  assert.equal((await status(b)).teams.find(t=>t.number===1).publicPhoto,false,'hidden until the vote');
  assert.equal((await call('image',{...who(b),number:1})).status,404);
  await call('mission',{...who(b),...body});global.fetch=async()=>({ok:false,status:500});
  assert.equal((await call('generate',who(b))).data.fallback,true);
  let t=(await status(b)).teams.find(x=>x.number===2);assert.equal(t.kind,'original');assert.equal(t.hasResult,true);
  await call('generate',who(b));assert.equal((await call('generate',who(b))).status,409,'two attempts at most');
  await call('mission',{...who(c),...body});await H.query("UPDATE jw_group SET generation='running',started_at=now()-interval '6 minutes' WHERE mode='field' AND number=3");
  t=(await status(c)).teams.find(x=>x.number===3);assert.equal(t.generation,'failed');assert.equal(t.kind,'original');
  assert.equal((await call('generate',{...who(teams[5][0])})).status,400,'no photo, no paid request');
 }finally{delete process.env.JADE_IMAGE_API_KEY;global.fetch=realFetch;console.error=log}
});
test('finishing every mission opens the vote; the vote closes when all have voted; clear winner',async()=>{
 const {people,teams}=await H.event();await call('start',who(teams[1][0]));await H.finishAll(teams,{skipPhoto:[6]});assert.equal((await status(teams[1][0])).phase,'play');assert.equal((await call('finish-missions',who(teams[1][0]))).status,200);
 let s=await status(teams[2][0]);assert.equal(s.phase,'vote');assert.equal(s.teams.filter(t=>t.publicPhoto).length,5);assert.ok(s.teams.every(t=>t.votes===null),'votes stay secret');
 assert.equal((await call('vote',{...who(teams[1][0]),number:1})).status,400);assert.equal((await call('vote',{...who(teams[1][0]),number:6})).status,400);
 assert.equal((await call('close-vote',who(teams[1][0]))).status,409);
 for(const p of people){const own=Object.keys(teams).find(n=>teams[n].includes(p));const r=await call('vote',{...who(p),number:own==='1'?2:1});assert.equal(r.status,200)}
 assert.equal((await call('vote',{...who(people[0]),number:teams[3].includes(people[0])?4:3})).status,409,'one vote each');
 s=await status(people[0]);assert.equal(s.phase,'results');assert.equal(s.tiebreak,null);
 assert.deepEqual(s.teams.slice(0,2).map(t=>[t.number,t.rank]),[[1,1],[2,2]]);assert.equal(s.teams.reduce((n,t)=>n+t.votes,0),28);
});
test('old deadlines never close missions or voting; team leads open voting after completion',async()=>{
 const {teams}=await H.event(),a=teams[1][0];await expire('2 hours');assert.equal((await status(a)).phase,'play');
 assert.equal((await call('finish-missions',who(a))).status,409);
 await H.finishAll(teams);assert.equal((await status(a)).canFinish,true);
 assert.equal((await call('finish-missions',who(a))).status,200);await expire('2 hours');assert.equal((await status(a)).phase,'vote');
});
test('no public photo at all goes straight to results',async()=>{
 const {teams}=await H.event();await call('start',who(teams[1][0]));await H.finishAll(teams,{skipPhoto:[1,2,3,4,5,6]});await call('finish-missions',who(teams[1][0]));
 const s=await status(teams[1][0]);assert.equal(s.phase,'results');assert.equal(s.tiebreak.targets.length,6);
});

test('the vote does not open between the last submission and the start of AI generation',async()=>{
 const {teams}=await H.event(),lead=teams[1][0];await call('start',who(lead));
 const rest={...teams};delete rest[1];await H.finishAll(rest);
 for(const mission of ['walk','talk','fourcut'])await call('mission',{...who(lead),mission,jpeg:JPEG,consent:true,shared:true});
 const realFetch=global.fetch;process.env.JADE_IMAGE_API_KEY='k';
 try{
  const r=await call('mission',{...who(lead),mission:'photo',jpeg:JPEG,consent:true,shared:true,aiConsent:true});assert.equal(r.data.ai,true);
  assert.equal((await status(teams[2][0])).phase,'play');
  global.fetch=async()=>({ok:true,json:async()=>({data:[{b64_json:'/9j/2Q=='}]})});
  assert.equal((await call('generate',who(lead))).status,200);
  assert.equal((await call('finish-missions',who(lead))).status,200);const s=await status(teams[2][0]);assert.equal(s.phase,'vote');assert.equal(s.teams.find(t=>t.number===1).kind,'ai');
 }finally{delete process.env.JADE_IMAGE_API_KEY;global.fetch=realFetch}
});
