'use strict';
(()=>{
 const $=id=>document.getElementById(id),status=$('preview-status');
 let src=null,name='jade-world-test.jpg';
 const example={src:'./poses.webp',title:'단체사진 구도 예시',name:'jade-world-pose-guide.webp'};
 function openExample(){JadePhoto.open(example)}
 $('example-open').onclick=$('example-zoom').onclick=openExample;
 $('example-save').onclick=()=>JadePhoto.download(example.src,example.name);
 async function selected(e){const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith('image/')){status.textContent='이미지 파일을 선택해 주세요.';return}
 const next=URL.createObjectURL(file);const im=new Image();im.src=next;try{await im.decode();if(src)URL.revokeObjectURL(src);src=next;name=file.name||'jade-world-test.jpg';$('local-img').src=src;$('upload-preview').hidden=false;status.textContent='사진이 준비되었습니다.';}catch{URL.revokeObjectURL(next);status.textContent='이 사진 형식을 열 수 없습니다. JPG 또는 PNG를 선택해 주세요.';}}
 $('camera').onchange=$('file').onchange=selected;
 $('local-open').onclick=$('local-zoom').onclick=()=>{if(src)JadePhoto.open({src,title:'선택한 테스트 사진',name})};
 $('local-save').onclick=()=>{if(src)JadePhoto.download(src,name)};
 window.addEventListener('pagehide',()=>{if(src)URL.revokeObjectURL(src)});
})();
