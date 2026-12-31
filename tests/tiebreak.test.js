const {test}=require('node:test'),assert=require('node:assert/strict');
const {rank,prizeTies,startTie,closeTie,safeTie,points}=require('../lib/tiebreak');
const team=(number,score=300,votes=5)=>({number,score,votes});
test('only ties involving first or second trigger finale',()=>{
 assert.deepEqual(startTie([team(1,300,9),team(2,300,8),team(3,300,7),team(4,300,7)]),null);
 assert.deepEqual(startTie([team(1,300,9),team(2),team(3)]).targets,[2,3]);
 assert.deepEqual(startTie([team(1),team(2),team(3,200,20)]).targets,[1,2]);
});
test('points normalized to registered team size; no reply is not matching',()=>{
 assert.equal(points(5,0,5),100);assert.equal(points(4,1,5),30);assert.equal(points(3,2,5),10);
 assert.equal(points(2,0,3),10);assert.equal(points(1,1,2),0);assert.equal(points(0,0,4),0);
 assert.equal(points(2,0,2),100);
});
test('answers confidential; one round decides if teams differ',()=>{
 const teams=[team(1),team(2),team(3,200,10)];const p=[{id:'a',number:1},{id:'b',number:1},{id:'c',number:2},{id:'d',number:2}];
 const t={...startTie(teams),status:'open',answers:{a:'A',b:'A',c:'A',d:'B'}};
 const view=safeTie(t,p,p[0]);assert.equal(view.myAnswered,true);assert.equal(view.answers,undefined);assert.equal(view.last,null);
 const done=closeTie(t,p,teams);assert.equal(done.status,'done');assert.equal(done.rounds[0].scores[1].points,100);
 assert.deepEqual(rank(teams,true,done.rounds).map(t=>t.rank),[1,2,3]);
});
test('extra round only concerns still tied prize teams and cannot overtake decided winner',()=>{
 const teams=[team(1),team(2),team(3)];
 const p=[{id:'a',number:1},{id:'b',number:1},{id:'c',number:2},{id:'d',number:2},{id:'e',number:3},{id:'f',number:3}];
 const t=closeTie({...startTie(teams),answers:{a:'A',b:'A',c:'A',d:'B',e:'B',f:'A'}},p,teams);
 assert.deepEqual(t.targets,[2,3]);const final=closeTie({...t,answers:{c:'B',d:'B',e:'A',f:'B'}},p,teams);
 assert.equal(final.status,'done');assert.deepEqual(rank(teams,true,final.rounds).map(t=>[t.number,t.rank]),[[1,1],[2,2],[3,3]]);
});
