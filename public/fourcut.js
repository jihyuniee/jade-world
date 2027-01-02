'use strict';
// 인생네컷 사진관: choose a frame → capture candidates → select four → finished strip. Everything is composed on the phone.
window.JadeFourcut=(()=>{
 const CONCEPTS=[
  ['우리는 한 팀','모두 같은 포즈를 맞춰 보세요'],
  ['제이드가든의 모델','유럽 여행 화보처럼 우아하게'],
  ['교무실에서는 볼 수 없는 모습','가장 재미있는 표정으로'],
  ['2027년 우리의 다짐','마음껏 자유로운 포즈로']
 ];
 const FRAMES=[
  {id:'blue',name:'한영 블루 클래식',note:'네이비와 골드의 세로 스트립',w:900,h:2700,slots:[0,1,2,3].map(i=>[66,262+i*538,768,508])},
  {id:'garden',name:'한영의 겨울 정원',note:'온실 창문을 닮은 네 개의 창',w:1440,h:1660,slots:[0,1,2,3].map(i=>[88+(i%2)*648,236+Math.floor(i/2)*606,616,570])}
 ];
 const SECONDS=5,CLIP_FPS=8,CLIP_SECONDS=3,MAX_CANDIDATES=12;
 const NAVY='#16294d',GOLD='#c9a866',IVORY='#f8f3e6',GREEN='#24473a';
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 const fontsReady=()=>document.fonts?Promise.all([document.fonts.load('700 40px "Gowun Batang"','한영'),document.fonts.load('600 40px "Cormorant Garamond"','H'),document.fonts.load('italic 600 40px "Cormorant Garamond"','H')]).catch(()=>{}):Promise.resolve();

 // ---------- drawing ----------
 function cover(g,img,w,h,[x,y,W,H],mirror=false){
  const k=Math.max(W/w,H/h),sw=W/k,sh=H/k;
  g.save();if(mirror){g.translate(2*x+W,0);g.scale(-1,1)}
  g.drawImage(img,(w-sw)/2,(h-sh)/2,sw,sh,x,y,W,H);g.restore();
 }
 function spaced(g,text,x,y,gap){   // letter-spacing that also works in older Safari
  const widths=[...text].map(c=>g.measureText(c).width),total=widths.reduce((a,b)=>a+b,0)+gap*(text.length-1);
  g.save();g.textAlign='left';let at=x-total/2;[...text].forEach((c,i)=>{g.fillText(c,at,y);at+=widths[i]+gap});g.restore();return total;
 }
 function leaf(g,x,y,len,angle,color){
  g.save();g.translate(x,y);g.rotate(angle);g.fillStyle=color;g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(len*.45,-len*.3,len,0);g.quadraticCurveTo(len*.45,len*.3,0,0);g.fill();g.restore();
 }
 function sprig(g,x,y,size,angle,{leafColor,stem,berry}){
  g.save();g.translate(x,y);g.rotate(angle);g.strokeStyle=stem;g.lineWidth=size*.014;g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(size*.5,-size*.12,size,0);g.stroke();
  for(let i=1;i<=7;i++){const t=i/7.4,px=size*t,py=-size*.24*t*(1-t),l=size*(.26-.012*i);leaf(g,px,py,l,-.75,leafColor);leaf(g,px,py,l,.75,leafColor)}
  leaf(g,size,0,size*.16,0,leafColor);
  if(berry)for(const [a,b] of [[.16,.1],[.24,.15],[.3,.07],[.52,-.16],[.6,-.11]]){g.fillStyle=berry;g.beginPath();g.arc(size*a,size*b,size*.03,0,7);g.fill()}
  g.restore();
 }
 function wreath(g,x,y,r,color){
  for(const side of [-1,1])for(let i=0;i<7;i++){const a=Math.PI/2+side*(.35+i*.33),px=x+Math.cos(a)*r,py=y+Math.sin(a)*r;leaf(g,px,py,r*.42,a+side*1.15,color);leaf(g,px,py,r*.34,a+side*2.1,color)}
 }
 function windowPath(g,[x,y,w,h]){   // gently arched top, like an orangery window; shallow enough not to cut heads
  const rise=h*.1;g.beginPath();g.moveTo(x,y+h);g.lineTo(x,y+rise);g.quadraticCurveTo(x+w*.06,y,x+w*.3,y);g.lineTo(x+w*.7,y);g.quadraticCurveTo(x+w*.94,y,x+w,y+rise);g.lineTo(x+w,y+h);g.closePath();
 }
 const today=()=>{const d=new Date();return d.getFullYear()+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+String(d.getDate()).padStart(2,'0')};
 function empty(g,s,i,ink,bg){
  g.fillStyle=bg;g.fill();g.fillStyle=ink;g.globalAlpha=.55;g.textAlign='center';g.textBaseline='middle';g.font='600 120px "Cormorant Garamond",Georgia,serif';g.fillText(String(i+1),s[0]+s[2]/2,s[1]+s[3]/2);g.globalAlpha=1;
 }
 function paintBlue(g,f,team,shots){
  g.fillStyle=NAVY;g.fillRect(0,0,f.w,f.h);
  g.strokeStyle=GOLD;g.lineWidth=3;g.strokeRect(26,26,f.w-52,f.h-52);g.lineWidth=1;g.globalAlpha=.7;g.strokeRect(36,36,f.w-72,f.h-72);g.globalAlpha=1;
  g.textBaseline='middle';g.textAlign='center';g.fillStyle=GOLD;
  wreath(g,f.w/2,96,34,GOLD);g.font='600 34px "Cormorant Garamond",Georgia,serif';g.fillText('H',f.w/2,97);
  g.fillStyle=IVORY;g.font='600 62px "Cormorant Garamond",Georgia,serif';spaced(g,'HANYOUNG',f.w/2,172,16);
  g.fillStyle=GOLD;g.font='600 23px "Cormorant Garamond",Georgia,serif';spaced(g,'FOREIGN LANGUAGE HIGH SCHOOL',f.w/2,222,6);
  f.slots.forEach((s,i)=>{g.fillStyle=IVORY;g.fillRect(s[0]-8,s[1]-8,s[2]+16,s[3]+16);if(shots[i])cover(g,shots[i],shots[i].width,shots[i].height,s);else{g.beginPath();g.rect(...s);empty(g,s,i,IVORY,'#2c4270')}});
  g.fillStyle=IVORY;g.font='italic 600 70px "Cormorant Garamond",Georgia,serif';g.fillText('Our Winter Story',f.w/2,2466);
  g.strokeStyle=GOLD;g.lineWidth=2;g.beginPath();g.moveTo(f.w/2-60,2520);g.lineTo(f.w/2+60,2520);g.stroke();
  g.font='700 34px "Gowun Batang",serif';g.fillText('한영외고 교직원 연수 · 제이드가든',f.w/2,2562,f.w-130);
  g.fillStyle=GOLD;g.font='600 36px "Cormorant Garamond",Georgia,serif';spaced(g,'TEAM '+String(team).padStart(2,'0')+'  ·  '+today(),f.w/2,2618,4);
 }
 function paintGarden(g,f,team,shots){
  g.fillStyle=IVORY;g.fillRect(0,0,f.w,f.h);
  g.strokeStyle=GREEN;g.lineWidth=3;g.strokeRect(30,30,f.w-60,f.h-60);g.strokeStyle=GOLD;g.lineWidth=2;g.strokeRect(42,42,f.w-84,f.h-84);
  g.textBaseline='middle';g.textAlign='center';g.fillStyle=GREEN;g.font='italic 600 104px "Cormorant Garamond",Georgia,serif';g.fillText('Winter Garden',f.w/2,118);
  g.fillStyle='#8f6f35';g.font='600 29px "Cormorant Garamond",Georgia,serif';spaced(g,'HANYOUNG FOREIGN LANGUAGE HIGH SCHOOL',f.w/2,192,5);
  f.slots.forEach((s,i)=>{
   const m=10;g.fillStyle='#fffdf7';windowPath(g,[s[0]-m,s[1]-m,s[2]+2*m,s[3]+2*m]);g.fill();g.strokeStyle=GOLD;g.lineWidth=3;g.stroke();
   g.save();windowPath(g,s);if(shots[i]){g.clip();cover(g,shots[i],shots[i].width,shots[i].height,s)}else empty(g,s,i,GREEN,'#dde5d6');g.restore();
  });
  const fir={leafColor:'#3f6a55',stem:'#2f5343',berry:'#a63a3a'},pale={leafColor:'#9db39f',stem:'#7f9a86'};
  sprig(g,48,70,190,.35,pale);sprig(g,46,48,230,.12,fir);sprig(g,f.w-48,70,190,Math.PI-.35,pale);
  g.save();g.translate(f.w,0);g.scale(-1,1);sprig(g,46,48,230,.12,fir);g.restore();
  sprig(g,50,f.h-52,250,-.14,fir);g.save();g.translate(f.w,0);g.scale(-1,1);sprig(g,50,f.h-52,250,-.14,fir);g.restore();
  g.fillStyle=GREEN;g.font='700 42px "Gowun Batang",serif';g.fillText('한영외고 교직원 연수 · 제이드가든',f.w/2,f.h-170+44,820);
  g.fillStyle='#8f6f35';g.font='600 38px "Cormorant Garamond",Georgia,serif';spaced(g,'TEAM '+String(team).padStart(2,'0')+'  ·  '+today(),f.w/2,f.h-76,4);
 }
 function paint(c,k,team,shots,scale=1){
  const f=FRAMES[k],w=Math.round(f.w*scale/2)*2,h=Math.round(f.h*scale/2)*2;if(c.width!==w||c.height!==h){c.width=w;c.height=h}
  const g=c.getContext('2d');g.setTransform(w/f.w,0,0,h/f.h,0,0);(k===0?paintBlue:paintGarden)(g,f,team,shots);g.setTransform(1,0,0,1,0,0);
 }
 function grab(img,w,h,mirror,max){const c=document.createElement('canvas'),s=Math.min(1,max/Math.max(w,h));c.width=Math.round(w*s);c.height=Math.round(h*s);cover(c.getContext('2d'),img,w,h,[0,0,c.width,c.height],mirror);return c}
 async function readImage(src){const im=new Image();im.src=src;await im.decode();return im}
 async function fromFile(file){
  if(file.size>35*1024*1024)throw Error('size');
  const u=URL.createObjectURL(file);try{const im=await readImage(u);return grab(im,im.naturalWidth,im.naturalHeight,false,1400)}finally{URL.revokeObjectURL(u)}
 }
 function forUpload(c){for(const q of [.88,.78,.66,.5]){const d=c.toDataURL('image/jpeg',q);if(d.length<=2300000)return d}throw Error('사진 크기가 너무 큽니다.')}
 const videoType=()=>window.MediaRecorder&&HTMLCanvasElement.prototype.captureStream?['video/mp4','video/webm'].find(t=>MediaRecorder.isTypeSupported(t)):null;

 const CAMERA_HELP={
  NotAllowedError:'카메라 사용이 허용되지 않았습니다. 아래 ‘휴대폰 카메라’ 또는 ‘앨범’으로 계속할 수 있습니다.',
  NotFoundError:'사용할 수 있는 카메라가 없습니다. 앨범 사진으로 만들어 보세요.',
  NotReadableError:'다른 앱이 카메라를 쓰고 있습니다. 그 앱을 닫고 다시 켜 주세요.'
 };

 // ---------- booth ----------
 function open({team,draftKey,sample=false,onSubmit}){
  if(document.querySelector('.booth'))return;
  const d=document.createElement('dialog');d.className='booth';d.setAttribute('aria-label','인생네컷 사진관');
  d.innerHTML=`
  <header class="booth-head"><div><small>PHOTO STUDIO</small><b>${Number(team)}조 인생네컷</b></div><button type="button" class="icon-btn" data-do="close" aria-label="사진관 닫기">✕</button></header>
  <ol class="booth-steps" aria-hidden="true"><li>프레임</li><li>촬영·선택</li><li>완성</li></ol>
  <section data-step="0"><h2>프레임을 골라 주세요</h2><div class="frame-picks"></div><button type="button" class="btn full" data-do="to-shoot">이 프레임으로 촬영하기</button></section>
  <section data-step="1">
   <div class="concept"><span class="concept-no"></span><div><b></b><p></p></div></div>
   <div class="finder"><video autoplay muted playsinline></video><div class="finder-off"><p>촬영할 준비가 되셨나요?</p><button type="button" class="btn gold" data-do="camera">카메라 켜기</button></div><div class="count" aria-live="assertive"></div><div class="flash"></div>
    <button type="button" class="flip" data-do="flip" hidden>앞뒤 전환</button></div>
   <button type="button" class="btn full shutter" data-do="shoot" hidden></button>
   <div class="candidate-title"><b>후보 사진에서 네 장 골라요</b><span data-picked>0 / 4 선택</span></div><p class="hint" data-hint></p><div class="shots"></div><button type="button" class="btn line full" data-do="clear" hidden>후보 사진 모두 지우기</button>
   <p class="booth-msg" role="status"></p>
   <div class="pair"><label class="btn line">휴대폰 카메라<input type="file" accept="image/*" capture="user" data-native></label><label class="btn line">앨범에서 선택<input type="file" accept="image/*" multiple data-album></label></div>
   <label class="tick" data-video-opt><input type="checkbox" data-record><span>짧은 움직이는 영상도 만들기 <small>기기에만 저장</small></span></label>
   ${sample?'<button type="button" class="btn line full" data-do="sample">체험용 후보 사진 8장 추가</button>':''}
   <button type="button" class="btn full" data-do="to-done" hidden>선택한 네 장으로 완성</button>
  </section>
  <section data-step="2"><h2>우리 조의 네컷이 완성됐어요</h2><div class="finished"><canvas aria-label="완성된 네컷 사진"></canvas></div>
   <div class="frame-swap" role="group" aria-label="프레임 바꾸기"></div>
   <div class="pair"><button type="button" class="btn line" data-do="save">사진 저장</button><button type="button" class="btn line" data-do="to-shoot">다시 고르기 / 더 찍기</button></div>
   <button type="button" class="btn line full" data-do="save-video" hidden>영상 저장</button>
   <div class="consent"><label class="tick"><input type="checkbox" data-consent><span>조원 모두 사진 저장과 우리 조 열람에 동의합니다. <small>필수</small></span></label>
   <label class="tick"><input type="checkbox" data-shared><span>전체 갤러리에 공개해 함께 보고 저장하는 데 동의합니다. <small>선택</small></span></label></div>
   <p class="booth-msg" role="status"></p><button type="button" class="btn gold full" data-do="submit">우리 조 사진으로 제출 · 100점</button></section>`;
  document.body.append(d);
  const $=q=>d.querySelector(q),btn=n=>$(`section:not([hidden]) [data-do="${n}"]`)||$(`[data-do="${n}"]`),video=$('video'),canvas=$('.finished canvas');
  const say=t=>d.querySelectorAll('.booth-msg').forEach(e=>e.textContent=t||'');
  let step=0,k=0,at=0,shots=[],clips=[],candidates=[],selected=[],stream=null,facing='user',busy=false,run=0,movie=null,movieFor='',closed=false;
  const full=()=>selected.length===4,filled=()=>candidates.length;
  function chosen(){shots=selected.map(i=>candidates[i].image);clips=selected.map(i=>candidates[i].clip||[]);movie=null;movieFor='';}

  // A phone may drop the page while its own camera app is open, so unfinished shots are kept for this tab.
  function keep(){try{sessionStorage.setItem(draftKey,JSON.stringify({k,selected,candidates:candidates.map(s=>grab(s.image,s.image.width,s.image.height,false,850).toDataURL('image/jpeg',.76))}))}catch{/* keep current candidates in memory */}}
  function forget(){try{sessionStorage.removeItem(draftKey)}catch{}}
  async function restore(){
   try{const v=JSON.parse(sessionStorage.getItem(draftKey)),raw=v?.candidates||v?.shots?.filter(Boolean);if(!raw?.length)return;
    const restored=await Promise.all(raw.slice(0,MAX_CANDIDATES).map(async x=>{const im=await readImage(x);return {image:grab(im,im.naturalWidth,im.naturalHeight,false,1400),clip:[]}}));
    if(closed||filled())return;k=v.k===1?1:0;candidates=restored;selected=Array.isArray(v.selected)?[...new Set(v.selected)].filter(i=>Number.isInteger(i)&&i>=0&&i<candidates.length).slice(0,4):restored.slice(0,4).map((_,i)=>i);chosen();next();go(1);say('이전에 찍던 후보 사진을 이어서 불러왔습니다.');
   }catch{}
  }
  function stop(){stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null}
  function close(){closed=true;run++;stop();d.close();d.remove();document.removeEventListener('visibilitychange',onHide);window.removeEventListener('pagehide',onPageHide)}
  async function leave(){if(filled()&&!confirm('사진관을 나갈까요? 찍은 사진은 다시 들어오면 이어집니다.'))return;close()}
  const onHide=()=>{if(document.hidden&&stream){run++;stop();busy=false;sync();say('카메라가 꺼졌습니다. 다시 켜서 이어 찍으세요.')}};
  const onPageHide=()=>{run++;stop()};
  document.addEventListener('visibilitychange',onHide);window.addEventListener('pagehide',onPageHide);
  d.addEventListener('cancel',e=>{e.preventDefault();leave()});
  function next(){at=candidates.length%4}
  function go(n){
   step=n;if(n!==1){run++;stop();busy=false}say('');
   d.querySelectorAll('[data-step]').forEach(s=>s.hidden=+s.dataset.step!==n);[...$('.booth-steps').children].forEach((li,i)=>{li.className=i===n?'now':i<n?'past':''});
   if(n===2){paint(canvas,k,team,shots);makeMovie()}sync();d.scrollTop=0;
  }
  function pickers(){
   for(const [box,thumb] of [[$('.frame-picks'),true],[$('.frame-swap'),false]]){
    box.replaceChildren(...FRAMES.map((f,i)=>{const b=document.createElement('button');b.type='button';b.setAttribute('aria-pressed',String(i===k));
     if(thumb){const c=document.createElement('canvas');paint(c,i,team,shots,.3);b.append(c)}
     const t=document.createElement('span');t.innerHTML='<b>'+f.name+'</b>'+(thumb?'<small>'+f.note+'</small>':'');b.append(t);
     b.onclick=()=>{if(busy)return;k=i;keep();pickers();if(step===2){paint(canvas,k,team,shots);makeMovie()}};return b}));
   }
  }
  function sync(){
   const [title,text]=CONCEPTS[at];$('.concept-no').textContent=at+1;$('.concept b').textContent=title;$('.concept p').textContent=text;
   const cap=filled()>=MAX_CANDIDATES;
   $('.finder-off').hidden=!!stream;$('.finder').classList.toggle('portrait',k===1);btn('flip').hidden=!stream;btn('flip').disabled=busy;btn('camera').disabled=busy||cap;
   const shoot=$('[data-do=shoot]');shoot.hidden=!stream;shoot.disabled=busy||cap;shoot.textContent=busy?'촬영 중…':cap?'후보 12장 완료':'후보 '+(filled()+1)+'번째 사진 찍기 · '+SECONDS+'초 후';
   $('[data-step="1"] [data-do=to-done]').hidden=!full();$('[data-picked]').textContent=selected.length+' / 4 선택';
   $('[data-hint]').textContent=cap?'후보 12장을 모두 찍었어요. 마음에 드는 사진 네 장을 선택하세요.':'후보 '+filled()+'/12장 · 누른 순서대로 1~4번 칸에 들어갑니다. 다시 누르면 선택이 해제돼요.';
   $('[data-do=clear]').hidden=!filled();$('[data-do=clear]').disabled=busy;
   d.querySelectorAll('[data-native],[data-album]').forEach(i=>{i.disabled=busy||cap;i.parentElement.classList.toggle('off',i.disabled)});
   $('[data-record]').disabled=busy||filled()>0;
   $('.shots').replaceChildren(...candidates.map((c,i)=>{const order=selected.indexOf(i),b=document.createElement('button');b.type='button';b.className=order>=0?'selected':'has';b.setAttribute('aria-pressed',String(order>=0));b.setAttribute('aria-label','후보 '+(i+1)+'번 사진'+(order>=0?' 선택 '+(order+1)+'번':' 선택'));
    b.append(grab(c.image,c.image.width,c.image.height,false,260));const tag=document.createElement('span');tag.textContent=order>=0?String(order+1):String(i+1);b.append(tag);
    b.onclick=()=>{if(busy)return;if(order>=0)selected.splice(order,1);else if(selected.length<4)selected.push(i);else{say('먼저 선택한 사진 하나를 다시 눌러 해제해 주세요.');return}chosen();keep();sync()};return b}));
   $('[data-do=save-video]').hidden=!movie;
  }
  async function camera(){
   const id=++run;stop();busy=true;sync();say('카메라를 켜는 중입니다…');
   try{
    if(!navigator.mediaDevices?.getUserMedia)throw Object.assign(Error(),{name:'NotFoundError'});
    const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:facing},width:{ideal:1280},height:{ideal:960}},audio:false});
    if(id!==run||closed){s.getTracks().forEach(t=>t.stop());return}
    stream=s;s.getVideoTracks()[0].onended=()=>{if(stream===s){stop();busy=false;sync();say('카메라 연결이 끊겼습니다. 다시 켜 주세요.')}};
    video.srcObject=s;video.style.transform=facing==='user'?'scaleX(-1)':'';await video.play();if(id===run)say('');
   }catch(e){if(id===run){stop();say(CAMERA_HELP[e.name]||'카메라를 켤 수 없습니다. ‘휴대폰 카메라’ 또는 ‘앨범’으로 계속할 수 있습니다.')}}
   finally{if(id===run){busy=false;sync()}}
  }
  async function shoot(){
   if(busy||!stream||!video.videoWidth||filled()>=MAX_CANDIDATES)return;
   const id=run,clip=[],record=$('[data-record]').checked&&!!videoType(),count=$('.count');busy=true;sync();say('');d.scrollTop=0;
   try{
    const end=performance.now()+SECONDS*1000;let shown=0,lastFrame=0;
    while(performance.now()<end){
     const left=(end-performance.now())/1000,n=Math.ceil(left);if(n!==shown){shown=n;count.textContent=n}
     if(record&&left<=CLIP_SECONDS&&performance.now()-lastFrame>=1000/CLIP_FPS){lastFrame=performance.now();clip.push(grab(video,video.videoWidth,video.videoHeight,facing==='user',400))}
     await delay(40);if(id!==run||closed)return;
    }
    if(!video.videoWidth)throw Error();
    candidates.push({image:grab(video,video.videoWidth,video.videoHeight,facing==='user',1400),clip});
    $('.flash').classList.remove('go');void $('.flash').offsetWidth;$('.flash').classList.add('go');navigator.vibrate?.(60);
    keep();next();say('후보 사진을 추가했습니다. 더 찍거나 마음에 드는 네 장을 고르세요.');
   }catch{say('촬영하지 못했습니다. 다시 시도해 주세요.')}
   finally{count.textContent='';if(id===run&&!closed){busy=false;sync()}}
  }
  async function files(list){
   if(busy||!list.length||filled()>=MAX_CANDIDATES)return;const id=++run;stop();busy=true;sync();say('사진을 불러오는 중입니다…');
   try{
    const room=MAX_CANDIDATES-filled(),got=[];for(const f of list.slice(0,room))got.push({image:await fromFile(f),clip:[]});if(id!==run||closed)return;
    candidates.push(...got);next();keep();say(list.length>room?'최대 12장까지 추가했습니다. 마음에 드는 네 장을 선택하세요.':'후보 사진을 추가했습니다. 마음에 드는 네 장을 선택하세요.');

   }catch{if(id===run)say('사진을 열 수 없습니다. JPG 또는 PNG 사진을 선택해 주세요.')}
   finally{if(id===run&&!closed){busy=false;sync()}}
  }
  async function makeMovie(){
   const type=videoType(),id=run,want=k+':'+clips.map(c=>c.length).join();
   if(!type||!$('[data-record]').checked||clips.length!==4||!clips.every(c=>c.length)||movieFor===want)return;
   movie=null;movieFor=want;sync();say('영상을 만드는 중입니다…');let media;
   try{
    const c=document.createElement('canvas'),parts=[];paint(c,k,team,shots,.5);media=c.captureStream(CLIP_FPS);
    const rec=new MediaRecorder(media,{mimeType:type,videoBitsPerSecond:3500000});
    const done=new Promise(ok=>{rec.ondataavailable=e=>e.data.size&&parts.push(e.data);rec.onstop=()=>ok(new Blob(parts,{type}));rec.onerror=()=>ok(null)});
    rec.start();const n=CLIP_FPS*CLIP_SECONDS*2;
    for(let i=0;i<n&&id===run&&movieFor===want;i++){paint(c,k,team,clips.map(x=>x[i%x.length]),.5);await delay(1000/CLIP_FPS)}
    if(rec.state!=='inactive')rec.stop();const blob=await Promise.race([done,delay(4000).then(()=>null)]);
    if(id===run&&movieFor===want){movie=blob?.size?blob:null;say(movie?'':'이 휴대폰에서는 영상을 만들 수 없습니다. 사진은 그대로 저장할 수 있습니다.');sync()}
   }catch{if(id===run)say('영상을 만들지 못했습니다. 사진은 그대로 저장할 수 있습니다.')}
   finally{media?.getTracks().forEach(t=>t.stop())}
  }
  async function saved(promise){try{const r=await promise;say(r==='downloaded'?'휴대폰에 저장했습니다. 갤러리 또는 다운로드 폴더를 확인하세요.':'')}catch(e){say(e.message)}}
  async function submit(){
   if(busy||!full())return;if(!$('[data-consent]').checked){say('조원 모두의 동의를 먼저 확인해 주세요.');$('[data-consent]').focus();return}
   busy=true;const b=$('[data-do=submit]');b.disabled=true;b.textContent='제출하는 중…';say('');
   try{await onSubmit(forUpload(canvas),$('[data-shared]').checked);forget();close()}
   catch(e){if(closed)return;say((e.message||'제출하지 못했습니다.')+' 사진은 그대로 남아 있습니다.');b.disabled=false;b.textContent='다시 제출하기';busy=false}
  }
  const samples=()=>{if(busy)return;const colors=['#8fa9a0','#c3ac84','#7f93ad','#b58f86','#bcaaa4','#879c87','#a58bb6','#789cb8'];for(let i=0;i<8&&filled()<MAX_CANDIDATES;i++){const c=document.createElement('canvas');c.width=1000;c.height=760;const g=c.getContext('2d');g.fillStyle=colors[i];g.fillRect(0,0,1000,760);g.fillStyle='#fff';g.textAlign='center';g.font='bold 54px system-ui';g.fillText('체험 사진 '+(filled()+1),500,390);candidates.push({image:c,clip:[]})}next();keep();sync();say('후보 사진에서 원하는 네 장을 선택하세요.')};
  const actions={close:leave,camera,shoot,submit,sample:samples,clear(){if(busy||!confirm('후보 사진을 모두 지우고 다시 찍을까요?'))return;candidates=[];selected=[];chosen();forget();next();sync()},flip(){facing=facing==='user'?'environment':'user';camera()},'to-shoot'(){if(!busy)go(1)},'to-done'(){if(!busy&&full()){chosen();go(2)}},
   save(){saved(JadeSave.save(JadeSave.toBlob(canvas.toDataURL('image/jpeg',.94)),'hanyoung-team'+team+'-fourcut.jpg'))},
   'save-video'(){if(movie)saved(JadeSave.save(movie,'hanyoung-team'+team+'-fourcut.'+(movie.type.includes('mp4')?'mp4':'webm')))}};
  d.addEventListener('click',e=>{const b=e.target.closest('[data-do]');if(b)actions[b.dataset.do]()});
  for(const q of ['[data-native]','[data-album]'])$(q).onchange=e=>{const list=[...e.target.files];e.target.value='';files(list)};
  if(!videoType())$('[data-video-opt]').hidden=true;
  d.showModal();go(0);fontsReady().then(()=>{if(!closed){pickers();if(step===2)paint(canvas,k,team,shots);restore()}});
 }
 return {open,CONCEPTS,FRAMES,paint,fontsReady};
})();
