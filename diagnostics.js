'use strict';
// Keep diagnostic metadata on this device only. No note, URL query, transcript or account data.
addEventListener('error',event=>{
 try{
  const key='wm21-errors',items=JSON.parse(localStorage.getItem(key)||'[]');
  items.push({at:Date.now(),file:event.filename?.split('?')[0].split('/').pop()?.slice(0,45),line:event.lineno,type:event.error?.name||'Error'});
  localStorage.setItem(key,JSON.stringify(items.slice(-12)));
 }catch{}
 const el=document.getElementById('audioNotice');if(el){el.textContent='这一步未能完成，请稍后重试或重新打开词间。';el.hidden=false;}
});
