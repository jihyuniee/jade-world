'use strict';
(()=>{
 let active=null;
 function valid(src){
  return typeof src==='string'&&(/^(data:image\/(jpeg|png|webp);base64,|blob:)/.test(src)||/^\.?\/[\w.-]+\.(webp|jpg|jpeg|png)$/i.test(src));
 }
 function fileName(name){return String(name||'jade-world-photo.jpg').replace(/[^\w.\-가-힣]/g,'-')}
 function download(src,name){
  if(!valid(src))throw Error('사진을 먼저 불러와 주세요.');
  let url=src,temp=false;
  if(src.startsWith('data:')){
   const [header,body]=src.split(',',2);
   const bytes=Uint8Array.from(atob(body),x=>x.charCodeAt(0));
   url=URL.createObjectURL(new Blob([bytes],{type:header.slice(5,header.indexOf(';'))}));temp=true;
  }
  const a=document.createElement('a');a.href=url;a.download=fileName(name);a.rel='noopener';document.body.append(a);a.click();a.remove();
  if(temp)setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 function open({src,title='사진',name='jade-world-photo.jpg',canSave=true}){
  if(!valid(src))throw Error('사진을 먼저 불러와 주세요.');
  if(active?.isConnected)active.close();
  const dialog=document.createElement('dialog');dialog.className='photo-dialog';dialog.setAttribute('aria-label',title);
  const top=document.createElement('div');top.className='photo-dialog-head';
  const heading=document.createElement('h2');heading.textContent=title;
  const close=document.createElement('button');close.className='outline compact';close.textContent='닫기';top.append(heading,close);
  const viewport=document.createElement('div');viewport.className='photo-dialog-view';viewport.tabIndex=0;viewport.setAttribute('aria-label','확대한 사진 이동 영역');
  const pic=document.createElement('img');pic.src=src;pic.alt=title;viewport.append(pic);
  const controls=document.createElement('div');controls.className='photo-dialog-tools';
  const minus=document.createElement('button');minus.className='outline compact';minus.textContent='−';minus.setAttribute('aria-label','축소');
  const reset=document.createElement('button');reset.className='outline compact';reset.textContent='100%';reset.setAttribute('aria-label','원래 크기');
  const plus=document.createElement('button');plus.className='outline compact';plus.textContent='+';plus.setAttribute('aria-label','확대');
  const zoomBtns=document.createElement('div');zoomBtns.className='zoom-btns';zoomBtns.append(minus,reset,plus);controls.append(zoomBtns);
  let z=1;
  const setZoom=n=>{z=Math.max(1,Math.min(4,n));pic.style.width=(z*100)+'%';pic.style.maxHeight=z===1?'64dvh':'none';reset.textContent=Math.round(z*100)+'%';minus.disabled=z===1;plus.disabled=z===4;};
  minus.onclick=()=>setZoom(z-.5);plus.onclick=()=>setZoom(z+.5);reset.onclick=()=>{setZoom(1);viewport.scrollTop=0;viewport.scrollLeft=0;};
  dialog.addEventListener('keydown',e=>{if(['+','=','-'].includes(e.key)){e.preventDefault();setZoom(z+(e.key==='-'?-.5:.5))}});
  if(canSave){const save=document.createElement('button');save.className='compact';save.textContent='사진 저장';save.onclick=()=>download(src,name);controls.append(save);}
  else{const note=document.createElement('span');note.className='small muted';note.textContent='저장 동의가 없는 사진';controls.append(note)}
  close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>{dialog.remove();if(active===dialog)active=null},{once:true});
  dialog.append(top,viewport,controls);document.body.append(dialog);active=dialog;setZoom(1);dialog.showModal();
 }
 window.JadePhoto={open,download};
})();
