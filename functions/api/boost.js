/* FC Online material-cost service.
 *
 * The official helper is the source of both the gauge contribution and the
 * normalized OVR price (the monthly average of daily low trades). A cache row
 * is shared by every target with the same current enhanced OVR and grade.
 * Require at least three distinct eligible card/grade records across the
 * official daily low-trade material pool for this target. Each selected
 * card must itself have a daily trade record. This is a conservative lower bound
 * on observed trades, not total trade volume or live sell inventory.
 * Weekly-only records never qualify. Copies of a material OVR are priced
 * from its cheapest eligible daily trades upward (the dearest observed one
 * repeats once they run out). The official monthly OVR average is a floor.
 */
const BASE="https://fconline.nexon.com",SOURCE=BASE+"/DataCenter/PlayerGrow",TTL=24*3600,NEGATIVE_TTL=60*60,SCHEMA=5,LEGACY_SCHEMA=4,POLICY=3,MIN_DAILY_CARDS=3,SHARED_FROM=4,MAX_GRADE=12;
const safe=v=>Number.isSafeInteger(v)&&v>0;
const json=(status,body,ttl=0,retry=0)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":ttl?"public, max-age="+ttl:"no-store","x-content-type-options":"nosniff",...(retry?{"retry-after":String(retry)}:{})}});
const rowsOf=j=>Array.isArray(j)?j:Array.isArray(j?.PlayerList)?j.PlayerList:Array.isArray(j?.ResultData)?j.ResultData:Array.isArray(j?.ResultData?.PlayerList)?j.ResultData.PlayerList:null;
const pct=x=>typeof x==="number"||typeof x==="string"&&/^\d+(\.\d+)?$/.test(x)?Number(x):NaN;
const short=(x,n=80)=>String(x||"").slice(0,n);

// Annual class age is a conservative supply proxy, not live pack availability.
export function eligibleMaterialSeason(value,year=new Date().getUTCFullYear()){
 const season=String(value||"").trim().toUpperCase().replace(/\s+/g,"");
 if(!season||season==="UNKNOWN"||season==="미확인"||season==="-")return false;
 const match=season.match(/^(20\d{2}|\d{2})(?=[A-Z가-힣]|[-_/]\d{2})/);
 if(!match)return true;
 const classYear=Number(match[1])+(match[1].length===2?2000:0);
 return classYear>year-2;
}
function candidatesOf(row){
 const seen=new Map();
 for(const x of (Array.isArray(row?.daily_trade_info)?row.daily_trade_info:[])){
  const spid=Number(x?.sp_id),grade=Number(x?.sp_grade),marketPrice=Number(x?.min_price);
  if(!/^\d{8,9}$/.test(String(spid))||!Number.isInteger(grade)||grade<1||grade>9||!safe(marketPrice)||!eligibleMaterialSeason(x?.season))continue;
  const key=spid+":"+grade,prev=seen.get(key);
  // Duplicate records do not increase the observed minimum.
  if(!prev||marketPrice>prev.marketPrice)seen.set(key,{spid,grade,name:short(x.playername),season:short(x.season,30),marketPrice});
 }
 return [...seen.values()].sort((a,b)=>a.marketPrice-b.marketPrice||a.grade-b.grade||a.spid-b.spid).slice(0,20);
}

export function quoteRows(raw){
 const rows=rowsOf(raw);if(!rows||rows.length>200)return [];
 const out=new Map();
 for(const r of rows){
  const ovr=Number(r?.ovr),price=Number(r?.monthly_average_price),g=pct(r?.stretc);
  if(!Number.isInteger(ovr)||ovr<1||ovr>250||!safe(price)||!Number.isFinite(g)||g<=0||g>100)continue;
  const candidates=candidatesOf(r);
  if(!candidates.length)continue;
  const v={ovr,price:Math.max(price,candidates[0].marketPrice),floor:price,points:Math.round(g*100),percent:g,candidates,dailyDistinct:candidates.length};
  if(!out.has(ovr)||price<out.get(ovr).price)out.set(ovr,v);
 }
 const result=[...out.values()].sort((a,b)=>a.ovr-b.ovr);
 const distinct=new Set(result.flatMap(r=>r.candidates.map(c=>c.spid+":"+c.grade)));
 return distinct.size>=MIN_DAILY_CARDS?result:[];
}

export function cheapestFull(rows,conservative=false){
 const byPoints=new Map();
 for(const r of rows){const points=conservative&&r.points<10000?r.points-1:r.points;if(points<=0)continue;const c={...r,points},prev=byPoints.get(points);if(!prev||c.price<prev.price)byPoints.set(points,c)}
 let bound=Infinity;const choices=[...byPoints.values()].sort((a,b)=>b.points-a.points||a.price-b.price).filter(c=>{if(c.price>=bound)return false;bound=c.price;return true});
 let dp=new Map([[0,{cost:0,cards:[]}]]),best=null;
 for(let n=1;n<=5&&dp.size;n++){
  const next=new Map();
  for(const [p,s] of dp)for(const c of choices){const cost=s.cost+c.price,points=Math.min(10000,p+c.points);if(!safe(cost)||best&&cost>=best.cost)continue;const v={cost,cards:[...s.cards,c]};if(points===10000){best=v;continue}if(!next.has(points)||next.get(points).cost>cost)next.set(points,v)}
  dp=new Map();let limit=Infinity;for(const [p,v] of [...next].sort((a,b)=>b[0]-a[0]))if(v.cost<limit){dp.set(p,v);limit=v.cost}
 }
 return best;
}

