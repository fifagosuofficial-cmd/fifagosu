const test=require("node:test"),assert=require("node:assert/strict");

test("official simulation no longer falls back to five-card price proxy",()=>{
 const fs=require("node:fs"),path=require("node:path");
 const s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8");
 assert.ok(s.includes('/api/boost?cacheOnly=1&spid='));
 assert.ok(s.includes('plan.gauge!==100'));
 assert.ok(!s.includes('MATERIALS?.estimate'));
});
const boostSource=require("node:fs").readFileSync(require("node:path").join(__dirname,"../functions/api/boost.js"),"utf8");
const boost=()=>import("data:text/javascript;base64,"+Buffer.from(boostSource).toString("base64"));
test("official OVR quotes optimize and verify actual gauge instead of extrapolating",async()=>{
 const {quoteRows,cheapestFull,fetchOfficialPlan}=await boost();
 const candidate={min_price:15000,sp_id:101004000,season:"ICON",playername:"데니스 베르캄프",sp_grade:1};
 const five=start=>Array.from({length:5},(_,i)=>({...candidate,sp_id:start+i}));
 const raw=[{ovr:121,stretc:"20.44",monthly_average_price:15805,daily_trade_info:five(101004000)},{ovr:124,stretc:"50.00",monthly_average_price:49510,daily_trade_info:five(101004010)},{ovr:127,stretc:"100.00",monthly_average_price:116245,daily_trade_info:five(101004020)},{ovr:130,stretc:"100.00",monthly_average_price:0}];
 const init={PlayerList:[{spid:100004000,n1strong:1,overallrating:121,playername:"데니스 베르캄프",sesaon:"ICON TM"}]};
 assert.equal(quoteRows(raw).length,3);
 const plan=cheapestFull(quoteRows(raw));assert.equal(plan.cost,79025);assert.equal(plan.cards.length,5);
 let calls=[];const result=await fetchOfficialPlan(100004000,1,async (endpoint,fields)=>{calls.push([endpoint,fields]);return endpoint==="PlayerGrowInit"?init:endpoint==="RecommendOVRList"?raw:{strBoostPer:"100"}},async()=>{});
 assert.equal(result.targetOvr,121);assert.equal(result.plan.cost,79025);assert.equal(result.plan.gauge,100);assert.equal(calls[2][1].strCalinfo,",121,121,121,121,121,");
 assert.equal(result.plan.cards[0].name,"데니스 베르캄프");assert.equal(result.plan.cards[0].marketPrice,15000);
 const fail=await fetchOfficialPlan(100004000,1,async endpoint=>endpoint==="PlayerGrowInit"?init:endpoint==="RecommendOVRList"?raw:{strBoostPer:"99.99"},async()=>{});
 assert.equal(fail.plan,null);
});

test("optimizer considers mixed OVRs, fewer than five cards and rejects partial gauge",async()=>{
 const {cheapestFull}=await boost();
 const mixed=cheapestFull([
  {ovr:130,points:2000,price:100},
  {ovr:131,points:3000,price:130},
  {ovr:132,points:4000,price:190}
 ]);
 assert.equal(mixed.cost,450);
 assert.deepEqual(mixed.cards.map(x=>x.ovr).sort(),[131,131,132]);
 assert.equal(mixed.cards.length,3);
 assert.equal(cheapestFull([{ovr:130,points:1999,price:1}]),null);
});

test("high OVR prices retain the full official value instead of collapsing to millions",async()=>{
 const {quoteRows,cheapestFull}=await boost();
 const rows=quoteRows([{ovr:148,stretc:"20",monthly_average_price:61622222222,daily_trade_info:Array.from({length:5},(_,i)=>({min_price:60000000000,sp_id:101004000+i,season:"ICON",sp_grade:8}))}]);
 const plan=cheapestFull(rows);
 assert.equal(rows[0].price,61622222222);
 assert.equal(plan.cost,308111111110);
 assert.equal(plan.cards.length,5);
});

test("efficiency ranking subtracts verified cost and recomputes return, profit and budget",()=>{
 const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
 const s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8");
 const a=s.indexOf("function effWithMaterial("),b=s.indexOf("let effCtx=",a);
 const ctx={};vm.createContext(ctx);vm.runInContext(s.slice(a,b),ctx);
 const r={id:100004000,g:4,buy:100,ret:170,netUp:240,rr:1.7,win:140};
 const cost={official:true,gauge:100,cost:50};const row=ctx.effWithMaterial(r,cost);
 assert.equal(row.inv,150);assert.equal(row.rr,170/150);assert.equal(row.ev,20);assert.equal(row.win,90);
 assert.equal(ctx.effWithMaterial(r,{...cost,gauge:99}),null);
 assert.equal(ctx.effWithMaterial(r,{...cost,official:false}),null);
 const other={...r,id:2,buy:90,inv:90,p:.5,rr:1.4,win:200},expensive={...r,id:3,buy:1000,inv:1000,p:.01,rr:5,win:1000};
 assert.equal(ctx.effCandidateOrder([{...r,inv:100,p:.1},other,expensive],"win")[0].id,2);
 assert.equal(ctx.effCandidateOrder([r,other,expensive],"top")[0].id,3);
 assert.ok(s.includes("loadCachedPlans(retry)"));
 assert.ok(!s.includes("if($('effMat').checked&&!MATERIALS?.ready)"));
});

