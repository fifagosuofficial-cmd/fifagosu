// Run: node --test tests/test_mycards.cjs
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8'),src=read('site/assets/js/mycards.js'),app=read('site/assets/js/app.js');
const KEY='fifagosu.my-cards.v1',plain=x=>JSON.parse(JSON.stringify(x)),wait=()=>new Promise(r=>setTimeout(r,5));
function setup({saved,member=false,favorites=[],packs={},failPost=false,blocked=false}={}){
 const store=new Map(saved===undefined?[]:[[KEY,typeof saved==='string'?saved:JSON.stringify(saved)]]),calls=[],listeners={};
 const localStorage={getItem(k){if(blocked)throw Error('x');return store.get(k)??null},setItem(k,v){if(blocked)throw Error('x');store.set(k,v)}};
 const json=(d,ok=true)=>({ok,status:ok?200:404,json:async()=>d});
 const el=()=>({dataset:{},append(){},setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]},querySelectorAll:()=>[],remove(){}});
 const document={currentScript:null,readyState:'complete',body:el(),head:el(),querySelector:()=>el(),querySelectorAll:()=>[],getElementById:()=>null,createElement:el,addEventListener(n,f){(listeners[n]??=[]).push(f)},dispatchEvent(e){(listeners[e.type]||[]).forEach(f=>f(e))}};
 const window={FGMember:member,addEventListener(){}};
 const fetch=async(url,o)=>{calls.push([url,o?.body?JSON.parse(o.body):null]);if(url.startsWith('/api/community/favorites'))return json({member,favorites});if(url.startsWith('/api/community/favorite'))return json({ok:!failPost,message:'한도'},!failPost);const n=/market-(\d+)\.json/.exec(url)?.[1];return packs[n]?json(packs[n]):json({},false)};
 const ctx=vm.createContext({window,document,localStorage,fetch,setTimeout,clearTimeout,CustomEvent:class{constructor(type){this.type=type}},console});
 vm.runInContext(src,ctx);
 return {my:window.FGMyCards,calls,data:()=>JSON.parse(store.get(KEY)||'null'),click(b){const e={target:{closest:s=>s==='[data-mc]'?b:null},preventDefault(){},stopPropagation(){}};listeners.click.forEach(f=>f(e))},star:(id,g,n,on)=>({...el(),dataset:{mc:id+':'+g,mcName:n},disabled:false,'aria-pressed':String(on)})};
}
test('guest star saves card and grade on this device only, newest first, without duplicates',async()=>{
 const t=setup();t.click(t.star(100000001,5,'가',false));t.click(t.star(100000002,8,'나',false));t.click(t.star(100000001,5,'가',false));await wait();
 assert.deepEqual(t.data().items,[{id:100000002,g:8,n:'나'},{id:100000001,g:5,n:'가'}]);
 assert.equal(t.my.has({id:100000001,g:5}),true);assert.equal(t.my.has({id:100000001,g:6}),false);
 t.click(t.star(100000001,5,'가',true));await wait();
 assert.equal(t.data().items.length,1);assert.deepEqual(t.calls,[]);
});
test('list is capped at 50 and reports how many were left out',()=>{
 const t=setup(),r=t.my.add(Array.from({length:53},(_,i)=>({id:100000001+i,g:1,n:'x'})));
 assert.deepEqual(plain(r),{ok:true,added:50,left:3});assert.equal(t.my.items().length,50);
 assert.deepEqual(plain(t.my.add([{id:200000001,g:1,n:'y'}])),{ok:true,added:0,left:1});
});
test('broken or blocked storage never throws',()=>{
 for(const saved of ['{',"[]",'{"items":5,"seen":[1],"col":9,"sort":"x"}','{"items":[null,{"id":"a"},{"id":1,"g":14},{"id":7,"g":3}]}'])assert.ok(setup({saved}).my.items().length<=1);
 const t=setup({blocked:true});assert.equal(t.my.add([{id:1,g:1}]).ok,false);assert.deepEqual(plain(t.my.items()),[]);
});
test('member star keeps the existing server save, and server-only favorites count as starred',async()=>{
 const t=setup({member:true,favorites:[{card_id:100000009,grade:3,name:'다'}]});t.my.paint({querySelectorAll:()=>[]});await wait();
 assert.equal(t.my.has({id:100000009,g:3}),true);
 t.click(t.star(100000001,5,'가',false));await wait();
 assert.deepEqual(t.calls.at(-1),['/api/community/favorite',{card_id:100000001,grade:5,name:'가',remove:false}]);
 t.click(t.star(100000009,3,'다',true));await wait();
 assert.deepEqual(t.calls.at(-1),['/api/community/favorite',{card_id:100000009,grade:3,name:'다',remove:true}]);
 assert.equal(t.my.has({id:100000009,g:3}),false);
});
test('failed server save rolls the account state back but keeps the device copy',async()=>{
 const t=setup({member:true,failPost:true,favorites:[{card_id:100000009,grade:3,name:'다'}]});t.my.paint({querySelectorAll:()=>[]});await wait();
 t.click(t.star(100000009,3,'다',true));await wait();assert.equal(t.my.has({id:100000009,g:3}),true);
 t.click(t.star(100000001,5,'가',false));await wait();assert.equal(t.data().items.length,1);
});
const pack=(date,price)=>({date,grades:[1,2,3,4,5,6,7,8,9,10,11,12,13],cards:{100000201:Array.from({length:13},(_,i)=>i===4?[price,1.5,-2,null,1,8,null]:null)}});
test('quotes read only the shard holding the card and never invent missing grades',async()=>{
 const t=setup({packs:{1:pack('2026-12-29',120)}});const q=await t.my.quote(100000201);await t.my.quote(100000201);
 assert.deepEqual(t.calls.map(x=>x[0]),['/data/diag/market-1.json']);assert.deepEqual(plain(q),{date:'2026-12-29',rows:{5:[120,1.5,-2,null,1,8,null]}});
 assert.deepEqual(plain((await t.my.quote(100000401)).rows),{});assert.equal(await t.my.quote(100000002),null);
});
test('change since last visit compares with the previous data day, not an earlier look on the same day',()=>{
 const {my}=setup(),q=(date,p)=>({date,rows:p?{5:[p]}:{}});
 let v=my.visit(undefined,q('2026-12-26',100));assert.equal(my.since(v,5),null);
 v=my.visit(v,q('2026-12-29',120));v=my.visit(v,q('2026-12-29',120));
 assert.deepEqual(plain(my.since(v,5)),{pct:20,date:'2026-12-26'});assert.equal(my.since(v,8),null);
 assert.equal(my.visit(v,q('2026-12-28',50)),v);assert.equal(my.visit(v,q('2026-12-30',0)),v);
});
test('sorting puts cards without data last in both directions',()=>{
 const {my}=setup(),rows=[1,null,-3,5].map(x=>({v:[x]})),out=s=>plain(my.sorted(rows,0,s)).map(r=>r.v[0]);
 assert.deepEqual(out('add'),[1,null,-3,5]);assert.deepEqual(out('up'),[5,1,-3,null]);assert.deepEqual(out('down'),[-3,1,5,null]);
});
test('one star button, loaded on demand, and shared diagnosis links start after the script is ready',()=>{
 assert.equal(app.match(/id="fgFavoriteMember"/g).length,1);assert.ok(app.includes('data-mc="${c.id}:${g}"'));
 assert.ok(!/mycards\.js/.test(read('site/templates/index.html')+read('site/templates/base.html')));
 assert.ok(app.includes('queueMicrotask(()=>runDiag(nick))'));
 assert.ok(!/예측|추천|저점|고점|사세요|파세요/.test(src));
});
test('new anonymous counters are listed in the browser, the server and the admin screen',()=>{
 for(const k of ['mycard_view','mycard_team'])for(const p of ['site/assets/js/traffic.js','functions/api/community/[[path]].js','site/assets/js/community.js'])assert.ok(read(p).includes('"'+k+'"'),k+' '+p);
});
test('board lives inside the existing market page and stays one line until a card is added',()=>{
 const t=read('site/templates/index.html'),main=t.slice(t.indexOf('<main id="v-market"'),t.indexOf('<main id="v-diag"'));
 assert.equal(t.match(/id="myCards"/g).length,1);assert.match(main,/<section id="myCards"[^>]*><p class="mc-hint">[^<]*<b>/);
 assert.match(t,/{% if view=='market'[^%]*%}<link rel="stylesheet" href="{{ root }}assets\/css\/mycards\.css/);
});
