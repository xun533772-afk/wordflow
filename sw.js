const CACHE = 'cijian-v2.0.1-' + self.registration.scope;
const ASSETS = ['./','./index.html','./style.css','./app.js','./cloud-storage.js','./cloud-config.js','./supabase.js','./cloud.js','./phonetics.js','./experience.js','./vocabulary.js','./exam-vocabulary.js','./vocabulary-sources.html','./imported-phrases.js','./manifest.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(path => new Request(path,{cache:'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k.startsWith('cijian-') && k.endsWith(self.registration.scope)).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req=e.request, url=new URL(req.url);
  if(req.method!=='GET' || !ASSETS.some(path=>new URL(path,self.registration.scope).href===url.href)) return;
  e.respondWith(caches.open(CACHE).then(async c=>{
    if(url.pathname.endsWith('/cloud-config.js')) {
      try {const res=await fetch(req,{cache:'no-store'});if(res.ok){await c.put(req,res.clone());return res;}}catch{}
    }
    return (await c.match(req)) || fetch(req);
  }));
});
