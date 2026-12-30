'use strict';
window.JadeLive=(()=>{
 const codeKey='jade-world-event-v1', adminKey='jade-world-admin-v1';
 function get(k,session=false){try{return (session?sessionStorage:localStorage).getItem(k)||''}catch{return ''}}
 function put(k,v,session=false){try{const s=session?sessionStorage:localStorage;v?s.setItem(k,v):s.removeItem(k)}catch{}}
 const eventCode=()=>get(codeKey),adminCode=()=>get(adminKey,true);
 function setEvent(s){put(codeKey,String(s||'').trim().toUpperCase())}
 function setAdmin(s){put(adminKey,String(s||'').trim(),true)}
 async function call(action,data={},opts={}){
  const headers={'Content-Type':'application/json'};const a=opts.admin??adminCode(),e=opts.event??eventCode();
  if(a)headers['x-jade-admin']=a;if(e)headers['x-jade-event']=e;
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
  try{const res=await fetch('/api/live',{method:'POST',headers,body:JSON.stringify({action,...data}),signal:ctl.signal,cache:'no-store'});let v;try{v=await res.json()}catch{throw Error('서버 응답을 확인할 수 없습니다.')}
   if(!res.ok)throw Object.assign(Error(v.error||'연결 실패'),{status:res.status});return v;
  }catch(e){if(e.name==='AbortError')throw Error('서버 응답이 늦어지고 있습니다. 다시 시도해 주세요.');throw e}finally{clearTimeout(timer)}
 }
 function randomToken(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('')}
 return {call,eventCode,adminCode,setEvent,setAdmin,randomToken};
})();
