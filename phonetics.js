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
function fetchWordPhonetics(word) {
  const clean = phoneticClean(word); if (!clean) return Promise.resolve({});
  if (phoneticCache[clean]) return Promise.resolve(phoneticCache[clean]);
  if (phoneticPending.has(clean)) return phoneticPending.get(clean);
  const url = `https://en.wiktionary.org/w/api.php?action=parse&format=json&formatversion=2&prop=text&page=${encodeURIComponent(clean)}&origin=*`;
  const task = fetch(url).then(response => { if (!response.ok) throw Error('词典不可用'); return response.json(); })
    .then(data => { if (!data.parse?.text) throw Error('未找到词条'); const result = extractAccentPhonetics(data.parse.text); if (result['en-US'] || result['en-GB']) { phoneticCache[clean] = result; phoneticWrite(PHONETIC_KEY, phoneticCache); } return result; })
    .catch(() => ({})).finally(() => phoneticPending.delete(clean));
  phoneticPending.set(clean, task); return task;
}
function renderWordPhonetic(word, accent, targetId = 'wordIpa') {
  const target = document.getElementById(targetId); if (!target) return;
  const clean = phoneticClean(word), label = accent === 'en-GB' ? '英式' : '美式';
  const request = `${clean}:${accent}`; target.dataset.phoneticRequest = request;
  target.textContent = clean ? `${label}音标加载中…` : '';
  if (!clean) return;
  fetchWordPhonetics(clean).then(data => { if (target.dataset.phoneticRequest !== request) return; target.textContent = data[accent] ? `${label} ${data[accent]}` : `${label}音标暂无可靠标注`; });
}
