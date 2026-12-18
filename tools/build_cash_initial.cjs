const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.resolve(__dirname,'../site/assets/js/sim.js'),'utf8');
function part(a,b){const i=src.indexOf(a),z=src.indexOf(b,i+a.length);if(i<0||z<i)throw Error('Shared source changed: '+a);return src.slice(i,z)}
function safeImg(s){try{const u=new URL(s);return u.protocol==='https:'&&/(^|\.)(nexon\.com|nexoncdn\.co\.kr)$/.test(u.hostname)?u.href:''}catch{return ''}}
async function generate(pool,seasons,shop,items,request,now,date){
 if(!Array.isArray(pool)||!pool.length||!Array.isArray(shop)||!shop.length||!Array.isArray(items)||!items.length||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Missing real pool, shop or probability data');
 shop=shop.filter(x=>Number.isSafeInteger(x.pid)&&x.pid>0&&typeof x.name==='string').map(x=>({...x,img:safeImg(x.img)}));
 const list=items.filter(x=>Number.isSafeInteger(x.sn)&&x.sn>0&&typeof x.name==='string');
 const SEASONS=Object.fromEntries(seasons.map(s=>[s.seasonId,[String(s.className||'').split(' (')[0]]]));
 const H=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 const nodes={cashSrc:{},cashOut:{dataset:{}}};
 const c=vm.createContext({POOL:pool,SEASONS,sname:id=>SEASONS[id]?.[0]||'시즌 '+id,H,LIST:list,SHOP:shop,feeRate:()=>.4,$:id=>nodes[id],request});
 for(const [a,b] of [['const won=','const SUCC='],['const nn=','async function getJSON'],['const fcOf=','let shelfP='],['const POOLC=','function playerFor('],['const amtOf=','function resolve('],['const namedCashKey=','let cashRows=null'],['function cashRender(){','onFee.push(cashRender)']])vm.runInContext(part(a,b),c);
 vm.runInContext('const findItem=name=>LIST.find(x=>nn(x.name)===nn(name));const memo=new Map();const cached=u=>{if(!memo.has(u))memo.set(u,request(u));return memo.get(u)};const getItem=async sn=>{const x=await cached("/api/prob?sn="+sn);if(!Array.isArray(x.rows)||!x.rows.length||x.sn!==sn)throw Error("확률표 확인 실패");return x};const getParts=async pid=>{const x=await cached("/api/shop?pid="+pid);if(!Array.isArray(x.parts)||!x.parts.length)throw Error("구성품 확인 실패");return x.parts.map(p=>({...p,it:findItem(p.name)}))};let cashRows=null;',c);
 // Only publish ranked amounts with known rewards. Incomplete valuations explicitly retain the original missing-value labels.
 const rows=[];
 for(const s of shop){rows.push(await c.calculateCashProduct(s))}
 c.rows=rows;vm.runInContext('cashRows=rows;cashRender()',c);
 const count=rows.filter(r=>r.ok).length;
 const norm=s=>String(s||'').replace(/^★/,'').replace(/\s+/g,'').toLowerCase();
 const shelfHtml=shop.map(x=>{const it=list.find(i=>norm(i.name)===norm(x.name));return '<button type="button" disabled class="sim-pack'+(it?'':' pkg')+'" data-pid="'+x.pid+'"'+(it?' data-sn="'+it.sn+'"':'')+'><img src="'+H(x.img)+'" alt="" loading="lazy"><b>'+H(x.name)+'</b><span class="pr">'+H(x.price)+'</span><small>'+H(it?x.date:'패키지 · 구성품을 이어서 열어요')+'</small></button>'}).join('');
 const boxes=list.filter(x=>/크리스탈\s*\d+개\s*상자/.test(x.name)&&!/^\[/.test(x.name.replace(/^\[TM[^\]]*\]\s*/,'')));
 const boxHtml=boxes.map(x=>'<button type="button" disabled class="sim-pack crystal" data-sn="'+x.sn+'"><span class="cr-ico">◆<i>'+H((x.name.match(/크리스탈\s*(\d+)개/)||[])[1]||'')+'</i></span><b>'+H(x.name)+'</b></button>').join('');
 const stamp=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',dateStyle:'short',timeStyle:'short'}).format(new Date(now*1000));
 const source='상점 확인 '+stamp+' KST · '+date+' 수집 시세';
 return {date,generated:now,pack:{html:shelfHtml,boxes:boxHtml,label:source+' · 웹 상점 '+shop.length+'개 상품 · 넥슨 확률 공개 아이템 '+list.length+'개',expires:now+21600},cash:{html:nodes.cashOut.innerHTML,label:source+' · '+nodes.cashSrc.textContent+' · 계산 가능 '+count+'/'+shop.length+'건',expires:now+21600,count,total:shop.length}};
}
function makeRequest(origin, { fetcher = fetch, pause = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
 const deadline = Date.now() + 120000;
 let budget = 75;
 const request = async url => {
  if (!/^\/api\/(?:shop(?:\?pid=\d+)?|prob(?:\?sn=\d+)?)$/.test(url)) throw Error('잘못된 공개 데이터 경로');
  for (let attempt = 0; attempt < 2; attempt++) {
   const timeLeft = deadline - Date.now();
   if (budget <= 0 || timeLeft <= 0) throw Error(url + ' 공개 데이터 확인 한도');
   budget--;
   let r;
   try {
    r = await fetcher(origin + url, { signal: AbortSignal.timeout(Math.min(10000, timeLeft)), headers: { 'User-Agent': 'FIFAGOSU-build-validation/1.0', Accept: 'application/json' } });
   } catch (error) {
    if (attempt === 1) throw Error(url + ' ' + (error.name || 'fetch error'), {cause: error});
    await pause(750);
    continue;
   }
   if (r.ok) return r.json();
   const j = await r.json().catch(() => ({}));
   const detail = [j.code, j.message].filter(value => typeof value === 'string').join(' ').slice(0, 160);
   const error = Error([url, 'HTTP', r.status, detail].filter(Boolean).join(' '));
   if (attempt === 1 || ![502, 503, 504].includes(r.status) || j.code === 'prob_parse') throw error;
   console.warn('CASH INPUT RETRY', error.message);
   await pause(750);
  }
 };
 return {request, remaining: () => budget};
}
async function main(){
 const [dir,out,api='https://fifagosu.com']=process.argv.slice(2);if(!dir||!out)throw Error('Usage: node tools/build_cash_initial.cjs data /tmp/sim-initial.json [api-origin]');
 const origin = new URL(api).origin;
 if (origin !== api || !/^https:\/\/(?:fifagosu\.com|[a-z\d-]+\.fifagosu\.pages\.dev)$/.test(origin)) throw Error('지원하지 않는 API 주소');
 const pool=JSON.parse(fs.readFileSync(path.join(dir,'market/pool.json'),'utf8')),seasons=JSON.parse(fs.readFileSync(path.join(dir,'meta/seasonid.json'),'utf8'));
 const {request, remaining} = makeRequest(origin);
 const outcomes=await Promise.allSettled([request('/api/shop'),request('/api/prob')]);
 for(const [i,r] of outcomes.entries())if(r.status==='rejected')console.warn('CASH INPUT UNAVAILABLE',i===0?'/api/shop':'/api/prob',r.reason.message);
 if(outcomes.some(r=>r.status==='rejected'))throw Error('공개 상점 또는 확률 데이터 확인 실패');
 const [shop,prob]=outcomes.map(r=>r.value);
 const now=Math.floor(Date.now()/1000),snap=await generate(pool.items,seasons,shop.items,prob.items,request,now,pool.date);
 const previous=fs.existsSync(out)?JSON.parse(fs.readFileSync(out,'utf8')):{};
 if(previous.date&&previous.date!==snap.date)throw Error('Mismatched market snapshot');
 fs.writeFileSync(out,JSON.stringify({...snap,...previous,pack:snap.pack,cash:snap.cash}));
 console.log('CASH SNAPSHOT',snap.date,'products',snap.cash.total,'valued',snap.cash.count,'remaining request budget',remaining());
}
module.exports={generate,makeRequest};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
