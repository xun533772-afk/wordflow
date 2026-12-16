import {mkdir,copyFile,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const base=fileURLToPath(new URL('../',import.meta.url));
const dest=resolve(process.argv[2]||'dist');
const url=process.env.SUPABASE_URL?.trim(),publishableKey=process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(url)||!/^sb_publishable_[\w-]+$/.test(publishableKey))throw Error('Check SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Actions secrets');
const sw=await readFile(resolve(base,'sw.js'),'utf8');
const html=await readFile(resolve(base,'index.html'),'utf8');
const ver=sw.match(/const VERSION = '([^']+)'/)[1];
if(!html.includes(`name="wordflow-version" content="${ver}"`))throw Error('version mismatch');
const assets=JSON.parse(sw.match(/const ASSETS = (\[.+?\]);/)[1].replaceAll("'",'"'));
for(const [,file] of html.matchAll(/(?:src|href)="([^"#]+)"/g))if(!assets.includes(file))throw Error('Missing PWA asset: '+file);
await mkdir(dest,{recursive:true});
for(const file of [...assets,'sw.js','supabase-LICENSE.txt']){
 if(!/^[a-z0-9.-]+$/i.test(file))throw Error('Invalid asset name');
 if(file==='cloud-config.js'){await writeFile(resolve(dest,file),`window.WORDFLOW_CONFIG = ${JSON.stringify({url,publishableKey})};`);continue;}
 if(file.endsWith('.js'))execFileSync(process.execPath,['--check',resolve(base,file)]);
 await copyFile(resolve(base,file),resolve(dest,file));
}
console.log(`Built Word Moments ${ver} · ${assets.length+2} files`);
