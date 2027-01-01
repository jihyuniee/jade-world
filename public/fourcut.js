/* Adapted from the supplied fourcut-new HTML: canvas cover/crop, 5-second captures,
   optional frame-by-frame silent recording, and native share/download. */
'use strict';
window.JadeFourcut=(()=>{
 const concepts=['우리는 한 팀 · 모두 같은 포즈','제이드가든의 모델 · 유럽 여행 화보','교무실에서는 볼 수 없는 모습 · 재미있는 표정','2027년 우리의 다짐 · 자유로운 포즈'];
 const frames=[
  {name:'한영 블루 클래식',w:600,h:1800,slots:[0,1,2,3].map(i=>[34,100+i*408,532,385]),bg:'#142e52',ink:'#f5e2b3'},
  {name:'한영의 겨울 정원',w:960,h:1280,slots:[0,1,2,3].map(i=>[36+(i%2)*452,105+Math.floor(i/2)*510,436,485]),bg:'#f5efe1',ink:'#274e41'}
 ];
 function cover(g,img,w,h,[X,Y,W,H],mirror=false){
  const k=Math.max(W/w,H/h),sw=W/k,sh=H/k;
  g.save();if(mirror){g.translate(2*X+W,0);g.scale(-1,1)}
  g.drawImage(img,(w-sw)/2,(h-sh)/2,sw,sh,X,Y,W,H);g.restore();
 }
 function paint(c,k,team,shots){
  const f=frames[k],g=c.getContext('2d');if(c.width!==f.w||c.height!==f.h){c.width=f.w;c.height=f.h}
  g.fillStyle=f.bg;g.fillRect(0,0,f.w,f.h);g.strokeStyle=f.ink;g.lineWidth=2;g.strokeRect(13,13,f.w-26,f.h-26);
  g.textAlign='center';g.textBaseline='middle';g.fillStyle=f.ink;g.font='bold 28px Georgia, serif';g.fillText('HANYOUNG FOREIGN LANGUAGE HIGH SCHOOL',f.w/2,36,f.w-56);g.font='bold 24px system-ui';g.fillText('한영외고  ·  JADE GARDEN',f.w/2,68);
  f.slots.forEach((s,i)=>{g.fillStyle=k===0?'#48617f':'#dfe5d4';g.fillRect(...s);if(shots[i]){const a=shots[i];cover(g,a,a.width,a.height,s)}else{g.fillStyle=f.ink;g.font='bold 64px system-ui';g.fillText(String(i+1).padStart(2,'0'),s[0]+s[2]/2,s[1]+s[3]/2)}});
  g.fillStyle=f.ink;g.font='italic 30px Georgia, serif';g.fillText(k===0?'HANYOUNG · Our Winter Story':'Winter Memories · 한영외고',f.w/2,f.h-57);g.font='bold 20px system-ui';g.fillText('2027 교직원 연수 · TEAM '+String(team).padStart(2,'0'),f.w/2,f.h-28);
 }
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 function snapshot(img,w,h,mirror=false,max=1280){const c=document.createElement('canvas'),scale=Math.min(1,max/Math.max(w,h));c.width=Math.round(w*scale);c.height=Math.round(h*scale);cover(c.getContext('2d'),img,w,h,[0,0,c.width,c.height],mirror);return c}
 async function save(blob,name){
  const f=new File([blob],name,{type:blob.type});
  if(navigator.canShare?.({files:[f]})){try{await navigator.share({files:[f]});return}catch(e){if(e.name==='AbortError')return}}
  const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.rel='noopener';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
 }
 function jpeg(c){let d=c.toDataURL('image/jpeg',.84);if(d.length>1200000)d=c.toDataURL('image/jpeg',.65);if(d.length>1200000)d=c.toDataURL('image/jpeg',.45);if(d.length>1200000)throw Error('사진 크기가 너무 큽니다.');return d}
 function open(team,onSubmit,{preview=false}={}){
  if(document.querySelector('#fourcut-booth'))return;
  const d=document.createElement('dialog');d.id='fourcut-booth';d.className='fourcut-booth';
  d.innerHTML='<div class="fc-head"><div><b>우리 조의 인생네컷</b><small> · '+Number(team)+'조</small></div><button class="outline compact" type="button" data-close>닫기</button></div><div class="fc-layout"><div><div class="fc-frames"></div><canvas class="fc-canvas" aria-label="완성 네컷 미리보기"></canvas></div><div class="fc-controls"><ol class="fc-concepts">'+concepts.map(c=>'<li>'+c+'</li>').join('')+'</ol><p class="fc-status" role="status">프레임을 고르고 카메라를 켜거나 앨범 사진 네 장을 선택하세요.</p><video autoplay muted playsinline hidden></video><div class="fc-buttons"><button type="button" data-camera>카메라 켜기</button><button type="button" data-flip class="outline" hidden>카메라 전환</button><button type="button" data-shoot hidden>1번째 컷 찍기</button><label class="upload" data-pick>앨범 사진 4장 선택<input type="file" multiple accept="image/*" data-album></label><label class="upload" data-native-label>기본 카메라로 1컷씩 찍기<input type="file" accept="image/*" capture="environment" data-native></label></div><label class="check fc-video"><input type="checkbox" data-record>촬영 동영상도 만들기 (선택 · 기기에만 저장)</label><div class="fc-result" hidden><button type="button" data-save-photo class="outline">사진 저장</button><button type="button" data-save-video class="outline" hidden>동영상 저장</button><button type="button" data-reset class="outline">다시 찍기</button><label class="check"><input type="checkbox" data-consent>모든 조원이 촬영 사진의 서버 저장 및 우리 조·MC 열람과 저장에 동의합니다.</label><label class="check"><input type="checkbox" data-shared>모든 조원이 행사 참가자 전체의 열람·저장 및 좋아요·댓글에 동의합니다. (선택)</label><button type="button" data-submit>우리 조 네컷 제출 · +100점</button></div></div></div>';
  document.body.append(d);if(preview){const b=document.createElement('button');b.type='button';b.className='outline';b.dataset.sample='';b.textContent='체험용 이미지 4장 넣기';d.querySelector('.fc-buttons').append(b)}
  const $=q=>d.querySelector(q),c=$('canvas'),v=$('video'),say=t=>$('.fc-status').textContent=t,btn=q=>$('[data-'+q+']');
  let k=0,shots=[],clips=[],stream=null,facing='user',busy=false,run=0,movie=null,recording=null,photoBlob=null;
  function stop(){if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;v.srcObject=null;v.hidden=true}
  function draw(){paint(c,k,team,shots);if(shots.length===4){const data=c.toDataURL('image/jpeg',.9);photoBlob=new Blob([Uint8Array.from(atob(data.split(',')[1]),x=>x.charCodeAt(0))],{type:'image/jpeg'});}else photoBlob=null;}
  function close(){run++;stop();if(recording&&recording.state!=='inactive')recording.stop();d.remove()}
  d.addEventListener('cancel',e=>{e.preventDefault();close()});btn('close').onclick=close;
  frames.forEach((f,i)=>{const b=document.createElement('button'),o=document.createElement('canvas');paint(o,i,team,[]);b.type='button';b.className='outline';b.append(o,document.createTextNode(f.name));b.onclick=()=>{k=i;draw();mark()};$('.fc-frames').append(b)});
  function mark(){[...$('.fc-frames').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===k)))}
  function sync(){const done=shots.length===4;btn('camera').hidden=done||!!stream;btn('flip').hidden=done||!stream;btn('shoot').hidden=done||!stream;btn('shoot').disabled=busy;btn('flip').disabled=busy;btn('camera').disabled=busy;btn('pick').hidden=done||busy||shots.length>0;btn('native-label').hidden=done||busy||!!stream;if(btn('sample'))btn('sample').hidden=done||busy||shots.length>0;d.classList.toggle('fc-complete',done);btn('record').disabled=busy||shots.length>0;$('.fc-result').hidden=!done;btn('shoot').textContent=(shots.length+1)+'번째 컷 찍기';btn('save-video').hidden=!movie;[...$('.fc-frames').children].forEach(b=>b.disabled=busy||shots.length>0);$('.fc-concepts').querySelectorAll('li').forEach((el,i)=>el.classList.toggle('fc-current',i===shots.length));}
  function reset(){run++;stop();shots=[];clips=[];movie=null;busy=false;btn('consent').checked=false;btn('shared').checked=false;draw();sync();say('프레임을 골라 새로운 사진을 찍어 주세요.')}
  async function start(){const id=++run;stop();busy=true;sync();try{if(!navigator.mediaDevices?.getUserMedia)throw Error();const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:facing,width:{ideal:1280}},audio:false});if(id!==run){s.getTracks().forEach(t=>t.stop());return}stream=s;v.srcObject=s;v.hidden=false;v.style.transform=facing==='user'?'scaleX(-1)':'';await v.play();say(concepts[shots.length]+' · 준비되면 촬영하세요.')}catch(e){if(id===run){stop();say('카메라 권한을 허용하거나 앨범에서 사진 네 장을 선택하세요.')}}finally{if(id===run){busy=false;sync()}}}
  btn('camera').onclick=start;btn('flip').onclick=()=>{facing=facing==='user'?'environment':'user';start()};
  function canVideo(){return !!(window.MediaRecorder&&c.captureStream&&['video/mp4','video/webm'].some(t=>MediaRecorder.isTypeSupported(t)))}
  if(!canVideo()){$('.fc-video').hidden=true}
  async function makeMovie(id){
   if(!canVideo()||!btn('record').checked||clips.length!==4)return;
   const out=document.createElement('canvas'),parts=[],type=['video/mp4','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));paint(out,k,team,shots);
   try{const media=out.captureStream(15);const rec=new MediaRecorder(media,{mimeType:type,videoBitsPerSecond:2000000});recording=rec;const done=new Promise(resolve=>{rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};rec.onstop=()=>resolve(new Blob(parts,{type}));rec.onerror=()=>resolve(null)});
    try{rec.start();say('동영상 만드는 중… 사진은 잠시 후 제출할 수 있어요.');for(let n=0;n<25&&id===run;n++){paint(out,k,team,clips.map((clip,i)=>clip[n%clip.length]||shots[i]));await delay(100)}if(rec.state!=='inactive')rec.stop();const b=await Promise.race([done,delay(3000).then(()=>null)]);if(id===run&&b?.size)movie=b;}finally{media.getTracks().forEach(t=>t.stop());recording=null}
   }catch{}
  }
  btn('shoot').onclick=async()=>{if(busy||!v.videoWidth||shots.length>=4)return;const id=run;busy=true;sync();const clip=[];try{for(let n=5;n>0;n--){say(concepts[shots.length]+' · '+n+'초');for(let j=0;j<5;j++){if(id!==run)return;if(btn('record').checked&&v.videoWidth)clip.push(snapshot(v,v.videoWidth,v.videoHeight,facing==='user',280));await delay(200)}}if(id!==run)return;if(!v.videoWidth)throw Error('카메라 연결을 확인해 주세요.');shots.push(snapshot(v,v.videoWidth,v.videoHeight,facing==='user'));clips.push(clip);draw();if(shots.length===4){stop();await makeMovie(id)}if(id===run)say(shots.length===4?'완성! 저장하거나 조 대표 사진으로 제출하세요.':concepts[shots.length]+' · 준비되면 다음 컷을 찍으세요.')}catch(e){say(e.message||'사진 촬영에 실패했습니다.')}finally{if(id===run){busy=false;sync()}}};
  $('[data-album]').onchange=async e=>{if(busy)return;const files=[...e.target.files];e.target.value='';if(files.length!==4){say('사진을 순서대로 정확히 네 장 선택하세요.');return}const id=++run;busy=true;stop();sync();try{const result=[];for(const file of files){if(file.size>35*1024*1024)throw Error('사진 크기를 줄여 주세요.');const u=URL.createObjectURL(file);try{const im=new Image();im.src=u;await im.decode();result.push(snapshot(im,im.naturalWidth,im.naturalHeight))}finally{URL.revokeObjectURL(u)}}if(id!==run)return;shots=result;draw();say('완성! 저장하거나 조 대표 사진으로 제출하세요.')}catch(e){if(id===run)say('사진을 열 수 없습니다. JPG 또는 PNG 사진 네 장을 선택하세요.')}finally{if(id===run){busy=false;sync()}}};
  $('[data-native]').onchange=async e=>{const file=e.target.files?.[0];e.target.value='';if(!file||busy||shots.length>=4)return;const id=++run;stop();busy=true;sync();const u=URL.createObjectURL(file);try{const img=new Image();img.src=u;await img.decode();if(id!==run)return;shots.push(snapshot(img,img.naturalWidth,img.naturalHeight));draw();say(shots.length===4?'완성! 저장 또는 제출하세요.':concepts[shots.length]+' · 기본 카메라로 다음 컷을 찍으세요.')}catch{say('사진을 열지 못했습니다. 다시 찍어 주세요.')}finally{URL.revokeObjectURL(u);if(id===run){busy=false;sync()}}};
  if(btn('sample'))btn('sample').onclick=()=>{shots=concepts.map((_,i)=>{const o=document.createElement('canvas');o.width=640;o.height=480;const g=o.getContext('2d');g.fillStyle=['#90b8ce','#d9bf94','#a9c1a1','#c5a8b9'][i];g.fillRect(0,0,640,480);g.fillStyle='#fff';g.font='bold 44px system-ui';g.textAlign='center';g.fillText('체험 이미지 '+(i+1),320,240);return o});draw();sync();say('체험 이미지가 완성되었습니다. 저장 및 제출을 연습하세요.')};
  btn('reset').onclick=reset;
  btn('save-photo').onclick=()=>{if(photoBlob)save(photoBlob,'hanyoung-team-'+team+'-fourcut.jpg')};
  btn('save-video').onclick=()=>{if(movie)save(movie,'jade-team-'+team+'-fourcut.'+(movie.type.includes('mp4')?'mp4':'webm'))};
  btn('submit').onclick=async()=>{if(busy||shots.length!==4)return;if(!btn('consent').checked){say('조원 모두의 동의를 확인해 주세요.');return}busy=true;btn('submit').disabled=true;btn('reset').disabled=true;try{say('제출 중…');await onSubmit(jpeg(c),btn('shared').checked);close()}catch(e){say(e.message||'제출에 실패했습니다. 다시 시도하세요.');btn('submit').disabled=false;btn('reset').disabled=false;busy=false}};
  mark();draw();sync();d.showModal();window.addEventListener('pagehide',close,{once:true});
 }
 return {open};
})();
