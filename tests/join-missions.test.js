'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const H=require('./helper'),{call,who,join,cred,JPEG}=H;
const status=async(p,o)=>(await call('status',p?who(p):{},o)).data;
const expire=sql=>H.query(`UPDATE jw_event SET deadline=now()-interval '${sql}' WHERE mode='field'`);

test('28 people joining at the same time land in six balanced teams, each with one lead',async()=>{
 const {teams}=await H.event();
 assert.deepEqual(Object.values(teams).map(t=>t.length).sort(),[4,4,5,5,5,5]);
 for(const t of Object.values(teams)){assert.equal(t.filter(p=>p.lead).length,1);const s=await status(t[0]);assert.equal(s.teams.find(x=>x.number===s.me.number).members.length,t.length)}
 assert.equal((await status(teams[1][0])).phase,'play');
 assert.equal(new Set((await status(teams[1][0])).teams.map(t=>t.theme[0])).size,6);
});
test('a saved plan is used as is',async()=>{
 await H.setup();
 for(let i=1;i<=8;i++)await H.asOwner("INSERT INTO jw_expected_roster(mode,name,sort_order,team_number,is_captain) VALUES('field',$1,$2,$3,$4)",['t'+i,i,i<=4?1:2,i===4||i===5]);
 const p=await join('t4'),s=await status(p);assert.equal(s.me.number,1);assert.equal(s.me.lead,true);
 assert.deepEqual(s.teams[0].members.map(x=>x.name),['t1','t2','t3','t4']);
});
test('join: retry with the same credential succeeds, name theft is refused, a teammate can release a seat',async()=>{
 const {teams}=await H.event(8),[a,b]=teams[1],other=teams[2][0];
 assert.equal((await call('join',{...who(a),name:a.name})).status,200);
 assert.equal((await call('join',{...cred(),name:a.name})).status,409);
 assert.equal((await call('join',{...cred(),name:'외부인'})).status,400);
 assert.equal((await call('release',{...who(other),name:a.name})).status,403);
 assert.equal((await call('release',{...who(b),name:a.name})).status,200);
 assert.equal((await status(a)).me,null);
 assert.equal((await status(b)).me.lead,true,'a deputy takes over while the captain is away');
 const c=cred();const again=await call('join',{...c,name:a.name});assert.equal(again.data.id,a.id,'same record, so votes and comments survive');
 assert.equal((await call('join',{...c,name:a.name})).data.id,a.id,'retry after a lost response');
 assert.equal((await status({id:a.id,token:c.token})).me.lead,true);assert.equal((await status(b)).me.lead,false);
});
test('assigned teams can immediately explore without a timer or waiting for another team',async()=>{
 const {teams}=await H.event(),lead=teams[3][0],member=teams[3][1];
 for(const p of teams[2])await call('person-release',{name:p.name},{admin:true});
 const s=await status(lead);assert.equal(s.phase,'play');assert.equal(s.deadline,null);
 assert.equal((await call('mission',{...who(lead),mission:'walk'})).status,200);
 assert.equal((await call('finish-missions',who(member))).status,403);
 assert.equal((await call('finish-missions',who(lead))).status,409);
 assert.equal((await call('extend',who(lead))).status,409);
});
test('missions: simultaneous duplicates score once and sync to the whole team',async()=>{
 const {teams}=await H.event();await call('start',who(teams[1][0]));
 const r=await Promise.all(teams[1].map(p=>call('mission',{...who(p),mission:'fourcut',jpeg:JPEG,consent:true})));
 assert.deepEqual(r.map(x=>x.status).sort(),[200,...Array(r.length-1).fill(409)]);
 assert.equal((await call('mission',{...who(teams[1][0]),mission:'photo',jpeg:'bad',consent:true})).status,400);
 assert.equal((await call('mission',{...who(teams[1][0]),mission:'photo',jpeg:JPEG})).status,400);
 const all=await Promise.all(Object.values(teams).map(t=>call('mission',{...who(t[0]),mission:'walk'})));assert.ok(all.every(x=>x.status===200));
 for(const p of teams[1]){const t=(await status(p)).teams.find(x=>x.number===1);assert.equal(t.score,200);assert.deepEqual(t.done,['fourcut','walk'])}
});
test('fourcut privacy, likes, comments and deletion',async()=>{
 const {teams}=await H.event(),a=teams[1][0],b=teams[2][0];await call('start',who(a));
 await call('mission',{...who(a),mission:'fourcut',jpeg:JPEG,consent:true});
 assert.equal((await call('fourcut-image',{...who(a),number:1})).status,200);
 assert.equal((await call('fourcut-image',{...who(b),number:1})).status,404);
 assert.equal((await call('fourcut-image',{number:1})).status,404);
 assert.equal((await status(b)).teams.find(t=>t.number===1).publicFourcut,undefined);
 assert.equal((await call('fourcut-like',{...who(b),number:1,liked:true})).status,403);
 await call('photo-share',{...who(a),kind:'fourcut',shared:true});
 assert.equal((await call('fourcut-image',{...who(b),number:1})).status,200);
 for(let i=0;i<2;i++)assert.equal((await call('fourcut-like',{...who(b),number:1,liked:true})).status,200);
 assert.equal((await call('fourcut-comment',{...who(b),number:1,body:' '})).status,400);
 assert.equal((await call('fourcut-comment',{...who(b),number:1,body:'<b>멋져요</b>'})).status,200);
 const t=(await status(b)).teams.find(x=>x.number===1);assert.equal(t.likes,1);assert.equal(t.liked,true);assert.equal(t.comments[0].mine,true);assert.equal(t.score,100);
 assert.equal((await call('fourcut-comment-delete',{...who(a),commentId:t.comments[0].id})).status,403);
 assert.equal((await call('fourcut-comment-delete',{...who(b),commentId:t.comments[0].id})).status,200);
 await call('photo-share',{...who(a),kind:'fourcut',shared:false});assert.equal((await call('fourcut-image',{...who(b),number:1})).status,404);
});