test("efficiency ranks only from precomputed shared official costs",()=>{
 const fs=require("node:fs"),path=require("node:path"),s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8"),h=fs.readFileSync(path.join(__dirname,"../site/templates/index.html"),"utf8");
 assert.match(h,/id="effMat" checked/);assert.match(h,/href="\/sim\/" data-em="win"/);assert.match(h,/href="\/sim\/return\/" data-em="top"/);assert.ok(!h.includes('data-em="budget"'));
 assert.ok(s.includes('/api/boost?cached=1'));assert.ok(s.includes('/api/boost?cacheOnly=1&spid='));assert.ok(s.includes('function effRankPlan(r)'));assert.ok(s.includes('rowPlanKey(r)'));assert.ok(s.includes('loadCachedPlans(retry)'));assert.ok(s.includes('effStart(ctx)'));assert.ok(!s.includes('officialNext'));assert.ok(!s.includes('verifiedEngine?.hasRule'));
});
test("cached boost endpoint returns only full-gauge shared plans and never calls upstream",async()=>{
 const {onRequestGet}=await boost();let min=0;const good={targetOvr:121,grade:1,generated:Math.floor(Date.now()/1000),plan:{official:true,gauge:100,cost:5}},bad={...good,targetOvr:122,plan:{official:true,gauge:99}};
 const db={batch:async()=>[],prepare(sql){return {bind(v){min=v;return {all:async()=>({results:[{body:JSON.stringify({...good,schema:2})},{body:JSON.stringify({...good,schema:3})},{body:JSON.stringify({...good,schema:4})},{body:JSON.stringify({...bad,schema:4})},{body:"bad json"}]})}}}}};
 const r=await onRequestGet({request:new Request("https://example.test/api/boost?cached=1"),env:{COMMUNITY_DB:db}});
 assert.equal(r.status,200);assert.deepEqual((await r.json()).items,[good]);assert.ok(min>0);
 const compact=await onRequestGet({request:new Request("https://example.test/api/boost?cached=1&summary=1"),env:{COMMUNITY_DB:db}}),body=await compact.json();
 assert.deepEqual(body,{items:[{targetOvr:121,grade:1,plan:{official:true,gauge:100,cost:5,grade:1,targetOvr:121},generated:good.generated}]});
});

test("cache-only player lookup returns immediately without calling the official helper",async()=>{
 const {onRequestGet}=await boost();
 const db={batch:async()=>[],prepare(){return {bind(){return {first:async()=>null}}}}};
 const r=await onRequestGet({request:new Request("https://example.test/api/boost?cacheOnly=1&spid=100004000&grade=5&ovr=129"),env:{COMMUNITY_DB:db}});
 assert.equal(r.status,404);assert.equal((await r.json()).code,"cache_miss");
});

test("ranking cards preserve full names, odds and all monetary metrics",()=>{
 const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
 const s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8"),h=fs.readFileSync(path.join(__dirname,"../site/templates/index.html"),"utf8"),css=fs.readFileSync(path.join(__dirname,"../site/assets/css/main.css"),"utf8");
 assert.match(h,/>인생강화 TOP<\/a>/);assert.ok(!h.includes('인생강화 TOP 30'));assert.match(h,/class="sim-note sim-intro">실제 시세로 강화 손익·팩 기댓값을 계산해요/);
 const ctx={bigImg:()=>"",bigBadge:()=>"",H:s=>s,gchip:g=>String(g),currentOvr:(o,g)=>o+g};vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf("function effLifeScore("),s.indexOf("let effCtx=")),ctx);vm.runInContext(s.slice(s.indexOf("function effRow("),s.indexOf("function effRender()")),ctx);
 const r={id:100004000,name:"크리스티아누 호날두",ovr:130,g:12,p:.01,inv:613905129000,mat:7951290325,up:1950000000000,ev:-242208729000,win:556048700000,rr:.61};
 const win=ctx.effRow(r,0,"win"),rr=ctx.effRow(r,0);
 for(const out of [win,rr])for(const label of ["크리스티아누 호날두","현재 OVR 142","성공 확률 1%","총 투자금","재료비","7,951,290,325 BP","성공 시 시세","회수율","성공 시 순이익"])assert.ok(out.includes(label),label);
 for(const out of [win,rr])assert.ok(out.includes('title="7,951,290,325 BP">79억 5,129만</b>'));
 assert.ok(!win.includes("기대 손익")&&!rr.includes("기대 손익"));assert.equal((win.match(/class="er-metric"/g)||[]).length,6);assert.equal((rr.match(/class="er-metric"/g)||[]).length,5);
 assert.ok(win.includes("종합지수"));assert.ok(win.includes("/100"));assert.ok(win.includes("+5,560억 4,870만"));assert.ok(win.includes("1조 9,500억"));
 assert.ok(ctx.effRow({...r,mat:1234500000000},0,"win").includes('title="1,234,500,000,000 BP">1조 2,345억</b>'));
 assert.ok(css.includes('grid-template-areas:"r i w" "m m m" "d d d"'));assert.ok(css.includes("text-overflow:clip"));
});

test("shared budget uses total investment and supports both rankings",()=>{
 const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8"),h=fs.readFileSync(path.join(__dirname,"../site/templates/index.html"),"utf8");
 const ctx={};vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf("function effWithMaterial("),s.indexOf("let effCtx=")),ctx);
 assert.equal(ctx.parseEffBudget(""),Infinity);assert.equal(ctx.parseEffBudget("1,000"),1000);assert.equal(ctx.parseEffBudget("1,000,000"),1000000);assert.equal(ctx.parseEffBudget("3,000,000"),3000000);assert.equal(ctx.formatEffBP(3000000),"300만");assert.equal(ctx.formatEffBP(1000000000001),"1조 1");assert.equal(ctx.parseEffBudget("0.5"),null);assert.equal(ctx.parseEffBudget("-1"),null);assert.equal(ctx.parseEffBudget("0"),null);assert.equal(ctx.parseEffBudget("abc"),null);
 const r={id:1,g:1,buy:80,inv:80,ret:170,netUp:240,rr:2.125,win:160};
 const a=ctx.effWithMaterial(r,{official:true,gauge:100,cost:30}),b=ctx.effWithMaterial({...r,id:2},{official:true,gauge:100,cost:20});
 for(const mode of ["win","top"])assert.deepEqual(Array.from(ctx.effCandidateOrder(ctx.effWithinBudget([a,b],100),mode),x=>x.id),[2]);
 assert.ok(s.includes("r.buy<=effBudget"));assert.ok(s.includes("v.inv<=ctx.budget"));assert.ok(s.includes("feeRate(),effBudget"));assert.match(h,/id="effBudgetForm"/);assert.match(h,/id="effMoney"/);assert.ok(!h.includes('id="effQuick"'));assert.match(h,/<form[^>]*id="effBudgetForm"[\s\S]*?id="effSteps"[\s\S]*?<\/form>/);
});

