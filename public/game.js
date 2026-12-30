(function(root){
'use strict';
const quests=[
 {id:'start',level:1,xp:50,title:'탐험대 결성',icon:'🧭',area:'출발의 문',type:'start',desc:'조 이름을 정하고 정원 탐험대에 합류하세요.'},
 {id:'welcome',level:1,xp:50,title:'우리의 첫 장면',icon:'📸',area:'출발의 문',type:'photo',desc:'조원 모두가 같은 포즈를 취해 첫 단체 사진을 남겨요.'},
 {id:'interview',level:2,xp:70,title:'마음의 열쇠',icon:'🎙️',area:'이야기 정원',type:'interview',desc:'평소 잘 몰랐던 동료의 이야기를 발견해 보세요.',meters:30},
 {id:'nature',level:2,xp:80,title:'정원의 시그널',icon:'🍃',area:'이야기 정원',type:'photo',desc:'정원에서 하트처럼 보이는 자연물을 찾거나, 가장 아름다운 초록빛을 사진으로 기록하세요.',meters:30},
 {id:'hunt',level:3,xp:110,title:'빛의 정령 포획',icon:'✨',area:'정령의 숲',type:'hunt',desc:'정령을 찾아 세 번 터치해 포획하세요. 멈춰 서서 카메라를 사용하세요.',meters:80},
 {id:'memory',level:3,xp:90,title:'숲의 기억',icon:'🧩',area:'정령의 숲',type:'memory',desc:'카드를 뒤집어 같은 자연의 상징을 찾아 네 쌍을 완성하세요.',meters:80},
 {id:'coop',level:4,xp:150,title:'탐험대의 연합',icon:'🤝',area:'연못의 약속',type:'coop',desc:'다른 조를 만나 인사하고 서로의 연합 암호를 교환하세요.',meters:130},
 {id:'riddle',level:4,xp:100,title:'고대 정원의 암호',icon:'🔐',area:'비밀의 온실',type:'riddle',desc:'세 가지 수수께끼의 정답을 조합해 수호자의 봉인을 푸세요.',meters:170},
 {id:'end',level:5,xp:0,title:'전설의 수호자',icon:'🏆',area:'수호자의 나무',type:'final',desc:'마지막 사진과 한 마디를 남겨 우리 조의 탐험을 완성하세요.',meters:170}
];
const levels=[{name:'씨앗 탐험가',icon:'🌰',xp:0},{name:'새싹 모험가',icon:'🌱',xp:100},{name:'꽃의 마법사',icon:'🌸',xp:250},{name:'숲의 수호자',icon:'🌳',xp:450},{name:'전설의 수호자',icon:'👑',xp:700}];
const zones=[
 {name:'출발의 문',icon:'🏰',x:22,y:82,level:1,meters:0},
 {name:'이야기 정원',icon:'🎙️',x:64,y:70,level:2,meters:30},
 {name:'정령의 숲',icon:'✨',x:25,y:47,level:3,meters:80},
 {name:'연못의 약속',icon:'🤝',x:70,y:42,level:4,meters:130},
 {name:'비밀의 온실',icon:'🔐',x:32,y:25,level:4,meters:170},
 {name:'수호자의 나무',icon:'👑',x:64,y:13,level:5,meters:170}
];
const points=s=>quests.reduce((sum,q)=>sum+(s.done[q.id]?q.xp:0),0);
const level=s=>levels.reduce((l,info,i)=>points(s)>=info.xp?i+1:l,1);
const can=s=>q=>level(s)>=q.level && !s.done[q.id];
const distance=(a,b)=>{const r=Math.PI/180,dlat=(b.lat-a.lat)*r,dlon=(b.lon-a.lon)*r,x=Math.sin(dlat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dlon/2)**2;return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(Math.max(0,1-x)))};
const codeFor=(a,b,c)=>'J'+a+b+c+((a.charCodeAt(0)+b.charCodeAt(0)+c.charCodeAt(0))%10);
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const validCode=(code)=>/^J[A-HJ-NP-Z2-9]{3}[0-9]$/.test(code)&&code===codeFor(code[1],code[2],code[3]);
const newCode=()=>codeFor(...Array.from({length:3},()=>alphabet[Math.floor(Math.random()*alphabet.length)]));
function makeTeam(name,mode,guardian){return {version:1,name:name.trim().slice(0,24),mode,guardian,code:newCode(),started:Date.now(),meters:0,verified:[],done:{start:{at:Date.now(),note:'탐험대 결성'}},photos:{}}}
function award(s,id,record){const q=quests.find(x=>x.id===id);if(!q||!can(s)(q))return false;s.done[id]={at:Date.now(),...record};return true}
const api={quests,levels,zones,points,level,can,distance,newCode,validCode,makeTeam,award};
if(typeof module!=='undefined')module.exports=api;else root.Game=api;
})(typeof globalThis!=='undefined'?globalThis:this);
