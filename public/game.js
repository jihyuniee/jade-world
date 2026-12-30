(function(root){
'use strict';
const quests=[
 {id:'start',level:1,xp:50,title:'조 등록',icon:'🧭',area:'출발 지점',type:'start',desc:'조 이름을 정하고 정원 탐험대에 합류하세요.'},
 {id:'welcome',level:1,xp:50,title:'우리 조 네컷',icon:'📸',area:'출발 지점',type:'booth',desc:'네 가지 포즈로 우리 조만의 사진 띠를 만들어 보세요.'},
 {id:'interview',level:2,xp:70,title:'랜덤 인터뷰',icon:'🎙️',area:'산책 코스',type:'interview',desc:'조원 한 명에게 질문을 뽑아 인터뷰해 보세요.',meters:30},
 {id:'nature',level:2,xp:80,title:'정원 포즈 챌린지',icon:'🍃',area:'산책 코스',type:'photo',desc:'랜덤 포즈를 뽑고 정원을 배경으로 단체 사진을 찍어 보세요.',meters:30},
 {id:'hunt',level:3,xp:110,title:'정원 친구 잡기',icon:'✨',area:'게임 코스',type:'hunt',desc:'화면에 나타나는 정원 친구를 세 번 터치하세요.',meters:80},
 {id:'memory',level:3,xp:90,title:'메모리 게임',icon:'🧩',area:'게임 코스',type:'memory',desc:'카드를 뒤집어 같은 자연의 상징을 찾아 네 쌍을 완성하세요.',meters:80},
 {id:'coop',level:4,xp:150,title:'다른 조와 한 컷',icon:'🤝',area:'만남 코스',type:'coop',desc:'다른 조를 만나 암호를 교환하고 함께 사진을 남겨 보세요.',meters:130},
 {id:'riddle',level:4,xp:100,title:'정원 퀴즈',icon:'🔐',area:'퀴즈 코스',type:'riddle',desc:'조원과 상의해 세 문제를 맞혀 보세요.',meters:170},
 {id:'end',level:5,xp:0,title:'탐험 완주',icon:'🏆',area:'완주 지점',type:'final',desc:'마지막 사진과 한 마디를 남겨 우리 조의 탐험을 완성하세요.',meters:170}
];
const levels=[{name:'새싹',icon:'🌰',xp:0},{name:'산책가',icon:'🌱',xp:100},{name:'정원 탐험가',icon:'🌸',xp:250},{name:'정원 마스터',icon:'🌳',xp:450},{name:'탐험 완주',icon:'👑',xp:700}];
const zones=[
 {name:'출발 지점',icon:'🏰',x:22,y:82,level:1,meters:0},
 {name:'산책 코스',icon:'🎙️',x:64,y:70,level:2,meters:30},
 {name:'게임 코스',icon:'✨',x:25,y:47,level:3,meters:80},
 {name:'만남 코스',icon:'🤝',x:70,y:42,level:4,meters:130},
 {name:'퀴즈 코스',icon:'🔐',x:32,y:25,level:4,meters:170},
 {name:'완주 지점',icon:'👑',x:64,y:13,level:5,meters:170}
];
const points=s=>quests.reduce((sum,q)=>sum+(s.done[q.id]?q.xp:0),0);
const level=s=>levels.reduce((l,info,i)=>points(s)>=info.xp?i+1:l,1);
const can=s=>q=>level(s)>=q.level && !s.done[q.id];
const distance=(a,b)=>{const r=Math.PI/180,dlat=(b.lat-a.lat)*r,dlon=(b.lon-a.lon)*r,x=Math.sin(dlat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dlon/2)**2;return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(Math.max(0,1-x)))};
const codeFor=(a,b,c)=>'J'+a+b+c+((a.charCodeAt(0)+b.charCodeAt(0)+c.charCodeAt(0))%10);
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const validCode=(code)=>/^J[A-HJ-NP-Z2-9]{3}[0-9]$/.test(code)&&code===codeFor(code[1],code[2],code[3]);
const newCode=()=>codeFor(...Array.from({length:3},()=>alphabet[Math.floor(Math.random()*alphabet.length)]));
function makeTeam(name,mode,guardian){return {version:1,name:name.trim().slice(0,24),mode,guardian,code:newCode(),started:Date.now(),meters:0,verified:[],done:{start:{at:Date.now(),note:'조 등록'}},photos:{}}}
function award(s,id,record){const q=quests.find(x=>x.id===id);if(!q||!can(s)(q))return false;s.done[id]={at:Date.now(),...record};return true}
const api={quests,levels,zones,points,level,can,distance,newCode,validCode,makeTeam,award};
if(typeof module!=='undefined')module.exports=api;else root.Game=api;
})(typeof globalThis!=='undefined'?globalThis:this);