test('fourcut can be replaced before voting, without duplicate points; old social reactions are cleared',async()=>{
 const {teams}=await H.event(),a=teams[1][0],b=teams[2][0];
 await call('mission',{...who(a),mission:'fourcut',jpeg:JPEG,consent:true,shared:true});
 await call('fourcut-like',{...who(b),number:1,liked:true});await call('fourcut-comment',{...who(b),number:1,body:'old'});
 const revision=(await status(a)).teams.find(t=>t.number===1).revision;
 assert.equal((await call('mission',{...who(a),mission:'fourcut',jpeg:JPEG,consent:true,shared:true,replace:true,revision:'stale'})).status,409);
 const newJpeg='data:image/jpeg;base64,/9gA/9k=';
 assert.equal((await call('mission',{...who(a),mission:'fourcut',jpeg:newJpeg,consent:true,shared:true,replace:true,revision})).status,200);
 const t=(await status(b)).teams.find(t=>t.number===1);assert.equal(t.score,100);assert.equal(t.likes,0);assert.equal(t.comments.length,0);
 assert.equal((await call('fourcut-image',{...who(b),number:1})).data.jpeg,newJpeg);
});
test('a photo can be replaced prior to voting, without duplicate points',async()=>{
 const {teams}=await H.event(),a=teams[1][0];
 await call('mission',{...who(a),mission:'photo',jpeg:JPEG,consent:true,shared:true});
 const revision=(await status(a)).teams.find(x=>x.number===1).revision,newJpeg='data:image/jpeg;base64,/9gA/9k=';
 assert.equal((await call('mission',{...who(a),mission:'photo',jpeg:newJpeg,consent:true,shared:true,replace:true,revision})).status,200);
 assert.equal((await status(a)).teams.find(x=>x.number===1).score,100);
 assert.equal((await call('image',{...who(a),number:1,original:true})).data.jpeg,newJpeg);
});

test('sticky notes: own notes only, limits, apart from comments, survive a new four-cut, cleared by reset',async()=>{
 const {teams}=await H.event(),[a,b]=[teams[1][0],teams[2][0]],add=(p,topic,text)=>call('note-add',{...who(p),topic,text});
 await call('mission',{...who(a),mission:'fourcut',jpeg:JPEG,consent:true,shared:true});
 await call('fourcut-comment',{...who(b),number:1,body:'\u0001common\u0001위장 댓글'});
 const twice=await Promise.all([add(a,'common',' 다들 고양이파 '),add(a,'common','다들 고양이파')]);assert.deepEqual(twice.map(r=>r.status),[200,200]);
 assert.equal((await add(b,'year','한라산\u0001가기')).status,200);
 let s=await status(a);
 assert.deepEqual(s.board.map(x=>[x.topic,x.text,x.number,x.name,x.mine]),[['common','다들 고양이파',1,a.name,true],['year','한라산 가기',2,b.name,false]]);
 const comments=s.teams.find(t=>t.number===1).comments;assert.equal(comments.length,1);assert.ok(!comments[0].body.includes('\u0001'));
 assert.equal((await add(a,'other','x')).status,400);assert.equal((await add(a,'common','가'.repeat(61))).status,400);assert.equal((await add(a,'common','  ')).status,400);
 assert.equal((await call('note-add',{id:a.id,token:'0'.repeat(64),topic:'common',text:'x'})).status,403);
 assert.equal((await call('fourcut-comment-delete',{...who(b),commentId:s.board[0].id})).status,403);
 const g=s.teams.find(t=>t.number===1);
 assert.equal((await call('mission',{...who(a),mission:'fourcut',jpeg:JPEG,consent:true,shared:true,replace:true,revision:g.revision})).status,200);
 s=await status(a);assert.equal(s.board.length,2,'notes stay when the four-cut is replaced');assert.equal(s.teams.find(t=>t.number===1).comments.length,0);
 await call('mission-reset',{number:1,mission:'fourcut'},{admin:true});assert.equal((await status(a)).board.length,2);
 for(let i=0;i<9;i++)assert.equal((await add(a,'word','메모'+i)).status,200);
 assert.equal((await add(a,'word','열한 번째')).status,409);
 assert.equal((await call('fourcut-comment-delete',{...who(a),commentId:s.board[0].id})).status,200);
 const field=(await call('audit',{},{admin:true})).data.audit.find(x=>x.mode==='field');assert.equal(field.notes,10);assert.equal(field.comments,0);
 assert.equal((await status(a)).teams.find(t=>t.number===1).score,0,'notes never score');
 await call('reset',{confirm:'초기화'},{admin:true});assert.equal((await status(null,{admin:true})).board.length,0);
});
