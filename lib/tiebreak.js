'use strict';
const questions=[
 ['오늘 갑자기 휴가가 생긴다면?','집에서 푹 쉬기','여행 떠나기'],
 ['점심 메뉴를 고른다면?','짜장면','짬뽕'],
 ['카페에서 한 가지 고르기','아메리카노','달콤한 라떼'],
 ['여행 스타일은?','철저히 계획','발길 닿는 대로'],
 ['매일 한 시간 혜택이 생긴다면?','늦게 출근','일찍 퇴근'],
 ['겨울의 즐거움은?','따뜻한 이불','눈 내리는 산책'],
 ['평생 무료라면?','커피','디저트'],
 ['쉬는 날 무엇이 더 좋아요?','아침형 하루','늦잠 자는 하루'],
 ['한 가지 선물을 고른다면?','좋은 책','맛있는 식사'],
 ['휴대폰 없이 하루 보내기','숲속','바닷가'],
 ['주말 아침 메뉴는?','빵과 커피','따뜻한 한식'],
 ['더 듣고 싶은 말은?','덕분에 잘했어요','정말 멋져요'],
 ['영화 취향은?','코미디','감동 영화'],
 ['여행 기념품은?','사진','현지 소품'],
 ['지금 더 하고 싶은 것은?','따뜻한 차 한 잔','달콤한 케이크'],
 ['초능력이 생긴다면?','순간이동','시간 멈추기'],
 ['휴식 공간 한 가지를 만든다면?','조용한 독서 공간','편안한 소파 공간'],
 ['하루를 시작하는 방법은?','음악 듣기','산책하기'],
 ['밖에서 놀기 좋은 계절은?','봄','가을'],
 ['사진을 찍는다면?','자연스러운 사진','재미있는 포즈']
];
function compare(a,b,useVotes=true,rounds=[]){
 let d=b.score-a.score||(useVotes?b.votes-a.votes:0);
 if(d)return d;
 for(const r of rounds){d=(r.scores[b.number]?.points||0)-(r.scores[a.number]?.points||0);if(d)return d}
 return 0;
}
function rank(teams,useVotes=true,rounds=[]){
 const sorted=teams.map(t=>({...t})).sort((a,b)=>compare(a,b,useVotes,rounds)||a.number-b.number);
 sorted.forEach((t,i)=>{t.rank=i&&compare(t,sorted[i-1],useVotes,rounds)===0?sorted[i-1].rank:i+1});
 return sorted;
}
function prizeTies(teams){return teams.filter(t=>t.rank<=2&&teams.filter(other=>other.rank===t.rank).length>1).map(t=>t.number)}
const MAX_ROUNDS=3;
function startTie(teams){const targets=prizeTies(rank(teams));return targets.length?{status:'waiting',targets,rounds:[],answers:{},deadline:null}:null}
function question(tie){return questions[tie.rounds.length%questions.length]}
function points(a,b,total){const same=Math.max(a,b);if(total<=0||same===0)return 0;if(same===total)return 100;return same/total>=.8?30:same/total>.5?10:0}
// Only people who have actually joined on a phone count; a lone respondent cannot "match" with anyone.
function roundScores(tie,players){
 return Object.fromEntries(tie.targets.map(n=>{
  const people=players.filter(p=>p.number===n);
  const a=people.filter(p=>tie.answers[p.id]==='A').length,b=people.filter(p=>tie.answers[p.id]==='B').length;
  return [n,{a,b,total:people.length,points:people.length<2?0:points(a,b,people.length)}];
 }));
}
// After MAX_ROUNDS the remaining tie is settled by a server-side draw, so 1st and 2nd are always decided.
function closeTie(tie,players,teams,shuffle=a=>a){
 let rounds=[...tie.rounds,{question:question(tie),scores:roundScores(tie,players)}];
 let targets=prizeTies(rank(teams,true,rounds));
 if(targets.length&&rounds.length>=MAX_ROUNDS){
  const order=shuffle([...targets]);
  rounds=[...rounds,{draw:true,scores:Object.fromEntries(order.map((n,i)=>[n,{points:order.length-i}]))}];
  targets=[];
 }
 return {status:targets.length?'between':'done',targets,rounds,answers:{},deadline:null};
}
function safeTie(tie,players,person,now=Date.now()){
 if(!tie)return null;
 const eligible=players.filter(p=>tie.targets.includes(p.number));
 const open=tie.status==='open',shown=open&&(!tie.opensAt||now>=Date.parse(tie.opensAt));
 return {status:tie.status,targets:tie.targets,round:tie.rounds.length+1,maxRounds:MAX_ROUNDS,question:shown?question(tie):null,opensAt:tie.opensAt||null,deadline:tie.deadline,answered:eligible.filter(p=>tie.answers[p.id]).length,total:eligible.length,eligible:!!person&&tie.targets.includes(person.number),myAnswered:!!person&&!!tie.answers[person.id],last:tie.rounds.at(-1)||null,rounds:tie.rounds};
}
module.exports={rank,prizeTies,startTie,question,points,closeTie,safeTie,MAX_ROUNDS};