test("life index favors proportionate gains and probability over expensive low-odds cards",()=>{
 const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path"),s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8"),ctx={};
 vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf("function effLifeScore("),s.indexOf("let effCtx=")),ctx);
 const a={id:1,g:12,inv:6000e8,win:5000e8,p:.01,rr:.8},b={id:2,g:7,inv:100e8,win:600e8,p:.07,rr:.7},c={id:3,g:4,inv:10e8,win:35e8,p:.5,rr:1.3};
 assert.deepEqual(Array.from(ctx.effCandidateOrder([a,b,c],"win"),x=>x.id),[2,3,1]);
 assert.equal(ctx.effCandidateOrder([a,b,c],"top")[0].id,3);
 assert.ok(ctx.effLifeScore(a)<ctx.effLifeScore(b));assert.ok(ctx.effLifeScore({...b,inv:200e8})<ctx.effLifeScore(b));
 assert.equal(ctx.effLifeScore({inv:1,win:1e15,p:1}),100);assert.equal(ctx.effLifeScore({...a,win:-1}),0);
 assert.equal(ctx.effCandidateOrder([{...a,win:-1}],"win").length,0);
 assert.equal(ctx.effCandidateOrder([b],"win")[0].lifeScore,ctx.effCandidateOrder([a,b,c],"win")[0].lifeScore);
});

test("life ranking sort respects budget before selecting the top thirty",()=>{
 const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path"),s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8"),h=fs.readFileSync(path.join(__dirname,"../site/templates/index.html"),"utf8"),ctx={};
 vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf("function effWithMaterial("),s.indexOf("let effCtx=")),ctx);
 const a={id:1,g:12,inv:6000e8,win:5000e8,p:.01,rr:.8},b={id:2,g:7,inv:100e8,win:600e8,p:.07,rr:.7},c={id:3,g:4,inv:10e8,win:35e8,p:.5,rr:1.3},d={id:4,g:8,inv:90e8,win:700e8,p:.001,rr:.6};
 const rows=[a,b,c,d];
 assert.equal(ctx.effCandidateOrder(rows,"win")[0].id,4);
 assert.equal(ctx.effCandidateOrder(rows,"win","profit")[0].id,1);
 const eligible=ctx.effWithinBudget(rows,100e8);
 assert.deepEqual(Array.from(ctx.effCandidateOrder(eligible,"win","profit"),r=>r.id),[4,2,3]);
 assert.ok(ctx.effCandidateOrder(eligible,"win","score").every(r=>r.inv<=100e8));
 assert.equal(ctx.effCandidateOrder(rows,"top","profit")[0].id,3);
 assert.ok(s.includes("effCandidateOrder(effRows(),effMode,effSort)"));assert.ok(s.includes("effCandidateOrder(rows,effMode,effSort).slice(0,30)"));assert.ok(s.includes("재료 시세 준비 중 · 순위 제외"));assert.ok(!s.includes("EFF_BATCH"));assert.match(h,/id="effLoading"/);
 assert.ok(h.includes('data-order="score" aria-pressed="true"'));assert.ok(h.includes('data-order="profit" aria-pressed="false"'));
});

test("official quote absence is a candidate-local result, malformed responses stay errors",async()=>{
 const {fetchOfficialPlan}=await boost();
 const init={PlayerList:[{spid:100004000,n1strong:1,overallrating:121}]};
 const call=quotes=>async endpoint=>endpoint==="PlayerGrowInit"?init:quotes;
 const empty=await fetchOfficialPlan(100004000,1,call([]),async()=>{});
 assert.equal(empty.reason,"no_quotes");assert.equal(empty.plan,null);
 const zero=await fetchOfficialPlan(100004000,1,call([{ovr:121,stretc:"20",monthly_average_price:0}]),async()=>{});
 assert.equal(zero.reason,"no_quotes");
 await assert.rejects(fetchOfficialPlan(100004000,1,call({error:"blocked"}),async()=>{}),e=>e.code==="quotes_format");
 await assert.rejects(fetchOfficialPlan(100004000,1,call([{error:"blocked"}]),async()=>{}),e=>e.code==="quotes_format");
});
test("ranking skips missing quotes and keeps precompute status below results",()=>{
 const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8"),h=fs.readFileSync(path.join(__dirname,"../site/templates/index.html"),"utf8");
 const ctx={};vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf("const effMissingQuote="),s.indexOf("function effActive(")),ctx);
 assert.equal(vm.runInContext('effMissingQuote("no_quotes")',ctx),true);assert.equal(vm.runInContext('effMissingQuote("quotes_http_403")',ctx),false);
 assert.ok(s.includes("!knownUnavailable(k)"));assert.ok(h.indexOf('id="effOut"')<h.indexOf('id="effActions"'));assert.ok(h.includes('class="eff-lookup-details"'));
});


test("non-official and partial-gauge plans cannot enter efficiency ranking",()=>{const fs=require("node:fs"),vm=require("node:vm"),s=fs.readFileSync(require("node:path").join(__dirname,"../site/assets/js/sim.js"),"utf8"),ctx={};vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf("function effWithMaterial("),s.indexOf("function parseEffBudget(")),ctx);const row={ovr:137,g:1,buy:1e12,ret:2e12,netUp:2e12};assert.equal(ctx.effWithMaterial(row,{local:true,gauge:100,cost:1999999}),null);assert.equal(ctx.effWithMaterial(row,{official:true,gauge:99.99,cost:1e10}),null);assert.ok(ctx.effWithMaterial(row,{official:true,gauge:100,cost:1e10}));});

