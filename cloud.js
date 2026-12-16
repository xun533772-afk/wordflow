'use strict';
(() => {
  const config = window.WORDFLOW_CONFIG || {};
  const dialog = $('accountDialog');
  const redirectTo = new URL('./', location.href).href;
  const recoveryKey = 'wordflow-recovery:' + location.pathname;
  let client, generation=0, running=false, queued=false, timer, failures=0, conflict=null, savedPair='';
  let busy=false, ready=false, pendingRecovery=/[&#]type=recovery(?:&|$)/.test(location.hash);
  const message = text => { $('accountMessage').textContent=text; };
  function status(text, badge='') {
    $('cloudStatus').textContent=text;
    $('accountOpen').textContent=badge || (wmActiveUser ? '我的' : '登录');
    $('accountOpen').title=text;
    $('accountOpen').setAttribute('aria-label','账号与同步，'+text);
  }
  function showAccount(){ if(!dialog.open)dialog.showModal(); }
  $('accountOpen').onclick=showAccount;
  $('accountClose').onclick=()=>dialog.close();
  dialog.onclose=()=>{ $('accountPassword').value=$('newPassword').value='';message(''); };
  function refreshData(switching=false,restoreView=false) {
    if (switching) {
      window.endPractice?.();window.resetNoteEditor?.();
      if($('settingsDialog').open)$('settingsDialog').close();
      if(!restoreView)openView('home');
      $('noteInput').value=read('wordmoments-draft','');
      $('noteInput').dispatchEvent(new Event('input'));
      $('reviewWord').textContent=$('reviewMeaning').textContent='';
      $('recognitionResult').textContent='';
      $('recordStatus').textContent='点击开始跟读';
      enteredSpelling=false;
    }
    progress=read('wordmoments-progress',{});
    if(progress.date!==today())progress={date:today(),spelling:false,speaking:false,notes:false};
    notes=read('wordmoments-notes',[]);
    wrongWords=read('wordmoments-wrong',{});
    favorites=read('wordmoments-favorites',{});
    studyRecords=read(studyKey,{});
    activity=read(ACTIVITY_KEY,{});
    preferences=read(PREF_KEY,{theme:'system',focus:false});
    pronunciationAccent=read('wordmoments-accent','en-US');
    updateAccentControls(); applyPreferences(); renderNotes(); updateProgress(); updateStudyStats(); updateExperience(); renderMe();renderDaily();
    const next=read('wordmoments-level','workplace');
    if(switching || (next!==level && !($('spellingView').classList.contains('active') && $('spellingInput').value))) {
      level=Object.hasOwn(VOCABULARY,next)?next:'workplace';
      $('levelSelect').value=level; $('sceneSelect').value='all';
      lastLearningWord=read('wordmoments-last-learning','');
      favoritesMode=reviewMode=false; initializeStudy();
    } else {
      refreshFavorite(roundFinished?null:pool[wordIndex]);
      renderWordPhonetic(roundFinished?'':pool[wordIndex]?.[0]||'',pronunciationAccent);
    }
    if(switching || !$('reviewView').classList.contains('active') || !studyRecords[reviewQueue[reviewPosition]] || ($('reviewModeSelect').value==='due'&&studyRecords[reviewQueue[reviewPosition]]?.nextReviewAt>Date.now()))startReview();
    $('installCard').hidden=!!(matchMedia('(display-mode: standalone)').matches||navigator.standalone||read('wordmoments-hide-install',false));
    if(switching || !dialog.open || !settingsEdited)fillSettings();
  }
  let settingsEdited=false;
  $('dailyGoal').oninput=$('profileName').oninput=()=>{settingsEdited=true;};
  function fillSettings(){
    settingsEdited=false;
    $('dailyGoal').value=read('wordmoments-daily-goal',10);
    $('profileName').value=read('wordmoments-profile','');
  }
  function check(data){
    validateBackup(data);
    if(Object.keys(data).some(k=>!WM_SYNC_KEYS.includes(k)))throw Error('不支持的云端版本');
    return data;
  }
  // jsonb may reorder object keys, including those inside review histories.
  const canonical = value => JSON.stringify(value,(_,v)=>validMap(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  function applyLocal(data,revision,dirty=false){
    check(data);
    const prior=wmMeta();
    wmSetMeta({...prior,dirty:true,change:(prior.change||0)+1});
    wmInstallSnapshot(data);
    wmSetMeta({...wmMeta(),revision,dirty});
    refreshData();
  }
  function migrate(manual=false){
    if(!wmActiveUser || !ready || conflict || (manual && running)){if(manual)message('请先完成云端读取或处理冲突。');return;}
    const meta=wmMeta();
    if(!manual && (meta.asked || !$('passwordRecovery').hidden))return;
    let guest;
    try { guest=check(wmReadSnapshot('')); }
    catch{message('游客记录格式异常，已保留原件并跳过导入。');return;}
    if(!Object.keys(guest).length){if(manual)message('此浏览器没有游客记录。');return;}
    const count=Object.keys(guest[studyKey]||{}).length;
    if(!confirm(`发现本机游客数据（${count} 个已学单词、${guest['wordmoments-notes']?.length||0} 篇随记）。合并到 ${$('accountIdentity').textContent} 并上传吗？游客原件会保留。`)){
      wmSetMeta({...meta,asked:true});return;
    }
    const current=wmReadSnapshot();
    const combined={...current,...buildMerged(guest)};
    if(canonical(combined)!==canonical(current))applyLocal(combined,meta.revision||0,true);
    wmSetMeta({...wmMeta(),asked:true,migrated:true});
    if(manual){message('已合并并去重，游客原件已保留。');schedule(0);}
  }
  function schedule(delay=800){
    if(!wmActiveUser||conflict)return;
    clearTimeout(timer);timer=setTimeout(sync,delay);
  }
  function fail(error){
    const issue=error.code==='42501'||error.code==='PGRST202'||error.code==='PGRST205'?'请检查数据库初始化和访问权限':
      error.code==='22023'||error.status===413?'记录过大或格式异常，请先导出备份':
      error.name==='QuotaExceededError'?'浏览器空间不足，请先导出备份':
      /格式|版本/.test(error.message)?'记录格式异常，请先导出备份':'同步失败，联网后会重试';
    status(issue,'待同步'); schedule(Math.min(60000,2000*2**Math.min(failures++,5)));
  }
  function conflictUI(remote){
    conflict=remote; savedPair=''; $('cloudConflict').hidden=!remote;
    for(const id of ['mergeConflict','keepCloud','keepLocal'])$(id).disabled=true;
    if(remote)status('两端都有修改，点击处理冲突','冲突');
  }
  async function sync(){
    if(!wmActiveUser||conflict)return;
    if(running){queued=true;return;}
    if(!navigator.onLine){status('离线学习中，联网后自动同步','离线');return;}
    clearTimeout(timer);
    const epoch=generation, owner=wmActiveUser;
    running=true;queued=false;status('正在同步…');
    try {
      // The revision-only poll keeps idle devices from downloading the entire history.
      const revision=wmMeta().revision||0;
      const query=fields=>client.from('wordflow_snapshots').select(fields).eq('user_id',owner).maybeSingle();
      const head=unwrap(await query('revision'));
      if(epoch!==generation)return;
      if((head?.revision||0)!==revision){
        const remote=unwrap(await query('revision,data'))||{revision:0,data:{}};
        if(epoch!==generation)return;
        const meta=wmMeta(), rev=meta.revision||0;
        if(rev!==revision){queued=true;return;}
        check(remote.data);
        const current=check(wmReadSnapshot());
        if(remote.revision<rev){conflictUI(remote);return;}
        if(meta.dirty && canonical(current)!==canonical(remote.data)){
          const merged={...current,...buildMerged(remote.data)};
          applyLocal(merged,remote.revision,canonical(merged)!==canonical(remote.data));
        } else if(meta.dirty)wmSetMeta({...meta,revision:remote.revision,dirty:false});
        else applyLocal(remote.data,remote.revision);
      }
      ready=true;
      if($('passwordRecovery').hidden)migrate();
      const start=wmMeta();
      if(start.dirty){
        const snapshot=check(wmReadSnapshot());
        const result=await client.rpc('wordflow_put_snapshot',{p_owner:owner,p_expected_revision:start.revision||0,p_data:snapshot});
        if(epoch!==generation)return;
        if(result.error)throw result.error;
        if(result.data===null){queued=true;return;}
        const after=wmMeta();
        if((after.revision||0)===(start.revision||0)){
          const changed=after.change!==start.change;
          wmSetMeta({...after,revision:result.data,dirty:changed});
          if(changed)queued=true;
        }
      }
      failures=0;status('已同步 · '+new Date().toLocaleTimeString('zh-CN'));
    }catch(error){if(epoch===generation)fail(error);}
    finally{if(epoch===generation){running=false;if(queued)schedule(200);}}
  }
  function pair(){return {local:wmReadSnapshot(),cloud:conflict.data};}
  $('saveConflict').onclick=()=>{
    const both=pair();savedPair=canonical(both);
    const blob=new Blob([JSON.stringify({format:'wordflow-conflict',version:1,...both})],{type:'application/json'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`词间冲突备份-${Date.now()}.json`;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    for(const id of ['mergeConflict','keepCloud','keepLocal'])$(id).disabled=false;
    message('请确认文件已保存。可在设置中导入备份并选择其中一份。');
  };
  for(const id of ['mergeConflict','keepCloud','keepLocal'])$(id).onclick=()=>{
    try {
      if(!conflict || savedPair!==canonical(pair()))return message('数据有变动，请重新下载备份。');
      if(!confirm(`确认${$(id).textContent}？请先确认已保存双方备份。`))return;
      const next=id==='keepCloud'?conflict.data:id==='keepLocal'?wmReadSnapshot():{...wmReadSnapshot(),...buildMerged(conflict.data)};
      applyLocal(next,conflict.revision,id!=='keepCloud');
      conflictUI(null);message('已处理版本冲突。');schedule(0);
    }catch(e){fail(e);}
  };
  function identity(event,session){
    const id=session?.user?.id||'';
    if(id!==wmActiveUser){
      try{if($('noteInput').value)wmStorage.setItem('wordmoments-draft',JSON.stringify($('noteInput').value));else wmStorage.removeItem('wordmoments-draft');}catch{}
      wmActiveUser=id;generation++;running=queued=ready=false;failures=0;clearTimeout(timer);conflictUI(null);
      $('accountGuest').hidden=!!id;$('accountUser').hidden=!id;
      $('accountIdentity').textContent=session?.user.email||'';
      $('accountTitle').textContent=id?'个人中心':'账号与同步';
      $('accountPassword').value=$('accountEmail').value=$('newPassword').value='';
      message('');refreshData(true,event==='INITIAL_SESSION'&&!!id);
      if(!id){sessionStorage.removeItem(recoveryKey);status('游客模式 · 数据保存在此设备');}
      else schedule(0);
    }
    if(id && (event==='PASSWORD_RECOVERY'||pendingRecovery)){
      pendingRecovery=false;sessionStorage.setItem(recoveryKey,id);
    }
    $('passwordRecovery').hidden=!id||sessionStorage.getItem(recoveryKey)!==id;
    if(!$('passwordRecovery').hidden){showAccount();$('newPassword').focus();}
  }
  function action(id,callback){
    $(id).onclick=async()=>{
      if(busy)return;
      if(!client)return message('尚未完成云端配置，请使用游客模式。');
      busy=true;$(id).disabled=true;message('');
      try{await callback();}catch(e){
        message(({invalid_credentials:'邮箱或密码不正确。',email_not_confirmed:'请先点击邮件中的验证链接。',email_address_not_authorized:'此邮箱不在默认发信范围内，请配置 SMTP。',weak_password:'请按项目要求增强密码强度。',over_email_send_rate_limit:'邮件发送频繁，请稍后重试。',user_already_exists:'该邮箱已注册，请登录。'})[e.code]||'操作未完成，请检查网络、邮箱和项目配置后重试。');
      }finally{busy=false;$(id).disabled=false;$('accountPassword').value=$('newPassword').value='';}
    };
  }
  const unwrap=({data,error})=>{if(error)throw error;return data;};
  for(const kind of ['Login','Signup','Recover'])action('account'+kind,async()=>{
    const email=$('accountEmail').value.trim(),password=$('accountPassword').value;
    if(!email||!$('accountEmail').checkValidity())return message('请输入有效的邮箱。');
    if(kind==='Recover'){
      unwrap(await client.auth.resetPasswordForEmail(email,{redirectTo}));
      message('如果该邮箱已注册，请查收密码重置邮件。');return;
    }
    if(!password || (kind==='Signup' && password.length<8))return message('请输入密码，注册时至少需要 8 位。');
    const result=unwrap(await (kind==='Login'?client.auth.signInWithPassword({email,password}):client.auth.signUp({email,password,options:{emailRedirectTo:redirectTo}})));
    if(!result.session)message('请查收邮箱验证链接，验证后登录。若已注册，请直接登录。');
  });
  $('accountPassword').onkeydown=e=>{if(e.key==='Enter')$('accountLogin').click();};
  action('updatePassword',async()=>{
    const password=$('newPassword').value;
    if(password.length<8)return message('新密码至少需要 8 位。');
    unwrap(await client.auth.updateUser({password}));sessionStorage.removeItem(recoveryKey);
    $('passwordRecovery').hidden=true;message('已更新密码。');schedule(0);
  });
  action('saveDailyGoal',async()=>{
    const goal=$('dailyGoal').valueAsNumber;
    if(!Number.isInteger(goal)||goal<1||goal>500)return message('请输入 1 到 500 之间的整数。');
    if(write('wordmoments-daily-goal',goal)&&write('wordmoments-profile',$('profileName').value.trim())){settingsEdited=false;updateStudyStats();updateProgress();renderMe();message('已保存到本机。');}
  });
  action('migrateGuest',()=>migrate(true));
  action('syncNow',()=>conflict?message('请先处理下方的同步冲突。'):sync());
  action('accountLogout',async()=>{
    if(wmMeta().dirty && !confirm('有尚未同步的记录，将留在此浏览器，重新登录同一账号可继续同步。确认退出？'))return;
    unwrap(await client.auth.signOut({scope:'local'}));
  });
  action('accountDelete',async()=>{
    const owner=wmActiveUser;
    if(!owner || prompt('将永久删除该账号、云端学习数据和本机该账号缓存，无法撤销。输入当前账号邮箱确认。')!==$('accountIdentity').textContent)return;
    unwrap(await client.rpc('wordflow_delete_account',{p_owner:owner}));
    if(owner===wmActiveUser){
      $('noteInput').value='';identity('SIGNED_OUT',null);
      await client.auth.signOut({scope:'local'}).catch(()=>{});
    }
    for(const key of Object.keys(localStorage))if(key.startsWith(WM_NAMESPACE+owner+':')||key===WM_META_PREFIX+owner)localStorage.removeItem(key);
    sessionStorage.removeItem(wmMappedKey('wordmoments-learning-round',owner));message('该账号已注销。');
  });
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(config.url)||!/^sb_publishable_[\w-]+$/.test(config.publishableKey)||!window.supabase){
    const issues=[];
    if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(config.url))issues.push('项目地址无效或缺失');
    if(!/^sb_publishable_[\w-]+$/.test(config.publishableKey))issues.push('公开密钥无效或缺失');
    if(!window.supabase)issues.push('登录组件 supabase.js 加载失败');
    status('暂时无法登录 · '+issues.join('，')+'。请检查发布的文件并刷新页面。');
    for(const el of $('accountGuest').querySelectorAll('input,button'))el.disabled=true;
    return;
  }
  try{
    status('游客模式 · 登录后可跨设备同步');
    client=window.supabase.createClient(config.url,config.publishableKey,{
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'implicit'},
      global:{fetch:async(input,init={})=>{
        const ctl=new AbortController(), handle=setTimeout(()=>ctl.abort(),20000);
        const abort=()=>ctl.abort();init.signal?.addEventListener('abort',abort,{once:true});
        try{return await fetch(input,{...init,signal:ctl.signal});}
        finally{clearTimeout(handle);init.signal?.removeEventListener('abort',abort);}
      }}
    });
    window.loadDailyWord=async day=>{const {data,error}=await client.from('wm21_word_of_the_day').select('word,meaning').eq('day',day).maybeSingle();if(!error&&data?.word&&data.meaning)return [data.word,data.meaning];};
    window.refreshDaily?.();
    client.auth.onAuthStateChange((event,session)=>{identity(event,session);});
    if(/error_description=/.test(location.hash)){pendingRecovery=false;showAccount();message('邮件链接已过期或无效，请重新申请。');}
  }catch{status('账号服务未能启动，请检查浏览器存储与配置。');return;}
  addEventListener('wordflow-local-change',()=>{if(!conflict){status(navigator.onLine?'已保存到本机，等待同步':'离线学习中，联网后自动同步',navigator.onLine?'待同步':'离线');schedule();}});
  addEventListener('online',()=>schedule(0));
  addEventListener('offline',()=>{if(wmActiveUser&&!conflict)status('离线学习中，联网后自动同步','离线');});
  addEventListener('storage',event=>{
    if(wmActiveUser && WM_SYNC_KEYS.some(k=>wmMappedKey(k)===event.key)){
      refreshData();schedule();
    }
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule(0);});
  setInterval(()=>{if(!document.hidden && navigator.onLine)schedule(0);},60000);
})();
