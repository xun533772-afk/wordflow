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
const write = (key, value) => {try {wmStorage.setItem(key, JSON.stringify(value));
  if(['wordmoments-accent','wordmoments-profile','wordmoments-daily-goal','wordmoments-level','wordmoments-hide-install'].includes(key)){
    preferences={...preferences,times:{...preferences.times,[key]:Date.now()}};wmStorage.setItem(PREF_KEY,JSON.stringify(preferences));
  }return true} catch {alert('保存失败，请检查浏览器是否允许本地存储。'); return false}};
let progress = read('wordmoments-progress', {}), notes = read('wordmoments-notes', []), wordIndex = 0, phraseIndex = 0, recognition = null;
if (progress.date !== today()) progress = {date:today(), spelling:false, speaking:false, notes:false};
function complete(type){if(progress.date!==today()) progress={date:today(),spelling:false,speaking:false,notes:false}; progress[type]=true; write('wordmoments-progress',progress); updateProgress()}
let enteredSpelling = false;
function openView(name){ routeTo(name); updateProgress(); if (typeof updateExperience === 'function') updateExperience(); updateStudyStats(); const prior = document.querySelector('.view.active')?.id; if (name === 'spelling' && prior !== 'spellingView') { if (enteredSpelling && (!$('spellingInput').value||checkedCorrect)) startLearningRound(); enteredSpelling = true; } if (name === 'review' && prior !== 'reviewView') startReview(); if(recognition){recognition.abort();recognition=null;$('recordButton').classList.remove('recording');$('recordStatus').textContent='点击开始跟读'} document.querySelectorAll('.view').forEach(el=>el.classList.toggle('active',el.id===`${name}View`));document.querySelectorAll('.nav-item').forEach(el=>el.classList.toggle('active',el.dataset.open===name)); if (name === 'spelling') { if (!window.matchMedia('(pointer: coarse)').matches) $('spellingInput').focus(); autoSpeakWord(); } window.scrollTo(0,0)}
document.querySelectorAll('[data-open]').forEach(el=>el.addEventListener('click',()=>openView(el.dataset.open)));
let pronunciationAccent = read('wordmoments-accent', 'en-US');
if (!['en-US','en-GB'].includes(pronunciationAccent)) pronunciationAccent = 'en-US';
function updateAccentControls(){ document.querySelectorAll('[data-accent]').forEach(button => { const selected = button.dataset.accent === pronunciationAccent; button.setAttribute('aria-pressed', String(selected)); }); }
function selectVoice(){ const voices = speechSynthesis.getVoices ? speechSynthesis.getVoices() : []; return voices.find(voice => voice.lang?.replace('_','-').toLowerCase() === pronunciationAccent.toLowerCase()); }
function speak(text){
 const status=$('voiceStatus'),notice=$('audioNotice');
 function showError(){
   const msg=`暂时无法播放${pronunciationAccent==='en-GB'?'英式':'美式'}发音，请检查系统英语语音包。`;
   if($('spellingView').classList.contains('active')){status.textContent=msg;requestAnimationFrame(fitSpellingKeyboard);}
   else {notice.textContent=msg;notice.hidden=false;clearTimeout(showError.timer);showError.timer=setTimeout(()=>notice.hidden=true,4000)}
 }
 if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return showError();
 status.textContent='';notice.hidden=true;speechSynthesis.cancel();
 const utterance=new SpeechSynthesisUtterance(text),voice=selectVoice();
 utterance.lang=pronunciationAccent;if(voice)utterance.voice=voice;
 utterance.rate=.85;utterance.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))showError()};
 speechSynthesis.speak(utterance);
}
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
  resetSpellingKeyboard();lastAttempt=null;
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
  $('wordExample').textContent = ''; $('wordExample').dataset.word='';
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
  if (checkedCorrect && pool[wordIndex] && acceptedAnswer(pool[wordIndex],input.value)) $('nextWord').click();
  else checkSpelling();
}
const resetSpellingKeyboard=createSpellingKeyboard();
if(window.ResizeObserver){
 const fit=new ResizeObserver(()=>{if(!document.querySelector('details[open],dialog[open]'))requestAnimationFrame(fitSpellingKeyboard)});
 fit.observe(document.querySelector('.spelling-card .exercise-center'));
}
$('wordSound').addEventListener('mousedown', e => { e.preventDefault(); });
$('wordSound').addEventListener('pointerdown', e => { e.preventDefault(); });
$('wordSound').onclick = () => { speakCurrentWord(); };
$('levelSelect').onchange = () => { level = $('levelSelect').value; write('wordmoments-level', level); reviewMode = false; favoritesMode = false; $('sceneSelect').value = 'all'; updatePool(); };
$('sceneSelect').onchange = updatePool;
$('reviewToggle').onclick = () => { reviewMode = !reviewMode; favoritesMode = false; updatePool(); };
let lastAttempt=null;
function checkSpelling() {
  const word = pool[wordIndex]; if (!word) return;
  const value = $('spellingInput').value.trim().toLowerCase();
  if(value&&lastAttempt?.word===word&&lastAttempt.value===value&&Date.now()-lastAttempt.time<350)return;
  lastAttempt={word,value,time:Date.now()};
  checkedCorrect = false;
  if (!value) { $('spellingFeedback').textContent = '先输入你的答案吧。'; $('spellingFeedback').classList.add('error'); return; }
  const correct = acceptedAnswer(word,value);
  if(!recordAttempt(word,correct))return;
  checkedCorrect = correct;
  $('spellingFeedback').textContent = correct ? '拼写正确！再按回车进入下一个单词 ✨' : `再试试看，正确拼写是 ${word[0]}`;
  $('spellingFeedback').classList.toggle('error', !correct);
  showWordDetails(word);
  if(correct)complete('spelling');
  const count = Object.keys(wrongWords).filter(k => k.startsWith(level + ':')).length;
  $('reviewToggle').textContent = `${reviewMode ? '返回全部单词' : '错词复习'} · ${count}`;
};
$('spellingInput').addEventListener('input', () => { checkedCorrect=false;sessionSave($('spellingInput').value); });
$('spellingInput').addEventListener('keydown', e => {
  if (e.repeat || e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  handleSpellingEnter();
});
let lastNextClick = 0;
$('nextWord').onclick = event => { if (event.detail > 0) { const now = Date.now(); if (now - lastNextClick < 350) return; lastNextClick = now; } if (roundFinished) { startLearningRound(); return; } if (!pool.length) return; if (wordIndex + 1 >= pool.length) roundFinished = true; else wordIndex++; learningRecorded = false; updateLastWord(); sessionSave(); renderWord(); };
let phraseSource = 'original', phrasePool = [];
function stopRecognition(){window.endPractice?.()}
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
$('resetBtn').onclick=()=>{updateProgress();updateStudyStats();updateExperience();refreshDaily();};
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
function dayOf(timestamp) { if (!timestamp) return ''; const d = new Date(timestamp); if (Number.isNaN(d.getTime())) return ''; return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function statistics() {
  const records = Object.values(studyRecords), now = Date.now(), day = today();
  return {learned:records.filter(r => dayOf(r.firstLearnedAt) === day).length, reviewed:records.filter(r => (r.history || []).some(h => dayOf(h.at) === day)).length, due:records.filter(r => Number(r.nextReviewAt) <= now).length, unfamiliar:records.filter(r => !mastered(r)).length, mastered:records.filter(r => mastered(r)).length};
}
function updateStudyStats() {
  const st = statistics(), rows = [['今日新学',st.learned],['今日已复习',st.reviewed],['今日待复习',st.due],['未掌握',st.unfamiliar],['已掌握',st.mastered]];
  for (const target of [$('studyStats'), $('reviewStats')]) { target.replaceChildren(); for (const [label,count] of rows) { const item = document.createElement('div'), value = document.createElement('strong'), title = document.createElement('span'); value.textContent = count; title.textContent = label; item.append(value,title); target.append(item); } }
}
function sessionSave(answer='') { try { sessionStorage.setItem(wmMappedKey('wordmoments-learning-round'), JSON.stringify({answer,level, scene:$('sceneSelect').value, reviewMode, favoritesMode, words:pool.map(w => w[0]), wordIndex, roundFinished, learningRecorded})); } catch {} }
function updateLastWord() { if (!pool[wordIndex] || roundFinished) return; lastLearningWord = wordId(level, pool[wordIndex]); try { wmStorage.setItem('wordmoments-last-learning', JSON.stringify(lastLearningWord)); } catch {} }
function eligibleWords() { const scene = $('sceneSelect').value; return VOCABULARY[level].filter(w => (level !== 'workplace' || scene === 'all' || w[3] === scene) && (!reviewMode || wrongWords[keyFor(w)]) && (!favoritesMode || favorites[wordId(level, w)])); }
function startLearningRound() { pool = shuffled(eligibleWords(), lastLearningWord); wordIndex = 0; roundFinished = false; learningRecorded = false; updateLastWord(); sessionSave(); renderWord(); }
let restoredAnswer='';
function restoreLearningRound() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(wmMappedKey('wordmoments-learning-round')));
    if (!saved || saved.level !== level || saved.scene !== $('sceneSelect').value || (!!saved.reviewMode !== reviewMode || !!saved.favoritesMode !== favoritesMode) || !Array.isArray(saved.words)) return false;
    const eligible = (reviewMode || favoritesMode) ? VOCABULARY[level].filter(w => level !== 'workplace' || $('sceneSelect').value === 'all' || w[3] === $('sceneSelect').value) : eligibleWords(), byWord = new Map(eligible.map(w => [w[0],w]));
    if ((!reviewMode && !favoritesMode && saved.words.length !== eligible.length) || new Set(saved.words).size !== saved.words.length || saved.words.some(w => !byWord.has(w))) return false;
    if (!Number.isInteger(saved.wordIndex) || saved.wordIndex < 0 || saved.wordIndex >= Math.max(1,saved.words.length)) return false;
    pool = saved.words.map(w => byWord.get(w)); wordIndex = saved.wordIndex; roundFinished = !!saved.roundFinished; learningRecorded=!!saved.learningRecorded;restoredAnswer=typeof saved.answer==='string'?saved.answer.slice(0,80):'';return true;
  } catch { return false; }
}
let reviewQueue = [], reviewPosition = 0, answerShown = false, reviewLocked = false, reviewTimer = null;
function shuffleReview(items) { const out = items.slice(); for (let i = out.length-1; i>0; i--) { const j = Math.floor(Math.random()*(i+1)); [out[i],out[j]]=[out[j],out[i]]; } return out; }
function startReview() {
  if (reviewTimer) clearTimeout(reviewTimer); reviewLocked = false; answerShown = false;
  const mode = $('reviewModeSelect').value, now = Date.now();
  let list = Object.values(studyRecords).filter(r => r && r.id && r.word);
  if (mode === 'due') list = list.filter(r => Number(r.nextReviewAt) <= now);
  if (mode === 'unfamiliar') list = list.filter(r => !mastered(r));
  list = shuffleReview(list);
  if(mode==='due'||mode==='unfamiliar')list.sort((a,b)=>a.nextReviewAt-b.nextReviewAt);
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
$('revealReview').onclick = () => { if (!studyRecords[reviewQueue[reviewPosition]]) return; answerShown = true; const current=studyRecords[reviewQueue[reviewPosition]];for(const btn of document.querySelectorAll('[data-rating]')){const grade=btn.dataset.rating;btn.textContent=({again:'忘记',hard:'困难',known:'良好',easy:'简单'})[grade];const hint=document.createElement('small');hint.textContent=scheduleWord(current,grade).intervalDays+' 天后';btn.append(hint)} $('reviewMeaning').hidden = false; $('reviewFeedback').hidden = false; $('revealReview').hidden = true; };
document.querySelectorAll('[data-rating]').forEach(button => button.addEventListener('click', () => {
  if (reviewLocked || !answerShown) return;
  const rating = button.dataset.rating, id = reviewQueue[reviewPosition], old = studyRecords[id];
  if(!old||!Object.hasOwn(reviewGrades,rating))return;
  reviewLocked=true;
  const record=scheduleWord(old,rating);
  if(!storePractice({[studyKey]:{...studyRecords,[id]:record}},{kind:'review',word:old.word,wordId:id,score:reviewGrades[rating]/5,grade:reviewGrades[rating],createdAt:record.updatedAt})){reviewLocked=false;return;}
  reviewPosition++; renderReview(); reviewTimer = setTimeout(() => { reviewLocked = false; }, 350);
}));
function initializeStudy() {
  try { const saved = JSON.parse(sessionStorage.getItem(wmMappedKey('wordmoments-learning-round'))); if (saved && saved.level === level) { if ([...$('sceneSelect').options].some(option => option.value === saved.scene)) $('sceneSelect').value = saved.scene; reviewMode = !!saved.reviewMode; favoritesMode = !!saved.favoritesMode; } } catch {}
  $('sceneSelect').hidden = $('sceneLabel').hidden = level !== 'workplace';
  if (!restoreLearningRound()) startLearningRound(); else { updateLastWord(); renderWord();$('spellingInput').value=restoredAnswer;restoredAnswer=''; }
  updateStudyStats();
}

const date=new Date();$('dateMonth').textContent=date.toLocaleString('en-US',{month:'short'}).toUpperCase();$('dateDay').textContent=String(date.getDate()).padStart(2,'0');$('dateWeek').textContent=date.toLocaleString('zh-CN',{weekday:'long'});$('noteDate').textContent=date.toLocaleDateString('zh-CN');initializeStudy(); updatePhraseCategories();updatePhrasePool();updateProgress();

// Registration and safe activation are handled by updates.js.
if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone || read('wordmoments-hide-install', false)) $('installCard').hidden = true;
$('dismissInstall').onclick = () => { $('installCard').hidden = true; write('wordmoments-hide-install', true); };







