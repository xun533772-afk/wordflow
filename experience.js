'use strict';
const ACTIVITY_KEY = 'wordmoments-activity-v1';
const PREF_KEY = 'wordmoments-preferences-v1';
let preferences = read(PREF_KEY, {theme:'system', focus:false});
if (!preferences || typeof preferences !== 'object') preferences = {theme:'system',focus:false};
let activity = read(ACTIVITY_KEY, {});
if (!activity || typeof activity !== 'object' || Array.isArray(activity)) activity = {};
function activityDays(){
  const days={...activity};
  const counts={};
  for(const log of preferences.logs||[]){const day=dayOf(log.createdAt);counts[day]=(counts[day]||0)+1;}
  for(const [day,n] of Object.entries(counts))days[day]=(days[day]||0)+n;
  for(const r of Object.values(studyRecords))for(const at of [r.firstLearnedAt,r.lastLearnedAt,...r.history.map(h=>h.at)]){const day=dayOf(at);if(day&&!days[day])days[day]=1;}
  return days;
}
function localDay(date) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`; }
function renderCalendar() {
  const days=activityDays(), grid=$('heatmap'); grid.replaceChildren(); let total=0;
  const now=new Date(); now.setHours(12,0,0,0);
  for(let i=27;i>=0;i--) { const date=new Date(now); date.setDate(date.getDate()-i); const day=localDay(date), count=Number(days[day])||0, cell=document.createElement('span'); cell.className=`heat-cell heat-${count===0?0:count<3?1:count<6?2:3}`; cell.title=`${day}：${count} 次学习活动`; cell.setAttribute('aria-label',cell.title); grid.append(cell); if(count)total++; }
  let current=new Date(now); if (!days[localDay(current)]) current.setDate(current.getDate()-1); let streak=0;
  while(days[localDay(current)] && streak<10000) { streak++; current.setDate(current.getDate()-1); }
  $('streakText').textContent=`连续 ${streak} 天`; $('heatmapSummary').textContent=`近 28 天学习了 ${total} 天`;
}
function updateExperience() {
  const stats=statistics(); $('dueCardText').textContent = stats.due ? `${stats.due} 个单词等你巩固` : '暂时没有到期单词';
  $('masterySummary').textContent = `已掌握 ${stats.mastered} 词 · 待巩固 ${stats.unfamiliar} 词`;
  renderCalendar();
}
function dailyEntry() { const entry=read('wordmoments-daily-cache',{});if(entry.day===today()&&entry.word)return entry.word; const words=VOCABULARY.workplace; let seed=0; for(const c of today())seed=(seed*31+c.charCodeAt(0))>>>0; return words[seed%words.length]; }
function renderDaily() { const word=dailyEntry(); $('dailyWord').textContent=word[0]; $('dailyMeaning').textContent=word[1]; }
$('dailySound').onclick=()=>speak(dailyEntry()[0]);
$('dueCard').onclick=()=>{ $('reviewModeSelect').value='due'; openView('review'); };
$('randomPractice').onclick=()=>{ if(document.querySelector('.view.active')?.id==='spellingView') startLearningRound(); else openView('spelling'); };
function refreshFavorite(word) {
  const button=$('favoriteToggle'), active=!!(word && favorites[wordId(level,word)]); button.disabled=!word; button.setAttribute('aria-pressed',String(active)); button.setAttribute('aria-label',active?'取消收藏当前单词':'收藏当前单词'); button.classList.toggle('is-favorite',active);
  const count=Object.keys(favorites).filter(id=>id.startsWith(level+':')).length; $('favoritesMode').textContent=`${favoritesMode?'返回全部单词':'收藏单词'} · ${count}`;
}
$('favoriteToggle').onclick=()=>{ const word=roundFinished?null:pool[wordIndex]; if(!word)return; const id=wordId(level,word), next={...favorites}; if(next[id])delete next[id];else next[id]=true; if(write('wordmoments-favorites',next)){favorites=next;refreshFavorite(word)} };
$('favoritesMode').onclick=()=>{ favoritesMode=!favoritesMode; reviewMode=false; updatePool(); };
const colorMedia=matchMedia('(prefers-color-scheme: dark)');
function applyPreferences() {
  const theme=['light','dark','system'].includes(preferences.theme)?preferences.theme:'system';
  document.documentElement.dataset.theme=theme==='system'?(colorMedia.matches?'dark':'light'):theme;
  $('themeSelect').value=theme; $('focusToggle').checked=!!preferences.focus; document.body.classList.toggle('focus-mode',!!preferences.focus); $('exitFocus').hidden=!preferences.focus;
}
function savePreferences(next) { next={...next,updatedAt:Date.now()}; if(write(PREF_KEY,next)){preferences=next;applyPreferences()} }
$('themeSelect').onchange=()=>savePreferences({...preferences,theme:$('themeSelect').value});
$('focusToggle').onchange=()=>{savePreferences({...preferences,focus:$('focusToggle').checked}); if(preferences.focus) $('settingsDialog').close();};
$('exitFocus').onclick=()=>savePreferences({...preferences,focus:false});
if(colorMedia.addEventListener)colorMedia.addEventListener('change',applyPreferences);else if(colorMedia.addListener)colorMedia.addListener(applyPreferences);
$('settingsOpen').onclick=()=>{ if(typeof $('settingsDialog').showModal==='function') $('settingsDialog').showModal(); else $('settingsDialog').setAttribute('open',''); };
$('settingsClose').onclick=()=>{ if(typeof $('settingsDialog').close==='function') $('settingsDialog').close(); else $('settingsDialog').removeAttribute('open'); };
document.addEventListener('keydown',e=>{ if(e.key==='Escape' && preferences.focus && !$('settingsDialog').open){savePreferences({...preferences,focus:false});return} if(!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat || e.isComposing || e.target.closest('input,textarea,select,[contenteditable="true"]'))return; const names=['home','spelling','review','speaking','notes','me']; const idx=Number(e.key)-1;if(idx>=0&&idx<names.length){e.preventDefault();openView(names[idx])} });
const backupKeys=['wordmoments-progress','wordmoments-notes','wordmoments-wrong','wordmoments-level','wordmoments-study-v1','wordmoments-favorites',ACTIVITY_KEY,PREF_KEY,'wordmoments-hide-install','wordmoments-songs-v1','wordmoments-daily-goal','wordmoments-accent','wordmoments-profile'];
$('exportData').onclick=()=>{ try { const data={}; for(const key of backupKeys){const raw=wmStorage.getItem(key);if(raw!==null)data[key]=JSON.parse(raw)} const {logs=[],...prefs}=data[PREF_KEY]||{};for(const k of ['wordmoments-profile','wordmoments-daily-goal','wordmoments-accent'])if(k in data){prefs[k]=data[k];delete data[k];} const {['wordmoments-notes']:notes=[],[studyKey]:word_progress={},[PREF_KEY]:_,...extras}=data; const blob=new Blob([JSON.stringify({format:'word-moments-backup',version:2,exportedAt:new Date().toISOString(),word_progress,practice_logs:logs,notes,profiles:prefs,extras})],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`词间备份-${today()}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);$('backupStatus').textContent='备份文件已生成，请妥善保存。'; } catch { $('backupStatus').textContent='导出失败，请检查浏览器存储。'; } };
$('importData').onclick=()=>$('backupFile').click();
function validMap(value) { return value && typeof value==='object' && !Array.isArray(value); }
function validateBackup(data) {
  if(!validMap(data))throw Error('备份数据格式无效');
  const pref=data[PREF_KEY]||{};
  if(pref.logs!==undefined&&(!Array.isArray(pref.logs)||pref.logs.some(x=>!validMap(x)||typeof x.id!=='string'||!x.id||!['spell','review','speak','note'].includes(x.kind)||!Number.isSafeInteger(x.createdAt)||x.createdAt<=0||x.createdAt>8640000000000000||(x.score!=null&&(!Number.isFinite(x.score)||x.score<0||x.score>1)))))throw Error('练习流水格式无效');
  if(pref.deleted!==undefined&&(!validMap(pref.deleted)||Object.values(pref.deleted).some(v=>!Number.isSafeInteger(v))))throw Error('删除时间无效');
  if(pref.times!==undefined&&(!validMap(pref.times)||Object.values(pref.times).some(v=>!Number.isSafeInteger(v))))throw Error('设置时间无效');
  if(pref.theme!==undefined&&!['dark','light','system'].includes(pref.theme))throw Error('主题格式无效');
  if(pref.updatedAt!=null&&!Number.isSafeInteger(pref.updatedAt))throw Error('偏好时间无效');
  for(const collection of [pref.logs,data['wordmoments-notes']])if(Array.isArray(collection)&&new Set(collection.map(x=>x?.id)).size!==collection.length)throw Error('备份内有重复编号');
  if('wordmoments-daily-goal' in data && !(Number.isInteger(data['wordmoments-daily-goal']) && data['wordmoments-daily-goal']>=1 && data['wordmoments-daily-goal']<=500))throw Error('目标格式无效');
  if('wordmoments-accent' in data && !['en-US','en-GB'].includes(data['wordmoments-accent']))throw Error('口音格式无效');
  if('wordmoments-profile' in data && (typeof data['wordmoments-profile']!=='string'||data['wordmoments-profile'].length>40))throw Error('昵称格式无效');
  for(const key of Object.keys(data))if(!backupKeys.includes(key))throw Error('含不支持的数据字段');
  for(const key of ['wordmoments-wrong','wordmoments-study-v1','wordmoments-favorites',ACTIVITY_KEY,PREF_KEY,'wordmoments-progress'])if(key in data&&!validMap(data[key]))throw Error('备份数据格式无效');
  if('wordmoments-notes' in data && (!Array.isArray(data['wordmoments-notes'])||data['wordmoments-notes'].some(n=>!validMap(n)||typeof n.id!=='string'||typeof n.text!=='string'||typeof n.date!=='string'||['createdAt','updatedAt'].some(k=>n[k]!=null&&!Number.isSafeInteger(n[k])))))throw Error('随记格式无效');
  for(const [id,r] of Object.entries(data['wordmoments-study-v1']||{}))if(!validMap(r)||r.id!==id||typeof r.word!=='string'||typeof r.meaning!=='string'||typeof r.level!=='string'||!Array.isArray(r.history)||r.history.some(h=>!validMap(h)||!Number.isFinite(h.at)||!['known','hard','again'].includes(h.rating))||!Number.isFinite(r.nextReviewAt)||['intervalDays','reps','lapses','masteryLevel','updatedAt'].some(k=>r[k]!=null&&(!Number.isSafeInteger(r[k])||r[k]<0))||(r.ease!=null&&!Number.isFinite(r.ease)))throw Error('学习记录格式无效');
  for(const key of ['wordmoments-wrong','wordmoments-favorites'])for(const v of Object.values(data[key]||{}))if(v!==true)throw Error('词本格式无效');
  for(const [day,count] of Object.entries(data[ACTIVITY_KEY]||{}))if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(count)||count<0)throw Error('日历数据格式无效');
  if('wordmoments-songs-v1' in data && (!Array.isArray(data['wordmoments-songs-v1']) || data['wordmoments-songs-v1'].some(s=>!validMap(s)||typeof s.id!=='string'||typeof s.title!=='string'||typeof s.notes!=='string'||!Number.isFinite(s.updatedAt))))throw Error('歌曲笔记格式无效');
  if('wordmoments-level' in data && typeof data['wordmoments-level']!=='string')throw Error('词库设置格式无效');
  if('wordmoments-hide-install' in data && typeof data['wordmoments-hide-install']!=='boolean')throw Error('引导设置格式无效');
}
function mergeRecords(current,incoming) {
  const out={...current}; for(const [id,r] of Object.entries(incoming)){const old=out[id];if(!old){out[id]=r;continue}const t=x=>Math.max(Number(x.updatedAt)||0,Number(x.lastReviewedAt)||0,Number(x.lastLearnedAt)||0);const newer=t(r)>t(old)?r:old, history=[...(old.history||[]),...(r.history||[])], unique=new Map(history.map(h=>[`${h.at}:${h.rating}`,h]));const combined=[...unique.values()].sort((a,b)=>a.at-b.at);out[id]={...newer,firstLearnedAt:Math.min(Number(old.firstLearnedAt)||Infinity,Number(r.firstLearnedAt)||Infinity),lastLearnedAt:Math.max(Number(old.lastLearnedAt)||0,Number(r.lastLearnedAt)||0),learnCount:Math.max(Number(old.learnCount)||0,Number(r.learnCount)||0),reviewCount:Math.max(Number(old.reviewCount)||0,Number(r.reviewCount)||0,combined.length),history:combined};}return out;
}
function newestRows(a=[],b=[]){
  const rows=new Map();
  for(const row of [...a,...b]){
    const old=rows.get(row.id);
    if(!old||(row.updatedAt||row.createdAt||0)>(old.updatedAt||old.createdAt||0))rows.set(row.id,row);
  }
  return [...rows.values()];
}
function buildMerged(data) {
  const local=read(PREF_KEY,{}),remote=data[PREF_KEY]||{}, newer=(remote.updatedAt||0)>(local.updatedAt||0);
  const deleted={...local.deleted};
  for(const [id,time] of Object.entries(remote.deleted||{}))deleted[id]=Math.max(time,deleted[id]||0);
  const out={[PREF_KEY]:{...(newer?{...local,...remote}:{...remote,...local}),deleted,logs:newestRows(local.logs,remote.logs)}};
  out['wordmoments-notes']=newestRows(read('wordmoments-notes',[]),data['wordmoments-notes']).filter(n=>!Object.hasOwn(deleted,n.id)||deleted[n.id]<(n.updatedAt||n.createdAt||0));
  for(const [key,incoming] of Object.entries(data)) {
    if(key===PREF_KEY||key==='wordmoments-notes')continue;
    const old=read(key,null); if(old===null){out[key]=incoming;continue}
    if(key===studyKey)out[key]=mergeRecords(old,incoming);
    else if(key==='wordmoments-wrong'||key==='wordmoments-favorites')out[key]={...old,...incoming};
    else if(key===ACTIVITY_KEY){out[key]={...old};for(const [day,count] of Object.entries(incoming))out[key][day]=Math.max(Number(old[day])||0,count);}
    else if(key==='wordmoments-songs-v1')out[key]=newestRows(old,incoming);
    else if(key==='wordmoments-progress')out[key]=old.date<incoming.date?incoming:old.date>incoming.date?old:{...old,spelling:!!(old.spelling||incoming.spelling),speaking:!!(old.speaking||incoming.speaking),notes:!!(old.notes||incoming.notes)};
    else out[key]=(remote.times?.[key]||0)>(local.times?.[key]||0)?incoming:old;
  }
  const times={...local.times};for(const [k,t] of Object.entries(remote.times||{}))times[k]=Math.max(times[k]||0,t);out[PREF_KEY].times=times;
  return out;
}
$('backupFile').onchange=async e=>{
  const owner=wmActiveUser;const file=e.target.files[0];if(!file)return;e.target.value='';
  try {
    if(file.size>12*1024*1024)throw Error('备份文件超过 12 MB'); let backup=JSON.parse(await file.text());if(backup?.format==='wordflow-conflict'&&backup.version===1){const side=prompt('输入 1 导入冲突时的本机备份，输入 2 导入云端备份。');if(!['1','2'].includes(side))return;backup={format:'word-moments-backup',version:1,data:side==='1'?backup.local:backup.cloud};}if(backup?.version===2&&backup.format==='word-moments-backup'){
      if(!validMap(backup.extras)||!validMap(backup.profiles)||!Array.isArray(backup.practice_logs))throw Error('缺少备份内容');
      const profile=backup.profiles;for(const k of ['wordmoments-profile','wordmoments-daily-goal','wordmoments-accent'])if(k in profile){backup.extras[k]=profile[k];delete profile[k];}
      backup={version:1,format:backup.format,data:{...backup.extras,[PREF_KEY]:{...profile,logs:backup.practice_logs},[studyKey]:backup.word_progress,'wordmoments-notes':backup.notes}};
    }
    if(!validMap(backup)||backup.format!=='word-moments-backup'||backup.version!==1)throw Error('请选择词间导出的备份文件');if(owner!==wmActiveUser)throw Error('账号已切换');validateBackup(backup.data);const merged=buildMerged(backup.data);
    validateBackup(merged);
    const preview=x=>`${Object.keys(x[studyKey]||{}).length} 词、${x[PREF_KEY]?.logs?.length||0} 次练习、${x['wordmoments-notes']?.length||0} 篇随记`;
    if(!confirm(`导入预览 · ${wmActiveUser?'当前账号':'本机游客'}\n文件内有 ${preview(backup.data)}\n合并后有 ${preview({...wmReadSnapshot(),...merged})}\n按编号去重，保留较新记录，包括删除操作。确认合并并刷新？`))return;
    const old={};for(const key of Object.keys(merged))old[key]=wmStorage.getItem(key);
    try {for(const [key,value] of Object.entries(merged))wmStorage.setItem(key,JSON.stringify(value));} catch(err){for(const [key,value] of Object.entries(old))try{if(value===null)wmStorage.removeItem(key);else wmStorage.setItem(key,value)}catch{}throw Error('存储空间不足或浏览器禁止写入，已尝试恢复原数据');}
    location.reload();
  }catch(err){$('backupStatus').textContent=`导入失败：${err.message || '文件格式无效'}。`;}
};
refreshFavorite(roundFinished?null:pool[wordIndex]);renderDaily();applyPreferences();updateExperience();
