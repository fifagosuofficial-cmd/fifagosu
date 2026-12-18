const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.resolve(__dirname,'../site/assets/js/sim.js'),'utf8');
function part(a,b){const i=src.indexOf(a),z=src.indexOf(b,i+a.length);if(i<0||z<i)throw Error('Shared source changed: '+a);return src.slice(i,z)}
function safeImg(s){try{const u=new URL(s);return u.protocol==='https:'&&/(^|\.)(nexon\.com|nexoncdn\.co\.kr)$/.test(u.hostname)?u.href:''}catch{return ''}}
const reference = require('./cash_public_reference.json');
const H=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const stamp=now=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',dateStyle:'short',timeStyle:'short'}).format(new Date(now*1000))+' KST';
function packSnapshot(shop, list, now, referenceDate){
 const norm=s=>String(s||'').replace(/^★/,'').replace(/\s+/g,'').toLowerCase();
 const html=shop.map(x=>{
  const it=list.find(i=>norm(i.name)===norm(x.name));
  return '<button type="button" disabled class="sim-pack'+(it?'':' pkg')+'" data-pid="'+x.pid+'"'+(it?' data-sn="'+it.sn+'"':'')+'><img src="'+H(x.img)+'" alt="" loading="lazy"><b>'+H(x.name)+'</b><span class="pr">'+H(x.price)+'</span><small>'+H(x.date||'')+'</small></button>';
 }).join('');
 const boxes=list.filter(x=>/크리스탈\s*\d+개\s*상자/.test(x.name)&&!/^\[/.test(x.name.replace(/^\[TM[^\]]*\]\s*/,'')));
 const boxHtml=boxes.map(x=>'<button type="button" disabled class="sim-pack crystal" data-sn="'+x.sn+'"><span class="cr-ico">◆<i>'+H((x.name.match(/크리스탈\s*(\d+)개/)||[])[1]||'')+'</i></span><b>'+H(x.name)+'</b></button>').join('');
 const when=referenceDate?referenceDate+' 판매 당시 참고 자료':`상점 확인 ${stamp(now)}`;
 const probability=list.length?`넥슨 공개 확률 목록 ${list.length}개`:'상점 목록 확인 · 확률표는 실시간 연결 후 제공';
 return {html,boxes:boxHtml,label:`${when} · 웹 상점 ${shop.length}개 상품 · ${probability}`,total:shop.length,expires:now+21600,mode:referenceDate?'reference':list.length?'live':'shop-only'};
}
async function generate(pool,seasons,shop,items,request,now,date){
 if(!Array.isArray(pool)||!pool.length||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Missing real market pool');
 const liveShop=Array.isArray(shop)?shop.filter(x=>Number.isSafeInteger(x.pid)&&x.pid>0&&typeof x.name==='string').map(x=>({...x,img:safeImg(x.img)})):[];
 const list=Array.isArray(items)?items.filter(x=>Number.isSafeInteger(x.sn)&&x.sn>0&&typeof x.name==='string'):[];
 const pack=packSnapshot(liveShop.length?liveShop:reference.shop,liveShop.length?list:[],now,liveShop.length?null:reference.date);
 if(liveShop.length&&list.length){
  const cash=await calculateRows(pool,seasons,liveShop,list,request,now,date);
  if(cash.count)return {date,generated:now,pack,cash};
 }
 const archiveList=Object.values(reference.responses).filter(x=>Array.isArray(x.rows));
 const cash=await calculateRows([],[],reference.shop,archiveList,async url=>{
  if(!Object.hasOwn(reference.responses,url))throw Error('확인 당시 자료 없음');
  return reference.responses[url];
 },now,reference.date,true);
 if(!cash.count)throw Error('Verified historical cash reference could not be calculated');
 cash.sources=archiveList.map(({name,source})=>({name,url:source}));
 return {date,generated:now,pack,cash};
}
async function calculateRows(pool,seasons,shop,list,request,now,date,archived=false){
 const SEASONS=Object.fromEntries(seasons.map(s=>[s.seasonId,[String(s.className||'').split(' (')[0]]]));
 const nodes={cashSrc:{},cashOut:{dataset:{}}};
 // Visitors see a short reason; the technical failure (status, Ray ID, body) stays in the build log only.
 const publicRequest=archived?request:async url=>{try{return await request(url)}catch(e){console.warn('CASH INPUT UNAVAILABLE',e.message);throw Error(url.startsWith('/api/shop')?'넥슨 상점 구성품을 확인하지 못했어요':'넥슨 확률표를 확인하지 못했어요')}};
 const c=vm.createContext({POOL:pool,SEASONS,sname:id=>SEASONS[id]?.[0]||'시즌 '+id,H,LIST:list,SHOP:shop,feeRate:()=>.4,$:id=>nodes[id],request:publicRequest});
 for(const [a,b] of [['const won=','const SUCC='],['const nn=','async function getJSON'],['const fcOf=','let shelfP='],['const POOLC=','function playerFor('],['const amtOf=','function resolve('],['const namedCashKey=','let cashRows=null'],['function cashRender(reference=false){','onFee.push(cashRender)']])vm.runInContext(part(a,b),c);
 vm.runInContext('const findItem=name=>LIST.find(x=>nn(x.name)===nn(name));const memo=new Map();const cached=u=>{if(!memo.has(u))memo.set(u,request(u));return memo.get(u)};const getItem=async sn=>{const x=await cached("/api/prob?sn="+sn);if(!Array.isArray(x.rows)||!x.rows.length||x.sn!==sn)throw Error("확률표 확인 실패");return x};const getParts=async pid=>{const x=await cached("/api/shop?pid="+pid);if(!Array.isArray(x.parts)||!x.parts.length)throw Error("구성품 확인 실패");return x.parts.map(p=>({...p,it:findItem(p.name)}))};let cashRows=null;',c);
 // Only publish ranked amounts with known rewards. Incomplete valuations explicitly retain the original missing-value labels.
 const rows=[];
 for(const s of shop){rows.push(await c.calculateCashProduct(s))}
 c.rows=rows;c.archived=archived;vm.runInContext('cashRows=rows;cashRender(archived)',c);
 const count=rows.filter(r=>r.ok).length;
 const complete=archived?0:rows.filter(r=>r.ok&&r.miss<=1e-9&&!r.skip.length&&!r.err).length;
 const mileage=r=>!r.fc&&/^\s*[\d,]+\s*MP\s*$/i.test(String(r.s.price||''));
 const coverage=rows.map(r=>({pid:r.s.pid,name:r.s.name,price:r.s.price,fc:r.fc,status:mileage(r)?'non-fc':!r.ok?'unavailable':!archived&&r.miss<=1e-9&&!r.skip.length&&!r.err?'complete':'partial',valueKnown:r.valueKnown,expectedBp:r.valueKnown?r.bp+r.pv*.6:null,maxComponentUnknownProbability:Math.min(1,Math.max(0,r.miss)),excluded:r.skip,error:r.err||null}));
 const nonFc=rows.filter(mileage).length, nonFcValued=rows.filter(r=>mileage(r)&&r.valueKnown).length;
 const label=archived?`${date} 판매 당시 확인한 넥슨 확률표 기준 · BP 보상만 계산 · 전체 상품 순위 미집계`:`상점 확인 ${stamp(now)} · ${date} 수집 시세 · ${nodes.cashSrc.textContent} · 계산 가능 ${count}/${shop.length}건`;
 return {html:nodes.cashOut.innerHTML,label,expires:now+21600,count,complete,partial:count-complete,unavailable:shop.length-count-nonFc,nonFc,nonFcValued,coverage,total:shop.length,mode:archived?'reference':'live'};
}
// Use the same standard HTTP client as the successful public coverage audit.
// Only the site's own public read-only endpoints are contacted.
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const runFile=promisify(execFile);
async function buildFetch(url,{signal}={}){
 const script=`import sys,json,urllib.request,urllib.error
req=urllib.request.Request(sys.argv[1],headers={"User-Agent":"FIFAGOSU-build-validation/1.0","Cache-Control":"no-cache"})
try:
 r=urllib.request.urlopen(req,timeout=18)
except urllib.error.HTTPError as e:
 r=e
with r:
 body=r.read(16*1024*1024+1)
 if len(body)>16*1024*1024: raise ValueError("response too large")
 print(json.dumps({"status":r.status,"type":r.headers.get("Content-Type",""),"ray":r.headers.get("CF-Ray",""),"server":r.headers.get("Server",""),"retryAfter":r.headers.get("Retry-After",""),"body":body.decode("utf-8","replace")}))
`;
 const {stdout}=await runFile('python3',['-c',script,url],{signal,timeout:20000,maxBuffer:24*1024*1024,encoding:'utf8'});
 const result=JSON.parse(stdout);
 return new Response(result.body,{status:result.status,headers:{'content-type':result.type,'cf-ray':result.ray||'','server':result.server||'','retry-after':result.retryAfter||''}});
}
function validResponse(url, body){
 if(!body||typeof body!=='object')return false;
 if(url==='/api/shop')return Array.isArray(body.items)&&body.items.length>0&&body.items.every(x=>Number.isSafeInteger(x.pid)&&x.pid>0&&typeof x.name==='string');
 if(url==='/api/prob')return Array.isArray(body.items)&&body.items.length>0&&body.items.every(x=>Number.isSafeInteger(x.sn)&&x.sn>0&&typeof x.name==='string');
 const id=Number(url.split('=')[1]);
 if(url.startsWith('/api/shop?'))return body.pid===id&&Array.isArray(body.parts)&&body.parts.length>0&&body.parts.every(x=>typeof x.name==='string'&&Number.isSafeInteger(x.count)&&x.count>0);
 return body.sn===id&&Array.isArray(body.rows)&&body.rows.length>0&&body.rows.every(x=>typeof x.n==='string'&&Number.isFinite(x.p)&&x.p>=0&&x.p<=100)&&body.rows.some(x=>x.p>0);
}
function freshResponse(url,body,now=Math.floor(Date.now()/1000)){
 return validResponse(url,body)&&Number.isSafeInteger(body.checkedAt)&&body.checkedAt<=now&&now-body.checkedAt<21600;
}
function makeRequest(origin, { fetcher = fetch, pause = ms => new Promise(resolve => setTimeout(resolve, ms)), saved = null, validate = false, pace = 0, preferFresh = false, refreshAfter = 21600, cacheOnly = false, maxRequests = 100, maxDuration = 240000 } = {}) {
 const deadline = Date.now() + maxDuration;
 let budget = maxRequests, oldest = Math.floor(Date.now()/1000), blocked = null, consecutiveGateways = 0;
 const epoch=()=>Math.floor(Date.now()/1000);
 const cooldown=()=>Number.isSafeInteger(saved?.__cooldownUntil)&&saved.__cooldownUntil>epoch();
 const block=(reason,seconds,header='')=>{
  const parsed=/^\d+$/.test(header)?Number(header):header?Math.ceil((Date.parse(header)-Date.now())/1000):NaN;
  const delay=Number.isFinite(parsed)&&parsed>=0?Math.max(seconds,parsed):seconds;
  blocked=reason;
  if(saved)saved.__cooldownUntil=Math.max(Number(saved.__cooldownUntil)||0,epoch()+delay);
 };
 const note=body=>{if(Number.isSafeInteger(body.checkedAt)&&body.checkedAt<=oldest)oldest=body.checkedAt;};
 const request = async url => {
  if (!/^\/api\/(?:shop(?:\?pid=\d+)?|prob(?:\?sn=\d+)?)$/.test(url)) throw Error('잘못된 공개 데이터 경로');
  const cached=()=>saved&&freshResponse(url,saved[url])?saved[url]:null;
  const prior=cached();
  if(prior&&(cacheOnly||(preferFresh&&Math.floor(Date.now()/1000)-prior.checkedAt<refreshAfter))){note(prior);return prior;}
  try {
  if(cacheOnly)throw Error(url+' verified snapshot missing or expired');
  if(blocked||cooldown())throw Error(url+' collection paused: '+(blocked||'saved upstream cooldown'));
  for (let attempt = 0; attempt < 2; attempt++) {
   if(pace&&url.includes('?'))await pause(pace);
   const timeLeft = deadline - Date.now();
   if (budget <= 0 || timeLeft <= 0) throw Error(url + ' 공개 데이터 확인 한도');
   budget--;
   let r;
   try {
    r = await fetcher(origin + url + (url.includes('?')?'&':'?') + 'fg-test=1', { signal: AbortSignal.timeout(Math.min(20000, timeLeft)), headers: { 'User-Agent': 'FIFAGOSU-build-validation/1.0', Accept: 'application/json' } });
   } catch (error) {
    if (attempt === 1) throw Error(url + ' ' + (error.name || 'fetch error'), {cause: error});
    await pause(1500);
    continue;
   }
   if (r.ok) {
    const body=await r.json();
    if(validate&&!validResponse(url,body))throw Error(url+' invalid public response');
    if(saved&&freshResponse(url,body))saved[url]=body;
    consecutiveGateways=0;note(body);return body;
   }
   const text = await r.text().catch(() => '');
   let j = {}; try { j = JSON.parse(text) || {}; } catch {}
   const detail = [j.code, j.message, j.error].filter(value => typeof value === 'string').join(' ').slice(0, 160);
   // Edge-generated errors are not produced by the site's function; keep the evidence (type, server, Ray ID, body) in the build log.
   const edge = 'non-JSON/undetailed response; ' + [r.headers.get('content-type')||'unknown type', r.headers.get('server') && 'server ' + r.headers.get('server'), r.headers.get('cf-ray') && 'ray ' + r.headers.get('cf-ray'), text && 'body ' + JSON.stringify(text.replace(/\s+/g, ' ').slice(0, 200))].filter(Boolean).join('; ');
   const error = Error([url, 'HTTP', r.status, detail||edge].filter(Boolean).join(' '));
   // Respect explicit upstream rate limits/access denials; stop all further collection in this run.
   if(r.status===429||r.status===403||/\((429|403)\)/.test(detail)){block('upstream access/rate limit',r.status===403||/\(403\)/.test(detail)?21600:3600,r.headers.get('retry-after')||'');console.warn('CASH COLLECTION PAUSED',error.message);throw error;}
   // Plain edge gateway failures may hide upstream throttling. Stop rather than hammering it.
   if([502,503,504].includes(r.status)&&!detail){if(++consecutiveGateways>=2){block('repeated gateway failures',3600,r.headers.get('retry-after')||'');console.warn('CASH COLLECTION PAUSED',error.message);throw error;}}
   if (attempt === 1 || ![502, 503, 504].includes(r.status) || j.code === 'prob_parse') throw error;
   console.warn('CASH INPUT RETRY', error.message);
   await pause(1500);
  }
  } catch(e) {
   if(saved&&freshResponse(url,saved[url])){console.warn('CASH FRESH CACHE',url,stamp(saved[url].checkedAt));note(saved[url]);return saved[url];}
   throw e;
  }
 };
 return {request, remaining: () => budget, oldest: () => oldest};
}
async function main(){
 const [dir,out,api='https://fifagosu.com']=process.argv.slice(2);if(!dir||!out)throw Error('Usage: node tools/build_cash_initial.cjs data /tmp/sim-initial.json [api-origin]');
 const origin = new URL(api).origin;
 if (origin !== api || !/^https:\/\/(?:fifagosu\.com|[a-z\d-]+\.fifagosu\.pages\.dev)$/.test(origin)) throw Error('지원하지 않는 API 주소');
 const pool=JSON.parse(fs.readFileSync(path.join(dir,'market/pool.json'),'utf8')),seasons=JSON.parse(fs.readFileSync(path.join(dir,'meta/seasonid.json'),'utf8'));
 const cachePath=process.env.FG_PROB_CACHE||'.cache/cash-probability.json';
 let saved={};
 try{const old=JSON.parse(fs.readFileSync(cachePath,'utf8'));if(Number.isSafeInteger(old.__cooldownUntil)&&old.__cooldownUntil>Math.floor(Date.now()/1000))saved.__cooldownUntil=old.__cooldownUntil;for(const [url,body] of Object.entries(old)){if(/^\/api\/(?:shop(?:\?pid=\d+)?|prob(?:\?sn=\d+)?)$/.test(url)&&freshResponse(url,body))saved[url]=body;}}catch{}
 const collector=process.env.FG_PROB_COLLECT==='1',cacheOnly=process.env.FG_PROB_CACHE_ONLY==='1';
 const {request, remaining, oldest} = makeRequest(origin,{fetcher:buildFetch,saved,validate:true,pace:3000,preferFresh:true,refreshAfter:collector?14400:21600,cacheOnly,maxRequests:collector?40:100,maxDuration:collector?480000:240000});
 // Sequential list requests ensure a rate limit prevents subsequent outbound calls.
 const outcomes=[];for(const url of ['/api/shop','/api/prob']){try{outcomes.push({status:'fulfilled',value:await request(url)})}catch(reason){outcomes.push({status:'rejected',reason})}}
 for(const [i,r] of outcomes.entries())if(r.status==='rejected')console.warn('CASH INPUT UNAVAILABLE',i===0?'/api/shop':'/api/prob',r.reason.message);
 const [shop,prob]=outcomes.map(r=>r.status==='fulfilled'?r.value.items:[]);
 const now=Math.floor(Date.now()/1000),snap=await generate(pool.items,seasons,shop,prob,request,now,pool.date);
 for(const entry of [snap.pack,snap.cash])if(entry.mode!=='reference'){entry.expires=Math.min(entry.expires,oldest()+21600);entry.label+=' · 원본 확인 '+stamp(oldest());}
 fs.mkdirSync(path.dirname(cachePath),{recursive:true});
 const temp=cachePath+'.tmp';fs.writeFileSync(temp,JSON.stringify(saved));fs.renameSync(temp,cachePath);
 const previous=fs.existsSync(out)?JSON.parse(fs.readFileSync(out,'utf8')):{};
 if(previous.date&&previous.date!==snap.date)throw Error('Mismatched market snapshot');
 fs.writeFileSync(out,JSON.stringify({...snap,...previous,pack:snap.pack,cash:snap.cash}));
 console.log('CASH SNAPSHOT',snap.date,'products',snap.cash.total,'valued',snap.cash.count,'complete',snap.cash.complete,'partial',snap.cash.partial,'unavailable',snap.cash.unavailable,'non-FC',snap.cash.nonFc,'non-FC valued',snap.cash.nonFcValued,'cash mode',snap.cash.mode,'pack mode',snap.pack.mode,'remaining request budget',remaining());
 for(const row of snap.cash.coverage)console.log('CASH PRODUCT',JSON.stringify(row));
}
module.exports={generate,makeRequest,validResponse,freshResponse};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