test("material quotes exclude +10 through +13 and old annual classes before optimization",async()=>{
 const {quoteRows,cheapestFull,eligibleMaterialSeason,fetchOfficialPlan}=await boost();
 assert.equal(eligibleMaterialSeason("23UCL",2026),false);
 assert.equal(eligibleMaterialSeason("22TOTS",2026),false);
 assert.equal(eligibleMaterialSeason("26UCL",2026),true);
 assert.equal(eligibleMaterialSeason("ICON",2026),true);
 const card=(sp_id,sp_grade,season,min_price)=>({sp_id,sp_grade,season,min_price,playername:"재료"});
 const invalid=[card(101004001,13,"ICON",1),card(101004002,10,"ICON",2),card(101004003,1,"23UCL",3),card(101004004,8,"22TOTS",4)];
 const valid=[card(101004005,9,"ICON",250),card(101004006,8,"ICON",300),card(101004007,8,"ICON",350),card(101004008,8,"ICON",400),card(101004009,8,"ICON",450)];
 const raw=[{ovr:130,stretc:"20",monthly_average_price:100,daily_trade_info:[...invalid,...valid]},{ovr:131,stretc:"100",monthly_average_price:1,weekly_trade_info:invalid}];
 const rows=quoteRows(raw);
 assert.equal(rows.length,1);assert.equal(rows[0].price,250);
 assert.deepEqual(rows[0].candidates.map(c=>c.grade),[9,8,8,8,8]);assert.equal(cheapestFull(rows).cost,1250);
 const init={PlayerList:[{spid:100004000,n1strong:1,overallrating:130}]};
 const result=await fetchOfficialPlan(100004000,1,async endpoint=>endpoint==="PlayerGrowInit"?init:endpoint==="RecommendOVRList"?raw:{strBoostPer:"100"},async()=>{});
 assert.equal(result.schema,5);assert.equal(result.plan.cost,1750);
 assert.equal(new Set(result.plan.cards.map(c=>c.spid+":"+c.grade)).size,5);
 assert.equal(result.plan.liveSupplyVerified,false);
 assert.ok(result.plan.cards.every(c=>c.grade<=9&&c.season==="ICON"&&c.price>=c.marketPrice));
 assert.equal(quoteRows([{ovr:130,stretc:"100",monthly_average_price:1,daily_trade_info:invalid}]).length,0);
});

test("daily liquidity lower bound excludes weekly-only and duplicated cards",async()=>{
 const {quoteRows,cheapestAvailable}=await boost();
 const card=(i,p)=>({sp_id:101004000+i,sp_grade:8,season:"ICON",min_price:p});
 const r={ovr:130,stretc:"20",monthly_average_price:100};
 const a=card(1,100),b=card(2,110),c=card(3,120);
 assert.equal(quoteRows([{...r,daily_trade_info:[a,a,b],weekly_trade_info:[c]}]).length,0);
 assert.equal(quoteRows([{...r,weekly_trade_info:[a,b,c]}]).length,0);
 const rows=quoteRows([{...r,daily_trade_info:[a,b,c]}]);
 assert.equal(rows[0].dailyDistinct,3);
 // Further copies repeat the dearest observed trade instead of failing.
 assert.equal(cheapestAvailable(rows).cost,570);
 const mix=quoteRows([{...r,daily_trade_info:[a,b]},{...r,ovr:131,stretc:"40",daily_trade_info:[card(4,130),card(5,140)]}]);
 const plan=cheapestAvailable(mix);
 assert.equal(plan.cost,370);assert.equal(plan.cards.length,3);
 assert.equal(mix.length,2);
 assert.ok(plan.cards.every(c=>c.grade<=9));
});

test("expired negative cache is retried and fresh unavailable is distinguished from pending",async()=>{
 const {onRequestGet}=await boost(),now=Math.floor(Date.now()/1000);
 const fresh={schema:5,policy:3,targetOvr:130,grade:5,generated:now,plan:null,reason:"no_quotes"};
 const stale={...fresh,targetOvr:131,generated:now-3601};
 const db={batch:async()=>[],prepare(){return {bind(){return {all:async()=>({results:[{body:JSON.stringify(fresh)},{body:JSON.stringify(stale)}]})}}}}};
 const get=async q=>(await onRequestGet({request:new Request("https://example.test/api/boost?cached=1&"+q),env:{COMMUNITY_DB:db}})).json();
 assert.deepEqual((await get("coverage=1")).checked.map(x=>x.targetOvr),[130]);
 assert.deepEqual((await get("summary=1")).unavailable.map(x=>x.targetOvr),[130]);
});

test("repeat purchases avoid inflating cost when few distinct cards traded",async()=>{
 const {fetchOfficialPlan}=await boost();
 const card=(i,p)=>({sp_id:101004000+i,sp_grade:8,season:"ICON",min_price:p,playername:"재료"+i});
 const raw=[{ovr:130,stretc:"20",monthly_average_price:100,daily_trade_info:[card(1,90),card(2,95),card(3,99)]},{ovr:133,stretc:"50",monthly_average_price:5000,daily_trade_info:[card(4,5000)]}];
 const init={PlayerList:[{spid:100004000,n1strong:5,overallrating:130}]};
 const r=await fetchOfficialPlan(100004000,5,async e=>e==="PlayerGrowInit"?init:e==="RecommendOVRList"?raw:{strBoostPer:"100"},async()=>{});
 assert.equal(r.plan.cost,500);assert.equal(r.plan.cards.length,5);assert.ok(r.plan.cards.every(c=>c.ovr===130&&c.price===100));
 assert.deepEqual(r.plan.cards.map(c=>c.name).sort(),["재료1","재료2","재료3","재료3","재료3"]);
});

test("grade 4+ answers are shared across grades 4~12 of the same current OVR only",async()=>{
 const {sharedGrades}=await boost();
 const data={schema:5,targetOvr:128,grade:7,plan:{cost:10,grade:7,gauge:100,official:true,cards:[]}};
 const out=sharedGrades(data);
 assert.deepEqual(out.map(x=>x.grade),[4,5,6,8,9,10,11,12]);
 assert.ok(out.every(x=>x.targetOvr===128&&x.plan.grade===x.grade&&x.plan.cost===10&&x.sharedFrom===7));
 assert.deepEqual(sharedGrades({...data,grade:3}),[]);
});

