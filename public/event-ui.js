'use strict';
(()=>{
 // ---------- setup ----------
 const show=document.body.dataset.page==='show',root=document.getElementById('app'),query=new URLSearchParams(location.search);
 const manage=query.has('manage')&&!show,preview=query.get('mode')==='preview',practice=query.get('mode')==='demo',mode=practice?'practice':'field';
 const store=(k,v,session=false)=>{const s=session?'sessionStorage':'localStorage';try{if(v===undefined)return window[s].getItem(k)||'';v===null?window[s].removeItem(k):window[s].setItem(k,v)}catch{return ''}};
 const $=(q,el=document)=>el.querySelector(q),$$=(q,el=document)=>[...el.querySelectorAll(q)];
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 // Honorific is presentation only. Names used for sign-in, roster keys and API calls remain unchanged.
 const teacherName=name=>{const n=String(name??'').trim();return !n||/선생님(?:\d+)?$/.test(n)?n:n.replace(/([가-힣])\s*T$/i,'$1')+' 선생님'};
 const PERSON='jw-person-'+mode,INVITE='jade-world-invite-v1',CODE='jade-world-event-v1',ADMIN='jade-world-admin-v1';
 const invite=new URLSearchParams(location.hash.slice(1)).get('join')||'';
 if(/^[A-F0-9]{48}$/i.test(invite))store(INVITE,invite.toUpperCase());   // the link stays in the address bar, so "open in Safari/Chrome" keeps working
 let code=store(INVITE)||store(CODE),admin=manage?store(ADMIN,undefined,true):'',cred=readCred();
 let state=null,seen='',dirty=false,busy=false,loading=false,offset=0,linkError='',offline=false;
 let tab='home',mission='',album='fourcut',route='',gps='',search='',photo=null,replacePhoto=false,replaceRevision=null,draft=null,draftFrom='',auditData=null,lastPhase='',wall=false;
 const fake=preview?JadePreview():null;
 function readCred(){try{return JSON.parse(store(PERSON,undefined,practice))||null}catch{return null}}
 function setCred(v){cred=v;store(PERSON,v?JSON.stringify(v):null,practice)}
 const hex=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
 const uuid=()=>{const h=hex(16);return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20)};

 async function api(action,data={},{long=false,asAdmin=manage}={}){
  if(fake)return fake(action,data);
  const headers={'Content-Type':'application/json'};
  if(asAdmin)headers['x-jade-admin']=admin;else headers['x-jade-event']=code;
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),long?280000:30000);
  try{
   let r;try{r=await fetch('/api/event',{method:'POST',headers,cache:'no-store',signal:ctl.signal,body:JSON.stringify({action,mode,...(!asAdmin&&!show&&cred?{id:cred.id,token:cred.token}:{}),...data})})}
   catch{throw Object.assign(Error('인터넷 연결이 불안정합니다. 잠시 후 다시 시도해 주세요.'),{network:true})}
   let v;try{v=await r.json()}catch{throw Object.assign(Error('서버 응답을 확인하지 못했습니다.'),{network:true})}
   if(!r.ok)throw Object.assign(Error(v.error||'연결 오류'),{status:r.status});return v;
  }finally{clearTimeout(timer)}
 }

 // ---------- small UI kit ----------
 const ICON={board:'<path d="M4 4h16v10.500L14.500 20H4V4Z"/><path d="M20 14.500h-5.500V20M8 9h8M8 12.500h4"/>',home:'<path d="M12 21V9M12 13c-5 0-7-3-7-8 5 0 7 3 7 8ZM12 10c0-4 2-6 6-6 0 4-2 6-6 6Z"/>',team:'<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0M16 5.2a3.2 3.2 0 0 1 0 5.9M17.5 14.5A6 6 0 0 1 21 20"/>',gallery:'<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="m4 18 5-5 3.5 3.5L16 13l4.5 4.5"/>',rank:'<path d="M8 4h8v5a4 4 0 0 1-8 0V4ZM8 5H4.5c0 3 1.2 5 3.8 5M16 5h3.5c0 3-1.2 5-3.8 5M12 13v4M8.5 20h7M10 17h4"/>',walk:'<path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.400 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',photo:'<path d="M4 8h3.500l1.500-3h6l1.500 3H20a1.500 1.500 0 0 1 1.500 1.500v8A1.500 1.500 0 0 1 20 19H4a1.500 1.500 0 0 1-1.500-1.500v-8A1.500 1.500 0 0 1 4 8Z"/><circle cx="12" cy="13" r="3.500"/>',fourcut:'<rect x="7" y="2.500" width="10" height="19" rx="1.500"/><path d="M9.500 5.500h5v2.500h-5zM9.500 10h5v2.500h-5zM9.500 14.500h5V17h-5z"/>',talk:'<path d="M20.500 11.500a7.500 7.500 0 0 1-11 6.600L4 20l1.700-4.700A7.500 7.500 0 1 1 20.500 11.500Z"/><path d="M9 10h7M9 13.500h4.500"/>',check:'<path d="m5 12.500 4.500 4.500L19 7.500"/>',next:'<path d="m9 5.500 6.500 6.500L9 18.500"/>',back:'<path d="M15 5.500 8.500 12l6.500 6.500"/>',heart:'<path d="M12 20S4 15 4 9.300A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.300C20 15 12 20 12 20Z"/>',lock:'<rect x="5.500" y="10.500" width="13" height="9.500" rx="2"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/>',clock:'<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>'};
 const icon=n=>'<svg class="i" viewBox="0 0 24 24" aria-hidden="true">'+ICON[n]+'</svg>';
 function toast(text,bad=false){if(!text)return;let t=$('.toast');if(!t){t=document.createElement('div');t.className='toast';t.setAttribute('role','status');t.popover='manual'}const host=$$('dialog[open]').at(-1)||document.body;host.append(t);t.textContent=text;t.classList.toggle('bad',bad);t.showPopover?.();clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.remove(),bad?5500:3200)}
 function ask(title,text,ok='확인',no='취소'){
  return new Promise(done=>{const d=document.createElement('dialog');d.className='sheet';d.innerHTML='<h2>'+esc(title)+'</h2>'+(text?'<p>'+esc(text)+'</p>':'')+'<button type="button" class="btn full" value="1">'+esc(ok)+'</button><button type="button" class="btn line full" value="">'+esc(no)+'</button>';
   d.onclick=e=>{const b=e.target.closest('button');if(b||e.target===d){done(!!b?.value);d.close()}};d.oncancel=()=>done(false);d.onclose=()=>d.remove();document.body.append(d);d.showModal()});
 }
 async function act(action,data={},message=''){
  if(busy)return null;busy=true;document.body.classList.add('busy');
  try{const r=await api(action,data);toast(message);await refresh(true);return r}
  catch(e){toast(e.message,true);if(e.status===409||e.network)await refresh(true);return null}
  finally{busy=false;document.body.classList.remove('busy')}
 }
 const mine=()=>state.teams.find(t=>t.number===state.me?.number),byNumber=()=>[...state.teams].sort((a,b)=>a.number-b.number);
 const now=()=>Date.now()+offset;
 const MISSIONS={
  walk:{title:'정원 탐색',text:'겨울 정원에서 작은 유럽을 찾아보세요',meta:'산책 · 자유 관찰'},
  photo:{title:'AI 상황극 사진',text:'우리 조만의 영화 같은 한 장면',meta:'단체사진 1장'},
  fourcut:{title:'우리 조의 인생네컷',text:'네 가지 포즈로 남기는 기념사진',meta:'여러 장 촬영 · 네 장 선택'},
  talk:{title:'공통점 찾기',text:'알고 보면 닮은 우리, 뜻밖의 공통점',meta:'조원과 대화'}
 };

 // ---------- images: fetched once, then reused across redraws ----------
 const images=new Map(),pending=new Map();
 const key=it=>it.kind+':'+it.n+':'+(it.v||'');
 function getImage(it){
  const k=key(it);if(images.has(k))return Promise.resolve(images.get(k));
  if(!pending.has(k))pending.set(k,api(it.kind==='fourcut'?'fourcut-image':'image',{number:it.n,original:it.kind==='original'}).then(r=>{const blob=JadeSave.toBlob(r.jpeg),v={blob,url:URL.createObjectURL(blob),canSave:r.canSave};images.set(k,v);return v}).finally(()=>pending.delete(k)));
  return pending.get(k);
 }
 const img=(it,alt)=>{const hit=images.get(key(it));return '<img alt="'+esc(alt)+'" '+(hit?'src="'+hit.url+'"':'data-load="'+esc(JSON.stringify(it))+'"')+'>'};
 const watcher='IntersectionObserver' in window?new IntersectionObserver(list=>list.forEach(e=>{if(e.isIntersecting){watcher.unobserve(e.target);fill(e.target)}}),{rootMargin:'300px'}):null;
 function fill(el){getImage(JSON.parse(el.dataset.load)).then(v=>{el.src=v.url},()=>{el.alt='사진을 불러오지 못했습니다';el.classList.add('failed')})}
 const loadImages=el=>$$('[data-load]:not([src])',el).forEach(x=>watcher?watcher.observe(x):fill(x));

 // ---------- entrance ----------
 const marker='<svg class="marker" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true"><path d="M8 34C60 22 96 40 150 28S250 22 292 30M18 44c70-8 140 4 262-10"/></svg>';
 const cover=(extra='')=>'<section class="cover"><div class="cover-in"><p class="where">2027 겨울, 제이드가든</p><h1>한영외고<br><span>'+marker+'교직원 연수~!</span></h1><div class="cover-notes" aria-hidden="true"><i class="n2">정원<br>산책</i><i class="n4">상황극<br>한 컷</i><i class="n1">인생네컷</i><i class="n3">우리<br>공통점</i></div>'+extra+'</div></section>';
 function openInBrowser(){
  if(!JadeSave.inApp||preview)return '';
  return '<section class="card browser-tip"><b>카메라와 사진 저장을 위해</b><p>'+(JadeSave.iOS?'Safari':'Chrome')+'에서 여는 것을 권합니다. 이름을 고르기 전에 눌러 주세요.</p>'+(JadeSave.kakao||!JadeSave.iOS?'<button class="btn gold full" data-act="external">'+(JadeSave.iOS?'Safari':'Chrome')+'에서 열기</button>':'<p>화면의 ··· 또는 공유 버튼에서 ‘Safari로 열기’를 선택하세요.</p>')+'</section>';
 }
 function welcome(){
  if(!code)return cover()+'<main><section class="card center"><h2>참가 링크로 들어와 주세요</h2><p>단체 대화방에 공유된 링크를 누르면<br>바로 이름을 선택할 수 있습니다.</p>'+(linkError?'<p class="warn">'+esc(linkError)+'</p>':'')+'<a class="btn line full" href="./?mode=preview">미리 체험해 보기</a><a class="btn line full" href="./event-guide.html">이용 방법</a></section><details class="card"><summary>참가 코드가 있어요</summary><form data-form="code"><label for="code">참가 코드</label><input id="code" required autocomplete="off" autocapitalize="characters"><button class="btn full">들어가기</button></form></details></main>';
  return cover()+'<main><section class="card center"><div class="spinner"></div><p>'+(offline?'연결을 다시 시도하고 있습니다…':'초대장을 확인하고 있습니다…')+'</p></section></main>';
 }
 function nameGrid(){
  const list=(state.names||[]).filter(n=>teacherName(n.name).replace(/\s/g,'').includes(search.replace(/\s/g,''))).sort((a,b)=>a.name.localeCompare(b.name,'ko'));
  return list.map(n=>'<button type="button" class="name" data-name="'+esc(n.name)+'" '+(n.joined?'data-joined':'')+'><span>'+esc(teacherName(n.name))+'</span>'+(n.joined?'<small>입장함</small>':'')+'</button>').join('')||'<p class="muted">찾는 이름이 없습니다. 철자를 확인해 주세요.</p>';
 }
 function entrance(){
  const list=state.names?.length;
  return cover('<a class="btn gold" href="#enter">'+(list?'내 이름 찾기':'참가하기')+'</a>')+'<main id="enter">'+openInBrowser()+'<section class="card"><h2>'+(list?'본인 이름을 눌러 주세요':'이름을 입력해 주세요')+'</h2>'+(list?'<p class="muted">누르면 바로 우리 조를 확인할 수 있습니다.</p>'+(list>12?'<input id="search" type="search" placeholder="이름 검색" aria-label="이름 검색" value="'+esc(search)+'" autocomplete="off">':'')+'<div class="names">'+nameGrid()+'</div>':'<form data-form="join"><label for="name">이름</label><input id="name" maxlength="30" required autocomplete="off"><button class="btn full">입장하기</button></form>')+'</section></main>';
 }

 // ---------- participant ----------
 const nav=()=>'<nav class="tabs" aria-label="메뉴">'+[['home','미션'],['team','우리 조'],['board','보드'],['gallery','갤러리'],['rank','순위']].map(([id,t])=>'<button type="button" data-tab="'+id+'" '+(tab===id?'aria-current="page"':'')+'>'+icon(id)+'<span>'+t+'</span></button>').join('')+'</nav>';
 const PHASE={lobby:'팀 편성 중',drawn:'시작 전',play:'미션 중',reveal:'투표 중',vote:'투표 중',results:'최종 결과'};
 function topbar(t){return '<header class="top"><div><small>'+(preview?'체험 모드':practice?'연습 모드':'한영외고 교직원 연수')+'</small><b>'+(t?t.number+'조':'')+' <span>'+esc(teacherName(state.me.name))+'</span></b></div><div class="status-chip">'+PHASE[state.phase]+'</div></header>'}
 const progress=t=>'<div class="progress"><div class="progress-top"><div><small>우리 조 진행률</small><b>'+t.done.length+'<i>/4</i></b></div><div class="right"><small>점수</small><b>'+t.score+'<i>점</i></b></div></div><div class="steps" role="progressbar" aria-label="완료한 미션" aria-valuemin="0" aria-valuemax="4" aria-valuenow="'+t.done.length+'">'+Object.keys(MISSIONS).map((_,i)=>'<span class="'+(i<t.done.length?'on':'')+'"></span>').join('')+'</div></div>';
 const captainOf=t=>t.members?.find(x=>x.captain);
 const nextBox=(title,text,button='')=>'<section class="next"><h2>'+title+'</h2><p>'+text+'</p>'+button+'</section>';
 function startBox(t){return nextBox('우리 조를 만나 주세요','팀을 확인하면 자유롭게 미션을 시작할 수 있습니다.','<button class="btn light full" data-tab="team">우리 조 보기</button>')}
 function missionCard(id,t){const q=MISSIONS[id],done=t.done.includes(id);return '<button type="button" class="mission m-'+id+(done?' done':'')+'" data-mission="'+id+'"><span class="art">'+(id==='fourcut'?'<canvas data-frame="0"></canvas><canvas data-frame="1"></canvas>':icon(id))+'</span><span class="mission-text"><small>'+q.meta+'</small><b>'+q.title+'</b><span>'+q.text+'</span></span><span class="points">'+(done?icon('check')+'완료':'100점')+'</span></button>'}
 function home(t){
  const notice=state.announcement?'<section class="notice"><b>안내</b> '+esc(state.announcement)+'</section>':'';
  if(state.phase==='drawn')return notice+startBox(t)+'<section class="card"><h2>오늘의 네 가지 미션</h2><ol class="agenda">'+Object.entries(MISSIONS).map(([id,q])=>'<li>'+icon(id)+'<div><b>'+q.title+'</b><span>'+q.meta+'</span></div><em>100점</em></li>').join('')+'</ol><p class="muted">미션이 끝나면 마음에 드는 사진에 한 표씩 투표합니다.</p></section>';
  if(state.phase==='play'){
   if(mission)return missionPage(t);
   const ids=Object.keys(MISSIONS),todo=ids.filter(id=>!t.done.includes(id)),done=ids.filter(id=>t.done.includes(id));
   return progress(t)+notice+(todo.length?'<section><div class="title-row"><h2>남은 미션</h2><span>순서는 자유롭게</span></div><p class="muted lead">한 분이 완료하면 조 전체에 반영돼요.</p>'+todo.map(id=>missionCard(id,t)).join('')+'</section>':nextBox('네 가지 미션을 모두 마쳤어요','사진을 더 찍거나 교체해도 좋아요. 모든 참여 조의 미션이 끝나면 팀장이 사진 투표를 열어요.','<button class="btn light full" data-tab="gallery">사진 구경하기</button>'))+(done.length?'<section><h2>완료한 미션</h2>'+done.map(id=>missionCard(id,t)).join('')+'</section>':'')+leadTools();
  }
  if(state.phase==='vote'||state.phase==='reveal'){
   const voted=state.me.votedFor;
   return notice+(voted?nextBox('투표해 주셔서 고맙습니다',voted+'조 사진에 투표했습니다. 모든 참가자가 투표하거나 팀장이 투표를 마감하면 결과가 열립니다. <b>'+state.voteCount+'명</b> 참여','<button class="btn light full" data-tab="gallery">사진 더 보기</button>'):nextBox('가장 마음에 드는 사진은?','다른 조의 상황극 사진 한 장을 골라 주세요. 한 분이 한 표씩 투표합니다.','<button class="btn gold full" data-act="go-vote">사진 보고 투표하기</button>'))+leadTools()+progress(t);
  }
  return notice+finale()+'<button class="btn line full" data-tab="gallery">사진 갤러리 보기</button>';
 }
 function leadTools(){
  if(!state.me.lead)return '';
  if(state.phase==='play'&&state.canFinish)return '<section class="card"><h2>모든 참여 조의 미션 완료</h2><p>사진 선택과 교체를 모두 마쳤는지 확인한 후 투표를 열어 주세요.</p><button class="btn gold full" data-act="finish-missions">사진 투표 열기</button></section>';
  if(state.phase==='vote'&&state.canCloseVote)return '<section class="card"><p>현재 입장한 선생님들의 투표가 완료되었습니다. 아직 접속하지 않은 선생님이 없는지 확인해 주세요.</p><button class="btn gold full" data-act="close-vote">투표 마치고 결과 보기</button></section>';
  return '';
 }
 const back='<button type="button" class="back" data-act="back-home">'+icon('back')+'미션 목록</button>';
 function missionPage(t){
  const done=t.done.includes(mission),q=MISSIONS[mission],head='<div class="page-head"><small class="ko">'+q.meta+'</small><h1>'+q.title+'</h1></div>';
  const complete='<div class="complete">'+icon('check')+'<div><b>완료했습니다</b><span>우리 조에 100점이 반영되었습니다.</span></div></div>';
  if(mission==='walk')return back+head+(done?complete:'<section class="card"><h2>우리 조가 발견한 작은 유럽</h2><ol class="how"><li>정원을 걸으며 마음에 드는 장소 하나를 찾아보세요. 건물, 정원, 창밖 풍경 모두 좋아요.</li><li>왜 이곳을 골랐는지 조원들과 이야기하고, 원하면 기념사진을 남겨 보세요.</li><li>함께 탐색했다면 대표 한 분이 아래 버튼을 누르세요.</li></ol><p class="muted">사진은 내지 않아도 돼요. 추우면 카페 창밖 풍경도 좋아요.</p><button class="btn full" data-finish="walk">정원 탐색 완료 · 100점</button></section>');
  if(mission==='talk')return back+head+(done?complete+'<button class="btn line full" data-tab="board">보드에 붙이러 가기</button>':'<section class="card"><ol class="how"><li>좋아하는 여행지, 음식, 취미를 하나씩 이야기해 보세요.</li><li><b>모두의 공통점</b> 하나와 <b>두 명 이상의 공통점</b> 하나를 찾아보세요.</li><li>가장 뜻밖인 공통점은 포스트잇에 적어 보드에 붙여 주세요.</li></ol><button class="btn line full" data-note="common">포스트잇 쓰기</button><button class="btn full" data-finish="talk">공통점을 찾았어요 · 100점</button></section>');
  if(mission==='fourcut')return back+head+(done?complete+'<div class="single">'+tile({kind:'fourcut',n:t.number,v:t.revision},t)+'</div><button class="btn line full" data-act="booth">다시 촬영하고 네컷 바꾸기</button>':'<div class="frame-show"><canvas data-frame="0"></canvas><canvas data-frame="1"></canvas></div><section class="card"><ol class="how concepts">'+JadeFourcut.CONCEPTS.map(c=>'<li><b>'+c[0]+'</b><span>'+c[1]+'</span></li>').join('')+'</ol><button class="btn gold full" data-act="booth">사진관 열기</button></section>');
  return back+head+(done&&!replacePhoto?complete+photoStatus(t):photoForm(t));
 }
 function photoStatus(t){
  if(!t.hasPhoto)return '<section class="card"><p>사진 없이 완료했습니다.</p><button class="btn line full" data-act="photo-redo">사진 추가하기</button></section>';
  const running=t.generation==='running',it=resultItem(t);
  return (running?'<section class="card making"><div class="spinner"></div><div><b>AI가 장면을 만들고 있어요</b><p>1~3분쯤 걸립니다. 다른 미션을 먼저 하셔도 됩니다.</p></div></section>':t.generation==='failed'?'<section class="notice">AI 사진을 만들지 못해 원본 사진을 사용합니다.</section>':'')+'<div class="single">'+tile(it,t)+'</div>'+(state.apiReady&&t.shared&&t.aiConsent&&!running&&state.phase==='play'?'<div class="pair">'+(t.attempts<2?'<button class="btn line" data-act="ai-again">AI로 '+(t.kind==='ai'?'다시 ':'')+'만들기</button>':'')+(t.kind==='ai'?'<button class="btn line" data-act="original">원본으로 바꾸기</button>':'')+'</div>':'')+(!running?'<button class="btn line full" data-act="photo-redo">사진 다시 찍기 / 교체</button>':'');
 }
 function photoForm(t){
  return '<section class="theme"><small>우리 조의 장면</small><h2>'+esc(t.theme[0])+'</h2><p>'+esc(t.theme[1])+'</p></section><section class="card"><div class="photo-box '+(photo?'has':'')+'">'+(photo?'<img src="'+photo+'" alt="선택한 단체사진">':'<div class="photo-empty">'+icon('photo')+'<span>다 같이 나오게 가로로 한 장</span></div>')+'</div><div class="pair"><button type="button" class="btn '+(photo?'line':'')+'" data-act="photo-camera">'+(photo?'다시 찍기':'사진 찍기')+'</button><label class="btn line">앨범에서 선택<input type="file" accept="image/*" data-photo></label></div>'+
   (photo?'<p class="muted">왼쪽·오른쪽이 실제 모습과 같은지 확인하세요. <button type="button" class="link" data-act="photo-flip">좌우 바로잡기</button></p>':'')+
   (photo?'<div class="consent"><label class="tick"><input type="checkbox" data-c="consent"><span>조원 모두 사진 저장과 우리 조 열람에 동의합니다. <small>필수</small></span></label><label class="tick"><input type="checkbox" data-c="shared"><span>전체 갤러리 공개·저장과 투표 참여에 동의합니다. <small>선택</small></span></label><label class="tick"><input type="checkbox" data-c="ai" '+(state.apiReady?'':'disabled')+'><span>OpenAI로 사진을 보내 AI 장면으로 편집하는 데 동의합니다. <small>'+(state.apiReady?'선택 · 공개 동의 필요':'AI 키 미설정 또는 체험 모드 · 원본 사용')+'</small></span></label></div><button class="btn gold full" data-act="photo-submit">'+(replacePhoto?'교체 사진 제출 · 점수 유지':'사진 제출 · 100점')+'</button>':''+(preview?'<button class="btn line full" data-act="photo-sample">체험용 사진 사용</button>':'')+''+(replacePhoto?'':'<button class="link" data-act="photo-skip">사진 없이 참여하기</button>')+'')+'</section>';
 }
 function team(t){
  return '<section class="team-hero t'+t.number+'"><h1>'+t.number+'조</h1><p>'+t.count+'명이 함께합니다</p></section>'+(state.phase==='play'?progress(t):'')+'<section class="card"><ul class="people">'+[...t.members].sort((a,b)=>b.captain-a.captain).map(x=>'<li class="'+(x.captain?'captain':'')+'"><span class="avatar t'+t.number+'">'+esc(x.name.slice(-2))+'</span><div><b>'+esc(teacherName(x.name))+(x.name===state.me.name?' <i>나</i>':'')+'</b><span>'+(x.captain?'팀장':'팀원')+' · '+(x.connected?'입장함':'입장 전')+'</span></div>'+(x.connected&&x.name!==state.me.name&&!preview?'<button class="link" data-release="'+esc(x.name)+'">다시 접속 허용</button>':'')+'</li>').join('')+'</ul></section>'+
   (state.phase==='drawn'?'<section class="card"><h2>다른 조</h2><div class="other-teams">'+byNumber().filter(x=>x.number!==t.number).map(x=>'<div><b>'+x.number+'조</b><span>'+x.members.map(m=>esc(teacherName(m.name))).join(', ')+'</span></div>').join('')+'</div></section>':'')+
   (state.phase==='play'?'<button class="btn gold full" data-tab="home">우리 조 미션 열기</button>':'')+'<details class="card" data-keep="garden"><summary>제이드가든 안내</summary><p>숲속에 24개의 테마 정원이 이어집니다. 전체 산책로는 편도 40~60분이니, 오늘은 입구 가까운 정원만 둘러보셔도 충분합니다.</p><p>추울 때는 카페에서 쉬어 가세요. 운영 여부는 현장에서 확인해 주세요.</p></details>'+(preview?'':'<button class="link center-link" data-act="not-me">'+esc(teacherName(state.me.name))+'이 아니신가요?</button>');
 }

 // ---------- gallery ----------
 const resultItem=t=>t.hasResult&&(t.generation!=='running')||t.publicPhoto?{kind:'photo',n:t.number,v:t.revision}:{kind:'original',n:t.number,v:t.revision};
 function items(which){
  const own=state.me?.number;
  return byNumber().filter(t=>which==='fourcut'?t.publicFourcut||(t.number===own&&t.hasFourcut):t.publicPhoto||(t.number===own&&t.hasPhoto)).map(t=>({t,it:which==='fourcut'?{kind:'fourcut',n:t.number,v:t.revision}:resultItem(t)}));
 }
 const isPublic=(it,t)=>it.kind==='fourcut'?t.publicFourcut:t.shared!==undefined?t.shared:t.publicPhoto;
 const titleOf=(it,t)=>it.kind==='fourcut'?t.number+'조 인생네컷':t.number+'조 · '+t.theme[0];
 function tile(it,t){return '<button type="button" class="tile '+it.kind+'" data-open="'+it.kind+':'+t.number+'">'+img(it,titleOf(it,t))+'<span class="tile-cap"><b>'+t.number+'조</b>'+(it.kind==='fourcut'&&t.publicFourcut?'<span class="'+(t.liked?'liked':'')+'">'+icon('heart')+t.likes+' <i>댓글 '+t.comments.length+'</i></span>':'')+(isPublic(it,t)?'':'<span>'+icon('lock')+'우리 조만</span>')+'</span></button>'}
 function gallery(){
  const list=items(album),voting=state.phase==='vote'&&album==='photo',voted=state.me.votedFor;
  return '<div class="page-head"><h1>사진 갤러리</h1></div><div class="switch" role="tablist"><button type="button" role="tab" data-album-tab="fourcut" aria-selected="'+(album==='fourcut')+'">인생네컷</button><button type="button" role="tab" data-album-tab="photo" aria-selected="'+(album==='photo')+'">상황극 사진</button></div>'+
   (voting?'<section class="vote-bar"><b>'+(voted?voted+'조에 투표했습니다':'한 장을 골라 투표해 주세요')+'</b><span>'+(voted?state.voteCount+'명 참여':'우리 조 사진은 고를 수 없어요')+'</span></section>':'')+
   (list.length?'<div class="album '+album+'">'+list.map(({t,it})=>'<article>'+tile(it,t)+(it.kind!=='fourcut'?'<div class="scene-cap"><b>'+esc(t.theme[0])+'</b><span>'+(t.kind==='ai'?'AI 편집 사진':'원본 사진')+(state.phase==='results'&&t.votes!=null?' · '+t.votes+'표':'')+'</span></div>':'')+(voting&&t.publicPhoto&&t.number!==state.me.number?'<button class="btn full '+(voted===t.number?'':'gold')+'" data-vote="'+t.number+'" '+(voted?'disabled':'')+'>'+(voted===t.number?'내가 고른 사진':t.number+'조에 투표')+'</button>':'')+'</article>').join('')+'</div>':
    '<section class="empty">'+icon('gallery')+'<h2>아직 사진이 없어요</h2><p>'+(album==='photo'&&state.phase==='play'?'상황극 사진은 미션이 모두 끝나면<br>함께 공개됩니다.':'공개에 동의한 사진이<br>이곳에 모입니다.')+'</p></section>')+(album==='fourcut'&&list.length?'<p class="muted center">좋아요와 댓글은 순위에 영향을 주지 않습니다.</p>':'');
 }
 // Full-screen viewer with swipe, save, like and comments.
 let viewer=null;
 function openViewer(which,n){
  const kind=which==='fourcut'?'fourcut':'photo';const d=document.createElement('dialog');d.className='viewer';
  d.innerHTML='<header><b></b><button type="button" class="icon-btn" data-v="close" aria-label="닫기">✕</button></header><div class="stage"><img alt=""><button type="button" class="arrow prev" data-v="prev" aria-label="이전 사진">'+icon('back')+'</button><button type="button" class="arrow next-photo" data-v="next" aria-label="다음 사진">'+icon('next')+'</button></div><div class="viewer-body"><div class="viewer-actions"></div><div class="comments"></div><form><input name="body" maxlength="200" placeholder="따뜻한 한마디를 남겨 주세요" aria-label="댓글" autocomplete="off" required><button class="btn">등록</button></form></div>';
  document.body.append(d);let at=Math.max(0,items(kind).findIndex(x=>x.t.number===n)),shown='',x0=null,y0=0;
  const list=()=>items(kind),cur=()=>list()[at]||null,stage=$('.stage',d),pic=$('.stage img',d);
  const zoom=v=>{stage.classList.toggle('zoomed',v)};
  function draw(){
   const l=list();if(!l.length)return d.close();at=Math.min(at,l.length-1);const {t,it}=l[at],own=t.number===state.me?.number,social=it.kind==='fourcut'&&t.publicFourcut;
   $('header b',d).textContent=titleOf(it,t);$('.prev',d).hidden=at===0;$('.next-photo',d).hidden=at===l.length-1;
   if(shown!==key(it)){shown=key(it);zoom(false);pic.removeAttribute('src');pic.alt=titleOf(it,t);$('.viewer-body',d).scrollTop=0;const k=shown;getImage(it).then(v=>{if(k===shown){pic.src=v.url;draw()}},()=>{if(k===shown)pic.alt='사진을 불러오지 못했습니다'});for(const near of [l[at+1]])if(near)getImage(near.it).catch(()=>{})}
   const hit=images.get(key(it));
   $('.viewer-actions',d).innerHTML=(social?'<button type="button" class="like '+(t.liked?'on':'')+'" data-v="like" aria-pressed="'+!!t.liked+'">'+icon('heart')+'좋아요 '+t.likes+'</button>':'')+(hit?.canSave?'<button type="button" class="btn light" data-v="save">사진 저장</button>':'')+(own?'<button type="button" class="link light-link" data-v="share">'+(isPublic(it,t)?'우리 조만 보기로 바꾸기':'전체 갤러리에 공개하기')+'</button>':'');
   $('form',d).hidden=!social;$('.comments',d).innerHTML=social?t.comments.map(c=>'<div><p><b>'+esc(teacherName(c.name))+'</b>'+esc(c.body)+'</p>'+(c.mine?'<button type="button" class="link light-link" data-v="delete" data-id="'+esc(c.id)+'">삭제</button>':'')+'</div>').join('')||'<p class="first">첫 번째 댓글을 남겨 보세요.</p>':'';
  }
  const move=by=>{const n2=at+by;if(n2>=0&&n2<list().length){at=n2;draw()}};
  const does={close:()=>d.close(),prev:()=>move(-1),next:()=>move(1),
   like(){const {t}=cur();act('fourcut-like',{number:t.number,liked:!t.liked})},
   save(){const {t,it}=cur(),v=images.get(key(it));JadeSave.save(v.blob,'hanyoung-team'+t.number+'-'+(it.kind==='fourcut'?'fourcut':'photo')+'.jpg').then(r=>{if(r==='downloaded')toast('휴대폰에 저장했습니다.')},e=>toast(e.message,true))},
   async share(){const {t,it}=cur(),on=!isPublic(it,t);if(await ask(on?'모두에게 공개할까요?':'우리 조만 볼까요?',on?'조원 모두가 전체 공개와 저장에 동의했는지 확인해 주세요.':'다른 조에서는 더 이상 보이지 않습니다. 이미 저장한 사진은 회수할 수 없습니다.',on?'동의했어요, 공개하기':'우리 조만 보기'))act('photo-share',{kind:it.kind==='fourcut'?'fourcut':'photo',shared:on},on?'갤러리에 공개했습니다.':'우리 조만 볼 수 있습니다.')},
   async delete(b){if(await ask('댓글을 삭제할까요?','','삭제'))act('fourcut-comment-delete',{commentId:b.dataset.id})}};
  d.addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(b)does[b.dataset.v](b);else if(e.target===pic)zoom(!stage.classList.contains('zoomed'))});
  stage.addEventListener('touchstart',e=>{x0=e.touches.length===1&&!stage.classList.contains('zoomed')&&(window.visualViewport?.scale||1)<1.05?e.touches[0].clientX:null;y0=e.touches[0].clientY},{passive:true});
  stage.addEventListener('touchend',e=>{if(x0===null)return;const dx=e.changedTouches[0].clientX-x0,dy=e.changedTouches[0].clientY-y0;if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.5)move(dx<0?1:-1);x0=null},{passive:true});
  d.addEventListener('keydown',e=>{if(e.target.matches('input'))return;if(e.key==='ArrowLeft')move(-1);if(e.key==='ArrowRight')move(1)});
  $('form',d).onsubmit=async e=>{e.preventDefault();const input=e.target.elements.body,body=input.value.trim();if(!body||busy)return;const r=await act('fourcut-comment',{number:cur().t.number,body});if(r)input.value=''};
  d.addEventListener('close',()=>{d.remove();viewer=null});viewer={draw};d.showModal();draw();
 }

 // ---------- sticky-note board ----------
 const TOPICS={common:['우리 조 공통점','알고 보니 이런 게 닮았더라고요'],year:['2027년, 이건 꼭!','올해 하고 싶은 일, 해내고 싶은 일'],word:['동료에게 한마디','고마웠던 일, 응원하고 싶은 마음']};
 const note=(x,i)=>'<li class="note t'+x.number+' r'+(i%5)+(x.text.length>28?' long':'')+'"><p>'+esc(x.text)+'</p><footer><span>'+x.number+'조 '+esc(teacherName(x.name))+'</span>'+(x.mine?'<button type="button" data-peel="'+esc(x.id)+'" aria-label="내 포스트잇 떼기">떼기</button>':'')+'</footer></li>';
 function board(big=false){
  const all=state.board||[];
  return '<div class="page-head"><h1>포스트잇 보드</h1>'+(big?'':'<p class="muted">생각나는 대로 적어 붙여 주세요. 조마다 색이 달라요.</p>')+'</div><div class="board">'+Object.entries(TOPICS).map(([id,[title,hint]])=>{const list=all.filter(x=>x.topic===id);return '<section class="panel"><header><div><h2>'+title+'</h2><p>'+hint+'</p></div>'+(big?'':'<button type="button" class="stick" data-note="'+id+'">+ 붙이기</button>')+'</header>'+(list.length?'<ul class="notes">'+list.map(note).join('')+'</ul>':big?'':'<button type="button" class="ghost" data-note="'+id+'">첫 장을 붙여 보세요</button>')+'</section>'}).join('')+'</div>';
 }
 function writeNote(topic){
  const d=document.createElement('dialog'),n=state.me.number;d.className='sheet writer';
  d.innerHTML='<form><h2>'+TOPICS[topic][0]+'</h2><div class="note t'+n+'"><textarea name="text" maxlength="60" rows="4" required placeholder="'+TOPICS[topic][1]+'" aria-label="포스트잇 내용"></textarea><footer><span>'+n+'조 '+esc(teacherName(state.me.name))+'</span><output>0/60</output></footer></div><p>참가자 모두와 현장 화면에 이름과 함께 보여요.</p><button class="btn gold full">붙이기</button><button type="button" class="btn line full" value="close">취소</button></form>';
  const f=$('form',d),box=f.elements.text;
  box.oninput=()=>{$('output',d).textContent=box.value.length+'/60'};$('[value=close]',d).onclick=()=>d.close();
  f.onsubmit=async e=>{e.preventDefault();const text=box.value.trim();if(!text||busy)return;if(await act('note-add',{topic,text})){d.close();tab='board';mission='';render();toast('붙였습니다!')}};
  d.onclose=()=>d.remove();document.body.append(d);d.showModal();box.focus();
 }

 // ---------- ranking ----------
 const pendingTie=()=>state.tiebreak&&state.tiebreak.status!=='done';
 function tie(big=false){
  const t=state.tiebreak,open=t.status==='open',last=t.last,names=t.targets.map(n=>n+'조').join(' · ');
  const choice=(c,text)=>t.eligible&&!t.myAnswered&&!big?'<button type="button" class="choice c-'+c+'" data-answer="'+c+'"><i>'+c+'</i>'+esc(text)+'</button>':'<div class="choice c-'+c+'"><i>'+c+'</i>'+esc(text)+'</div>';
  return '<section class="tie"><small>동점 결승 · '+t.round+'라운드</small><h2>'+(open?'마음이 통하는 조는?':names+' 동점입니다')+'</h2>'+
   (open?(t.question?'<div class="tie-head"><span>'+t.answered+' / '+t.total+'명 선택</span><b data-tie>--</b></div><h3>'+esc(t.question[0])+'</h3><div class="choices">'+choice('A',t.question[1])+choice('B',t.question[2])+'</div><p>'+(t.myAnswered?'선택했습니다. 다른 분을 기다려 주세요.':t.eligible?'상의하지 말고 바로 골라 주세요!':names+' 선생님들이 고르고 있습니다.')+'</p>':'<div class="ready"><b data-tie>5</b><p>곧 문제가 나옵니다. 상의는 금지!</p></div>'):
    '<p>'+names+' 선생님들은 각자 휴대폰을 준비해 주세요. A와 B 중 하나를 고르고, 조원끼리 많이 일치할수록 이깁니다.</p>'+(state.canTieStart&&!big?'<button class="btn gold full" data-act="tie-start">'+t.round+'라운드 시작하기</button>':big?'':'<p class="muted-light">동점 조의 팀장이 시작합니다.</p>'))+
   (last&&!open?'<div class="tie-last">지난 라운드 '+Object.entries(last.scores).map(([n,r])=>'<span>'+n+'조 '+r.points+'점</span>').join('')+'</div>':'')+'</section>';
 }
 function finale(big=false){
  if(pendingTie())return tie(big);
  const at=n=>state.teams.filter(t=>t.rank===n),name=l=>l.map(t=>t.number+'조').join(' · '),first=at(1),second=at(2),rounds=state.tiebreak?.rounds||[];
  if(!first.length)return '';
  return '<section class="podium"><small>축하합니다!</small><div class="first t'+first[0].number+'"><span>1위</span><b>'+name(first)+'</b><em>'+first[0].score+'점 · '+first[0].votes+'표</em></div>'+(second.length?'<div class="second t'+second[0].number+'"><span>2위</span><b>'+name(second)+'</b><em>'+second[0].score+'점 · '+second[0].votes+'표</em></div>':'')+(rounds.length?'<p>'+(rounds.at(-1).draw?'세 번의 결승에도 비겨 추첨으로 정했습니다.':'A/B 결승으로 순위를 정했습니다.')+'</p>':'')+'</section>';
 }
 function ranking(big=false){
  const final=state.phase==='results'&&!pendingTie(),results=state.phase==='results';
  return '<div class="page-head"><h1>'+(final?'최종 순위':'현재 순위')+'</h1></div>'+(results?finale(big):'')+'<section class="ranks">'+state.teams.map(t=>'<div class="rank '+(t.number===state.me?.number?'mine':'')+(t.rank<=2&&t.score?' winner':'')+'"><span class="pos t'+t.number+'">'+(t.score||results?t.rank:'–')+'</span><div><b>'+t.number+'조'+(t.number===state.me?.number?' <i>우리 조</i>':'')+'</b><div class="steps">'+[0,1,2,3].map(i=>'<span class="'+(i<t.done.length?'on':'')+'"></span>').join('')+'</div></div><div class="score"><b>'+t.score+'</b><span>'+(t.votes!=null?t.votes+'표':t.done.length+'/4 완료')+'</span></div></div>').join('')+'</section><p class="muted center">미션 점수 → 사진 투표 수 → A/B 결승 순으로 정합니다.</p>';
 }

 // ---------- big screen ----------
 function screen(){
  const pics=state.teams.filter(t=>t.publicPhoto),foot='<p class="center"><button class="link" data-act="wall">'+(wall?'순위와 사진 보기':'포스트잇 보드 보기')+'</button> <button class="link" data-act="fullscreen">전체 화면</button></p>';
  if(wall)return '<main class="wide">'+board(true)+foot+'</main>';
  return '<main class="wide"><div class="page-head"><h1>한영외고 교직원 연수~!</h1></div>'+(state.phase==='lobby'||state.phase==='drawn'?'<section class="next"><h2>'+state.count+'명이 입장했습니다</h2><p>참가 링크에서 본인 이름을 선택해 주세요.</p></section>':'<div class="screen-cols"><div>'+ranking(true)+'</div>')+(pics.length?'<div class="album photo">'+byNumber().filter(t=>t.publicPhoto).map(t=>'<article><div class="tile">'+img({kind:'photo',n:t.number,v:t.kind},titleOf({},t))+'</div><div class="scene-cap"><b>'+t.number+'조 · '+esc(t.theme[0])+'</b></div></article>').join('')+'</div>':'')+(state.phase==='lobby'||state.phase==='drawn'?'':'</div>')+foot+'</main>';
 }

 // ---------- operator tools (same page, opened with ?manage and a password the server checks) ----------
 function managePage(){
  if(!admin||!state)return '<main><div class="page-head"><small class="ko">운영 도구</small><h1>비밀번호 확인</h1></div><section class="card"><form data-form="admin"><label for="pw">운영 비밀번호</label><input id="pw" type="password" required autocomplete="current-password"><button class="btn full">확인</button></form>'+(linkError?'<p class="warn">'+esc(linkError)+'</p>':'')+'</section></main>';
  const ph=state.phase,b=(a,t,cls='line')=>'<button class="btn full '+cls+'" data-op="'+a+'">'+t+'</button>';
  const waitingTie=state.tiebreak&&['waiting','between'].includes(state.tiebreak.status);
  const roster=state.roster||[],from=JSON.stringify(roster.map(({connected,...r})=>r));
  if(!draft||draftFrom!==from){draft=roster.map(({connected,...r})=>({...r}));draftFrom=from}
  const online=new Set(roster.filter(r=>r.connected).map(r=>r.name)),edit=['lobby','drawn','play'].includes(ph),teams=Math.max(6,...draft.map(x=>x.number||0));
  const box=(id,title,html)=>'<details class="card" data-keep="'+id+'"><summary>'+title+'</summary>'+html+'</details>';
  return '<main><div class="page-head"><small class="ko">'+(practice?'연습 데이터':'현장 데이터')+'</small><h1>운영 도구</h1></div><section class="next"><small>현재 단계</small><h2>'+PHASE[ph]+'</h2><p>'+state.count+(state.expectedCount?' / '+state.expectedCount:'')+'명 입장 · '+state.teams.filter(t=>t.done.length===4).length+' / '+state.teams.length+'조 미션 완료 · '+state.voteCount+'표</p></section><section class="card"><h2>진행</h2><p class="muted">평소에는 자동으로 넘어갑니다. 필요할 때만 사용하세요.</p>'+
   (ph==='lobby'&&!roster.length?b('draw','팀 나누기',''):'')+(ph==='drawn'?b('start','미션 열기',''):'')+(ph==='play'?b('finish','미션 마치고 투표 열기',''):'')+(ph==='vote'?b('close-vote','투표 마치고 결과 보기',''):'')+(waitingTie?b('tie-start','A/B 결승 시작',''):'')+(['play','vote','results'].includes(ph)?b('back','이전 단계로 돌아가기'):'')+'</section>'+
   (roster.length?box('people','참가자와 팀 편성 ('+roster.filter(r=>r.included).length+'명)','<p class="muted">'+(edit?'조와 팀장을 바꾼 뒤 저장하세요.':'투표가 시작되어 편성을 바꿀 수 없습니다.')+'</p><div class="plan">'+[...draft].sort((a,c)=>(a.number||99)-(c.number||99)||c.captain-a.captain).map(x=>'<div><b>'+esc(teacherName(x.name))+'</b><select data-plan="'+esc(x.name)+'" aria-label="'+esc(teacherName(x.name))+' 조" '+(edit?'':'disabled')+'><option value="">불참</option>'+Array.from({length:teams},(_,i)=>'<option value="'+(i+1)+'" '+(x.included&&x.number===i+1?'selected':'')+'>'+(i+1)+'조</option>').join('')+'</select><label><input type="radio" name="cap'+x.number+'" data-captain="'+esc(x.name)+'" '+(x.captain?'checked':'')+' '+(edit&&x.included?'':'disabled')+'>팀장</label>'+(online.has(x.name)?'<button class="link" data-op="person-release" data-name="'+esc(x.name)+'">접속 해제</button>':'<span class="muted">입장 전</span>')+'</div>').join('')+'</div>'+(edit?b('plan-save','편성 저장','')+(ph!=='play'?b('plan-auto','무작위로 다시 편성'):'')+'<form data-form="roster"><label for="extra">당일 참가자 추가</label><input id="extra" maxlength="30" required><button class="btn line full">명단에 추가</button></form>':'')):'')+
   box('photos','사진과 미션 관리','<p class="muted">미션을 초기화하면 그 미션의 점수와 사진이 삭제되고 조가 다시 할 수 있습니다.</p>'+byNumber().map(t=>'<div class="op-team"><h3>'+t.number+'조 · '+t.score+'점</h3>'+(t.hasPhoto||t.hasFourcut?'<div class="op-photos">'+(t.hasPhoto?tile(resultItem(t),t):'')+(t.hasFourcut?tile({kind:'fourcut',n:t.number},t):'')+'</div>':'')+'<div class="chips">'+(t.hasResult&&t.shared?'<button data-op="photo-hide" data-n="'+t.number+'" data-kind="photo" data-hidden="'+(t.approved?1:'')+'">상황극 '+(t.approved?'숨기기':'다시 공개')+'</button>':'')+(t.publicFourcut?'<button data-op="photo-hide" data-n="'+t.number+'" data-kind="fourcut" data-hidden="1">네컷 숨기기</button>':'')+t.done.map(m=>'<button data-op="mission-reset" data-n="'+t.number+'" data-m="'+m+'">'+MISSIONS[m].title+' 초기화</button>').join('')+'</div>'+(t.comments||[]).map(c=>'<div class="op-comment"><span><b>'+esc(teacherName(c.name))+'</b> '+esc(c.body)+'</span><button class="link" data-op="comment-delete" data-id="'+esc(c.id)+'">삭제</button></div>').join('')+'</div>').join(''))+
   box('board','포스트잇 관리 ('+(state.board||[]).length+'장)',(state.board||[]).map(x=>'<div class="op-comment"><span><b>'+x.number+'조 '+esc(teacherName(x.name))+'</b> '+esc(x.text)+'</span><button class="link" data-op="comment-delete" data-id="'+esc(x.id)+'">떼기</button></div>').join('')||'<p class="muted">아직 붙은 포스트잇이 없습니다.</p>')+
   box('notice','안내 문구','<form data-form="announce"><label for="msg">모든 참가자의 미션 화면에 표시됩니다</label><textarea id="msg" maxlength="180" rows="2">'+esc(state.announcement)+'</textarea><button class="btn full">저장</button></form>')+
   (practice?'':box('link','참가 링크','<p class="muted">새 링크를 만들면 이전에 공유한 링크는 더 이상 쓸 수 없습니다.</p>'+b('invite-new','새 참가 링크 만들기')+'<div id="invite-out"></div>'))+
   box('data','데이터 점검과 초기화',b('audit','남아 있는 데이터 확인')+(auditData?auditTable():'')+'<hr><p class="warn">초기화하면 '+(practice?'연습':'현장')+' 참가 기록, 점수, 사진, 투표, 좋아요, 댓글, 포스트잇이 삭제되며 되돌릴 수 없습니다. 참가 예정 명단과 팀 편성, 참가 링크는 유지됩니다.</p>'+b('reset',(practice?'연습':'현장')+' 기록 초기화','danger'))+
   '<p class="center"><a class="link" href="?manage'+(practice?'':'&mode=demo')+'">'+(practice?'현장':'연습')+' 데이터로 전환</a> · <a class="link" href="./'+(practice?'?mode=demo':'')+'">참가자 화면</a> · <button class="link" data-op="logout">잠그기</button></p></main>';
 }
 function auditTable(){
  const names={field:'현장',practice:'연습',demo:'이전 연습'},rows=[['roster','예정 명단'],['included','참여 예정'],['people','입장 기록'],['missions','완료 미션'],['photos','상황극 사진'],['fourcuts','인생네컷'],['votes','투표'],['likes','좋아요'],['comments','댓글'],['notes','포스트잇']];
  return '<table><thead><tr><th></th>'+auditData.audit.map(a=>'<th>'+names[a.mode]+'</th>').join('')+'</tr></thead><tbody><tr><td>단계</td>'+auditData.audit.map(a=>'<td>'+PHASE[a.phase]+'</td>').join('')+'</tr>'+rows.map(([k,n])=>'<tr><td>'+n+'</td>'+auditData.audit.map(a=>'<td>'+a[k]+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+(auditData.fieldPeople.length?'<p class="muted">현장 입장 기록: '+auditData.fieldPeople.map(p=>esc(teacherName(p.name))+' ('+new Date(p.created_at).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})+')').join(', ')+'</p>':'');
 }
 function readPlan(){for(const s of $$('[data-plan]')){const x=draft.find(r=>r.name===s.dataset.plan);x.included=!!s.value;x.number=s.value?+s.value:null}
  const caps=new Set($$('[data-captain]:checked').map(r=>r.dataset.captain));for(const x of draft)x.captain=x.included&&caps.has(x.name);
  for(const n of new Set(draft.filter(x=>x.included).map(x=>x.number))){const m=draft.filter(x=>x.included&&x.number===n),c=m.filter(x=>x.captain);c.slice(1).forEach(x=>x.captain=false);if(!c.length)m[0].captain=true}}
 const OPS={
  'person-release':b=>[teacherName(b.dataset.name)+'의 접속을 해제할까요?','다른 휴대폰에서 다시 이름을 선택할 수 있습니다.',{name:b.dataset.name}],
  start:()=>['미션을 열까요?','각 조가 자유롭게 진행합니다.',{}],finish:()=>['미션을 마칠까요?','마치지 못한 미션은 점수에 반영되지 않습니다.'],'close-vote':()=>['투표를 마칠까요?',''],back:()=>['이전 단계로 돌아갈까요?','제출한 기록은 그대로 남습니다.'],
  'plan-auto':()=>['무작위로 다시 편성할까요?','지금 편성은 사라집니다.'],'plan-save':()=>{readPlan();return [null,null,{plan:draft}]},
  'photo-hide':b=>[null,null,{number:+b.dataset.n,kind:b.dataset.kind,hidden:!!b.dataset.hidden}],
  'mission-reset':b=>[b.dataset.n+'조 '+MISSIONS[b.dataset.m].title+' 미션을 초기화할까요?','100점과 제출한 사진이 삭제됩니다. 되돌릴 수 없습니다.',{number:+b.dataset.n,mission:b.dataset.m}],
  'comment-delete':b=>['이 글을 삭제할까요?','',{commentId:b.dataset.id}],'invite-new':()=>['새 참가 링크를 만들까요?','이전에 공유한 링크는 바로 쓸 수 없게 됩니다.'],draw:()=>[],extend:()=>[],'tie-start':()=>[],audit:()=>[]
 };
 async function operate(b){
  const a=b.dataset.op;
  if(a==='logout'){admin='';store(ADMIN,null,true);state=null;return render()}
  if(a==='reset'){const v=prompt('되돌릴 수 없습니다. 계속하려면 ‘초기화’를 입력하세요.');if(v===null)return;if(await act('reset',{confirm:v.trim()},'초기화했습니다.')){auditData=null;images.clear();render()}return}
  const [title,text,data={}]=OPS[a](b);if(title&&!await ask(title,text,'계속'))return;
  const r=await act(a,data,a==='audit'?'':'처리했습니다.');if(!r)return;
  if(a==='audit'){auditData=r;render()}
  if(r.invite){const url=location.origin+'/#join='+r.invite;$('#invite-out').innerHTML='<p>이 링크를 단체 대화방에 공유하세요. 다시 볼 수 없으니 꼭 보관해 주세요.</p><textarea readonly rows="3">'+esc(url)+'</textarea><button type="button" class="btn full">링크 복사</button>';$('#invite-out button').onclick=()=>navigator.clipboard.writeText(url).then(()=>toast('링크를 복사했습니다.'),()=>$('#invite-out textarea').select())}
 }

 // ---------- render ----------
 function view(){
  if(manage)return managePage();
  if(!state)return welcome();
  if(show)return screen();
  if(!state.me)return entrance();
  const t=mine();
  if(!t)return topbar()+'<main><section class="card center"><h2>환영합니다</h2><p><b>'+esc(teacherName(state.me.name))+'</b></p><p>팀이 정해지면 이 화면이 바로 바뀝니다.<br>지금 '+state.count+'명이 입장했습니다.</p>'+(practice&&state.phase==='lobby'?'<button class="btn full" data-act="draw" '+(state.count<2?'disabled':'')+'>연습 팀 나누기</button>'+(state.count<2?'<p class="muted">두 명 이상 입장해야 합니다. 다른 휴대폰에서도 들어와 주세요.</p>':''):'')+'</section></main>';
  return topbar(t)+'<main>'+(tab==='team'?team(t):tab==='gallery'?gallery():tab==='rank'?ranking():tab==='board'?board():home(t))+(practice?'<button class="link center-link" data-act="practice-reset">연습 기록 초기화</button>':preview?'<a class="link center-link" href="./?mode=preview">체험 처음부터 다시 하기</a>':'')+'</main>'+nav();
 }
 function phaseMoved(){
  const p=state.phase==='reveal'?'vote':state.phase;
  if(lastPhase&&lastPhase!==p){mission='';replacePhoto=false;photo=null;if(p!=='drawn'&&!manage&&!show){tab='home';toast({play:'미션이 시작되었습니다!',vote:'사진 투표가 열렸습니다!',results:'결과가 나왔습니다!'}[p]||'');scrollTo(0,0)}if(p==='vote')album='photo'}
  else if(!lastPhase&&p==='vote')album='photo';
  lastPhase=p;
 }
 function render(){
  const keep=new Map($$('[data-keep]').map(x=>[x.dataset.keep,x.open])),checks=new Map($$('[data-c]').map(x=>[x.dataset.c,x.checked])),y=scrollY;
  document.body.className=(busy?'busy ':'')+(show?'show':manage?'manage':state?.me?'in':'out');
  root.innerHTML=(offline&&state?'<div class="offline">연결이 끊겼습니다. 다시 연결하는 중…</div>':'')+view();dirty=false;
  $$('[data-keep]').forEach(x=>{if(keep.has(x.dataset.keep))x.open=keep.get(x.dataset.keep)});$$('[data-c]').forEach(x=>{if(checks.has(x.dataset.c))x.checked=checks.get(x.dataset.c)});
  scrollTo(0,y);loadImages(root);clock();
  const frames=$$('canvas[data-frame]');if(frames.length)JadeFourcut.fontsReady().then(()=>frames.forEach(c=>c.isConnected&&JadeFourcut.paint(c,+c.dataset.frame,state.me?.number||1,[],.35)));
  viewer?.draw();
 }
 function clock(){
  const t=state?.tiebreak;if(t?.status==='open')$$('[data-tie]').forEach(e=>{const s=Math.max(0,Math.ceil((Date.parse(t.question?t.deadline:t.opensAt)-now())/1000));e.textContent=s;if(t.question&&!s)$$('[data-answer]').forEach(b=>b.disabled=true);if(!t.question&&!s)refresh()});
 }
 const typing=()=>root.contains(document.activeElement)&&document.activeElement.matches('input:not([type=checkbox]):not([type=radio]):not([type=file]),textarea,select');
 async function refresh(force=false){
  if(loading){if(force){await loading;return refresh()}return}
  if(!preview&&(manage?!admin:!code)){render();return}
  let done;loading=new Promise(r=>done=r);
  try{
   const {serverTime,...v}=await api('status');offset=Date.parse(serverTime)-Date.now();const sig=JSON.stringify(v),changed=sig!==seen||offline;
   state=v;seen=sig;offline=false;linkError='';phaseMoved();
   if(changed||force||dirty){if(typing()&&!force)dirty=true;else render()}
  }catch(e){
   if(e.status===401||e.status===429){linkError=e.message;state=null;seen='';if(manage){admin='';store(ADMIN,null,true)}else{code='';store(INVITE,null);store(CODE,null)}render()}
   else if(!offline){offline=true;if(!typing())render()}
  }finally{loading=false;done()}
 }

 // ---------- actions ----------
 async function join(name){
  if(busy)return;busy=true;document.body.classList.add('busy');
  // The credential is stored before the request: if the answer is lost, the next try is recognised as the same phone.
  if(cred?.pending!==name)setCred({id:uuid(),token:hex(32),pending:name});
  try{const r=await api('join',{name});setCred({id:r.id||cred.id,token:cred.token});await refresh(true)}
  catch(e){if(!e.network)setCred(null);await refresh(true);if(!state?.me)toast(e.network?'연결이 불안정합니다. 이름을 한 번 더 눌러 주세요.':e.message,true)}
  // the server may have accepted the name even if its answer was lost
  finally{busy=false;document.body.classList.remove('busy')}
  if(state?.me){tab='team';search='';render();scrollTo(0,0)}
 }
 // Draw the camera frame as delivered, without the mirror transform used by selfie previews.
 function cameraJPEG(source,w,h,flip=false){
  if(!w||!h)throw Error('사진을 다시 찍어 주세요.');
  const c=document.createElement('canvas'),s=Math.min(1,1600/Math.max(w,h));c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));
  const g=c.getContext('2d');if(flip){g.translate(c.width,0);g.scale(-1,1)}g.drawImage(source,0,0,c.width,c.height);
  for(const q of [.85,.72,.58,.42]){const d=c.toDataURL('image/jpeg',q);if(d.length<=1150000)return d}
  throw Error('사진이 너무 큽니다. 다른 사진을 선택해 주세요.');
 }
 async function compress(file){
  if(!file||file.size>35*1024*1024)throw Error('사진이 너무 큽니다. 다른 사진을 선택해 주세요.');
  const u=URL.createObjectURL(file);
  try{const im=new Image();im.src=u;await im.decode();return cameraJPEG(im,im.naturalWidth,im.naturalHeight)}
  catch(e){throw e.message?.startsWith('사진')?e:Error('사진을 열 수 없습니다. JPG 또는 PNG 사진을 선택해 주세요.')}finally{URL.revokeObjectURL(u)}
 }
 function openPhotoCamera(){
  const team=state.me?.number,d=document.createElement('dialog');d.className='sheet ai-camera';
  d.innerHTML='<h2>AI 상황극 사진 촬영</h2><video autoplay muted playsinline aria-label="좌우 반전 없는 카메라 미리보기"></video><p role="status" aria-live="polite">카메라를 켜는 중입니다…</p><div class="pair"><button type="button" class="btn line" data-camera="switch" disabled>카메라 전환</button><button type="button" class="btn gold" data-camera="shoot" disabled>사진 찍기</button></div><label class="btn line full">휴대폰 카메라로 찍기<input type="file" accept="image/*" capture="environment" data-camera="native"></label><button type="button" class="btn line full" data-camera="close">닫기</button>';
  const video=$('video',d),status=$('[role=status]',d),shoot=$('[data-camera=shoot]',d),swap=$('[data-camera=switch]',d),native=$('[data-camera=native]',d);
  let stream=null,run=0,closed=false,facing='environment';
  const stop=()=>{const s=stream;stream=null;if(s)s.getTracks().forEach(t=>t.stop());video.srcObject=null};
  const enabled=ok=>{shoot.disabled=!ok;swap.disabled=!ok};
  const valid=()=>state?.me?.number===team&&state.phase==='play'&&mission==='photo';
  function close(){if(d.open)d.close()}
  async function start(){
   const id=++run;stop();enabled(false);status.textContent='카메라를 켜는 중입니다…';
   try{
    if(!navigator.mediaDevices?.getUserMedia)throw Error('unsupported');
    const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:facing},width:{ideal:1280},height:{ideal:960}},audio:false});
    if(closed||id!==run||!d.open){s.getTracks().forEach(t=>t.stop());return}
    stream=s;video.srcObject=s;await video.play();
    if(closed||id!==run||!d.open)return;
    s.getVideoTracks()[0].onended=()=>{if(stream===s){stop();enabled(false);status.textContent='카메라 연결이 끊겼습니다. 휴대폰 카메라를 사용해 주세요.'}};
    enabled(true);status.textContent='실제 좌우 방향 그대로 촬영합니다.';
   }catch{if(!closed&&id===run){stop();enabled(false);status.textContent='카메라 권한을 확인하거나 아래 휴대폰 카메라로 찍어 주세요.'}}
  }
  function accept(jpeg){if(!valid()){close();return toast('미션 화면을 다시 열어 주세요.',true)}photo=jpeg;close();render()}
  shoot.onclick=()=>{try{accept(cameraJPEG(video,video.videoWidth,video.videoHeight))}catch(e){status.textContent=e.message}};
  swap.onclick=()=>{facing=facing==='environment'?'user':'environment';start()};
  native.addEventListener('click',()=>{++run;stop();enabled(false);status.textContent='휴대폰 카메라에서 찍은 사진을 확인해 주세요.'});
  native.addEventListener('cancel',()=>{if(!closed&&d.open)start()});
  native.addEventListener('change',async()=>{const f=native.files[0];if(!f)return;try{const jpeg=await compress(f);if(!closed&&d.open)accept(jpeg)}catch(e){status.textContent=e.message}});
  $('[data-camera=close]',d).onclick=close;
  const pagehide=()=>{++run;stop();close()};
  d.onclose=()=>{closed=true;++run;stop();removeEventListener('pagehide',pagehide);d.remove()};
  addEventListener('pagehide',pagehide);document.body.append(d);d.showModal();start();
 }
 function makeAI(){   // runs on the server even if this phone is closed; a failure falls back to the original photo
  api('generate',{}, {long:true}).then(r=>{toast(r.fallback?'AI 사진을 만들지 못해 원본 사진을 사용합니다.':'AI 사진이 완성되었습니다!');refresh(true)},e=>{if(!e.network)toast(e.message,true);refresh(true)});setTimeout(()=>refresh(true),1200);
 }
 const ACTS={
  external:()=>JadeSave.openExternal(),
  async start(){act('start')},
  async 'finish-missions'(){if(await ask('사진 투표를 열까요?','모든 조가 사진 선택과 교체를 마쳤는지 확인해 주세요. 투표가 열리면 미션 사진을 바꿀 수 없습니다.','투표 열기'))act('finish-missions')},
  async 'close-vote'(){if(await ask('결과를 볼까요?','아직 접속하지 않은 분이 없는지 확인해 주세요. 투표가 끝나고 순위가 공개됩니다.','결과 보기'))act('close-vote')},
  'tie-start':async()=>{if(await ask('결승을 시작할까요?','동점인 조의 선생님들이 모두 휴대폰을 들고 있는지 확인해 주세요. 5초 뒤 문제가 나옵니다.','시작하기'))act('tie-start')},
  draw:()=>act('draw'),'go-vote'(){tab='gallery';album='photo';render();scrollTo(0,0)},'back-home'(){mission='';replacePhoto=false;photo=null;render();scrollTo(0,0)},
  async booth(){const n=state.me.number,t=mine(),replace=t.done.includes('fourcut'),revision=t.revision;if(replace&&!await ask('네컷을 다시 만들까요?','새 사진으로 교체하면 이전 네컷의 좋아요와 댓글은 초기화됩니다. 100점은 그대로 유지됩니다.','다시 촬영'))return;JadeFourcut.open({team:n,sample:preview,draftKey:'jw-booth-'+mode+'-'+n,onSubmit:async(jpeg,shared)=>{
    try{await api('mission',{mission:'fourcut',jpeg,consent:true,shared,replace,revision})}catch(e){if(e.network){await refresh(true);if(replace||!mine()?.done.includes('fourcut'))throw e}else throw e}   // the answer may be lost although the photo arrived
    mission='';toast(replace?'인생네컷을 바꿨습니다 · 점수 유지':'인생네컷을 제출했습니다 · +100점');await refresh(true);scrollTo(0,0)}})},
  'photo-camera'(){openPhotoCamera()},
  async 'photo-flip'(){const before=photo;if(!before)return;try{const im=new Image();im.src=before;await im.decode();if(photo!==before||mission!=='photo')return;photo=cameraJPEG(im,im.naturalWidth,im.naturalHeight,true);render()}catch(e){toast(e.message,true)}},
  'photo-redo'(){replacePhoto=true;replaceRevision=mine().revision;photo=null;render()},
  async 'photo-submit'(){
   const c=k=>$('[data-c="'+k+'"]').checked;if(!c('consent'))return toast('조원 모두의 동의를 먼저 확인해 주세요.',true);if(c('ai')&&!c('shared'))return toast('AI 사진은 전체 공개에 동의한 경우에만 만들 수 있습니다.',true);
   if(!await ask('이 사진을 제출할까요?',replacePhoto?'이전 사진을 교체합니다. 점수는 그대로 유지됩니다.':'조마다 한 장만 제출할 수 있습니다.','제출하기'))return;
   const r=await act('mission',{mission:'photo',jpeg:photo,consent:true,shared:c('shared'),aiConsent:c('ai'),replace:replacePhoto,revision:replaceRevision},replacePhoto?'사진을 교체했습니다 · 점수 유지':'사진을 제출했습니다 · +100점');
   if(r||!replacePhoto&&mine()?.done.includes('photo')){photo=null;replacePhoto=false;if(r?.ai)makeAI();render();scrollTo(0,0)}},
  async 'photo-skip'(){if(await ask('사진 없이 완료할까요?','점수는 같지만 사진 투표에는 참여하지 않습니다.','사진 없이 완료'))if(await act('mission',{mission:'photo',skip:true},'완료했습니다 · +100점')){mission='';render()}},
  async 'photo-sample'(){try{photo=await compress(await (await fetch('./poses.webp')).blob());render()}catch(e){toast(e.message,true)}},
  async 'ai-again'(){if(await ask('AI 사진을 만들까요?','조마다 두 번까지 만들 수 있습니다.','만들기'))makeAI()},
  async original(){if(await ask('원본 사진으로 바꿀까요?','만들어진 AI 사진은 사라집니다.','원본 사용'))act('photo-original',{},'원본 사진으로 바꿨습니다.')},
  async 'not-me'(){if(await ask('이름을 다시 선택할까요?','지금 이름의 접속이 해제되고, 이름 선택 화면으로 돌아갑니다.','다시 선택')){if(await act('release')){setCred(null);await refresh(true);scrollTo(0,0)}}},
  async 'practice-reset'(){if(await ask('연습 기록을 모두 지울까요?','연습에 참여한 모든 휴대폰이 처음으로 돌아갑니다. 현장 기록에는 영향이 없습니다.','초기화')){if(await act('reset',{confirm:'초기화'},'연습을 처음부터 시작합니다.')){setCred(null);images.clear();tab='home';refresh(true)}}},
  wall(){wall=!wall;render();scrollTo(0,0)},
  fullscreen(){document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.()}
 };
 root.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;const s=b.dataset;
  if(s.act)return ACTS[s.act]();if(s.op)return operate(b);
  if(s.tab){tab=s.tab;mission='';replacePhoto=false;photo=null;render();return scrollTo(0,0)}
  if(s.mission){mission=s.mission;replacePhoto=false;photo=null;render();return scrollTo(0,0)}
  if(s.note)return writeNote(s.note);
  if(s.peel){if(await ask('포스트잇을 뗄까요?','','떼기'))act('fourcut-comment-delete',{commentId:s.peel},'떼었습니다.');return}
  if(s.albumTab){album=s.albumTab;return render()}
  
  if(s.open){const [k,n]=s.open.split(':');return openViewer(k,+n)}
  if(s.name){if(s.joined!==undefined)return ask(teacherName(s.name)+'은 이미 입장했습니다','휴대폰을 바꾸셨다면 같은 조 선생님의 ‘우리 조’ 화면에서 ‘다시 접속 허용’을 눌러 달라고 해 주세요.','알겠습니다','닫기');if(await ask(teacherName(s.name)+'이신가요?','본인 이름이 맞는지 확인해 주세요.','네, 입장할게요','다시 고르기'))join(s.name);return}
  if(s.release){if(await ask(teacherName(s.release)+'의 접속을 풀까요?','다른 휴대폰에서 다시 이름을 고를 수 있습니다. 투표와 댓글은 그대로 남습니다.','접속 풀기'))act('release',{name:s.release},'이제 이름을 다시 선택할 수 있습니다.');return}
  if(s.finish){if(await ask('함께 미션을 마쳤나요?','완료하면 우리 조에 100점이 반영됩니다.','완료했어요','아직이에요'))if(await act('mission',{mission:s.finish},'미션 완료 · +100점')){mission='';render();scrollTo(0,0)}return}
  if(s.vote){if(await ask(s.vote+'조에 투표할까요?','한 번 투표하면 바꿀 수 없습니다.','투표하기'))act('vote',{number:+s.vote},'투표했습니다. 고맙습니다!');return}
  if(s.answer){$$('[data-answer]').forEach(x=>x.disabled=true);act('tie-answer',{round:state.tiebreak.round,choice:s.answer})}
 });
 root.addEventListener('input',e=>{if(e.target.id==='search'){search=e.target.value;$('.names').innerHTML=nameGrid()}});
 root.addEventListener('change',async e=>{if(e.target.matches('[data-photo]')){const f=e.target.files[0];if(!f)return;try{photo=await compress(f);render()}catch(x){toast(x.message,true)}}});
 root.addEventListener('focusout',()=>setTimeout(()=>{if(dirty&&!typing())render()},300));
 root.addEventListener('submit',e=>{
  e.preventDefault();const f=e.target,v=f.querySelector('input,textarea').value.trim();document.activeElement?.blur();
  ({code(){code=v.toUpperCase();store(CODE,code);refresh(true)},join(){join(v)},admin(){admin=v;store(ADMIN,v,true);refresh(true)},roster(){act('roster-add',{name:v},'추가했습니다.')},announce(){act('announce',{message:v},'안내를 저장했습니다.')}})[f.dataset.form]();
 });
 addEventListener('online',()=>refresh(true));addEventListener('hashchange',()=>{if(/#join=/.test(location.hash))location.reload()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
 render();refresh(true);setInterval(clock,500);
 (function poll(){const t=state?.tiebreak,wait=preview?60000:t?.status==='open'?1200:t&&t.status!=='done'||state?.phase==='vote'?2500:state?.phase==='results'?10000:4000;setTimeout(async()=>{if(!document.hidden&&!busy)await refresh();poll()},wait+Math.random()*400)})();
})();
