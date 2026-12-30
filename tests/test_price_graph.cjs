// Run: node --test tests/test_price_graph.cjs
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8'),src=read('site/assets/js/price-graph.js'),app=read('site/assets/js/app.js');
const plain=x=>JSON.parse(JSON.stringify(x)),wait=()=>new Promise(r=>setTimeout(r,5));
const DAYS=['2026-12-14','2026-12-15','2026-12-16','2026-12-18','2026-12-19','2026-12-20'];   // 12-17은 수집이 빠진 날
function setup(files={},css=true){
 const calls=[],el=()=>({set onload(f){if(css)setTimeout(f)},set onerror(f){if(!css)setTimeout(f)},append(){}});
 const document={currentScript:{src:'https://x.test/assets/js/price-graph.js?v=1'},head:{append(l){calls.push(l.href)}},createElement:el};
 const fetch=async url=>{calls.push(url);const d=files[/price-graph\/(\d+)\.json/.exec(url)?.[1]];return {ok:d!==undefined,status:d===undefined?404:200,json:async()=>{if(d==='broken')throw Error('json');return d}}};
 const window={};vm.runInContext(src,vm.createContext({window,document,fetch,setTimeout,console}));
 return {g:window.FGPriceGraph,calls};
}
const card=(...rows)=>Array.from({length:13},(_,i)=>rows[i]??0);
test('codes become prices, repeats carry over and a missed scan is a gap, never zero',()=>{
 const {g}=setup();
 assert.deepEqual([5123,3100,999,40].map(g.price),[12300000,100000,999,40]);
 const list=g.points(DAYS,[5123,0,-1,5130]);          // 끝의 0은 파일에 적지 않아요
 assert.deepEqual(plain(list.map(p=>[p.day,p.price])),[['2026-12-14',12300000],['2026-12-15',12300000],['2026-12-18',13000000],['2026-12-19',13000000],['2026-12-20',13000000]]);
 assert.deepEqual(plain(g.runs(list).map(r=>r.length)),[2,3]);
 assert.deepEqual(plain(g.runs(g.points(DAYS,[5123])).map(r=>r.length)),[3,3],'전체 수집이 빠진 날에도 선을 끊어요');
 assert.deepEqual(plain(g.points(DAYS,[-1,0,0,5123]).map(p=>p.day)),DAYS.slice(3),'새 카드는 나온 날부터예요');
});
test('range shows the latest day of the low and high and where the last price sits',()=>{
 const {g}=setup(),s=g.summary(g.points(DAYS,[3100,3300,3200,3100,3300,3150]));
 assert.deepEqual([s.low.day,s.high.day,s.now.day,s.at],['2026-12-18','2026-12-19','2026-12-20',.25]);
});
test('"지금" is used only when the last point and the shown price are from the same day',()=>{
 const {g}=setup(),s=g.summary(g.points(DAYS,[3100,3300]));
 assert.match(g.range(s,'2026-12-20T11:27:00+09:00',String),/<em>지금<\/em>/);
 for(const at of ['2026-12-21T09:00:00+09:00',undefined,null,''])assert.match(g.range(s,at,String),/<em>12\/20<\/em>/);
 assert.match(app,/priceGraph\(\$\('pmGraph'\),c\.id,g,L&&L\.at\)/);
});
test('cards without any graph, unknown cards and broken files give nothing to draw',()=>{
 const {g}=setup(),data={d:DAYS,c:{1:card([3100,3110]),2:card(1,0,1)}};
 assert.equal(g.view(data,2,1),null);assert.equal(g.view(data,3,1),null);
 for(const bad of [null,{},{d:DAYS},{c:{1:card([1])}},{d:DAYS,c:{1:'x'}}])assert.equal(g.view(bad,1,1),null);
 const v=g.view({d:DAYS,c:{1:card(1,[3100,3110],0)}},1,1);
 assert.deepEqual([v.list,v.still,plain(v.has).indexOf(true)],[null,true,1]);
 assert.equal(g.view({d:DAYS,c:{1:card(1,[3100,3110],0)}},1,3).still,false);
});
test('small moves are not blown up and labels stay short',()=>{
 const {g}=setup(),s=g.scale(1000000,1010000);
 assert.ok(s.hi-s.lo>=1010000*.059);assert.ok(s.ticks.length>=2&&s.ticks.length<=4);
 for(const [a,b] of [[1040,1060],[3e5,9e8],[2.5e12,3.1e12],[40,900],[0,1]]){const t=g.scale(a,b);assert.ok(t.lo<=a&&t.hi>=b&&t.ticks.length>=1&&t.ticks.length<=5,String([a,b,t.ticks]))}
 assert.deepEqual([1250000000000,125000000,12500000,1040].map(g.short),['1.25조','1.25억','1,250만','1,040']);
});
test('the drawn line never leaves the plot and has no broken numbers',()=>{
 const {g}=setup();
 for(const codes of [[3100,3300,-1,3200],[-1,3100,-1,3500,-1,3300],[12100,12999]])for(const W of [240,320,520]){
  const c=g.chart(g.points(DAYS,codes),W,170);assert.doesNotMatch(c.html,/NaN|Infinity|undefined/);
  const d=/class="pgr-line" d="([^"]+)"/.exec(c.html)[1];
  for(const [,x,y] of d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)){assert.ok(+x>=c.L-.1&&+x<=c.R+.1);assert.ok(+y>=c.T-.1&&+y<=c.B+.1)}
 }
});
test('only the file holding the card is fetched, and a missing or broken one leaves the table alone',async()=>{
 const {g,calls}=setup({5:'broken'}),box=()=>({hidden:true,isConnected:true,innerHTML:'',textContent:''}),format=String;
 const a=box(),b=box();g.mount(a,{id:100000004,grade:1,format});g.mount(b,{id:100000005,grade:1,format});await wait();await wait();
 assert.deepEqual(calls,['https://x.test/assets/css/price-graph.css?v=1','/data/price-graph/4.json','/data/price-graph/5.json']);
 for(const x of [a,b])assert.deepEqual([x.hidden,x.innerHTML],[true,'']);
});
test('without its style file the graph stays hidden instead of showing unstyled',async()=>{
 const {g}=setup({1:{d:DAYS,c:{100000001:card([3100,3110])}}},false),el={hidden:true,isConnected:true,innerHTML:''};
 g.mount(el,{id:100000001,grade:2,format:String});await wait();await wait();assert.deepEqual([el.hidden,el.innerHTML],[true,'']);
 const ok=setup({1:{d:DAYS,c:{100000001:card([3100,3110])}}}),shown={hidden:true,isConnected:true,innerHTML:''};
 ok.g.mount(shown,{id:100000001,grade:2,format:String});await wait();await wait();assert.equal(shown.hidden,false);assert.match(shown.innerHTML,/pgr-none/);
});
test('card window keeps the price table and only adds an empty, switchable slot above it',()=>{
 assert.match(app,/<div class="pm2-graph" id="pmGraph" hidden><\/div>\s*<div class="pm2-ptable">/);
 assert.match(app,/if\(!LIVE\|\|!document\.documentElement\.hasAttribute\('data-price-graph'\)\)return;/);
 assert.match(app,/\['p1','p7','p30'\]/);
 assert.doesNotMatch(src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm,''),/싸|비싸|사라|추천|예측|전망|오를|내릴/);
});
