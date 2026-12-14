'use strict';
const ACTIVITY_KEY = 'wordmoments-activity-v1';
const PREF_KEY = 'wordmoments-preferences-v1';
let preferences = read(PREF_KEY, {theme:'system', focus:false});
if (!preferences || typeof preferences !== 'object') preferences = {theme:'system',focus:false};
let activity = read(ACTIVITY_KEY, {});
if (!activity || typeof activity !== 'object' || Array.isArray(activity)) activity = {};
function recordActivity() { const d = today(), next = {...activity,[d]:(Number(activity[d]) || 0)+1}; if (write(ACTIVITY_KEY,next)) activity=next; updateExperience(); }
function activityDays() {
  const days = {...activity};
  for (const record of Object.values(studyRecords)) {
    for (const date of [record.firstLearnedAt,record.lastLearnedAt,...(record.history || []).map(h=>h.at)]) { const day=dayOf(date); if (day && !days[day]) days[day]=1; }
  }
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
function dailyEntry() { const words=VOCABULARY.workplace; let seed=0; for(const c of today())seed=(seed*31+c.charCodeAt(0))>>>0; return words[seed%words.length]; }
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
function savePreferences(next) { if(write(PREF_KEY,next)){preferences=next;applyPreferences()} }
$('themeSelect').onchange=()=>savePreferences({...preferences,theme:$('themeSelect').value});
$('focusToggle').onchange=()=>{savePreferences({...preferences,focus:$('focusToggle').checked}); if(preferences.focus) $('settingsDialog').close();};
$('exitFocus').onclick=()=>savePreferences({...preferences,focus:false});
if(colorMedia.addEventListener)colorMedia.addEventListener('change',applyPreferences);else if(colorMedia.addListener)colorMedia.addListener(applyPreferences);
$('settingsOpen').onclick=()=>{ if(typeof $('settingsDialog').showModal==='function') $('settingsDialog').showModal(); else $('settingsDialog').setAttribute('open',''); };
$('settingsClose').onclick=()=>{ if(typeof $('settingsDialog').close==='function') $('settingsDialog').close(); else $('settingsDialog').removeAttribute('open'); };
document.addEventListener('keydown',e=>{ if(e.key==='Escape' && preferences.focus && !$('settingsDialog').open){savePreferences({...preferences,focus:false});return} if(!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat || e.isComposing || e.target.closest('input,textarea,select,[contenteditable="true"]'))return; const names=['home','spelling','review','speaking','notes']; const idx=Number(e.key)-1;if(idx>=0&&idx<names.length){e.preventDefault();openView(names[idx])} });
const backupKeys=['wordmoments-progress','wordmoments-notes','wordmoments-wrong','wordmoments-level','wordmoments-study-v1','wordmoments-favorites',ACTIVITY_KEY,PREF_KEY,'wordmoments-hide-install','wordmoments-songs-v1','wordmoments-daily-goal','wordmoments-accent','wordmoments-profile'];
$('exportData').onclick=()=>{ try { const data={}; for(const key of backupKeys){const raw=wmStorage.getItem(key);if(raw!==null)data[key]=JSON.parse(raw)} const blob=new Blob([JSON.stringify({format:'word-moments-backup',version:1,exportedAt:new Date().toISOString(),data},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`词间备份-${today()}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);$('backupStatus').textContent='备份文件已生成，请妥善保存。'; } catch { $('backupStatus').textContent='导出失败，请检查浏览器存储。'; } };
$('importData').onclick=()=>$('backupFile').click();
function validMap(value) { return value && typeof value==='object' && !Array.isArray(value); }
function validateBackup(data) {
  if(!validMap(data))throw Error('备份数据格式无效');
  if('wordmoments-daily-goal' in data && !(Number.isInteger(data['wordmoments-daily-goal']) && data['wordmoments-daily-goal']>=1 && data['wordmoments-daily-goal']<=500))throw Error('目标格式无效');
  if('wordmoments-accent' in data && !['en-US','en-GB'].includes(data['wordmoments-accent']))throw Error('口音格式无效');
  if('wordmoments-profile' in data && (typeof data['wordmoments-profile']!=='string'||data['wordmoments-profile'].length>40))throw Error('昵称格式无效');
  for(const key of Object.keys(data))if(!backupKeys.includes(key))throw Error('含不支持的数据字段');
  for(const key of ['wordmoments-wrong','wordmoments-study-v1','wordmoments-favorites',ACTIVITY_KEY,PREF_KEY,'wordmoments-progress'])if(key in data&&!validMap(data[key]))throw Error('备份数据格式无效');
  if('wordmoments-notes' in data && (!Array.isArray(data['wordmoments-notes'])||data['wordmoments-notes'].some(n=>!validMap(n)||typeof n.id!=='string'||typeof n.text!=='string'||typeof n.date!=='string')))throw Error('随记格式无效');
  for(const [id,r] of Object.entries(data['wordmoments-study-v1']||{}))if(!validMap(r)||r.id!==id||typeof r.word!=='string'||typeof r.meaning!=='string'||typeof r.level!=='string'||!Array.isArray(r.history)||r.history.some(h=>!validMap(h)||!Number.isFinite(h.at)||!['known','hard','again'].includes(h.rating))||!Number.isFinite(r.nextReviewAt))throw Error('学习记录格式无效');
  for(const key of ['wordmoments-wrong','wordmoments-favorites'])for(const v of Object.values(data[key]||{}))if(v!==true)throw Error('词本格式无效');
  for(const [day,count] of Object.entries(data[ACTIVITY_KEY]||{}))if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(count)||count<0)throw Error('日历数据格式无效');
  if('wordmoments-songs-v1' in data && (!Array.isArray(data['wordmoments-songs-v1']) || data['wordmoments-songs-v1'].some(s=>!validMap(s)||typeof s.id!=='string'||typeof s.title!=='string'||typeof s.notes!=='string'||!Number.isFinite(s.updatedAt))))throw Error('歌曲笔记格式无效');
  if('wordmoments-level' in data && typeof data['wordmoments-level']!=='string')throw Error('词库设置格式无效');
  if('wordmoments-hide-install' in data && typeof data['wordmoments-hide-install']!=='boolean')throw Error('引导设置格式无效');
}
function mergeRecords(current,incoming) {
  const out={...current}; for(const [id,r] of Object.entries(incoming)){const old=out[id];if(!old){out[id]=r;continue}const t=x=>Math.max(Number(x.lastReviewedAt)||0,Number(x.lastLearnedAt)||0);const newer=t(r)>t(old)?r:old, history=[...(old.history||[]),...(r.history||[])], unique=new Map(history.map(h=>[`${h.at}:${h.rating}`,h]));const combined=[...unique.values()].sort((a,b)=>a.at-b.at);out[id]={...newer,firstLearnedAt:Math.min(Number(old.firstLearnedAt)||Infinity,Number(r.firstLearnedAt)||Infinity),lastLearnedAt:Math.max(Number(old.lastLearnedAt)||0,Number(r.lastLearnedAt)||0),learnCount:Math.max(Number(old.learnCount)||0,Number(r.learnCount)||0),reviewCount:Math.max(Number(old.reviewCount)||0,Number(r.reviewCount)||0,combined.length),history:combined};}return out;
}
function buildMerged(data) {
  const out={};
  for(const [key,incoming] of Object.entries(data)) {
    const old=read(key,null); if(old===null){out[key]=incoming;continue}
    if(key==='wordmoments-study-v1')out[key]=mergeRecords(old,incoming);
    else if(key==='wordmoments-wrong'||key==='wordmoments-favorites')out[key]={...old,...incoming};
    else if(key===ACTIVITY_KEY){out[key]={...old};for(const [day,count] of Object.entries(incoming))out[key][day]=Math.max(Number(old[day])||0,count);}
    else if(key==='wordmoments-notes'){const ids=new Set(old.map(n=>n.id)), values=new Set(old.map(n=>JSON.stringify([n.text,n.date])));out[key]=old.slice();for(const n of incoming){const fingerprint=JSON.stringify([n.text,n.date]);if(values.has(fingerprint))continue;let id=n.id;while(ids.has(id))id+=`-import`;out[key].push({...n,id});ids.add(id);values.add(fingerprint);}}
    else if(key==='wordmoments-songs-v1'){if(!Array.isArray(old))throw Error('当前歌曲笔记格式无效');out[key]=old.slice();const ids=new Set(old.map(s=>s.id));for(const s of incoming){if(out[key].some(x=>(x.id===s.id||x.id.startsWith(s.id+'-import'))&&x.title===s.title&&x.notes===s.notes&&x.updatedAt===s.updatedAt))continue;let id=s.id;while(ids.has(id))id+='-import';out[key].push({...s,id});ids.add(id);}}
    else if(key==='wordmoments-progress' && old.date<incoming.date)out[key]=incoming;
    else if(key==='wordmoments-progress' && old.date===incoming.date)out[key]={...incoming,...old,spelling:!!(old.spelling||incoming.spelling),speaking:!!(old.speaking||incoming.speaking),notes:!!(old.notes||incoming.notes)};
    else out[key]=old;
  }return out;
}
$('backupFile').onchange=async e=>{
  const owner=wmActiveUser;const file=e.target.files[0];if(!file)return;e.target.value='';
  try {
    if(file.size>12*1024*1024)throw Error('备份文件超过 12 MB'); let backup=JSON.parse(await file.text());if(backup?.format==='wordflow-conflict'&&backup.version===1){const side=prompt('输入 1 导入冲突时的本机备份，输入 2 导入云端备份。');if(!['1','2'].includes(side))return;backup={format:'word-moments-backup',version:1,data:side==='1'?backup.local:backup.cloud};}if(!validMap(backup)||backup.format!=='word-moments-backup'||backup.version!==1)throw Error('请选择词间导出的备份文件');if(owner!==wmActiveUser)throw Error('账号已切换');validateBackup(backup.data);const merged=buildMerged(backup.data);
    if(!confirm('将备份与当前设备的数据合并，并刷新页面。现有记录不会被清空。继续吗？'))return;
    const old={};for(const key of Object.keys(merged))old[key]=wmStorage.getItem(key);
    try {for(const [key,value] of Object.entries(merged))wmStorage.setItem(key,JSON.stringify(value));} catch(err){for(const [key,value] of Object.entries(old))try{if(value===null)wmStorage.removeItem(key);else wmStorage.setItem(key,value)}catch{}throw Error('存储空间不足或浏览器禁止写入，已尝试恢复原数据');}
    location.reload();
  }catch(err){$('backupStatus').textContent=`导入失败：${err.message || '文件格式无效'}。`;}
};
refreshFavorite(roundFinished?null:pool[wordIndex]);renderDaily();applyPreferences();updateExperience();