test("verified legacy plans stay listed until replaced, but are not counted as covered",async()=>{
 const {onRequestGet}=await boost(),now=Math.floor(Date.now()/1000);
 const plan=c=>({official:true,gauge:100,cost:c,cards:[{ovr:130,price:c}]});
 const legacy={schema:4,policy:2,targetOvr:130,grade:5,generated:now-10,plan:plan(7)};
 const legacyReplaced={schema:4,policy:2,targetOvr:131,grade:5,generated:now-5,plan:plan(9)};
 const current={schema:5,policy:3,targetOvr:131,grade:5,generated:now-20,plan:plan(8)};
 const db={batch:async()=>[],prepare(){return {bind(){return {all:async()=>({results:[legacyReplaced,legacy,current].map(x=>({body:JSON.stringify(x)}))})}}}}};
 const get=async q=>(await onRequestGet({request:new Request("https://example.test/api/boost?cached=1&"+q),env:{COMMUNITY_DB:db}})).json();
 assert.deepEqual((await get("coverage=1")).checked.map(x=>x.targetOvr),[131]);
 const items=(await get("summary=1")).items.map(x=>[x.targetOvr,x.plan.cost]).sort();
 assert.deepEqual(items,[[130,7],[131,8]]);
});
const test=require("node:test"),assert=require("node:assert/strict");

test("official simulation no longer falls back to five-card price proxy",()=>{
 const fs=require("node:fs"),path=require("node:path");
 const s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8");
 assert.ok(s.includes('/api/boost?cacheOnly=1&spid='));
 assert.ok(s.includes('plan.gauge!==100'));
 assert.ok(!s.includes('MATERIALS?.estimate'));
});
const boostSource=require("node:fs").readFileSync(require("node:path").join(__dirname,"../functions/api/boost.js"),"utf8");
const boost=()=>import("data:text/javascript;base64,"+Buffer.from(boostSource).toString("base64"));
test("official OVR quotes optimize and verify actual gauge instead of extrapolating",async()=>{
 const {quoteRows,cheapestFull,fetchOfficialPlan}=await boost();
 const candidate={min_price:15000,sp_id:101004000,season:"ICON",playername:"데니스 베르캄프",sp_grade:1};
 const five=start=>Array.from({length:5},(_,i)=>({...candidate,sp_id:start+i}));
 const raw=[{ovr:121,stretc:"20.44",monthly_average_price:15805,daily_trade_info:five(101004000)},{ovr:124,stretc:"50.00",monthly_average_price:49510,daily_trade_info:five(101004010)},{ovr:127,stretc:"100.00",monthly_average_price:116245,daily_trade_info:five(101004020)},{ovr:130,stretc:"100.00",monthly_average_price:0}];
 const init={PlayerList:[{spid:100004000,n1strong:1,overallrating:121,playername:"데니스 베르캄프",sesaon:"ICON TM"}]};
 assert.equal(quoteRows(raw).length,3);
 const plan=cheapestFull(quoteRows(raw));assert.equal(plan.cost,79025);assert.equal(plan.cards.length,5);
 let calls=[];const result=await fetchOfficialPlan(100004000,1,async (endpoint,fields)=>{calls.push([endpoint,fields]);return endpoint==="PlayerGrowInit"?init:endpoint==="RecommendOVRList"?raw:{strBoostPer:"100"}},async()=>{});
 assert.equal(result.targetOvr,121);assert.equal(result.plan.cost,79025);assert.equal(result.plan.gauge,100);assert.equal(calls[2][1].strCalinfo,",121,121,121,121,121,");
 assert.equal(result.plan.cards[0].name,"데니스 베르캄프");assert.equal(result.plan.cards[0].marketPrice,15000);
 const fail=await fetchOfficialPlan(100004000,1,async endpoint=>endpoint==="PlayerGrowInit"?init:endpoint==="RecommendOVRList"?raw:{strBoostPer:"99.99"},async()=>{});
 assert.equal(fail.plan,null);
});

test("optimizer considers mixed OVRs, fewer than five cards and rejects partial gauge",async()=>{
 const {cheapestFull}=await boost();
 const mixed=cheapestFull([
  {ovr:130,points:2000,price:100},
  {ovr:131,points:3000,price:130},
  {ovr:132,points:4000,price:190}
 ]);
 assert.equal(mixed.cost,450);
 assert.deepEqual(mixed.cards.map(x=>x.ovr).sort(),[131,131,132]);
 assert.equal(mixed.cards.length,3);
 assert.equal(cheapestFull([{ovr:130,points:1999,price:1}]),null);
});

test("high OVR prices retain the full official value instead of collapsing to millions",async()=>{
 const {quoteRows,cheapestFull}=await boost();
 const rows=quoteRows([{ovr:148,stretc:"20",monthly_average_price:61622222222,daily_trade_info:Array.from({length:5},(_,i)=>({min_price:60000000000,sp_id:101004000+i,season:"ICON",sp_grade:8}))}]);
 const plan=cheapestFull(rows);
 assert.equal(rows[0].price,61622222222);
 assert.equal(plan.cost,308111111110);
 assert.equal(plan.cards.length,5);
});

