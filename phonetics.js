'use strict';
// Accent-labelled IPA is taken from English Wiktionary; old unlabelled cache is deliberately not reused.
const PHONETIC_KEY = 'wordmoments-phonetics-accent-v2';
const phoneticRead = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const phoneticWrite = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
let phoneticCache = phoneticRead(PHONETIC_KEY, {});
if (!phoneticCache || typeof phoneticCache !== 'object' || Array.isArray(phoneticCache)) phoneticCache = {};
const phoneticPending = new Map();
function phoneticClean(word) { return /^[a-z][a-z'-]*$/i.test(String(word || '')) ? word.toLowerCase() : ''; }
function directText(element, selector) {
  return [...element.querySelectorAll(selector)].filter(el => el.closest('li') === element);
}
function accentFromLabels(text) {
  const us = /\b(US|U\.S\.|General American|American|North American)\b/i.test(text);
  const gb = /\b(UK|U\.K\.|British|England|Received Pronunciation|RP|standard southern British)\b/i.test(text);
  return {us, gb};
}
function extractAccentPhonetics(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const root = doc.querySelector('.mw-parser-output') || doc.body;
  const englishHeader = [...root.querySelectorAll('h2')].find(h => /^(English|英语)$/.test(h.textContent.trim()));
  if (!englishHeader) return {};
  // Parsoid wraps languages in sections; the MediaWiki API uses sibling headings.
  const englishSection = englishHeader.parentElement?.tagName === 'SECTION' ? englishHeader.parentElement : null;
  let nodes = englishSection ? [...englishSection.querySelectorAll('li')] : [];
  if (!englishSection) {
    let sibling = (englishHeader.parentElement?.classList.contains('mw-heading') ? englishHeader.parentElement : englishHeader).nextElementSibling;
    while (sibling && sibling.tagName !== 'H2' && !sibling.matches('.mw-heading2')) { if (sibling.matches('li')) nodes.push(sibling); nodes.push(...sibling.querySelectorAll('li')); sibling = sibling.nextElementSibling; }
  }
  const result = {};
  for (const li of nodes) {
    // Only use a label beside the IPA, never a label in an unrelated child list.
    const labels = directText(li, '.usage-label-accent, .qualifier-content').map(el => el.textContent).join(' ');
    const accents = accentFromLabels(labels);
    if (!accents.us && !accents.gb) continue;
    const ownIpa = directText(li, '.IPA').map(el => el.textContent.trim()).find(s => /^[/\[][^/\]]+[/\]]$/.test(s));
    if (!ownIpa) continue;
    // If the labelled item elaborates an unlabelled parent phonemic IPA, prefer the parent spelling.
    const parentLi = li.parentElement?.closest('li');
    const parentIpa = parentLi && directText(parentLi, '.IPA').map(el => el.textContent.trim()).find(s => /^\/[^/]+\/$/.test(s));
    const ipa = parentIpa || ownIpa;
    if (accents.us && !result['en-US']) result['en-US'] = ipa;
    if (accents.gb && !result['en-GB']) result['en-GB'] = ipa;
  }
  return result;
}

// The two sources run concurrently and are bounded even when a mobile connection stalls.
const PHONETIC_TIMEOUT_MS = 4000;
function dictionaryAccentData(data) {
  const result = {};
  if (!Array.isArray(data)) return result;
  for (const entry of data) for (const item of entry.phonetics || []) {
    // Only use an IPA attached to the same explicitly regional audio entry.
    if (!item.text || !item.audio) continue;
    const audio = item.audio.toLowerCase().split('?')[0];
    const match = audio.match(/-(us|uk|gb)(?:\.\w+)$/);
    if (!match) continue;
    const key = match[1] === 'us' ? 'en-US' : 'en-GB';
    if (!result[key]) result[key] = item.text;
  }
  return result;
}
function fetchWordPhonetics(word) {
  const clean = phoneticClean(word); if (!clean) return Promise.resolve({data:{}, status:'missing'});
  if (phoneticCache[clean]) return Promise.resolve({data:phoneticCache[clean], status:'ok'});
  if (phoneticPending.has(clean)) return phoneticPending.get(clean);
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const options = controller ? {signal:controller.signal} : {};
  const wikiUrl = `https://en.wiktionary.org/w/api.php?action=parse&format=json&formatversion=2&prop=text&page=${encodeURIComponent(clean)}&origin=*`;
  const dictionaryUrl = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`;
  const getJson = url => fetch(url, options).then(response => { if (response.status === 404) return null; if (!response.ok) throw Error('http'); return response.json(); });
  let wikiResult = {data:{},succeeded:false}, dictionaryResult = {data:{},succeeded:false};
  const wiki = getJson(wikiUrl).then(data => { wikiResult={data:data?.parse?.text ? extractAccentPhonetics(data.parse.text) : {}, succeeded:true}; }).catch(() => {});
  const dictionary = getJson(dictionaryUrl).then(data => { dictionaryResult={data:dictionaryAccentData(data), succeeded:true}; }).catch(() => {});
  let timer;
  const timeout = new Promise(resolve => { timer=setTimeout(() => { if (controller) controller.abort(); resolve('timeout'); }, PHONETIC_TIMEOUT_MS); });
  const lookup = Promise.all([wiki,dictionary]).then(() => 'complete');
  const task = Promise.race([lookup,timeout]).then(outcome => {
    const data = {...dictionaryResult.data,...wikiResult.data};
    // A partial timeout is not permanently cached: a later visit may fill the other accent.
    if (outcome === 'complete' && ((wikiResult.succeeded && dictionaryResult.succeeded) || (data['en-US'] && data['en-GB'])) && (data['en-US'] || data['en-GB'])) { phoneticCache[clean]=data; phoneticWrite(PHONETIC_KEY,phoneticCache); }
    return {data, status:outcome === 'timeout' ? 'timeout' : (wikiResult.succeeded && dictionaryResult.succeeded ? 'ok' : 'unavailable')};
  }).finally(() => { clearTimeout(timer); phoneticPending.delete(clean); });
  phoneticPending.set(clean,task); return task;
}
let phoneticRenderSequence = 0;
function renderWordPhonetic(word, accent, targetId = 'wordIpa') {
  const target = document.getElementById(targetId), retry = document.getElementById('retryPhonetic'); if (!target) return;
  const clean = phoneticClean(word), label = accent === 'en-GB' ? '英式' : '美式', sequence = ++phoneticRenderSequence;
  if (retry) retry.hidden = true;
  const offline=Object.hasOwn(offlineIPA,clean)?offlineIPA[clean][accent==='en-GB'?1:0]:null;
  if(offline){target.textContent=label+' '+offline;return;}
  if(clean&&!navigator.onLine&&!phoneticCache[clean]?.[accent]){target.textContent=label+'音标暂未缓存';return;}
  target.textContent = clean ? `${label}音标加载中…` : '';
  if (!clean) return;
  fetchWordPhonetics(clean).then(({data,status}) => {
    if (sequence !== phoneticRenderSequence) return;
    if (data[accent]) target.textContent = `${label} ${data[accent]}`;
    else if (status === 'timeout' || status === 'unavailable') {
      target.textContent = status === 'timeout' ? '音标查询超时，请检查网络' : '音标服务连接失败，请检查网络';
      if (retry) { retry.hidden = false; retry.onclick = () => renderWordPhonetic(clean,accent,targetId); }
    } else target.textContent = `${label}音标暂无可靠标注`;
  });
}
// Cache a short dictionary example or English gloss only when the local entry has no example.
async function showWordDetails(word){
 const el=$('wordExample'),key=phoneticClean(word[0]);el.dataset.word=key;
 el.textContent=word[2]?`例句：${word[2]}`:word[1];if(word[2]||!key)return;
 const cacheKey='wordmoments-gloss-v1',cache=phoneticRead(cacheKey,{});
 if(typeof cache?.[key]==='string'){el.textContent=cache[key];return;}
 if(!navigator.onLine)return;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4000);
 try{
  const result=await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(key)}`,{signal:controller.signal});if(!result.ok)return;
  const entries=await result.json(),definitions=entries.flatMap(x=>x.meanings.flatMap(m=>m.definitions));
  const example=definitions.find(d=>d.example)?.example,gloss=definitions[0]?.definition;
  const detail=example?`例句：${example}`:gloss?`英释：${gloss}`:'';if(!detail)return;
  const recent=Object.entries(phoneticRead(cacheKey,{})).slice(-299);
  phoneticWrite(cacheKey,{...Object.fromEntries(recent),[key]:detail});if(el.dataset.word===key)el.textContent=detail;
 }catch{}finally{clearTimeout(timer)}
}