// 0/1 optimization: use distinct observed cards, rather than assuming the
// cheapest single record can supply five copies. Equal-gauge candidates
// above the five cheapest cannot improve a maximum-five-card solution.
export function cheapestAvailable(rows,conservative=false){
 const items=new Map();
 for(const r of rows){
  const points=conservative&&r.points<10000?r.points-1:r.points;
  if(points<=0)continue;
  // Copy i of an OVR is priced at the i-th cheapest eligible daily trade; once
  // the observed trades run out, further copies repeat the dearest observed
  // price rather than making the OVR unusable.
  const cands=r.candidates.slice(0,5);if(!cands.length)continue;
  for(let i=0;i<5;i++){
   const c=cands[Math.min(i,cands.length-1)];
   items.set(r.ovr+":"+i,{ovr:r.ovr,percent:r.percent,points,price:Math.max(r.floor,c.marketPrice),...c});
  }
 }
 const states=Array.from({length:6},()=>new Map());states[0].set(0,{cost:0,cards:[]});
 let best=null;
 for(const card of items.values()){
  for(let n=5;n>=1;n--){
   const next=states[n];
   for(const [p,s] of states[n-1]){
    const cost=s.cost+card.price,points=Math.min(10000,p+card.points);
    if(!safe(cost)||best&&cost>=best.cost)continue;
    const v={cost,cards:[...s.cards,card]};
    if(points===10000){best=v;continue}
    if(n<5&&(!next.has(points)||next.get(points).cost>cost))next.set(points,v);
   }
   if(n<5&&next.size){let bound=best?.cost??Infinity;const pruned=new Map();for(const [p,v] of [...next].sort((a,b)=>b[0]-a[0]))if(v.cost<bound){pruned.set(p,v);bound=v.cost}states[n]=pruned}
  }
 }
 return best;
}