test("efficiency ranking subtracts verified cost and recomputes return, profit and budget",()=>{
 const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
 const s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8");
 const a=s.indexOf("function effWithMaterial("),b=s.indexOf("let effCtx=",a);
 const ctx={};vm.createContext(ctx);vm.runInContext(s.slice(a,b),ctx);
 const r={id:100004000,g:4,buy:100,ret:170,netUp:240,rr:1.7,win:140};
 const cost={official:true,gauge:100,cost:50};const row=ctx.effWithMaterial(r,cost);
 assert.equal(row.inv,150);assert.equal(row.rr,170/150);assert.equal(row.ev,20);assert.equal(row.win,90);
 assert.equal(ctx.effWithMaterial(r,{...cost,gauge:99}),null);
 assert.equal(ctx.effWithMaterial(r,{...cost,official:false}),null);
 const other={...r,id:2,buy:90,inv:90,p:.5,rr:1.4,win:200},expensive={...r,id:3,buy:1000,inv:1000,p:.01,rr:5,win:1000};
 assert.equal(ctx.effCandidateOrder([{...r,inv:100,p:.1},other,expensive],"win")[0].id,2);
 assert.equal(ctx.effCandidateOrder([r,other,expensive],"top")[0].id,3);
 assert.ok(s.includes("loadCachedPlans(retry)"));
 assert.ok(!s.includes("if($('effMat').checked&&!MATERIALS?.ready)"));
});

test("efficiency ranks only from precomputed shared official costs",()=>{
 const fs=require("node:fs"),path=require("node:path"),s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8"),h=fs.readFileSync(path.join(__dirname,"../site/templates/index.html"),"utf8");
 assert.match(h,/id="effMat" checked/);assert.match(h,/href="\/sim\/" data-em="win"/);assert.match(h,/href="\/sim\/return\/" data-em="top"/);assert.ok(!h.includes('data-em="budget"'));
 assert.ok(s.includes('/api/boost?cached=1'));assert.ok(s.includes('/api/boost?cacheOnly=1&spid='));assert.ok(s.includes('function effRankPlan(r)'));assert.ok(s.includes('rowPlanKey(r)'));assert.ok(s.includes('loadCachedPlans(retry)'));assert.ok(s.includes('effStart(ctx)'));assert.ok(!s.includes('officialNext'));assert.ok(!s.includes('verifiedEngine?.hasRule'));
});
test("cached boost endpoint returns only full-gauge shared plans and never calls upstream",async()=>{
 const {onRequestGet}=await boost();let min=0;const good={targetOvr:121,grade:1,generated:Math.floor(Date.now()/1000),plan:{official:true,gauge:100,cost:5}},bad={...good,targetOvr:122,plan:{official:true,gauge:99}};
 const db={batch:async()=>[],prepare(sql){return {bind(v){min=v;return {all:async()=>({results:[{body:JSON.stringify({...good,schema:2})},{body:JSON.stringify({...good,schema:3})},{body:JSON.stringify({...good,schema:4})},{body:JSON.stringify({...bad,schema:4})},{body:"bad json"}]})}}}}};
 const r=await onRequestGet({request:new Request("https://example.test/api/boost?cached=1"),env:{COMMUNITY_DB:db}});
 assert.equal(r.status,200);assert.deepEqual((await r.json()).items,[good]);assert.ok(min>0);
 const compact=await onRequestGet({request:new Request("https://example.test/api/boost?cached=1&summary=1"),env:{COMMUNITY_DB:db}}),body=await compact.json();
 assert.deepEqual(body,{items:[{targetOvr:121,grade:1,plan:{official:true,gauge:100,cost:5,grade:1,targetOvr:121},generated:good.generated}]});
});

test("cache-only player lookup returns immediately without calling the official helper",async()=>{
 const {onRequestGet}=await boost();
 const db={batch:async()=>[],prepare(){return {bind(){return {first:async()=>null}}}}};
 const r=await onRequestGet({request:new Request("https://example.test/api/boost?cacheOnly=1&spid=100004000&grade=5&ovr=129"),env:{COMMUNITY_DB:db}});
 assert.equal(r.status,404);assert.equal((await r.json()).code,"cache_miss");
});

test("ranking cards preserve full names, odds and all monetary metrics",()=>{
 const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
 const s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8"),h=fs.readFileSync(path.join(__dirname,"../site/templates/index.html"),"utf8"),css=fs.readFileSync(path.join(__dirname,"../site/assets/css/main.css"),"utf8");
 assert.match(h,/>인생강화 TOP<\/a>/);assert.ok(!h.includes('인생강화 TOP 30'));assert.match(h,/class="sim-note sim-intro">실제 시세로 강화 손익·팩 기댓값을 계산해요/);
 const ctx={bigImg:()=>"",bigBadge:()=>"",H:s=>s,gchip:g=>String(g),currentOvr:(o,g)=>o+g};vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf("function effLifeScore("),s.indexOf("let effCtx=")),ctx);vm.runInContext(s.slice(s.indexOf("function effRow("),s.indexOf("function effRender()")),ctx);
 const r={id:100004000,name:"크리스티아누 호날두",ovr:130,g:12,p:.01,inv:613905129000,mat:7951290325,up:1950000000000,ev:-242208729000,win:556048700000,rr:.61};
 const win=ctx.effRow(r,0,"win"),rr=ctx.effRow(r,0);
 for(const out of [win,rr])for(const label of ["크리스티아누 호날두","현재 OVR 142","성공 확률 1%","총 투자금","재료비","7,951,290,325 BP","성공 시 시세","회수율","성공 시 순이익"])assert.ok(out.includes(label),label);
 for(const out of [win,rr])assert.ok(out.includes('title="7,951,290,325 BP">79억 5,129만</b>'));
 assert.ok(!win.includes("기대 손익")&&!rr.includes("기대 손익"));assert.equal((win.match(/class="er-metric"/g)||[]).length,6);assert.equal((rr.match(/class="er-metric"/g)||[]).length,5);
 assert.ok(win.includes("종합지수"));assert.ok(win.includes("/100"));assert.ok(win.includes("+5,560억 4,870만"));assert.ok(win.includes("1조 9,500억"));
 assert.ok(ctx.effRow({...r,mat:1234500000000},0,"win").includes('title="1,234,500,000,000 BP">1조 2,345억</b>'));
 assert.ok(css.includes('grid-template-areas:"r i w" "m m m" "d d d"'));assert.ok(css.includes("text-overflow:clip"));
});

