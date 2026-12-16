'use strict';
const routeNames = {home:'/',spelling:'/spell',review:'/review',speaking:'/speak',notes:'/notes',me:'/me'};
function routeTo(name){
  if(!Object.hasOwn(routeNames,name))return;
  if(!location.hash || location.hash.startsWith('#/')){
    const hash='#'+routeNames[name];
    if(location.hash!==hash)history.pushState(null,'',hash);
  }
  for(const btn of document.querySelectorAll('.nav-item')){
    btn.title=btn.textContent.trim();
    if(btn.dataset.open===name)btn.setAttribute('aria-current','page');else btn.removeAttribute('aria-current');
  }
  if(name!=='speaking')window.endPractice?.();
  renderMe();
}
function showRoute(){
  if(location.hash && !location.hash.startsWith('#/'))return;
  const name=Object.keys(routeNames).find(k=>routeNames[k]===location.hash.slice(1))||'home';
  openView(name);
}
addEventListener('hashchange',showRoute);
function renderMe(){
  $('meName').textContent=wmActiveUser?(read('wordmoments-profile','')||'我的账号'):'游客模式';
  $('meStatus').textContent=wmActiveUser?$('cloudStatus').textContent:'数据保存在此设备，登录后可跨设备同步。';
  $('meAccount').textContent=wmActiveUser?'管理账号与同步':'登录或注册';
  if(document.activeElement!==$('meGoal'))$('meGoal').value=read('wordmoments-daily-goal',10);
  $('meCheckin').textContent=`${$('streakText').textContent} · 今日新学 ${statistics().learned} 词`;
}
new MutationObserver(renderMe).observe($('cloudStatus'),{childList:true});
new MutationObserver(()=>{$('meBackup').textContent=$('backupStatus').textContent}).observe($('backupStatus'),{childList:true});
for(const [btn,original] of Object.entries({meSettings:'settingsOpen',meAccount:'accountOpen',meExport:'exportData',meImport:'importData'}))$(btn).onclick=()=>$(original).click();
$('goalSave').onclick=()=>{
 const n=$('meGoal').valueAsNumber;
 if(!Number.isInteger(n)||n<1||n>500)return $('meGoal').reportValidity();
 if(write('wordmoments-daily-goal',n)){$('dailyGoal').value=n;updateStudyStats();updateProgress();$('goalSave').textContent='已保存';setTimeout(()=>$('goalSave').textContent='保存目标',1600);}
};
let noteLimit=12,editingId='',editingTime=0;
function resetNoteEditor(){
 editingId='';editingTime=0;$('cancelEdit').hidden=true;$('saveNote').textContent='保存随记 ↗';$('noteInput').value='';$('charCount').textContent='0 / 2000';
}
function renderNotes(){
 const list=$('notesList');list.replaceChildren();$('noteCount').textContent=`${notes.length} 篇`;$('moreNotes').hidden=noteLimit>=notes.length;
 if(!notes.length){const empty=document.createElement('div');empty.className='empty-notes';empty.textContent='还没有随记，写下你的第一句话吧。';list.append(empty);return;}
 const dateNumber=n=>n.createdAt||Number(n.id.match(/^\d{13}/)?.[0])||0;
 for(const note of [...notes].sort((a,b)=>dateNumber(b)-dateNumber(a)).slice(0,noteLimit)){
  const item=document.createElement('article');item.className='note-item';const date=document.createElement('time');date.textContent=note.date;
  const content=document.createElement('p');content.textContent=note.text;
  const edit=document.createElement('button'),del=document.createElement('button');edit.className='edit-note';edit.textContent='编辑';del.className='delete-note';del.textContent='删除';
  edit.onclick=()=>{
   if($('noteInput').value.trim()&&!confirm('用这篇随记替换正在输入的内容？'))return;
   editingId=note.id;editingTime=note.updatedAt||0;$('noteInput').value=note.text;$('noteInput').dispatchEvent(new Event('input'));$('saveNote').textContent='保存修改';$('cancelEdit').hidden=false;$('noteInput').focus();
  };
  del.onclick=()=>{if(confirm('确定删除这篇随记吗？打卡记录会保留。')&&storePractice({'wordmoments-notes':notes.filter(n=>n.id!==note.id)},null,{deleted:{...preferences.deleted,[note.id]:Date.now()}})){if(editingId===note.id)cancelNote();renderNotes()}};
  item.append(date,content,edit,del);list.append(item);
 }
}
function cancelNote(){resetNoteEditor();wmStorage.removeItem('wordmoments-draft')}
$('cancelEdit').onclick=cancelNote;$('moreNotes').onclick=()=>{noteLimit+=12;renderNotes()};
$('noteInput').oninput=()=>{const text=$('noteInput').value;$('charCount').textContent=`${text.length} / 2000`;try{wmStorage.setItem('wordmoments-draft',JSON.stringify(text))}catch{}};
$('noteInput').value=read('wordmoments-draft','');$('noteInput').oninput();
$('saveNote').onclick=()=>{
 const text=$('noteInput').value.trim();if(!text)return $('noteInput').focus();
 const old=notes.find(n=>n.id===editingId),now=Date.now();
 if(editingId&&(!old||(old.updatedAt||0)!==editingTime)){if(!confirm('原随记已在其他设备修改或删除，将这份草稿另存为新随记？'))return;editingId='';}
 const note=editingId?{...old,text,updatedAt:now}:{id:practiceId(),text,createdAt:now,updatedAt:now,date:new Date().toLocaleString('zh-CN',{year:'numeric',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'})};
 const next=editingId?notes.map(n=>n.id===editingId?note:n):[note,...notes];
 if(storePractice({'wordmoments-notes':next},editingId?null:{kind:'note',noteId:note.id})){cancelNote();renderNotes();complete('notes');}
};
renderNotes();
async function refreshDaily(){
 const day=today();renderDaily();if(!navigator.onLine||!window.loadDailyWord)return;
 try{const word=await window.loadDailyWord(day);if(word&&day===today()){wmStorage.setItem('wordmoments-daily-cache',JSON.stringify({day,word}));renderDaily()}}catch{}
}
let displayDay=today();
function refreshTime(){
 if(document.hidden)return;
 if(displayDay!==today()){
  displayDay=today();const now=new Date();$('dateDay').textContent=String(now.getDate()).padStart(2,'0');$('dateMonth').textContent=now.toLocaleString('en-US',{month:'short'}).toUpperCase();$('dateWeek').textContent=now.toLocaleString('zh-CN',{weekday:'long'});$('noteDate').textContent=now.toLocaleDateString('zh-CN');refreshDaily();
 }
 updateStudyStats();updateProgress();updateExperience();renderMe();
 if($('reviewView').classList.contains('active')&&$('reviewModeSelect').value==='due'&&!reviewQueue[reviewPosition]&&statistics().due)startReview();
}
setInterval(refreshTime,30000);document.addEventListener('visibilitychange',refreshTime);addEventListener('online',refreshDaily);
$('shareDay').onclick=()=>{
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1350;const c=canvas.getContext('2d');
 c.fillStyle='#f8f7f2';c.fillRect(0,0,1080,1350);
 function line(text,x,y,size,color='#304c3c',weight=500){c.font=`${weight} ${size}px "Microsoft YaHei",sans-serif`;c.fillStyle=color;c.fillText(text,x,y,900)}
 const stats=statistics();line('词间     WORD MOMENTS',88,128,36);line(today(),742,128,34);
 line('把英语，',84,334,94);line('放进每一天。',84,464,94,'#66865c',700);
 c.fillStyle='#385941';c.beginPath();c.roundRect(80,555,920,430,50);c.fill();line($('streakText').textContent,138,689,78,'#f4f8ef',700);
 line(`今日新学 ${stats.learned} 词     ·     已复习 ${stats.reviewed} 词`,138,810,44,'#f4f8ef');
 line(`今日练习 ${activityDays()[today()]||0} 次`,138,903,40,'#d7e8c6');
 line(dailyEntry()[0],90,1140,70,'#304c3c',700);line(dailyEntry()[1],90,1228,36);
 canvas.toBlob(async blob=>{if(!blob)return;const file=new File([blob],`词间-${today()}.png`,{type:'image/png'});
 if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});return}catch(e){if(e.name==='AbortError')return}}
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 });
};

showRoute();