const ddl=[
 "CREATE TABLE IF NOT EXISTS boost_material_cache (key TEXT PRIMARY KEY, target_ovr INTEGER NOT NULL, grade INTEGER NOT NULL, created INTEGER NOT NULL, body TEXT NOT NULL)",
 "CREATE INDEX IF NOT EXISTS boost_material_created ON boost_material_cache(created)",
 "CREATE TABLE IF NOT EXISTS boost_target_map (spid INTEGER NOT NULL, grade INTEGER NOT NULL, target_ovr INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(spid,grade)) WITHOUT ROWID",
 "CREATE TABLE IF NOT EXISTS boost_quote_gate (id INTEGER PRIMARY KEY CHECK(id=1), bucket INTEGER NOT NULL, n INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS boost_cooldown (id INTEGER PRIMARY KEY CHECK(id=1), until_ts INTEGER NOT NULL)"
];
const ready=new WeakMap(),inflight=new Map();
async function ensure(db){if(!ready.has(db))ready.set(db,db.batch(ddl.map(s=>db.prepare(s))).catch(e=>{ready.delete(db);throw e}));await ready.get(db)}
function fault(code,status=503){const e=Error(code);e.code=code;e.status=status;return e}
async function upstream(endpoint,fields){
 const kind=endpoint==="RecommendOVRList"?"quotes":endpoint==="PlayerGrowCalApi"?"verify":"target";
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
  let r;try{r=await fetch(BASE+"/datacenter/"+endpoint,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded; charset=UTF-8","x-requested-with":"XMLHttpRequest","accept":"application/json, text/plain, */*","accept-language":"ko-KR,ko;q=0.9","origin":BASE,"referer":SOURCE,"user-agent":"Mozilla/5.0 (compatible; FIFAGOSU-DataBot/2.0)"},body:new URLSearchParams(fields).toString(),signal:controller.signal,redirect:"manual"})}catch{throw fault(kind+(controller.signal.aborted?"_timeout":"_network"))}
  if(!r.ok)throw fault(kind+"_http_"+r.status,r.status===429||r.status===403?429:503);
  const raw=await r.text();if(raw.length>3000000)throw fault(kind+"_size");try{return raw?JSON.parse(raw):null}catch{throw fault(kind+"_format")}
 }finally{clearTimeout(timer)}
}
const pause=()=>new Promise(r=>setTimeout(r,1500));
function targetOf(raw,spid,grade){
 const rows=rowsOf(raw);if(!rows||rows.length!==1)return null;const p=rows[0],targetOvr=Number(p?.overallrating);
 if(Number(p?.spid)!==spid||Number(p?.n1strong)!==grade||!Number.isInteger(targetOvr)||targetOvr<1||targetOvr>250)return null;
 return {targetOvr};
}
function publicCard(row,index){
 const candidates=Array.isArray(row.candidates)?row.candidates:[];
 const c=candidates.length?candidates[index%candidates.length]:null;
 return {ovr:row.ovr,price:row.price,percent:row.percent,...(c||{})};
}

export async function fetchOfficialPlan(spid,grade,call=upstream,delay=pause){
 const init=targetOf(await call("PlayerGrowInit",{spid:String(spid),n1Strong:String(grade)},spid,grade),spid,grade);
 if(!init)throw fault("target_format");
 await delay();
 const args={n8SpId:String(spid),n1Strong:String(grade),n4BoostPer:"0"};
 const raw=await call("RecommendOVRList",args,spid,grade),sourceRows=rowsOf(raw);
 if(!sourceRows||sourceRows.length>200)throw fault("quotes_format");
 const rows=quoteRows(raw);
 if(!rows.length){if(sourceRows.length&&!sourceRows.every(r=>r&&"ovr" in r&&"monthly_average_price" in r&&"stretc" in r))throw fault("quotes_format");return {schema:SCHEMA,source:SOURCE,spid,grade,...init,rows:[],plan:null,reason:"no_quotes"}}
 const plan=cheapestAvailable(rows);
 if(!plan)return {schema:SCHEMA,source:SOURCE,spid,grade,...init,rows,plan:null,reason:"no_full_combo"};
 async function verify(candidate){await delay();const raw=await call("PlayerGrowCalApi",{...args,idx:"1",strCalinfo:","+candidate.cards.map(c=>c.ovr).join(",")+","},spid,grade);const d=raw?.ResultData??raw,gauge=pct(d?.strBoostPer);if(!Number.isFinite(gauge)||gauge<0||gauge>100)throw fault("verify_format");return gauge}
 let chosen=plan,gauge=await verify(chosen);
 if(gauge!==100){const conservative=cheapestAvailable(rows,true);if(!conservative||conservative.cards.map(c=>c.ovr).join()===chosen.cards.map(c=>c.ovr).join())return {schema:SCHEMA,source:SOURCE,spid,grade,...init,rows,plan:null,reason:"not_verified"};chosen=conservative;gauge=await verify(chosen)}
 const cards=chosen.cards.map(({points,...card})=>card);
 return {schema:SCHEMA,source:SOURCE,spid,grade,...init,rows,plan:gauge===100?{cost:chosen.cost,cards,gauge,grade,targetOvr:init.targetOvr,official:true,priceBasis:"eligible_daily_trades_with_official_monthly_floor_repeatable",supplyBasis:"daily_trade_lower_bound",liveSupplyVerified:false,minDailyCards:MIN_DAILY_CARDS,liquidityScope:"target_material_pool"}:null,reason:gauge===100?null:"not_verified"};
}

const cacheKey=(ovr,grade,schema=SCHEMA)=>"v"+schema+":"+ovr+":"+grade+":0";
/* From +4 upward the official helper gives every material OVR the same gauge
 * contribution for a given current OVR (base share 20% per same-OVR card), so
 * one official answer for grade 4~12 is valid for every grade 4~12 of that
 * current OVR.  Grades 1~3 use different shares and are fetched separately. */
export function sharedGrades(data){
 if(!data||!(data.grade>=SHARED_FROM)||!safe(data.targetOvr))return [];
 const out=[];
 for(let g=SHARED_FROM;g<=MAX_GRADE;g++)if(g!==data.grade)out.push({...data,grade:g,sharedFrom:data.grade,plan:data.plan?{...data.plan,grade:g}:null});
 return out;
}
const cacheBody=(data,spid)=>({...data,spid});
async function readOne(db,key,now,schema){const hit=await db.prepare("SELECT body,created FROM boost_material_cache WHERE key=? AND created>?").bind(key,now-TTL).first();if(!hit)return null;const data=JSON.parse(hit.body),ttl=data.plan?TTL:NEGATIVE_TTL;return data.schema===schema&&(schema===SCHEMA?data.plan||data.policy===POLICY:!!data.plan)&&hit.created+ttl>now?{data,ttl:Math.max(1,ttl-now+hit.created)}:null}
// Verified legacy (v4) plans stay visible until the warmer replaces them.
async function readCache(db,ovr,grade,now){return await readOne(db,cacheKey(ovr,grade),now,SCHEMA)||await readOne(db,cacheKey(ovr,grade,LEGACY_SCHEMA),now,LEGACY_SCHEMA)}

export async function onRequestGet({request,env}){
 const u=new URL(request.url),id=u.searchParams.get("spid")||"",g=u.searchParams.get("grade")||"",ovrText=u.searchParams.get("ovr")||"";
 if(u.searchParams.get("cached")==="1"){
  if(request.headers.get("sec-fetch-site")==="cross-site")return json(400,{message:"잘못된 요청입니다."});
  const db=env.COMMUNITY_DB;if(!db)return json(503,{items:[]});
  try{await ensure(db);const now=Math.floor(Date.now()/1000),result=await db.prepare("SELECT body FROM boost_material_cache WHERE (key LIKE 'v5:%' OR key LIKE 'v4:%') AND created>? ORDER BY created DESC LIMIT 1200").bind(now-TTL).all(),items=[],quotes=[],checked=[],unavailable=[],attempted=[],seen=new Set(),seenCurrent=new Set(),coverage=u.searchParams.get("coverage")==="1",summary=u.searchParams.get("summary")==="1";
   const rows=[];for(const row of result.results||[]){try{rows.push(JSON.parse(row.body))}catch{}}
   // Current-schema answers win over legacy ones for the same condition.
   rows.sort((a,b)=>(b?.schema===SCHEMA)-(a?.schema===SCHEMA));
   for(const d of rows){try{const key=d.targetOvr+":"+d.grade;const current=d.schema===SCHEMA;if(!current&&d.schema!==LEGACY_SCHEMA||seen.has(key)||!safe(d.generated))continue;const verified=d.plan?.official&&d.plan.gauge===100;if(!verified&&(!current||d.policy!==POLICY))continue;if(!current&&seenCurrent.has(key))continue;seen.add(key);if(current)seenCurrent.add(key);if(current&&safe(d.targetOvr)&&safe(d.grade))attempted.push({targetOvr:d.targetOvr,grade:d.grade,generated:d.generated});if(d.generated+(verified?TTL:NEGATIVE_TTL)<=now)continue;if(current&&safe(d.targetOvr)&&safe(d.grade)){checked.push({targetOvr:d.targetOvr,grade:d.grade,generated:d.generated});if(!verified&&d.reason)unavailable.push({targetOvr:d.targetOvr,grade:d.grade,reason:d.reason,generated:d.generated})}if(d.plan?.official&&d.plan.gauge===100)items.push({targetOvr:d.targetOvr,grade:d.grade,plan:summary?{official:true,gauge:100,cost:d.plan.cost,grade:d.grade,targetOvr:d.targetOvr}:d.plan,generated:d.generated});if(!summary&&Array.isArray(d.rows)){const materials=d.rows.filter(r=>safe(r.ovr)&&safe(r.points)&&r.points<=10000).map(r=>[r.ovr,r.points]);if(materials.length)quotes.push({targetOvr:d.targetOvr,grade:d.grade,materials})}}catch{}}
   return json(200,coverage?{checked,attempted}:summary?{items,...(unavailable.length?{unavailable}:{})}:{items,quotes,...(unavailable.length?{unavailable}:{})},summary?30:15);
  }catch{return json(503,{items:[]})}
 }
 if(!/^\d{8,9}$/.test(id)||! /^(?:[1-9]|1[012])$/.test(g)||ovrText&&!/^\d{1,3}$/.test(ovrText)||request.headers.get("sec-fetch-site")==="cross-site")return json(400,{message:"선수와 강화 단계를 확인해 주세요."});
 const spid=Number(id),grade=Number(g),requestedOvr=ovrText?Number(ovrText):0,db=env.COMMUNITY_DB;if(!db)return json(503,{message:"공식 강화 도우미 연결 준비 중입니다."});
 let stage="cache_init";
 try{
  await ensure(db);const now=Math.floor(Date.now()/1000);stage="cache_read";
  let targetOvr=requestedOvr;
  if(!targetOvr){const mapped=await db.prepare("SELECT target_ovr FROM boost_target_map WHERE spid=? AND grade=? AND updated>?").bind(spid,grade,now-86400).first();targetOvr=Number(mapped?.target_ovr)||0}
  if(targetOvr){const hit=await readCache(db,targetOvr,grade,now);if(hit)return json(200,cacheBody(hit.data,spid),hit.ttl)}
  // User-facing searches are cache-only.  The scheduled warmer is the only
  // caller that should wait for the official helper and populate D1.
  if(u.searchParams.get("cacheOnly")==="1")return json(404,{code:"cache_miss",message:"재료 시세를 준비 중입니다. 잠시 후 다시 확인해 주세요."},30);
  const requestKey=targetOvr?cacheKey(targetOvr,grade):spid+":"+grade;
  if(!inflight.has(requestKey)){
   const task=(async()=>{
    stage="request_budget";const cool=await db.prepare("SELECT until_ts FROM boost_cooldown WHERE id=1").first();if(cool?.until_ts>now){const e=fault("upstream_cooldown",429);e.retry=cool.until_ts-now;throw e}
    const bucket=Math.floor(now/60),gate=await db.prepare("INSERT INTO boost_quote_gate(id,bucket,n) VALUES(1,?,1) ON CONFLICT(id) DO UPDATE SET bucket=excluded.bucket,n=CASE WHEN bucket=excluded.bucket THEN n+1 ELSE 1 END WHERE bucket<>excluded.bucket OR n<8 RETURNING n").bind(bucket).first();if(!gate)throw fault("request_limit",429);
    stage="official";let data;try{data={...await fetchOfficialPlan(spid,grade),policy:POLICY,generated:now}}catch(e){if(e.status===429){const until=Math.floor(Date.now()/1000)+120;await db.prepare("INSERT INTO boost_cooldown(id,until_ts) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET until_ts=MAX(until_ts,excluded.until_ts)").bind(until).run();e.retry=120}throw e}
    stage="cache_write";
    const put=d=>db.prepare("INSERT INTO boost_material_cache(key,target_ovr,grade,created,body) VALUES(?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET created=excluded.created,body=excluded.body,target_ovr=excluded.target_ovr,grade=excluded.grade").bind(cacheKey(d.targetOvr,d.grade),d.targetOvr,d.grade,now,JSON.stringify(d));
    try{await db.batch([put(data),...sharedGrades(data).map(put),db.prepare("INSERT INTO boost_target_map(spid,grade,target_ovr,updated) VALUES(?,?,?,?) ON CONFLICT(spid,grade) DO UPDATE SET target_ovr=excluded.target_ovr,updated=excluded.updated").bind(spid,grade,data.targetOvr,now)])}catch(e){console.warn("boost cache write failed",String(e))}
    if(Math.random()<.02)try{await db.prepare("DELETE FROM boost_material_cache WHERE created<?").bind(now-2*86400).run()}catch{}
    return data;
   })().finally(()=>inflight.delete(requestKey));inflight.set(requestKey,task)
  }
  const data=await inflight.get(requestKey);return json(200,cacheBody(data,spid),data.plan?TTL:NEGATIVE_TTL);
 }catch(e){const status=e.status===429?429:503,code=e.code||stage;console.warn("boost unavailable",JSON.stringify({code,spid,grade}));const retry=e.retry||(code==="request_limit"?Math.max(1,60-Math.floor(Date.now()/1000)%60+1):status===429?120:0);return json(status,{code,retryAfter:retry,message:status===429?"공식 도우미 조회 제한 · 잠시 후 다시 시도해 주세요.":code.endsWith("_timeout")?"공식 도우미 응답 시간이 초과되었습니다.":code.endsWith("_format")?"공식 도우미 응답 형식을 확인하지 못했습니다.":"공식 강화 도우미 연결을 확인하지 못했습니다."},0,retry)}
}
/* FC Online material-cost service.
 *
 * The official helper is the source of both the gauge contribution and the
 * normalized OVR price (the monthly average of daily low trades). A cache row
 * is shared by every target with the same current enhanced OVR and grade.
 * Require at least three distinct eligible card/grade records across the
 * official daily low-trade material pool for this target. Each selected
 * card must itself have a daily trade record. This is a conservative lower bound
 * on observed trades, not total trade volume or live sell inventory.
 * Weekly-only records never qualify. Each card/grade is used at most once.
 * The official monthly OVR average remains a price floor.
 */
const BASE="https://fconline.nexon.com",SOURCE=BASE+"/DataCenter/PlayerGrow",TTL=24*3600,NEGATIVE_TTL=60*60,SCHEMA=4,POLICY=2,MIN_DAILY_CARDS=3;
const safe=v=>Number.isSafeInteger(v)&&v>0;
const json=(status,body,ttl=0,retry=0)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":ttl?"public, max-age="+ttl:"no-store","x-content-type-options":"nosniff",...(retry?{"retry-after":String(retry)}:{})}});
const rowsOf=j=>Array.isArray(j)?j:Array.isArray(j?.PlayerList)?j.PlayerList:Array.isArray(j?.ResultData)?j.ResultData:Array.isArray(j?.ResultData?.PlayerList)?j.ResultData.PlayerList:null;
const pct=x=>typeof x==="number"||typeof x==="string"&&/^\d+(\.\d+)?$/.test(x)?Number(x):NaN;
const short=(x,n=80)=>String(x||"").slice(0,n);

// Annual class age is a conservative supply proxy, not live pack availability.
export function eligibleMaterialSeason(value,year=new Date().getUTCFullYear()){
 const season=String(value||"").trim().toUpperCase().replace(/\s+/g,"");
 if(!season||season==="UNKNOWN"||season==="미확인"||season==="-")return false;
 const match=season.match(/^(20\d{2}|\d{2})(?=[A-Z가-힣]|[-_/]\d{2})/);
 if(!match)return true;
 const classYear=Number(match[1])+(match[1].length===2?2000:0);
 return classYear>year-2;
}
function candidatesOf(row){
 const seen=new Map();
 for(const x of (Array.isArray(row?.daily_trade_info)?row.daily_trade_info:[])){
  const spid=Number(x?.sp_id),grade=Number(x?.sp_grade),marketPrice=Number(x?.min_price);
  if(!/^\d{8,9}$/.test(String(spid))||!Number.isInteger(grade)||grade<1||grade>9||!safe(marketPrice)||!eligibleMaterialSeason(x?.season))continue;
  const key=spid+":"+grade,prev=seen.get(key);
  // Duplicate records do not increase the observed minimum.
  if(!prev||marketPrice>prev.marketPrice)seen.set(key,{spid,grade,name:short(x.playername),season:short(x.season,30),marketPrice});
 }
 return [...seen.values()].sort((a,b)=>a.marketPrice-b.marketPrice||a.grade-b.grade||a.spid-b.spid).slice(0,20);
}

export function quoteRows(raw){
 const rows=rowsOf(raw);if(!rows||rows.length>200)return [];
 const out=new Map();
 for(const r of rows){
  const ovr=Number(r?.ovr),price=Number(r?.monthly_average_price),g=pct(r?.stretc);
  if(!Number.isInteger(ovr)||ovr<1||ovr>250||!safe(price)||!Number.isFinite(g)||g<=0||g>100)continue;
  const candidates=candidatesOf(r);
  if(!candidates.length)continue;
  const v={ovr,price:Math.max(price,candidates[0].marketPrice),floor:price,points:Math.round(g*100),percent:g,candidates,dailyDistinct:candidates.length};
  if(!out.has(ovr)||price<out.get(ovr).price)out.set(ovr,v);
 }
 const result=[...out.values()].sort((a,b)=>a.ovr-b.ovr);
 const distinct=new Set(result.flatMap(r=>r.candidates.map(c=>c.spid+":"+c.grade)));
 return distinct.size>=MIN_DAILY_CARDS?result:[];
}

export function cheapestFull(rows,conservative=false){
 const byPoints=new Map();
 for(const r of rows){const points=conservative&&r.points<10000?r.points-1:r.points;if(points<=0)continue;const c={...r,points},prev=byPoints.get(points);if(!prev||c.price<prev.price)byPoints.set(points,c)}
 let bound=Infinity;const choices=[...byPoints.values()].sort((a,b)=>b.points-a.points||a.price-b.price).filter(c=>{if(c.price>=bound)return false;bound=c.price;return true});
 let dp=new Map([[0,{cost:0,cards:[]}]]),best=null;
 for(let n=1;n<=5&&dp.size;n++){
  const next=new Map();
  for(const [p,s] of dp)for(const c of choices){const cost=s.cost+c.price,points=Math.min(10000,p+c.points);if(!safe(cost)||best&&cost>=best.cost)continue;const v={cost,cards:[...s.cards,c]};if(points===10000){best=v;continue}if(!next.has(points)||next.get(points).cost>cost)next.set(points,v)}
  dp=new Map();let limit=Infinity;for(const [p,v] of [...next].sort((a,b)=>b[0]-a[0]))if(v.cost<limit){dp.set(p,v);limit=v.cost}
 }
 return best;
}

// 0/1 optimization: use distinct observed cards, rather than assuming the
// cheapest single record can supply five copies. Equal-gauge candidates
// above the five cheapest cannot improve a maximum-five-card solution.
export function cheapestAvailable(rows,conservative=false){
 const items=new Map();
 for(const r of rows){
  const points=conservative&&r.points<10000?r.points-1:r.points;
  if(points<=0)continue;
  for(const c of r.candidates.slice(0,5)){
   const card={ovr:r.ovr,percent:r.percent,points,price:Math.max(r.floor,c.marketPrice),...c};
   const key=c.spid+":"+c.grade,old=items.get(key);
   if(!old||card.points===old.points&&card.price<old.price)items.set(key,card);
  }
 }
 const states=Array.from({length:6},()=>new Map());states[0].set(0,{cost:0,cards:[]});
 let best=null;
 for(const card of items.values()){
  for(let n=5;n>=1;n--){
   const next=states[n];
   for(const [p,s] of states[n-1]){
    const cost=s.cost+card.price,points=Math.min(10000,p+card.points);
    if(!safe(cost)||best&&cost>=best.cost)continue;
    const v={cost,cards:[...s.cards,card]};
    if(points===10000){best=v;continue}
    if(n<5&&(!next.has(points)||next.get(points).cost>cost))next.set(points,v);
   }
   if(n<5&&next.size){let bound=best?.cost??Infinity;const pruned=new Map();for(const [p,v] of [...next].sort((a,b)=>b[0]-a[0]))if(v.cost<bound){pruned.set(p,v);bound=v.cost}states[n]=pruned}
  }
 }
 return best;
}

const ddl=[
 "CREATE TABLE IF NOT EXISTS boost_material_cache (key TEXT PRIMARY KEY, target_ovr INTEGER NOT NULL, grade INTEGER NOT NULL, created INTEGER NOT NULL, body TEXT NOT NULL)",
 "CREATE INDEX IF NOT EXISTS boost_material_created ON boost_material_cache(created)",
 "CREATE TABLE IF NOT EXISTS boost_target_map (spid INTEGER NOT NULL, grade INTEGER NOT NULL, target_ovr INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(spid,grade)) WITHOUT ROWID",
 "CREATE TABLE IF NOT EXISTS boost_quote_gate (id INTEGER PRIMARY KEY CHECK(id=1), bucket INTEGER NOT NULL, n INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS boost_cooldown (id INTEGER PRIMARY KEY CHECK(id=1), until_ts INTEGER NOT NULL)"
];
const ready=new WeakMap(),inflight=new Map();
async function ensure(db){if(!ready.has(db))ready.set(db,db.batch(ddl.map(s=>db.prepare(s))).catch(e=>{ready.delete(db);throw e}));await ready.get(db)}
function fault(code,status=503){const e=Error(code);e.code=code;e.status=status;return e}
async function upstream(endpoint,fields){
 const kind=endpoint==="RecommendOVRList"?"quotes":endpoint==="PlayerGrowCalApi"?"verify":"target";
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
  let r;try{r=await fetch(BASE+"/datacenter/"+endpoint,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded; charset=UTF-8","x-requested-with":"XMLHttpRequest","accept":"application/json, text/plain, */*","accept-language":"ko-KR,ko;q=0.9","origin":BASE,"referer":SOURCE,"user-agent":"Mozilla/5.0 (compatible; FIFAGOSU-DataBot/2.0)"},body:new URLSearchParams(fields).toString(),signal:controller.signal,redirect:"manual"})}catch{throw fault(kind+(controller.signal.aborted?"_timeout":"_network"))}
  if(!r.ok)throw fault(kind+"_http_"+r.status,r.status===429||r.status===403?429:503);
  const raw=await r.text();if(raw.length>3000000)throw fault(kind+"_size");try{return raw?JSON.parse(raw):null}catch{throw fault(kind+"_format")}
 }finally{clearTimeout(timer)}
}
const pause=()=>new Promise(r=>setTimeout(r,1500));
function targetOf(raw,spid,grade){
 const rows=rowsOf(raw);if(!rows||rows.length!==1)return null;const p=rows[0],targetOvr=Number(p?.overallrating);
 if(Number(p?.spid)!==spid||Number(p?.n1strong)!==grade||!Number.isInteger(targetOvr)||targetOvr<1||targetOvr>250)return null;
 return {targetOvr};
}
function publicCard(row,index){
 const candidates=Array.isArray(row.candidates)?row.candidates:[];
 const c=candidates[0]||null;
 return {ovr:row.ovr,price:row.price,percent:row.percent,...(c||{})};
}

export async function fetchOfficialPlan(spid,grade,call=upstream,delay=pause){
 const init=targetOf(await call("PlayerGrowInit",{spid:String(spid),n1Strong:String(grade)},spid,grade),spid,grade);
 if(!init)throw fault("target_format");
 await delay();
 const args={n8SpId:String(spid),n1Strong:String(grade),n4BoostPer:"0"};
 const raw=await call("RecommendOVRList",args,spid,grade),sourceRows=rowsOf(raw);
 if(!sourceRows||sourceRows.length>200)throw fault("quotes_format");
 const rows=quoteRows(raw);
 if(!rows.length){if(sourceRows.length&&!sourceRows.every(r=>r&&"ovr" in r&&"monthly_average_price" in r&&"stretc" in r))throw fault("quotes_format");return {schema:SCHEMA,source:SOURCE,spid,grade,...init,rows:[],plan:null,reason:"no_quotes"}}
 const plan=cheapestAvailable(rows);
 if(!plan)return {schema:SCHEMA,source:SOURCE,spid,grade,...init,rows,plan:null,reason:"no_full_combo"};
 async function verify(candidate){await delay();const raw=await call("PlayerGrowCalApi",{...args,idx:"1",strCalinfo:","+candidate.cards.map(c=>c.ovr).join(",")+","},spid,grade);const d=raw?.ResultData??raw,gauge=pct(d?.strBoostPer);if(!Number.isFinite(gauge)||gauge<0||gauge>100)throw fault("verify_format");return gauge}
 let chosen=plan,gauge=await verify(chosen);
 if(gauge!==100){const conservative=cheapestAvailable(rows,true);if(!conservative||conservative.cards.map(c=>c.ovr).join()===chosen.cards.map(c=>c.ovr).join())return {schema:SCHEMA,source:SOURCE,spid,grade,...init,rows,plan:null,reason:"not_verified"};chosen=conservative;gauge=await verify(chosen)}
 const cards=chosen.cards.map(({points,...card})=>card);
 return {schema:SCHEMA,source:SOURCE,spid,grade,...init,rows,plan:gauge===100?{cost:chosen.cost,cards,gauge,grade,targetOvr:init.targetOvr,official:true,priceBasis:"distinct_daily_trade_with_official_monthly_floor",supplyBasis:"daily_trade_lower_bound",liveSupplyVerified:false,minDailyCards:MIN_DAILY_CARDS,liquidityScope:"target_material_pool"}:null,reason:gauge===100?null:"not_verified"};
}

const cacheKey=(ovr,grade)=>"v"+SCHEMA+":"+ovr+":"+grade+":0";
const cacheBody=(data,spid)=>({...data,spid});
async function readCache(db,key,now){const hit=await db.prepare("SELECT body,created FROM boost_material_cache WHERE key=? AND created>?").bind(key,now-TTL).first();if(!hit)return null;const data=JSON.parse(hit.body),ttl=data.plan?TTL:NEGATIVE_TTL;return data.schema===SCHEMA&&(data.plan||data.policy===POLICY)&&hit.created+ttl>now?{data,ttl:Math.max(1,ttl-now+hit.created)}:null}

export async function onRequestGet({request,env}){
 const u=new URL(request.url),id=u.searchParams.get("spid")||"",g=u.searchParams.get("grade")||"",ovrText=u.searchParams.get("ovr")||"";
 if(u.searchParams.get("cached")==="1"){
  if(request.headers.get("sec-fetch-site")==="cross-site")return json(400,{message:"잘못된 요청입니다."});
  const db=env.COMMUNITY_DB;if(!db)return json(503,{items:[]});
  try{await ensure(db);const now=Math.floor(Date.now()/1000),result=await db.prepare("SELECT body FROM boost_material_cache WHERE key LIKE 'v4:%' AND created>? ORDER BY created DESC LIMIT 1200").bind(now-TTL).all(),items=[],quotes=[],checked=[],unavailable=[],attempted=[],seen=new Set(),coverage=u.searchParams.get("coverage")==="1",summary=u.searchParams.get("summary")==="1";
   for(const row of result.results||[]){try{const d=JSON.parse(row.body),key=d.targetOvr+":"+d.grade;if(d.schema!==SCHEMA||seen.has(key)||!safe(d.generated))continue;const verified=d.plan?.official&&d.plan.gauge===100;if(!verified&&d.policy!==POLICY)continue;seen.add(key);if(safe(d.targetOvr)&&safe(d.grade))attempted.push({targetOvr:d.targetOvr,grade:d.grade,generated:d.generated});if(d.generated+(verified?TTL:NEGATIVE_TTL)<=now)continue;if(safe(d.targetOvr)&&safe(d.grade)){checked.push({targetOvr:d.targetOvr,grade:d.grade,generated:d.generated});if(!verified&&d.reason)unavailable.push({targetOvr:d.targetOvr,grade:d.grade,reason:d.reason,generated:d.generated})}if(d.plan?.official&&d.plan.gauge===100)items.push({targetOvr:d.targetOvr,grade:d.grade,plan:summary?{official:true,gauge:100,cost:d.plan.cost,grade:d.grade,targetOvr:d.targetOvr}:d.plan,generated:d.generated});if(!summary&&Array.isArray(d.rows)){const materials=d.rows.filter(r=>safe(r.ovr)&&safe(r.points)&&r.points<=10000).map(r=>[r.ovr,r.points]);if(materials.length)quotes.push({targetOvr:d.targetOvr,grade:d.grade,materials})}}catch{}}
   return json(200,coverage?{checked,attempted}:summary?{items,...(unavailable.length?{unavailable}:{})}:{items,quotes,...(unavailable.length?{unavailable}:{})},summary?30:15);
  }catch{return json(503,{items:[]})}
 }
 if(!/^\d{8,9}$/.test(id)||! /^(?:[1-9]|1[012])$/.test(g)||ovrText&&!/^\d{1,3}$/.test(ovrText)||request.headers.get("sec-fetch-site")==="cross-site")return json(400,{message:"선수와 강화 단계를 확인해 주세요."});
 const spid=Number(id),grade=Number(g),requestedOvr=ovrText?Number(ovrText):0,db=env.COMMUNITY_DB;if(!db)return json(503,{message:"공식 강화 도우미 연결 준비 중입니다."});
 let stage="cache_init";
 try{
  await ensure(db);const now=Math.floor(Date.now()/1000);stage="cache_read";
  let targetOvr=requestedOvr;
  if(!targetOvr){const mapped=await db.prepare("SELECT target_ovr FROM boost_target_map WHERE spid=? AND grade=? AND updated>?").bind(spid,grade,now-86400).first();targetOvr=Number(mapped?.target_ovr)||0}
  if(targetOvr){const hit=await readCache(db,cacheKey(targetOvr,grade),now);if(hit)return json(200,cacheBody(hit.data,spid),hit.ttl)}
  // User-facing searches are cache-only.  The scheduled warmer is the only
  // caller that should wait for the official helper and populate D1.
  if(u.searchParams.get("cacheOnly")==="1")return json(404,{code:"cache_miss",message:"재료 시세를 준비 중입니다. 잠시 후 다시 확인해 주세요."},30);
  const requestKey=targetOvr?cacheKey(targetOvr,grade):spid+":"+grade;
  if(!inflight.has(requestKey)){
   const task=(async()=>{
    stage="request_budget";const cool=await db.prepare("SELECT until_ts FROM boost_cooldown WHERE id=1").first();if(cool?.until_ts>now){const e=fault("upstream_cooldown",429);e.retry=cool.until_ts-now;throw e}
    const bucket=Math.floor(now/60),gate=await db.prepare("INSERT INTO boost_quote_gate(id,bucket,n) VALUES(1,?,1) ON CONFLICT(id) DO UPDATE SET bucket=excluded.bucket,n=CASE WHEN bucket=excluded.bucket THEN n+1 ELSE 1 END WHERE bucket<>excluded.bucket OR n<8 RETURNING n").bind(bucket).first();if(!gate)throw fault("request_limit",429);
    stage="official";let data;try{data={...await fetchOfficialPlan(spid,grade),policy:POLICY,generated:now}}catch(e){if(e.status===429){const until=Math.floor(Date.now()/1000)+120;await db.prepare("INSERT INTO boost_cooldown(id,until_ts) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET until_ts=MAX(until_ts,excluded.until_ts)").bind(until).run();e.retry=120}throw e}
    stage="cache_write";const key=cacheKey(data.targetOvr,grade);
    try{await db.batch([db.prepare("INSERT INTO boost_material_cache(key,target_ovr,grade,created,body) VALUES(?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET created=excluded.created,body=excluded.body,target_ovr=excluded.target_ovr,grade=excluded.grade").bind(key,data.targetOvr,grade,now,JSON.stringify(data)),db.prepare("INSERT INTO boost_target_map(spid,grade,target_ovr,updated) VALUES(?,?,?,?) ON CONFLICT(spid,grade) DO UPDATE SET target_ovr=excluded.target_ovr,updated=excluded.updated").bind(spid,grade,data.targetOvr,now)])}catch(e){console.warn("boost cache write failed",String(e))}
    if(Math.random()<.02)try{await db.prepare("DELETE FROM boost_material_cache WHERE created<?").bind(now-2*86400).run()}catch{}
    return data;
   })().finally(()=>inflight.delete(requestKey));inflight.set(requestKey,task)
  }
  const data=await inflight.get(requestKey);return json(200,cacheBody(data,spid),data.plan?TTL:NEGATIVE_TTL);
 }catch(e){const status=e.status===429?429:503,code=e.code||stage;console.warn("boost unavailable",JSON.stringify({code,spid,grade}));const retry=e.retry||(code==="request_limit"?Math.max(1,60-Math.floor(Date.now()/1000)%60+1):status===429?120:0);return json(status,{code,retryAfter:retry,message:status===429?"공식 도우미 조회 제한 · 잠시 후 다시 시도해 주세요.":code.endsWith("_timeout")?"공식 도우미 응답 시간이 초과되었습니다.":code.endsWith("_format")?"공식 도우미 응답 형식을 확인하지 못했습니다.":"공식 강화 도우미 연결을 확인하지 못했습니다."},0,retry)}
}
