'use strict';
// Saving pictures on phones: iPhone uses the share sheet, Android downloads, in-app browsers get a long-press screen.
window.JadeSave=(()=>{
 const ua=navigator.userAgent;
 const iOS=/iPhone|iPad|iPod/.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const inApp=/KAKAOTALK|NAVER\(|Instagram|FBAN|FBAV|Line\/|DaumApps/i.test(ua),kakao=/KAKAOTALK/i.test(ua);
 function openExternal(url=location.href){
  if(kakao)location.href='kakaotalk://web/openExternal?url='+encodeURIComponent(url);
  else if(/Android/.test(ua))location.href='intent://'+url.replace(/^https?:\/\//,'').replace(/#/,'%23')+'#Intent;scheme=https;end';
 }
 function toBlob(src){
  const [head,body]=src.split(',',2);
  return new Blob([Uint8Array.from(atob(body),x=>x.charCodeAt(0))],{type:head.slice(5,head.indexOf(';'))});
 }
 const toDataUrl=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(blob)});
 async function longPress(blob){
  const src=await toDataUrl(blob),d=document.createElement('dialog');d.className='hold-dialog';
  d.innerHTML='<p><b>사진을 길게 눌러 저장하세요</b><span>‘이미지 저장’ 또는 ‘사진 앱에 추가’를 선택합니다.</span></p><img alt="저장할 사진"><button type="button" class="btn light">닫기</button>';
  d.querySelector('img').src=src;d.querySelector('button').onclick=()=>d.close();d.addEventListener('close',()=>d.remove());
  document.body.append(d);d.showModal();
 }
 function download(blob,name){
  const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.rel='noopener';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
 }
 // Resolves to 'shared', 'downloaded', 'hold' or 'cancelled'. Call directly from a tap: the share sheet needs the gesture.
 async function save(blob,name){
  const image=blob.type.startsWith('image/');
  if(iOS||inApp){
   const file=new File([blob],name,{type:blob.type});
   if(navigator.canShare?.({files:[file]})){
    try{await navigator.share({files:[file]});return 'shared'}catch(e){if(e.name==='AbortError')return 'cancelled'}
   }
   if(image){await longPress(blob);return 'hold'}
   if(inApp)throw Error('이 화면에서는 동영상을 저장할 수 없습니다. Safari 또는 Chrome에서 열어 주세요.');
  }
  download(blob,name);return 'downloaded';
 }
 return {save,toBlob,inApp,kakao,iOS,openExternal};
})();
