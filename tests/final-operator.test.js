'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const H=require('./helper'),{call,who,join,cred,JPEG}=H;
const status=async(p,o)=>(await call('status',p?who(p):{},o)).data;
const expire=sql=>H.query(`UPDATE jw_event SET deadline=now()-interval '${sql}' WHERE mode='field'`);


test('tie final: absent people do not count, secret answers, always ends with a distinct 1st and 2nd',async()=>{
 const {teams}=await H.event();await call('start',who(teams[1][0]));await H.finishAll(teams,{skipPhoto:[1,2,3,4,5,6]});await call('finish-missions',who(teams[1][0]));
 await call('person-release',{name:teams[1].at(-1).name},{admin:true});teams[1].pop();
 const clock=Date.now;let shift=0;Date.now=()=>clock()+shift;
 try{
  let s=await status(teams[1][0]);assert.equal(s.canTieStart,true);assert.equal((await call('tie-start',who(teams[1][1]))).status,403);
  assert.equal((await call('tie-start',who(teams[1][0]))).status,200);
  assert.equal((await call('tie-answer',{...who(teams[1][0]),round:1,choice:'A'})).status,409,'countdown first');assert.equal((await status(teams[1][0])).tiebreak.question,null);
  shift+=6000;
  for(const [n,t] of Object.entries(teams))for(const [i,p] of t.entries())assert.equal((await call('tie-answer',{...who(p),round:1,choice:n==='1'||i%2?'A':'B'})).status,200);
  s=await status(teams[2][0]);assert.equal(s.tiebreak.last.scores[1].points,100);assert.equal(s.teams[0].number,1);assert.equal(JSON.stringify(s).includes('"answers"'),false);
  for(let r=2;r<=3&&s.tiebreak.status!=='done';r++){   // nobody answers any more
   await call('tie-start',{},{admin:true});shift+=31000;s=await status(teams[2][0]);
  }
  assert.equal(s.tiebreak.status,'done');assert.equal(s.tiebreak.rounds.at(-1).draw,true);
  assert.deepEqual(s.teams.slice(0,3).map(t=>t.rank),[1,2,3]);assert.equal(s.teams[0].number,1,'a decided winner keeps first place');
 }finally{Date.now=clock}
});
test('operator: permissions, late arrival, regroup, redo, step back, audit, reset keeps the roster',async()=>{
 const {people,teams}=await H.event(),a=teams[1][0],op={admin:true};
 for(const x of ['plan-auto','plan-save','roster-add','person-release','finish','back','announce','photo-hide','mission-reset','comment-delete','invite-new','reset','audit'])assert.equal((await call(x,{...who(a),number:1,confirm:'초기화'})).status,403,x);
 assert.equal((await call('roster-add',{name:'늦은분'},op)).status,200);const late=await join('늦은분');assert.ok((await status(late)).me.number);
 let plan=(await status(null,op)).roster.map(({name,number,captain,included})=>({name,number,captain,included}));
 const mover=plan.find(x=>!x.captain&&x.number===1);mover.number=6;assert.equal((await call('plan-save',{plan},op)).status,200);
 assert.equal((await status(people.find(p=>p.name===mover.name))).me.number,6);
 await call('start',who(a));await H.finishAll(teams);await call('finish-missions',who(a));assert.equal((await status(a)).phase,'vote');
 assert.equal((await call('back',{},op)).status,409);await call('mission-reset',{number:1,mission:'photo'},op);assert.equal((await call('back',{},op)).status,200);
 let s=await status(a);assert.equal(s.phase,'play');assert.equal(s.teams.find(t=>t.number===1).hasPhoto,false);
 const au=(await call('audit',{},op)).data.audit.find(x=>x.mode==='field');assert.equal(au.roster,29);assert.equal(au.people,29);assert.equal(au.photos,5);
 assert.equal((await call('reset',{},op)).status,400);assert.equal((await call('reset',{confirm:'초기화'},op)).status,200);
 const clean=(await call('audit',{},op)).data.audit.find(x=>x.mode==='field');assert.deepEqual([clean.roster,clean.people,clean.photos,clean.missions,clean.votes,clean.phase],[29,0,0,0,0,'lobby']);
 assert.equal((await status(a)).me,null);await join(a.name);
});
test('access: invite link, event code, wrong codes and password guessing',async()=>{
 const {people}=await H.event(8);const inv=(await call('invite-new',{},{admin:true})).data.invite;
 assert.equal((await call('status',{},{headers:{'x-jade-event':inv}})).status,200);
 assert.equal((await call('status',{},{headers:{'x-jade-event':'F'.repeat(48)}})).status,401);assert.equal((await call('status',{},{headers:{}})).status,401);
 const s=await status(null);assert.equal(s.names.length,8);assert.equal(s.teams[0].members,undefined);assert.equal((await status(people[0])).names,undefined);
 for(let i=0;i<10;i++)await call('status',{},{headers:{'x-jade-admin':'x','x-forwarded-for':'1.1.1.1'}});
 assert.equal((await call('status',{},{headers:{'x-jade-admin':'test-admin','x-forwarded-for':'1.1.1.1'}})).status,429);
 assert.equal((await call('status',{},{headers:{'x-jade-admin':'test-admin','x-forwarded-for':'2.2.2.2'}})).status,200);
 assert.equal((await call('constructor')).status,404);
});
test('practice is separate from the field data and can be repeated',async()=>{
 await H.event(8);const o={mode:'practice'};
 for(let round=0;round<2;round++){
  const a=await join('연습1','practice'),b=await join('연습2','practice');
  assert.equal((await call('draw',who(a),o)).status,200);assert.equal((await call('start',who(b),o)).status,200);
  assert.equal((await call('mission',{...who(a),mission:'walk'},o)).status,200);
  assert.equal((await call('reset',{...who(a),confirm:'초기화'},o)).status,200);
 }
 const f=(await call('audit',{},{admin:true})).data.audit.find(x=>x.mode==='field');assert.equal(f.people,8);
});
