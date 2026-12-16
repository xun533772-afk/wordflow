'use strict';
// Bump together with the wordflow-version meta tag for every release.
const VERSION = '2.1.0';
const SCOPE = self.registration.scope;
const CACHE = `cijian-v${VERSION}-${SCOPE}`;
const ASSETS = ['index.html','style.css','moments.js','study.js','speech.js','moments.css','app.js','updates.js','cloud-storage.js','cloud-config.js','supabase.js','cloud.js','diagnostics.js','ipa.js','phonetics.js','experience.js','vocabulary.js','exam-vocabulary.js','vocabulary-sources.html','imported-phrases.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
const urls = new Set(ASSETS.map(file => new URL(file,SCOPE).href));
const home = new URL('index.html', SCOPE).href;
async function installRelease(){
  const cache=await caches.open(CACHE);
  // Cache.addAll is atomic. Leave the old worker in charge if any asset is unavailable.
  await cache.addAll([...urls].map(url=>new Request(url,{cache:'reload'})));
  const html=await (await cache.match(home)).text();
  if(!html.includes(`name="wordflow-version" content="${VERSION}"`))throw Error('Inconsistent release');
  await self.skipWaiting();
}
self.addEventListener('install',e=>e.waitUntil(installRelease()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  await self.clients.claim();
  for(const name of await caches.keys()){
    if(name!==CACHE && name.startsWith('cijian-v') && name.endsWith('-'+SCOPE))await caches.delete(name);
  }
})()));
self.addEventListener('message',e=>{
  if(e.data==='wordflow-version') e.source?.postMessage({type:'wordflow-release',version:VERSION});
});
self.addEventListener('fetch',e=>{
  const request=e.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  url.hash='';
  const key=url.href===SCOPE?home:url.href;
  if(!urls.has(key))return;
  e.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    if(url.pathname.endsWith('/cloud-config.js')){
      try{
        const fresh=await fetch(request,{cache:'no-store'});
        if(fresh.ok && !fresh.headers.get('content-type')?.includes('text/html')){
          await cache.put(key,fresh.clone());return fresh;
        }
      }catch{}
    }
    return (await cache.match(key)) || fetch(request);
  })());
});
