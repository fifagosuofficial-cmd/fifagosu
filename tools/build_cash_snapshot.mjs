import fs from 'node:fs/promises';
import {createEvaluator} from '../site/assets/js/cash-engine.mjs';
const origin='https://fifagosu.com';
const origins=[origin,'https://fifagosu.pages.dev'];
let preferred=null;
const archivePath=process.argv[3]||'/tmp/cash-sources.json';
let archive={};try{archive=JSON.parse(await fs.readFile(archivePath,'utf8'))}catch{}
const accessed=new Set(),warnings=new Set();
async function requestJSON(base,path){
 const r=await fetch(base+path,{signal:AbortSignal.timeout(25000),headers:{accept:'application/json'}});
 if(!r.ok){
  const body=await r.text(),title=(body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]||'',code=(body.match(/(?:error code|error\s+)(?:\s*[:#]\s*|\s+)(\d{3,4})/i)||[])[1]||'';
  const detail=(r.headers.get('content-type')||'').includes('json')?body.slice(0,180):title.replace(/\s+/g,' ').trim();
  throw Error(new URL(base).host+' '+path+' HTTP '+r.status+' · ray '+(r.headers.get('cf-ray')||'none')+' · '+detail+' '+code);
 }
 return r.json();
}
async function get(path){
 const cacheable=/^\/api\/(?:prob|shop)(?:\?|$)/.test(path),ttl=/^\/api\/(?:prob$|shop\?scope=all$)/.test(path)?3600000:21600000;
 const previous=cacheable?archive[path]:null;accessed.add(path);
 if(previous&&Date.now()-Date.parse(previous.fetchedAt)<ttl){if(previous.sourceStatus==='stale')warnings.add(path);return previous}
 const bases=preferred?[preferred,...origins.filter(x=>x!==preferred)]:origins;
 let err;
 for(const base of bases){
  try{let data=await requestJSON(base,path);
   if(cacheable){
    const valid=path.includes('sn=')?data.rows?.length&&data.rows.every(r=>Number.isFinite(r.p)):path.includes('pid=')?data.parts?.length:data.items?.length;
    if(!valid)throw Error('Invalid official data '+path);
    const stamp=Date.parse(data.fetchedAt||'');
    data={...data,fetchedAt:Number.isFinite(stamp)?new Date(stamp).toISOString():new Date().toISOString()};
    if(data.sourceStatus==='stale'){warnings.add(path);if(previous&&Date.parse(previous.fetchedAt)>Date.parse(data.fetchedAt))data={...previous,sourceStatus:'stale'}}
    archive[path]=data;
   }
   if(path==='/api/prob'){preferred=base;console.log('Probability source:',new URL(base).host,'items:',data.items?.length||0)}return data}
  catch(e){err=e;console.warn(e.message)}
 }
 if(path==='/data/market/pool.json'){
  const r=await fetch('https://raw.githubusercontent.com/fifagosuofficial-cmd/fifagosu/data/data/market/pool.json',{signal:AbortSignal.timeout(45000)});if(r.ok)return r.json()
 }
 if(previous){warnings.add(path);return {...previous,sourceStatus:'stale'}}
 throw err;
}
const prob=await get('/api/prob');
const [shop,pool,meta]=await Promise.all([get('/api/shop?scope=all'),get('/data/market/pool.json'),get('/api/static/fconline/meta/seasonid.json').catch(()=>null)]);
if(!prob.items?.length||!shop.items?.length||!pool.items?.length)throw Error('Missing source data');
const app=await fs.readFile('site/assets/js/app.js','utf8'),seasonList=app.match(/const SEASON_LIST=\x60([^\x60]+)\x60/)[1];
const seasons=new Map(seasonList.split('|').map(x=>{const [id,n]=x.split(':');return [+id,n]}));
if(Array.isArray(meta))for(const s of meta){if(s.seasonId&&s.className)seasons.set(+s.seasonId,String(s.className).split(' (')[0])}
const e=createEvaluator({items:prob.items,getItem:id=>get('/api/prob?sn='+id),pool:pool.items,seasons:[...seasons]});
const rows=[];for(let i=0;i<shop.items.length;i+=4){const batch=await Promise.all(shop.items.slice(i,i+4).map(s=>e.product(s,async id=>get('/api/shop?pid='+id))));rows.push(...batch);for(const r of batch)console.log('Shop',r.s.name,r.ok,r.bp,r.pv,r.skip.length,Object.keys(r.tokens).length)}
// Keep recent successful source bodies, even when a product cannot be ranked.
for(const [key,value] of Object.entries(archive))if(!accessed.has(key)&&Date.now()-Date.parse(value.fetchedAt)>30*86400000)delete archive[key];
await fs.writeFile(archivePath,JSON.stringify(archive));
if(!rows.some(r=>r.status==='ranked'))throw Error('No verified FC products; preserve previous snapshot');
await fs.writeFile(process.argv[2]||'/tmp/cash.json',JSON.stringify({version:1,generated:new Date().toISOString(),marketDate:pool.date||null,shopScope:shop.scope||'regular',sourceStale:!!warnings.size||shop.sourceStatus==='stale'||prob.sourceStatus==='stale',sourceWarnings:[...warnings],rows}));console.log('Snapshot',rows.length,'rows');