test("shared budget uses total investment and supports both rankings",()=>{
 const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8"),h=fs.readFileSync(path.join(__dirname,"../site/templates/index.html"),"utf8");
 const ctx={};vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf("function effWithMaterial("),s.indexOf("let effCtx=")),ctx);
 assert.equal(ctx.parseEffBudget(""),Infinity);assert.equal(ctx.parseEffBudget("1,000"),1000);assert.equal(ctx.parseEffBudget("1,000,000"),1000000);assert.equal(ctx.parseEffBudget("3,000,000"),3000000);assert.equal(ctx.formatEffBP(3000000),"300만");assert.equal(ctx.formatEffBP(1000000000001),"1조 1");assert.equal(ctx.parseEffBudget("0.5"),null);assert.equal(ctx.parseEffBudget("-1"),null);assert.equal(ctx.parseEffBudget("0"),null);assert.equal(ctx.parseEffBudget("abc"),null);
 const r={id:1,g:1,buy:80,inv:80,ret:170,netUp:240,rr:2.125,win:160};
 const a=ctx.effWithMaterial(r,{official:true,gauge:100,cost:30}),b=ctx.effWithMaterial({...r,id:2},{official:true,gauge:100,cost:20});
 for(const mode of ["win","top"])assert.deepEqual(Array.from(ctx.effCandidateOrder(ctx.effWithinBudget([a,b],100),mode),x=>x.id),[2]);
 assert.ok(s.includes("r.buy<=effBudget"));assert.ok(s.includes("v.inv<=ctx.budget"));assert.ok(s.includes("feeRate(),effBudget"));assert.match(h,/id="effBudgetForm"/);assert.match(h,/id="effMoney"/);assert.ok(!h.includes('id="effQuick"'));assert.match(h,/<form[^>]*id="effBudgetForm"[\s\S]*?id="effSteps"[\s\S]*?<\/form>/);
});

test("life index favors proportionate gains and probability over expensive low-odds cards",()=>{
 const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path"),s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8"),ctx={};
 vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf("function effLifeScore("),s.indexOf("let effCtx=")),ctx);
 const a={id:1,g:12,inv:6000e8,win:5000e8,p:.01,rr:.8},b={id:2,g:7,inv:100e8,win:600e8,p:.07,rr:.7},c={id:3,g:4,inv:10e8,win:35e8,p:.5,rr:1.3};
 assert.deepEqual(Array.from(ctx.effCandidateOrder([a,b,c],"win"),x=>x.id),[2,3,1]);
 assert.equal(ctx.effCandidateOrder([a,b,c],"top")[0].id,3);
 assert.ok(ctx.effLifeScore(a)<ctx.effLifeScore(b));assert.ok(ctx.effLifeScore({...b,inv:200e8})<ctx.effLifeScore(b));
 assert.equal(ctx.effLifeScore({inv:1,win:1e15,p:1}),100);assert.equal(ctx.effLifeScore({...a,win:-1}),0);
 assert.equal(ctx.effCandidateOrder([{...a,win:-1}],"win").length,0);
 assert.equal(ctx.effCandidateOrder([b],"win")[0].lifeScore,ctx.effCandidateOrder([a,b,c],"win")[0].lifeScore);
});

test("life ranking sort respects budget before selecting the top thirty",()=>{
 const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path"),s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8"),h=fs.readFileSync(path.join(__dirname,"../site/templates/index.html"),"utf8"),ctx={};
 vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf("function effWithMaterial("),s.indexOf("let effCtx=")),ctx);
 const a={id:1,g:12,inv:6000e8,win:5000e8,p:.01,rr:.8},b={id:2,g:7,inv:100e8,win:600e8,p:.07,rr:.7},c={id:3,g:4,inv:10e8,win:35e8,p:.5,rr:1.3},d={id:4,g:8,inv:90e8,win:700e8,p:.001,rr:.6};
 const rows=[a,b,c,d];
 assert.equal(ctx.effCandidateOrder(rows,"win")[0].id,4);
 assert.equal(ctx.effCandidateOrder(rows,"win","profit")[0].id,1);
 const eligible=ctx.effWithinBudget(rows,100e8);
 assert.deepEqual(Array.from(ctx.effCandidateOrder(eligible,"win","profit"),r=>r.id),[4,2,3]);
 assert.ok(ctx.effCandidateOrder(eligible,"win","score").every(r=>r.inv<=100e8));
 assert.equal(ctx.effCandidateOrder(rows,"top","profit")[0].id,3);
 assert.ok(s.includes("effCandidateOrder(effRows(),effMode,effSort)"));assert.ok(s.includes("effCandidateOrder(rows,effMode,effSort).slice(0,30)"));assert.ok(s.includes("재료 시세 준비 중 · 순위 제외"));assert.ok(!s.includes("EFF_BATCH"));assert.match(h,/id="effLoading"/);
 assert.ok(h.includes('data-order="score" aria-pressed="true"'));assert.ok(h.includes('data-order="profit" aria-pressed="false"'));
});

test("official quote absence is a candidate-local result, malformed responses stay errors",async()=>{
 const {fetchOfficialPlan}=await boost();
 const init={PlayerList:[{spid:100004000,n1strong:1,overallrating:121}]};
 const call=quotes=>async endpoint=>endpoint==="PlayerGrowInit"?init:quotes;
 const empty=await fetchOfficialPlan(100004000,1,call([]),async()=>{});
 assert.equal(empty.reason,"no_quotes");assert.equal(empty.plan,null);
 const zero=await fetchOfficialPlan(100004000,1,call([{ovr:121,stretc:"20",monthly_average_price:0}]),async()=>{});
 assert.equal(zero.reason,"no_quotes");
 await assert.rejects(fetchOfficialPlan(100004000,1,call({error:"blocked"}),async()=>{}),e=>e.code==="quotes_format");
 await assert.rejects(fetchOfficialPlan(100004000,1,call([{error:"blocked"}]),async()=>{}),e=>e.code==="quotes_format");
});
test("ranking skips missing quotes and keeps precompute status below results",()=>{
 const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),s=fs.readFileSync(path.join(__dirname,"../site/assets/js/sim.js"),"utf8"),h=fs.readFileSync(path.join(__dirname,"../site/templates/index.html"),"utf8");
 const ctx={};vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf("const effMissingQuote="),s.indexOf("function effActive(")),ctx);
 assert.equal(vm.runInContext('effMissingQuote("no_quotes")',ctx),true);assert.equal(vm.runInContext('effMissingQuote("quotes_http_403")',ctx),false);
 assert.ok(s.includes("!knownUnavailable(k)"));assert.ok(h.indexOf('id="effOut"')<h.indexOf('id="effActions"'));assert.ok(h.includes('class="eff-lookup-details"'));
});


