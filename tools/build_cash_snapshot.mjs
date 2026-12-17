import fs from 'node:fs/promises';
import {createEvaluator} from '../site/assets/js/cash-engine.mjs';
import {onRequest} from '../functions/api/[[path]].js';
const origin='https://fifagosu.com';
const cache=new Map();
globalThis.caches={default:{match:async req=>cache.get(req.url)?.clone(),put:async(req,res)=>{cache.set(req.url,res.clone())}}};
async function official(path){
 const u=new URL(origin+path),parts=u.pathname.split('/').slice(2);
 const r=await onRequest({request:new Request(u),env:{},params:{path:parts},waitUntil:p=>void p});
 if(!r.ok)throw Error('Official fallback '+r.status+' '+path+' '+(await r.text()).slice(0,240));return r.json();
}
async function get(path){
 let err;for(let i=0;i<2;i++){try{const r=await fetch(origin+path,{signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('HTTP '+r.status+' '+path+' '+(await r.text()).slice(0,240));return await r.json()}catch(e){err=e}}
 if(/^\/api\/(?:prob|shop)(?:\?|$)/.test(path)){console.warn(err.message);return official(path)}
 if(path==='/data/market/pool.json'){const r=await fetch('https://raw.githubusercontent.com/fifagosuofficial-cmd/fifagosu/data/data/market/pool.json',{signal:AbortSignal.timeout(45000)});if(r.ok)return r.json()}
 throw err;
}
const [prob,shop,pool,meta]=await Promise.all([get('/api/prob'),official('/api/shop?scope=all').catch(e=>{console.warn(e.message);return get('/api/shop?scope=all')}),get('/data/market/pool.json'),get('/api/static/fconline/meta/seasonid.json').catch(()=>null)]);
if(!prob.items?.length||!shop.items?.length||!pool.items?.length)throw Error('Missing source data');
const app=await fs.readFile('site/assets/js/app.js','utf8'),seasonList=app.match(/const SEASON_LIST=\x60([^\x60]+)\x60/)[1];
const seasons=new Map(seasonList.split('|').map(x=>{const [id,n]=x.split(':');return [+id,n]}));
if(Array.isArray(meta))for(const s of meta){if(s.seasonId&&s.className)seasons.set(+s.seasonId,String(s.className).split(' (')[0])}
const e=createEvaluator({items:prob.items,getItem:id=>get('/api/prob?sn='+id),pool:pool.items,seasons:[...seasons]});
const rows=[];for(let i=0;i<shop.items.length;i+=4){const batch=await Promise.all(shop.items.slice(i,i+4).map(s=>e.product(s,async id=>(await get('/api/shop?pid='+id)).parts)));rows.push(...batch);for(const r of batch)console.log('Shop',r.s.name,r.ok,r.bp,r.pv,r.skip.length,Object.keys(r.tokens).length)}
// Explicit exchange costs in public disclosure titles; availability is not inferred.
const candidates=prob.items.filter(x=>/^\[열쇠\s*[\d,]+개\]/.test(x.name)&&!/Top Price|동일확률|행운의 BP 카드/i.test(x.name));
for(const it of candidates){const m=it.name.match(/^\[열쇠\s*([\d,]+)개\]/);try{const value=await e.evaluate(it.sn);const cost=Number(m[1].replace(/,/g,''));rows.push({s:{name:it.name,price:cost+' 열쇠',sn:it.sn},cost,unit:'열쇠',...value,skip:value.skip.slice(0,18),ok:value.known>0})}catch(err){console.warn('Exchange disclosure unavailable',it.sn,err.message)}}
if(!rows.some(r=>r.unit==='FC'&&r.ok))throw Error('No valid FC products; preserve previous snapshot');
await fs.writeFile(process.argv[2]||'/tmp/cash.json',JSON.stringify({version:1,generated:new Date().toISOString(),marketDate:pool.date||null,shopScope:shop.scope||'regular',rows}));console.log('Snapshot',rows.length,'rows');
