'use strict';
// 체험 모드: the whole event on one phone, without the server. Nothing leaves the device.
window.JadePreview=()=>{
 const themes=[['비밀 요원으로 발탁되었다!','등을 맞대고 영화 포스터처럼 멋진 표정을 지어 보세요.'],['우리가 월드스타가 되었다!','한 분은 스타, 나머지는 팬처럼.'],['달 착륙에 성공했다!','함께 도착한 기쁨을 표현해 보세요.'],['눈 덮인 산 정상에 올랐다!','만세를 하며 웃어 보세요.'],['영화제에서 상을 받았다!','서로 축하해 주세요.'],['조선시대로 시간 여행을 했다!','왕과 신하처럼 뽐내 보세요.']];
 const member=(name,captain=false)=>({name,captain,connected:true}),photos={};
 const s={ok:true,mode:'field',phase:'play',deadline:null,announcement:'',board:[['common',1,'다들 민트초코를 좋아함'],['common',3,'전원 아침형 인간'],['year',2,'한라산 오르기'],['year',5,'칼퇴하고 저녁 산책'],['year',4,'책 열두 권 읽기'],['word',6,'늘 먼저 인사해 주셔서 고맙습니다'],['word',2,'3학년부 파이팅!']].map(([topic,number,text],i)=>({id:'sample'+i,topic,number,text,name:number===1?'동료 선생님2':number+'조 선생님2',mine:false})),count:28,expectedCount:28,voteCount:0,voterCount:28,tiebreak:null,canTieStart:false,canCloseVote:false,canFinish:false,apiReady:false,me:{name:'체험 선생님',number:1,votedFor:null,lead:true},
  teams:themes.map((theme,i)=>({number:i+1,theme,done:[],score:0,rank:1,count:i<4?5:4,connected:i<4?5:4,votes:null,kind:null,publicPhoto:false,downloadAllowed:false,
   members:i?Array.from({length:i<4?5:4},(_,j)=>j+1).map(n=>member((i+1)+'조 선생님'+n,n===1)):[member('체험 선생님',true),...[2,3,4,5].map(n=>member('동료 선생님'+n))]}))};
 const mine=()=>s.teams.find(t=>t.number===1);
 const score=(t,done)=>{t.done=done;t.score=done.length*100};
 async function sample(){const im=new Image();im.src='./poses.webp';await im.decode();const c=document.createElement('canvas');c.width=im.naturalWidth/2;c.height=im.naturalHeight/2;c.getContext('2d').drawImage(im,0,0,c.width,c.height,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.85)}
 return async(action,b={})=>{
  if(action==='status'){
   const t=mine();
   s.canFinish=s.phase==='play'&&t.done.length===4;
   if(s.canFinish)for(const x of s.teams)if(x.number!==1)score(x,['walk','photo','talk','fourcut']);
   if(s.phase==='vote'&&s.me.votedFor){s.phase='results';s.deadline=null;for(const x of s.teams)x.votes=x.number===s.me.votedFor?9:x.number===1?7:3}
   s.teams.sort((a,c)=>c.score-a.score||(c.votes||0)-(a.votes||0)||a.number-c.number).forEach((x,i)=>x.rank=i+1);
   return structuredClone({...s,serverTime:new Date().toISOString()});
  }
  const t=mine();
  if(action==='start'){s.phase='play';return {ok:true}}
  if(action==='finish-missions'){if(!s.canFinish)throw Error('아직 미션을 완료하지 않았습니다.');s.phase='vote';s.deadline=null;photos.sample=await sample();for(const x of s.teams){x.kind='original';x.publicPhoto=x.number!==1||!!(t.shared&&photos.photo);x.downloadAllowed=true}return {ok:true}}
  
  if(action==='mission'){
   if(b.mission==='fourcut'){photos.fourcut=b.jpeg;Object.assign(t,{hasFourcut:true,fourcutShared:b.shared,publicFourcut:b.shared,likes:0,liked:false,comments:[]})}
   if(b.mission==='photo'&&b.jpeg){photos.photo=b.jpeg;Object.assign(t,{hasPhoto:true,ownPhoto:true,hasResult:true,shared:b.shared,approved:true,kind:'original',generation:'ready',attempts:2})}
   t.revision=String(Number(t.revision||0)+1);score(t,[...new Set([...t.done,b.mission])]);return {ok:true,ai:false};
  }
  if(action==='photo-share'){if(b.kind==='fourcut')t.fourcutShared=t.publicFourcut=b.shared;else{t.shared=b.shared;t.publicPhoto=b.shared&&s.phase!=='play'}return {ok:true}}
  if(action==='fourcut-like'){t.liked=b.liked;t.likes=b.liked?1:0;return {ok:true}}
  if(action==='fourcut-comment'){t.comments.push({id:crypto.randomUUID(),body:b.body,name:s.me.name,mine:true});return {ok:true}}
  if(action==='fourcut-comment-delete'){if(t.comments)t.comments=t.comments.filter(c=>c.id!==b.commentId);s.board=s.board.filter(x=>x.id!==b.commentId);return {ok:true}}
  if(action==='note-add'){s.board.push({id:crypto.randomUUID(),topic:b.topic,text:b.text,name:s.me.name,number:1,mine:true});return {ok:true}}
  if(action==='vote'){s.me.votedFor=b.number;s.voteCount=28;return {ok:true}}
  if(action==='fourcut-image')return {jpeg:photos.fourcut,canSave:true};
  if(action==='image')return {jpeg:b.number===1?photos.photo:photos.sample,canSave:true};
  throw Error('체험에서는 사용할 수 없는 기능입니다.');
 };
};