test("non-official and partial-gauge plans cannot enter efficiency ranking",()=>{const fs=require("node:fs"),vm=require("node:vm"),s=fs.readFileSync(require("node:path").join(__dirname,"../site/assets/js/sim.js"),"utf8"),ctx={};vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf("function effWithMaterial("),s.indexOf("function parseEffBudget(")),ctx);const row={ovr:137,g:1,buy:1e12,ret:2e12,netUp:2e12};assert.equal(ctx.effWithMaterial(row,{local:true,gauge:100,cost:1999999}),null);assert.equal(ctx.effWithMaterial(row,{official:true,gauge:99.99,cost:1e10}),null);assert.ok(ctx.effWithMaterial(row,{official:true,gauge:100,cost:1e10}));});

test("material quotes exclude +10 through +13 and old annual classes before optimization",async()=>{
 const {quoteRows,cheapestFull,eligibleMaterialSeason,fetchOfficialPlan}=await boost();
 assert.equal(eligibleMaterialSeason("23UCL",2026),false);
 assert.equal(eligibleMaterialSeason("22TOTS",2026),false);
 assert.equal(eligibleMaterialSeason("26UCL",2026),true);
 assert.equal(eligibleMaterialSeason("ICON",2026),true);
 const card=(sp_id,sp_grade,season,min_price)=>({sp_id,sp_grade,season,min_price,playername:"재료"});
 const invalid=[card(101004001,13,"ICON",1),card(101004002,10,"ICON",2),card(101004003,1,"23UCL",3),card(101004004,8,"22TOTS",4)];
 const valid=[card(101004005,9,"ICON",250),card(101004006,8,"ICON",300),card(101004007,8,"ICON",350),card(101004008,8,"ICON",400),card(101004009,8,"ICON",450)];
 const raw=[{ovr:130,stretc:"20",monthly_average_price:100,daily_trade_info:[...invalid,...valid]},{ovr:131,stretc:"100",monthly_average_price:1,weekly_trade_info:invalid}];
 const rows=quoteRows(raw);
 assert.equal(rows.length,1);assert.equal(rows[0].price,250);
 assert.deepEqual(rows[0].candidates.map(c=>c.grade),[9,8,8,8,8]);assert.equal(cheapestFull(rows).cost,1250);
 const init={PlayerList:[{spid:100004000,n1strong:1,overallrating:130}]};
 const result=await fetchOfficialPlan(100004000,1,async endpoint=>endpoint==="PlayerGrowInit"?init:endpoint==="RecommendOVRList"?raw:{strBoostPer:"100"},async()=>{});
 assert.equal(result.schema,4);assert.equal(result.plan.cost,1750);
 assert.equal(new Set(result.plan.cards.map(c=>c.spid+":"+c.grade)).size,5);
 assert.equal(result.plan.liveSupplyVerified,false);
 assert.ok(result.plan.cards.every(c=>c.grade<=9&&c.season==="ICON"&&c.price>=c.marketPrice));
 assert.equal(quoteRows([{ovr:130,stretc:"100",monthly_average_price:1,daily_trade_info:invalid}]).length,0);
});

test("daily liquidity lower bound excludes weekly-only and duplicated cards",async()=>{
 const {quoteRows,cheapestAvailable}=await boost();
 const card=(i,p)=>({sp_id:101004000+i,sp_grade:8,season:"ICON",min_price:p});
 const r={ovr:130,stretc:"20",monthly_average_price:100};
 const a=card(1,100),b=card(2,110),c=card(3,120);
 assert.equal(quoteRows([{...r,daily_trade_info:[a,a,b],weekly_trade_info:[c]}]).length,0);
 assert.equal(quoteRows([{...r,weekly_trade_info:[a,b,c]}]).length,0);
 const rows=quoteRows([{...r,daily_trade_info:[a,b,c]}]);
 assert.equal(rows[0].dailyDistinct,3);
 assert.equal(cheapestAvailable(rows),null);
 const mix=quoteRows([{...r,daily_trade_info:[a,b]},{...r,ovr:131,stretc:"40",daily_trade_info:[card(4,130),card(5,140)]}]);
 const plan=cheapestAvailable(mix);
 assert.equal(plan.cost,370);assert.equal(plan.cards.length,3);
 assert.equal(mix.length,2);
 assert.ok(plan.cards.every(c=>c.grade<=9));
});

test("expired negative cache is retried and fresh unavailable is distinguished from pending",async()=>{
 const {onRequestGet}=await boost(),now=Math.floor(Date.now()/1000);
 const fresh={schema:4,policy:2,targetOvr:130,grade:5,generated:now,plan:null,reason:"no_quotes"};
 const stale={...fresh,targetOvr:131,generated:now-3601};
 const db={batch:async()=>[],prepare(){return {bind(){return {all:async()=>({results:[{body:JSON.stringify(fresh)},{body:JSON.stringify(stale)}]})}}}}};
 const get=async q=>(await onRequestGet({request:new Request("https://example.test/api/boost?cached=1&"+q),env:{COMMUNITY_DB:db}})).json();
 assert.deepEqual((await get("coverage=1")).checked.map(x=>x.targetOvr),[130]);
 assert.deepEqual((await get("summary=1")).unavailable.map(x=>x.targetOvr),[130]);
});
