// Official probability rows are marginal occurrence probabilities, not normalized weights.
export const norm=s=>String(s||'').normalize('NFKC').replace(/[★♥]/g,'').replace(/\s+/g,'').toLowerCase();
const num=s=>Number(String(s).replace(/,/g,''));
const amount=s=>{const m=String(s??'1').trim().match(/^(?:x\s*)?([\d,]+(?:\.\d+)?)(?:\s*개)?$/i);return m?num(m[1]):null};
export function fixedBP(name,from=''){
 const n=String(name).trim().replace(/^(?:\[[^\]]+\]\s*)+/,'');
 let m=n.match(/^BP\s*·?\s*([\d,]+)$/i)||(/BP/i.test(from)?n.match(/^([\d,]+)$/):null);
 if(m)return num(m[1]);
 m=n.match(/^BP\s*카드\s*([\d,.]+)\s*(억|만|천)?\s*(?:BP)?$/i);
 return m?num(m[1])*({억:1e8,만:1e4,천:1e3}[m[2]]||1):null;
}
export function currency(name){
 const n=String(name).trim();
 if(/상자|패키지|선수팩|카드|복사기|참여권|드로우/.test(n))return null;
 if(/열쇠|코인|마일리지|크리스탈|눈꽃\s*설탕|박씨|케이크/.test(n)){
  if(/눈꽃\s*설탕\s*1\/2개/.test(n))return {name:'눈꽃 설탕',factor:.5};
  const m=n.match(/^(.*?)\s+([\d,]+)\s*개$/);
  return {name:m?m[1]:n,factor:m?num(m[2]):1};
 }
 return null;
}
export function costOf(price){
 const matches=String(price||'').match(/([\d,]+)\s*(FC|마일리지|열쇠|코인|크리스탈|MP|MC)/gi);
 if(!matches?.length)return null;const m=matches.at(-1).match(/([\d,]+)\s*(FC|마일리지|열쇠|코인|크리스탈|MP|MC)/i);
 const cost=num(m[1]);return cost>0?{cost,unit:m[2].toUpperCase()==='MP'?'마일리지':m[2].toUpperCase()}:null;
}
const blank=()=>({bp:0,pv:0,tokens:{},skip:[],known:0,stale:false});
export function classifyCash(r){
 const missing=Array.isArray(r.skip)&&r.skip.length>0;
 if(missing||!r.cost||!r.unit)return 'unavailable';
 if(r.unit==='마일리지'&&r.known>0)return 'mileage';
 if(r.unit==='FC'&&r.known>0)return 'ranked';
 if(Object.keys(r.tokens||{}).length||!['FC','마일리지'].includes(r.unit))return 'exchange';
 return 'unavailable';
}
function add(a,b,w){
 a.bp+=b.bp*w;a.pv+=b.pv*w;a.known+=b.known*w;a.stale=Boolean(a.stale||b.stale);
 for(const [k,v] of Object.entries(b.tokens))a.tokens[k]=(a.tokens[k]||0)+v*w;
 for(const n of b.skip)if(!a.skip.includes(n))a.skip.push(n);
}
export function createEvaluator({items,getItem,pool,seasons}){
 const names=new Map();for(const it of items){const k=norm(it.name);if(!names.has(k))names.set(k,[]);names.get(k).push(it)}
 const lookup=n=>{const list=names.get(norm(n));return list?.length===1?list[0]:null};
 const seasonMap=new Map(),seasonKey=x=>norm(x).replace(/[.\-]/g,'').replace(/heroes$/,'hr').replace(/kleague$/,'kl');
 for(const [id,name] of seasons){const k=seasonKey(name);if(!seasonMap.has(k))seasonMap.set(k,[]);seasonMap.get(k).push(+id)}
 const pairs=new Map(),named=new Map();
 for(const [id,name,,prices] of pool){const key=Math.floor(id/1e6)+'|'+norm(name);if(!named.has(key))named.set(key,[]);named.get(key).push(prices)}
 function namedValue(row,season){
  const m=String(row).match(/^(?:.*? · )?(.+?)\s*\((\d+)강\)$/);if(!m||!season)return null;
  const ids=seasonMap.get(seasonKey(season))||[];const cards=ids.flatMap(id=>named.get(id+'|'+norm(m[1]))||[]);
  const price=cards.length===1?cards[0]?.[+m[2]-1]:null;return Number.isFinite(price)&&price>0?price:null;
 }

 function rankValue(pack,row,rank){
  const name=String(pack).replace(/^(?:[★♥]\s*|\[[^\]]+\]\s*)+/,'');
  const rule=name.match(/^(.*?)\s*Top Price\s*(?:[\d,]+|ALL)/i);if(!rule)return null;
  const gm=name.match(/\((\d+)(?:~(\d+))?강/);if(!gm)return null;
  const om=name.match(/(\d+)\+/),lo=+gm[1],hi=+(gm[2]||gm[1]),min=+(om?.[1]||0);
  if(/최종\s*OVR|FOVR/i.test(name)||lo<1||hi>13||hi<lo)return null;
  const prefix=String(row).split(' · ');let tokens=prefix.length>1&&/TOP/i.test(prefix.at(-1))?prefix[0].split(','):null;
  if(!tokens){if(/포함|멀티|클래스|ALL/i.test(rule[1]))return null;tokens=rule[1].split(',')}
  const ids=new Set();for(const t of tokens){const clean=t.trim();if(!clean||clean==='^')return null;const mapped=seasonMap.get(seasonKey(clean));if(!mapped?.length)return null;for(const id of mapped)ids.add(id)}
  const key=[...ids].sort((a,b)=>a-b).join('.')+'|'+lo+'-'+hi+'|'+min;
  if(!pairs.has(key)){
   const values=[];for(const [id,,ovr,prices] of pool){if(!ids.has(Math.floor(id/1e6))||ovr<min||!Array.isArray(prices))continue;for(let g=lo;g<=hi;g++)if(Number.isFinite(prices[g-1])&&prices[g-1]>0)values.push(prices[g-1])}
   values.sort((a,b)=>b-a);pairs.set(key,values);
  }
  return pairs.get(key)[rank-1]??null;
 }
 const memo=new Map(),raw=new Map();
 function fetchItem(id){if(!raw.has(id))raw.set(id,Promise.resolve().then(()=>getItem(id)).catch(e=>{raw.delete(id);throw e}));return raw.get(id)}
 async function leaf(name,from,stack,season=null){
  const a=blank(),bp=fixedBP(name,from);if(bp!==null&&Number.isFinite(bp)){a.bp=bp;a.known=1;return a}
  const item=lookup(name);if(item&&!stack.has(item.sn))return evaluate(item.sn,stack);
  if(item&&stack.has(item.sn)){a.skip.push('중첩 순환 '+item.sn);return a}
  const rank=String(name).match(/(?:기준가\s*)?TOP\s*([\d,]+)\s*$/i);
  if(rank){const v=rankValue(from,name,num(rank[1]));if(v!==null){a.pv=v;a.known=1;return a}}
  const directPrice=namedValue(name,season);if(directPrice!==null){a.pv=directPrice;a.known=1;return a}
  const token=currency(name);if(token){a.tokens[token.name]=token.factor;return a}
  a.skip.push((rank||/\(\d+강\)$/.test(name)?'시세 정보 부족: ':'확률 정보 미확인: ')+String(name).slice(0,180));return a;
 }
 async function evaluate(id,stack=new Set()){
  if(stack.has(id)||stack.size>=20){const a=blank();a.skip.push('중첩 순환/한도 '+id);return a}
  if(memo.has(id))return memo.get(id);
  const next=new Set(stack);next.add(id);const data=await fetchItem(id),a=blank();
  if(!Array.isArray(data.rows)||!data.rows.length)throw Error('확률표 없음 '+id);
  a.stale=data.sourceStatus==='stale';let sum=0,season=null;
  for(const row of data.rows){
   const p=Number(row.p),q=amount(row.amt);if(row.p===null||row.p===''||!Number.isFinite(p)||p<0||p>100||q===null||q<0){a.skip.push('확률/수량 확인 필요');continue}if(!p||!q)continue;sum+=p;
   const parts=String(row.n).split(' · ');if(parts.length>1){season=seasonMap.has(seasonKey(parts[0]))?parts[0]:null}
   try{add(a,await leaf(row.n,data.name,next,season),p/100*q)}catch{a.skip.push(String(row.n).slice(0,180)+' 조회 실패')}
  }
  if(sum<99.9)a.skip.push('확률표 합계 '+sum.toFixed(2)+'%');
  if(!a.skip.some(n=>/순환|조회 실패/.test(n)))memo.set(id,a);return a;
 }
 async function product(s,getParts){
  const a=blank(),price=costOf(s.price);
  const direct=lookup(s.name)||(/^\[쓸돌\]/.test(s.name)?lookup(s.name.replace(/^\[쓸돌\]\s*/,'')):null);
  try{
   const result=await getParts(s.pid),parts=Array.isArray(result)?result:result?.parts;
   if(!parts?.length)throw Error('구성품 없음');
   a.stale=result?.sourceStatus==='stale';
   for(const part of parts){
    const q=amount(part.count);if(q===null||q<1){a.skip.push(part.name+' 수량 확인 필요');continue}
    try{add(a,await leaf(part.name,'',new Set()),q)}catch{a.skip.push(part.name+' 조회 실패')}
   }
  }catch(e){
   // The probability item alone cannot establish whether a shop product adds bonus components.
   a.skip.push('상점 구성품 미확인: '+String(e.message||e).slice(0,120));
   try{const bp=fixedBP(s.name);if(bp!==null){a.bp=bp;a.known=1}else if(direct)add(a,await evaluate(direct.sn),1)}catch(e){a.skip.push('확률표 조회 실패')}
  }
  const r={s,...(price||{cost:0,unit:''}),...a,skip:a.skip.slice(0,18)};
  r.status=classifyCash(r);r.ok=r.status==='ranked'||r.status==='mileage';return r;
 }
 return {evaluate,product,lookup};
}
