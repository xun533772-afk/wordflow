// Merge the supplied levels without duplicates, keeping prior examples and progress keys.
for (const [levelName, entries] of Object.entries(EXAM_VOCABULARY)) {
  if (!VOCABULARY[levelName]) VOCABULARY[levelName] = [];
  const current = new Map(VOCABULARY[levelName].map(entry => [entry[0].toLowerCase(), entry]));
  for (const entry of entries) {
    const previous = current.get(entry[0]);
    if (previous) { previous[1] = entry[1]; }
    else { VOCABULARY[levelName].push(entry); current.set(entry[0], entry); }
  }
}
// Retain each source entry in the phrase library. Add only single words to spelling.
const existingWorkplaceWords = new Set(VOCABULARY.workplace.map(entry => entry[0].toLowerCase()));
for (const entry of IMPORTED_PHRASES.workplace) {
  if (!/^[a-z]+$/i.test(entry.text) || existingWorkplaceWords.has(entry.text.toLowerCase())) continue;
  const word = entry.text.toLowerCase();
  VOCABULARY.workplace.push([word, entry.translation, '', entry.category]);
  existingWorkplaceWords.add(word);
}
const phrases = [
  {text:'Every day is a fresh start.', translation:'每一天都是一个新的开始。'},
  {text:'Take your time and enjoy the journey.', translation:'慢慢来，享受这段旅程。'},
  {text:'Good things take time.', translation:'美好的事情需要时间。'},
  {text:'What a lovely day it is!', translation:'多么美好的一天！'},
  {text:'I am proud of how far I have come.', translation:'我为自己走到今天感到骄傲。'},
  {text:'A little progress is still progress.', translation:'一点点进步也是进步。'},
  {text:'Let’s make today a good day.', translation:'让我们把今天过得美好。'},
  {text:'There is beauty in everyday moments.', translation:'日常的点滴中藏着美好。'}
];
const $ = id => document.getElementById(id);
const today = () => {const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const read = (key, fallback) => {try {return JSON.parse(wmStorage.getItem(key)) ?? fallback} catch {return fallback}};
const write = (key, value) => {try {wmStorage.setItem(key, JSON.stringify(value)); return true} catch {alert('保存失败，请检查浏览器是否允许本地存储。'); return false}};
let progress = read('wordmoments-progress', {}), notes = read('wordmoments-notes', []), wordIndex = 0, phraseIndex = 0, recognition = null;
if (progress.date !== today()) progress = {date:today(), spelling:false, speaking:false, notes:false};
function updateProgress(){const count = ['spelling','speaking','notes'].filter(k => progress[k]).length; $('progressCount').textContent=count; $('progressRing').style.background=`conic-gradient(#d7e8c6 ${count*120}deg,#ffffff36 0deg)`; $('progressText').textContent=count===0?'完成一个练习，开启今天的学习吧':count===3?'太棒了，今天的三项练习都完成啦！':`已经完成 ${count} 项练习，继续保持好节奏`;}
function complete(type){if (type !== 'spelling' && typeof recordActivity === 'function') recordActivity(); if(progress.date!==today()) progress={date:today(),spelling:false,speaking:false,notes:false}; progress[type]=true; write('wordmoments-progress',progress); updateProgress()}
let enteredSpelling = false;
function openView(name){if (typeof updateExperience === 'function') updateExperience(); updateStudyStats(); const prior = document.querySelector('.view.active')?.id; if (name === 'spelling' && prior !== 'spellingView') { if (enteredSpelling) startLearningRound(); enteredSpelling = true; } if (name === 'review' && prior !== 'reviewView') startReview(); if(recognition){recognition.abort();recognition=null;$('recordButton').classList.remove('recording');$('recordStatus').textContent='点击开始跟读'} document.querySelectorAll('.view').forEach(el=>el.classList.toggle('active',el.id===`${name}View`));document.querySelectorAll('.nav-item').forEach(el=>el.classList.toggle('active',el.dataset.open===name)); if (name === 'spelling') { if (!window.matchMedia('(pointer: coarse)').matches) $('spellingInput').focus(); autoSpeakWord(); } window.scrollTo(0,0)}
document.querySelectorAll('[data-open]').forEach(el=>el.addEventListener('click',()=>openView(el.dataset.open)));
let pronunciationAccent = read('wordmoments-accent', 'en-US');
if (!['en-US','en-GB'].includes(pronunciationAccent)) pronunciationAccent = 'en-US';
function updateAccentControls(){ document.querySelectorAll('[data-accent]').forEach(button => { const selected = button.dataset.accent === pronunciationAccent; button.setAttribute('aria-pressed', String(selected)); }); }
function selectVoice(){ const voices = speechSynthesis.getVoices ? speechSynthesis.getVoices() : []; return voices.find(voice => voice.lang?.replace('_','-').toLowerCase() === pronunciationAccent.toLowerCase()); }
function speak(text){if(!('speechSynthesis' in window)){alert('当前浏览器不支持语音播放。');return} const voice=selectVoice(); if(!voice){ const label=pronunciationAccent==='en-GB'?'英式':'美式'; const status=$('voiceStatus'); status.textContent=`当前设备未提供${label}语音，请在系统中安装后重试。`; return; } $('voiceStatus').textContent=''; speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.lang=pronunciationAccent;utterance.voice=voice;utterance.rate=.85;speechSynthesis.speak(utterance)}
document.querySelectorAll('[data-accent]').forEach(button => button.addEventListener('click', () => { pronunciationAccent = button.dataset.accent; write('wordmoments-accent', pronunciationAccent); updateAccentControls(); $('voiceStatus').textContent=''; if (typeof renderWordPhonetic === 'function' && typeof pool !== 'undefined') renderWordPhonetic(roundFinished ? '' : pool[wordIndex]?.[0] || '', pronunciationAccent); }));
if ('speechSynthesis' in window) speechSynthesis.addEventListener('voiceschanged', () => {});
updateAccentControls();
let level = read('wordmoments-level', 'workplace');
if (!VOCABULARY[level]) level = 'workplace';
let wrongWords = read('wordmoments-wrong', {}), reviewMode = false, pool = [], checkedCorrect = false;
let learningRecorded = false, roundFinished = false, favoritesMode = false;
let favorites = read('wordmoments-favorites', {}); if (!favorites || typeof favorites !== 'object' || Array.isArray(favorites)) favorites = {};
function updateScenes() { const select = $('sceneSelect'); select.replaceChildren(); const add = (value, label) => { const option = document.createElement('option'); option.value = value; option.textContent = label; select.append(option); }; add('all', '全部场景'); [...new Set(VOCABULARY.workplace.map(w => w[3]).filter(Boolean))].forEach(scene => add(scene, scene)); }
updateScenes();
$('levelSelect').value = level;
function keyFor(word) { return `${level}:${word[0]}`; }
function updatePool() { $('sceneSelect').hidden = $('sceneLabel').hidden = level !== 'workplace'; startLearningRound(); }
function renderWord() {
  resetSpellingKeyboard();
  const list = VOCABULARY[level];
  $('libraryCount').textContent = `当前词库 ${list.length} 词 · 内容持续扩充中`;
  $('reviewToggle').textContent = `${reviewMode ? '返回全部单词' : '错词复习'} · ${Object.keys(wrongWords).filter(k => k.startsWith(level + ':')).length}`;
  $('wordMode').textContent = reviewMode ? '错词复习' : favoritesMode ? '收藏练习' : '单词练习';
  const word = roundFinished ? null : pool[wordIndex];
  $('wordIndex').textContent = pool.length ? `本轮 ${roundFinished ? pool.length : wordIndex + 1} / ${pool.length}` : '0 / 0';
  $('wordMeaning').textContent = word ? word[1] : (roundFinished ? '本轮学习完成！' : '暂无待练单词');
  $('wordHint').textContent = word ? (word[3] || '根据中文释义拼写英文') : (roundFinished ? '开始新一轮，继续学习吧' : '切换词库或返回全部单词');
  if (typeof renderWordPhonetic === 'function') renderWordPhonetic(word?.[0] || '', pronunciationAccent);
  $('letterCount').textContent = word ? `共 ${Array.from(word[0]).filter(c => /[a-z]/i.test(c)).length} 个字母` : '';
  $('wordExample').textContent = '';
  checkedCorrect = false; $('spellingInput').value = ''; $('spellingFeedback').textContent = ''; $('spellingFeedback').classList.remove('error');
  if (typeof refreshFavorite === 'function') refreshFavorite(word);
  $('wordSound').disabled = !word; $('spellingInput').disabled = !word; $('letterKeyboard').hidden = !word; $('nextWord').disabled = !word && !roundFinished; $('nextWord').textContent = roundFinished ? '开始新一轮 ↗' : '换一个单词 ↗';
  if (word && document.querySelector('.view.active')?.id === 'spellingView') autoSpeakWord();
}
// Touch devices keep the system keyboard closed; desktops retain physical typing.
const touchKeyboardOnly = window.matchMedia('(pointer: coarse)').matches;
$('spellingInput').readOnly = touchKeyboardOnly;
if (!touchKeyboardOnly) $('spellingInput').removeAttribute('inputmode');
function createSpellingKeyboard() {
  const wrap = $('letterKeyboard'), input = $('spellingInput');
  const layouts = {
    ABC: ['qwertyuiop','asdfghjkl','zxcvbnm'],
    '123': ['1234567890',`-/:;()$&@"`, `.,?!'`],
    '#+=': ['[]{}#%^*+=', `_\\|~<>€£¥•`, `.,?!'`]
  };
  const icons = {
    Shift:'<path d="M12 3 2 13h5v8h10v-8h5z"/>',
    Locked:'<path d="M12 2 2 12h5v5h10v-5h5zM7 21h10"/>',
    Backspace:'<path d="M9 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H9L2 12Z"/><path d="m11 9 6 6m0-6-6 6"/>'
  };
  let layout='ABC', shift=0, lastShift=0, held=null, delay, repeat;
  function keyButton(key, label=key, kind='') {
    const el=document.createElement('button');
    el.type='button'; el.className='keyboard-key '+kind; el.dataset.key=key;
    if (label==='Shift'||label==='Backspace'||label==='Locked') {
      el.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[label]}</svg>`;
      el.setAttribute('aria-label',label==='Backspace'?'删除':label==='Locked'?'取消大写锁定':'切换大小写');
      if(key==='Shift')el.setAttribute('aria-pressed',String(shift>0));
    } else el.textContent=label;
    if(key==='Enter'||key===' ')el.setAttribute('aria-label',key==='Enter'?'回车':'空格');
    return el;
  }
  function draw() {
    const focusKey=wrap.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    wrap.replaceChildren();wrap.dataset.layout=layout;
    layouts[layout].forEach((keys,i)=>{
      const row=document.createElement('div');row.className='keyboard-row';
      if(i===2){
        const mode=layout==='123'?'#+=':'123';
        row.append(layout==='ABC'?keyButton('Shift',shift===2?'Locked':'Shift','modifier shift'):keyButton(mode,mode,'modifier'));
      }
      for(const key of keys)row.append(keyButton(key,shift?key.toUpperCase():key,'character'));
      if(i===2)row.append(keyButton('Backspace','Backspace','modifier delete'));
      wrap.append(row);
    });
    const bottom=document.createElement('div');bottom.className='keyboard-row keyboard-bottom';
    const mode=layout==='ABC'?'123':'ABC';
    bottom.append(keyButton(mode,mode,'modifier'),keyButton(' ','space','space'),keyButton('Enter','return','modifier return'));
    wrap.append(bottom);
    if(focusKey)Array.from(wrap.querySelectorAll('button')).find(el=>el.dataset.key===focusKey)?.focus({preventScroll:true});
  }
  function edit(key){
    const start=input.selectionStart??input.value.length,end=input.selectionEnd??start;
    const deleting=key==='Backspace';
    if(deleting && !end)return;
    if(!deleting && input.value.length-(end-start)>=80)return;
    input.setRangeText(deleting?'':shift?key.toUpperCase():key, deleting && start===end?start-1:start,end,'end');
    input.scrollLeft=input.scrollWidth;
    input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function stopHold(){
    clearTimeout(delay);clearInterval(repeat);
    if(held)held.classList.remove('pressed');
    held=null;
  }
  wrap.addEventListener('mousedown',e=>e.preventDefault());
  wrap.addEventListener('contextmenu',e=>e.preventDefault());
  wrap.addEventListener('pointerdown',e=>{
    const el=e.target.closest('button');
    if(!el || !e.isPrimary || e.button!==0 || input.disabled)return;
    stopHold();held=el;el.classList.add('pressed');
    if(el.dataset.key==='Backspace'){
      el.setPointerCapture(e.pointerId);
      delay=setTimeout(()=>{
        el.dataset.repeated='true';edit('Backspace');
        repeat=setInterval(()=>edit('Backspace'),85);
      },420);
      delete el.dataset.repeated;
    }
  });
  for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,stopHold);
  document.addEventListener('visibilitychange',stopHold);
  wrap.addEventListener('click',e=>{
    const el=e.target.closest('button');if(!el || input.disabled)return;
    const key=el.dataset.key;
    if(el.dataset.repeated){delete el.dataset.repeated;if(e.detail)return;}
    if(key==='Shift'){
      const now=Date.now();shift=shift===1&&now-lastShift<380?2:shift?0:1;
      lastShift=now;draw();return;
    }
    lastShift=0;
    if(Object.hasOwn(layouts,key)){layout=key;shift=0;draw();return;}
    if(key==='Enter'){handleSpellingEnter();return;}
    edit(key);
    if((shift===1 && key!=='Backspace') || (layout!=='ABC' && (key===' ' || key==="'"))){
      shift=0;layout='ABC';draw();
    }
  });
  draw();
  return ()=>{stopHold();lastShift=0;if(shift||layout!=='ABC'){shift=0;layout='ABC';draw();}};
}
function speakCurrentWord() { const word=pool[wordIndex]; if (word && !roundFinished) speak(word[0]); }
function fitSpellingKeyboard() {
  if (!$('spellingView').classList.contains('active') || $('letterKeyboard').hidden || !matchMedia('(max-width:560px), (orientation:landscape) and (max-height:540px) and (pointer:coarse)').matches) return;
  const nav=document.querySelector('.bottom-nav').getBoundingClientRect();
  const bottom=nav.height && nav.width>nav.height ? nav.top : innerHeight;
  const offset=$('letterKeyboard').getBoundingClientRect().bottom + 8 - bottom;
  if(offset>0)window.scrollBy(0,Math.ceil(offset));
}
// Reposition only after the layout has settled. Keep the round and answer intact.
let rotationTimer;
window.addEventListener('resize',()=>{
  clearTimeout(rotationTimer);
  rotationTimer=setTimeout(()=>{
    if(document.querySelector('dialog[open], .view.active details[open]'))return;
    fitSpellingKeyboard();
  },160);
});
function autoSpeakWord() {
  if (!$('spellingView').classList.contains('active') || !pool[wordIndex] || roundFinished) return;
  requestAnimationFrame(fitSpellingKeyboard);
  window.setTimeout(()=>{
    if (!$('spellingView').classList.contains('active'))return;
    speakCurrentWord();
    fitSpellingKeyboard();
  },80);
}
function handleSpellingEnter() {
  const input=$('spellingInput');
  if (checkedCorrect && pool[wordIndex] && input.value.trim().toLowerCase() === pool[wordIndex][0].toLowerCase()) $('nextWord').click();
  else checkSpelling();
}
const resetSpellingKeyboard=createSpellingKeyboard();
$('wordSound').addEventListener('mousedown', e => { e.preventDefault(); });
$('wordSound').addEventListener('pointerdown', e => { e.preventDefault(); });
$('wordSound').onclick = () => { speakCurrentWord(); };
$('levelSelect').onchange = () => { level = $('levelSelect').value; write('wordmoments-level', level); reviewMode = false; favoritesMode = false; $('sceneSelect').value = 'all'; updatePool(); };
$('sceneSelect').onchange = updatePool;
$('reviewToggle').onclick = () => { reviewMode = !reviewMode; favoritesMode = false; updatePool(); };
function checkSpelling() {
  const word = pool[wordIndex]; if (!word) return;
  const value = $('spellingInput').value.trim().toLowerCase();
  checkedCorrect = false;
  if (!value) { $('spellingFeedback').textContent = '先输入你的答案吧。'; $('spellingFeedback').classList.add('error'); return; }
  const correct = value === word[0].toLowerCase();
  checkedCorrect = correct;
  $('spellingFeedback').textContent = correct ? '拼写正确！再按回车进入下一个单词 ✨' : `再试试看，正确拼写是 ${word[0]}`;
  $('spellingFeedback').classList.toggle('error', !correct);
  $('wordExample').textContent = word[2] ? `例句：${word[2]}` : '此词条的来源文档未提供例句。';
  if (correct) { if (!recordLearning(word)) { checkedCorrect = false; return; } if (wrongWords[keyFor(word)]) { delete wrongWords[keyFor(word)]; write('wordmoments-wrong', wrongWords); } complete('spelling'); }
  else { wrongWords[keyFor(word)] = true; write('wordmoments-wrong', wrongWords); }
  const count = Object.keys(wrongWords).filter(k => k.startsWith(level + ':')).length;
  $('reviewToggle').textContent = `${reviewMode ? '返回全部单词' : '错词复习'} · ${count}`;
};
$('spellingInput').addEventListener('input', () => { checkedCorrect = false; });
$('spellingInput').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  handleSpellingEnter();
});
let lastNextClick = 0;
$('nextWord').onclick = event => { if (event.detail > 0) { const now = Date.now(); if (now - lastNextClick < 350) return; lastNextClick = now; } if (roundFinished) { startLearningRound(); return; } if (!pool.length) return; if (wordIndex + 1 >= pool.length) roundFinished = true; else wordIndex++; learningRecorded = false; updateLastWord(); sessionSave(); renderWord(); };
let phraseSource = 'original', phrasePool = [];
function stopRecognition() { if (recognition) { recognition.abort(); recognition = null; $('recordButton').classList.remove('recording'); } }
function updatePhraseCategories() {
  const select = $('phraseCategory'); select.replaceChildren();
  const add = (value, label) => { const option = document.createElement('option'); option.value = value; option.textContent = label; select.append(option); };
  add('all', '全部场景');
  if (phraseSource !== 'original') [...new Set(IMPORTED_PHRASES[phraseSource].map(item => item.category))].forEach(category => add(category, category));
  select.disabled = phraseSource === 'original';
}
function updatePhrasePool() {
  const category = $('phraseCategory').value;
  phrasePool = phraseSource === 'original' ? phrases : IMPORTED_PHRASES[phraseSource].filter(item => category === 'all' || item.category === category);
  phraseIndex = 0; renderPhrase();
}
function renderPhrase() {
  const item = phrasePool[phraseIndex];
  $('phraseIndex').textContent = item ? `${phraseIndex + 1} / ${phrasePool.length}` : '0 / 0';
  $('phraseMode').textContent = item?.category || '每日一句';
  $('phraseText').textContent = item?.text || '当前分类没有内容';
  $('phraseTranslation').textContent = item?.translation || '';
  $('recognitionResult').textContent = ''; $('recordStatus').textContent = '点击开始跟读';
  $('phraseSound').disabled = $('recordButton').disabled = $('nextPhrase').disabled = $('previousPhrase').disabled = !item;
}
$('phraseSource').onchange = () => { stopRecognition(); phraseSource = $('phraseSource').value; updatePhraseCategories(); updatePhrasePool(); };
$('phraseCategory').onchange = () => { stopRecognition(); updatePhrasePool(); };
$('phraseSound').onclick = () => { if (phrasePool[phraseIndex]) speak(phrasePool[phraseIndex].text); };
$('nextPhrase').onclick = () => { stopRecognition(); phraseIndex = (phraseIndex + 1) % phrasePool.length; renderPhrase(); };
$('previousPhrase').onclick = () => { stopRecognition(); phraseIndex = (phraseIndex - 1 + phrasePool.length) % phrasePool.length; renderPhrase(); };
$('recordButton').onclick=()=>{if(recognition){recognition.stop();return}const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SpeechRecognition){$('recordStatus').textContent='当前浏览器不支持语音识别，可先听示范并跟读。';return}const speakingOwner=wmActiveUser;recognition=new SpeechRecognition();recognition.lang=pronunciationAccent;recognition.interimResults=false;recognition.maxAlternatives=1;recognition.onstart=()=>{$('recordButton').classList.add('recording');$('recordStatus').textContent='正在聆听，读完后稍等片刻…';$('recognitionResult').textContent=''};recognition.onresult=e=>{if(wmActiveUser!==speakingOwner)return;const result=e.results[0][0].transcript;$('recognitionResult').textContent=`听到你说：${result}`;$('recordStatus').textContent='完成一次跟读，继续加油！';complete('speaking')};recognition.onerror=e=>{$('recordStatus').textContent=e.error==='not-allowed'?'请允许浏览器使用麦克风后重试。':'没有听清，请再试一次。'};recognition.onend=()=>{$('recordButton').classList.remove('recording');if($('recordStatus').textContent.includes('正在聆听'))$('recordStatus').textContent='点击开始跟读';recognition=null};try{recognition.start()}catch{$('recordStatus').textContent='无法启动语音识别，请稍后重试。';recognition=null}};
function renderNotes(){const list=$('notesList');list.replaceChildren();$('noteCount').textContent=`${notes.length} 篇`;if(!notes.length){const empty=document.createElement('div');empty.className='empty-notes';empty.innerHTML='<span>✎</span>还没有随记，写下你的第一句话吧。';list.append(empty);return}notes.forEach(note=>{const item=document.createElement('article');item.className='note-item';const date=document.createElement('time');date.textContent=note.date;const content=document.createElement('p');content.textContent=note.text;const del=document.createElement('button');del.className='delete-note';del.textContent='删除';del.onclick=()=>{if(confirm('确定删除这篇随记吗？')){const next=notes.filter(n=>n.id!==note.id);if(write('wordmoments-notes',next)){notes=next;renderNotes()}}};item.append(date,content,del);list.append(item)})}
$('noteInput').addEventListener('input',()=>{$('charCount').textContent=`${$('noteInput').value.length} / 2000`});$('saveNote').onclick=()=>{const text=$('noteInput').value.trim();if(!text){$('noteInput').focus();return}const next=[{id:Date.now().toString()+Math.random().toString(36).slice(2),text,date:new Date().toLocaleString('zh-CN',{year:'numeric',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'})},...notes];if(write('wordmoments-notes',next)){notes=next;try{wmStorage.removeItem('wordmoments-draft')}catch{}$('noteInput').value='';$('charCount').textContent='0 / 2000';renderNotes();complete('notes')}};
$('resetBtn').onclick=()=>{if(confirm('确定重置今天的学习进度吗？随记不会删除。')){progress={date:today(),spelling:false,speaking:false,notes:false};write('wordmoments-progress',progress);updateProgress()}};
const studyKey = 'wordmoments-study-v1';
let studyRecords = read(studyKey, {});
if (!studyRecords || Array.isArray(studyRecords) || typeof studyRecords !== 'object') studyRecords = {};
let lastLearningWord = read('wordmoments-last-learning', '');
const levelNames = {primary:'小学', middle:'初中', high:'高中', university:'大学英语', cet4:'英语四级', cet6:'英语六级', workplace:'职场英语'};
function wordId(levelName, word) { return levelName + ':' + word[0].toLowerCase(); }
function shuffled(items, avoid) {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
  if (result.length > 1 && wordId(level, result[0]) === avoid) { const j = 1 + Math.floor(Math.random() * (result.length - 1)); [result[0], result[j]] = [result[j], result[0]]; }
  return result;
}
function saveRecords(next) { if (!write(studyKey, next)) return false; studyRecords = next; updateStudyStats(); return true; }
function dayOf(timestamp) { if (!timestamp) return ''; const d = new Date(timestamp); if (Number.isNaN(d.getTime())) return ''; return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function statistics() {
  const records = Object.values(studyRecords), now = Date.now(), day = today();
  return {learned:records.filter(r => dayOf(r.firstLearnedAt) === day).length, reviewed:records.filter(r => (r.history || []).some(h => dayOf(h.at) === day)).length, due:records.filter(r => Number(r.nextReviewAt) <= now).length, unfamiliar:records.filter(r => (r.streak || 0) < 3).length, mastered:records.filter(r => (r.streak || 0) >= 3).length};
}
function updateStudyStats() {
  const st = statistics(), rows = [['今日新学',wmActiveUser ? `${st.learned}/${read('wordmoments-daily-goal',10)}` : st.learned],['今日已复习',st.reviewed],['今日待复习',st.due],['未掌握',st.unfamiliar],['已掌握',st.mastered]];
  for (const target of [$('studyStats'), $('reviewStats')]) { target.replaceChildren(); for (const [label,count] of rows) { const item = document.createElement('div'), value = document.createElement('strong'), title = document.createElement('span'); value.textContent = count; title.textContent = label; item.append(value,title); target.append(item); } }
}
function recordLearning(word) {
  if (learningRecorded) return true;
  const id = wordId(level, word), now = Date.now(), old = studyRecords[id];
  const record = old ? {...old, learnCount:(old.learnCount || 0) + 1, lastLearnedAt:now} : {id, level, word:word[0], meaning:word[1], learnCount:1, reviewCount:0, firstLearnedAt:now, lastLearnedAt:now, lastReviewedAt:null, nextReviewAt:now, streak:0, mastery:'unfamiliar', history:[]};
  if (!saveRecords({...studyRecords, [id]:record})) return false;
  learningRecorded = true; sessionSave(); if (typeof recordActivity === 'function') recordActivity(); return true;
}
function sessionSave() { try { sessionStorage.setItem(wmMappedKey('wordmoments-learning-round'), JSON.stringify({level, scene:$('sceneSelect').value, reviewMode, favoritesMode, words:pool.map(w => w[0]), wordIndex, roundFinished, learningRecorded})); } catch {} }
function updateLastWord() { if (!pool[wordIndex] || roundFinished) return; lastLearningWord = wordId(level, pool[wordIndex]); try { wmStorage.setItem('wordmoments-last-learning', JSON.stringify(lastLearningWord)); } catch {} }
function eligibleWords() { const scene = $('sceneSelect').value; return VOCABULARY[level].filter(w => (level !== 'workplace' || scene === 'all' || w[3] === scene) && (!reviewMode || wrongWords[keyFor(w)]) && (!favoritesMode || favorites[wordId(level, w)])); }
function startLearningRound() { pool = shuffled(eligibleWords(), lastLearningWord); wordIndex = 0; roundFinished = false; learningRecorded = false; updateLastWord(); sessionSave(); renderWord(); }
function restoreLearningRound() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(wmMappedKey('wordmoments-learning-round')));
    if (!saved || saved.level !== level || saved.scene !== $('sceneSelect').value || (!!saved.reviewMode !== reviewMode || !!saved.favoritesMode !== favoritesMode) || !Array.isArray(saved.words)) return false;
    const eligible = (reviewMode || favoritesMode) ? VOCABULARY[level].filter(w => level !== 'workplace' || $('sceneSelect').value === 'all' || w[3] === $('sceneSelect').value) : eligibleWords(), byWord = new Map(eligible.map(w => [w[0],w]));
    if ((!reviewMode && !favoritesMode && saved.words.length !== eligible.length) || new Set(saved.words).size !== saved.words.length || saved.words.some(w => !byWord.has(w))) return false;
    if (!Number.isInteger(saved.wordIndex) || saved.wordIndex < 0 || saved.wordIndex >= Math.max(1,saved.words.length)) return false;
    pool = saved.words.map(w => byWord.get(w)); wordIndex = saved.wordIndex; roundFinished = !!saved.roundFinished; learningRecorded = !!saved.learningRecorded; return true;
  } catch { return false; }
}
let reviewQueue = [], reviewPosition = 0, answerShown = false, reviewLocked = false, reviewTimer = null;
function shuffleReview(items) { const out = items.slice(); for (let i = out.length-1; i>0; i--) { const j = Math.floor(Math.random()*(i+1)); [out[i],out[j]]=[out[j],out[i]]; } return out; }
function startReview() {
  if (reviewTimer) clearTimeout(reviewTimer); reviewLocked = false; answerShown = false;
  const mode = $('reviewModeSelect').value, now = Date.now();
  let list = Object.values(studyRecords).filter(r => r && r.id && r.word);
  if (mode === 'due') list = list.filter(r => Number(r.nextReviewAt) <= now);
  if (mode === 'unfamiliar') list = list.filter(r => (r.streak || 0) < 3);
  list = shuffleReview(list);
  if (mode === 'due' || mode === 'unfamiliar') list.sort((a,b) => {
    const overdueDays = r => Math.max(0, Math.floor((now - Number(r.nextReviewAt || now)) / 86400000));
    return overdueDays(b) - overdueDays(a) || (a.streak || 0) - (b.streak || 0);
  });
  reviewQueue = list.map(r => r.id); reviewPosition = 0; renderReview();
}
function renderReview() {
  answerShown = false; const id = reviewQueue[reviewPosition], record = studyRecords[id];
  $('reviewProgress').textContent = record ? `本轮复习 ${reviewPosition + 1} / ${reviewQueue.length}` : '';
  $('reviewContent').hidden = !record; $('reviewEmpty').hidden = !!record;
  $('reviewFeedback').hidden = true; $('reviewMeaning').hidden = true; $('revealReview').hidden = false;
  if (!record) { $('reviewEmpty').textContent = reviewQueue.length ? '本轮复习完成，做得真棒！' : ($('reviewModeSelect').value === 'due' ? '今日暂无待复习单词，继续学习吧。' : '这里还没有符合条件的单词，先去拼写练习吧。'); return; }
  $('reviewWord').textContent = record.word; $('reviewLevel').textContent = levelNames[record.level] || record.level; $('reviewMeaning').textContent = record.meaning;
}
$('reviewModeSelect').onchange = startReview;
$('reviewSound').onclick = () => { const r = studyRecords[reviewQueue[reviewPosition]]; if (r) speak(r.word); };
$('revealReview').onclick = () => { if (!studyRecords[reviewQueue[reviewPosition]]) return; answerShown = true; $('reviewMeaning').hidden = false; $('reviewFeedback').hidden = false; $('revealReview').hidden = true; };
document.querySelectorAll('[data-rating]').forEach(button => button.addEventListener('click', () => {
  if (reviewLocked || !answerShown) return;
  const rating = button.dataset.rating, id = reviewQueue[reviewPosition], old = studyRecords[id];
  if (!old || !['again','hard','known'].includes(rating)) return;
  reviewLocked = true;
  const now = Date.now(), streak = rating === 'known' ? (old.streak || 0) + 1 : 0;
  const interval = rating === 'again' ? 10 * 60000 : rating === 'hard' ? 86400000 : [1, 3, 7, 14, 30, 60, 120][Math.min(streak-1, 6)] * 86400000;
  const record = {...old, reviewCount:(old.reviewCount || 0)+1, lastReviewedAt:now, nextReviewAt:now+interval, streak, mastery:streak >= 3 ? 'mastered' : 'unfamiliar', history:[...(old.history || []), {rating, at:now}]};
  if (!saveRecords({...studyRecords, [id]:record})) { reviewLocked = false; return; }
  if (typeof recordActivity === 'function') recordActivity(); reviewPosition++; renderReview(); reviewTimer = setTimeout(() => { reviewLocked = false; }, 350);
}));
function initializeStudy() {
  try { const saved = JSON.parse(sessionStorage.getItem(wmMappedKey('wordmoments-learning-round'))); if (saved && saved.level === level) { if ([...$('sceneSelect').options].some(option => option.value === saved.scene)) $('sceneSelect').value = saved.scene; reviewMode = !!saved.reviewMode; favoritesMode = !!saved.favoritesMode; } } catch {}
  $('sceneSelect').hidden = $('sceneLabel').hidden = level !== 'workplace';
  if (!restoreLearningRound()) startLearningRound(); else { updateLastWord(); renderWord(); }
  updateStudyStats();
}

const date=new Date();$('dateMonth').textContent=date.toLocaleString('en-US',{month:'short'}).toUpperCase();$('dateDay').textContent=String(date.getDate()).padStart(2,'0');$('dateWeek').textContent=date.toLocaleString('zh-CN',{weekday:'long'});$('noteDate').textContent=date.toLocaleDateString('zh-CN');initializeStudy(); updatePhraseCategories();updatePhrasePool();renderNotes();updateProgress();

// Registration and safe activation are handled by updates.js.
if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone || read('wordmoments-hide-install', false)) $('installCard').hidden = true;
$('dismissInstall').onclick = () => { $('installCard').hidden = true; write('wordmoments-hide-install', true); };







