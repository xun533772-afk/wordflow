'use strict';
(() => {
  const version=document.querySelector('meta[name="wordflow-version"]').content;
  const button=document.getElementById('checkUpdate');
  const label=document.getElementById('updateStatus');
  const text=value=>{label.textContent=value;};
  document.getElementById('appVersion').textContent='词间 V'+version;
  const workers=navigator.serviceWorker;
  if(!workers || !isSecureContext){
    button.hidden=true;text('请通过 HTTPS 打开词间以启用自动更新。');return;
  }
  let registration,checking=false,pending='',reloading=false,lastCheck=0;
  const reloadKey='wordflow-update:'+location.pathname;
  function applyWhenIdle(){
    if(!pending || reloading || document.hidden)return;
    const safe=document.getElementById('homeView').classList.contains('active') &&
      !document.querySelector('dialog[open]') && !document.getElementById('noteInput').value &&
      (!document.getElementById('spellingInput').value || checkedCorrect) &&
      !/access_token=|refresh_token=|[?&]code=|error_description=/.test(location.hash+location.search);
    if(!safe){text(`V${pending} 已就绪。完成输入并返回首页后自动更新。`);return;}
    try{
      if(sessionStorage.getItem(reloadKey)===pending){text('请关闭词间后重新打开以完成更新。');return;}
      sessionStorage.setItem(reloadKey,pending);
    }catch{}
    reloading=true;location.reload();
  }
  function askVersion(){workers.controller?.postMessage('wordflow-version');}
  workers.addEventListener('message',event=>{
    if(event.source!==workers.controller || event.data?.type!=='wordflow-release')return;
    const next=event.data.version;
    if(!/^\d+\.\d+\.\d+$/.test(next))return;
    if(next===version){
      try{sessionStorage.removeItem(reloadKey);}catch{}
      pending='';return;
    }
    pending=next;applyWhenIdle();
  });
  workers.addEventListener('controllerchange',askVersion);
  // Do not interrupt a lesson, authentication dialog or unsaved writing in any tab.
  const observer=new MutationObserver(applyWhenIdle);
  observer.observe(document.getElementById('homeView'),{attributes:true,attributeFilter:['class']});
  document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('close',applyWhenIdle));
  function watch(worker){
    function state(){
      if(worker.state==='redundant' && !pending)text('新版未能完整下载，已保留本版。请稍后重试。');
      if(worker.state==='installing')text('正在下载应用文件…');
      if(worker.state==='activated'){text('已启用自动更新');askVersion();}
    }
    worker.addEventListener('statechange',state);state();
  }
  async function check(force=false){
    askVersion();
    if(checking || document.hidden || pending)return;
    if(!navigator.onLine){text('当前离线，联网后自动检查。');return;}
    if(!force && Date.now()-lastCheck<10000)return;
    checking=true;button.disabled=true;lastCheck=Date.now();text('正在检查更新…');
    try{
      if(!registration){
        registration=await workers.register('./sw.js',{updateViaCache:'none'});
        registration.addEventListener('updatefound',()=>{if(registration.installing)watch(registration.installing);});
        if(registration.installing)watch(registration.installing);
      }
      if(!registration.installing && registration.active)await registration.update();
      if(!pending && !registration.installing && !registration.waiting && registration.active)text('未发现新版本');
      askVersion();
    }catch{if(!pending)text('本次检查未完成，稍后会自动重试。');}
    finally{checking=false;button.disabled=false;}
  }
  button.onclick=()=>pending?applyWhenIdle():check(true);
  addEventListener('online',()=>check(true));
  addEventListener('offline',()=>{if(!pending)text('当前离线，联网后自动检查。');});
  addEventListener('pageshow',e=>{if(e.persisted)check(true);});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){applyWhenIdle();check(true);}});
  setInterval(()=>check(),15*60*1000);
  check();
})();
