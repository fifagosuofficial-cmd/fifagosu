// Run: node --test tests/test_finder.cjs
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8'),src=read('site/assets/js/finder.js'),app=read('site/assets/js/app.js');
const BONUS=JSON.parse(/const GRADE_BONUS=(\[[\d,]+\])/.exec(app)[1]),plain=x=>JSON.parse(JSON.stringify(x));
const window={},document={currentScript:null,getElementById:()=>null};
vm.runInContext(src,vm.createContext({window,document,URLSearchParams,console}));
const F=window.FGFinder;
/* 카드 5장: 번호, 급여, [포지션, OVR]…, 시세(음수=거래 드묾) */
const CARDS=[[100000001,20,[['CB',115],['CDM',113]],g=>g*1000],[100000002,25,[['CB',115]],g=>-(g*10)],[100000003,26,[['CB',121]],g=>g*500],[100000004,24,[['ST',121],['CB',117]],g=>g*2000],[100000005,18,[['CB',126]],()=>0]];
function data(cards=CARDS){
 const sets=[...new Set(cards.map(c=>c[2].map(p=>p[0]).join()))].map(s=>s.split(','));let last=0;
 const base=F.decode({schema:1,key:'k',sets,ids:cards.map(c=>{const d=c[0]-last;last=c[0];return d}),pay:cards.map(c=>c[1]),set:cards.map(c=>sets.findIndex(s=>s.join()===c[2].map(p=>p[0]).join())),ovr:cards.map(c=>c[2][0][1]),diff:[cards.map(c=>c[2][1]?c[2][1][1]-c[2][0][1]:0)]});
 return [base,Object.fromEntries(Array.from({length:13},(_,i)=>[i+1,Float64Array.from(cards,c=>c[3](i+1))]))];
}
const none={q:'',season:0,trade:false,sort:'pasc',pos:'',grade:0,ovr:0,pay:0,budget:0};
function run(cond,sort='pasc',pass,cards){const [base,prices]=data(cards),c={...none,...cond},r=F.search(base,prices,{...c,sort},BONUS,pass);
 return Array.from(F.order(r,sort),j=>[base.ids[r.card[j]]%10,r.grade[j],r.ovr[j],r.price[j]])}

test('grade bonus is the one the card window, simulator and squad engine use',()=>{
 const engine=JSON.parse(/const BONUS=(\[[\d,]+\])/.exec(read('site/assets/js/squad-engine.js'))[1]);
 assert.deepEqual(BONUS,engine);assert.match(src,/search\(base,prices,c,GRADE_BONUS,/);assert.doesNotMatch(src,/\[0,0,1,2,4,6/);
});
test('position, grade, target OVR, pay and budget work together, cheapest first',()=>{
 assert.deepEqual(run({pos:'CB',grade:8,ovr:130,pay:25,budget:1e8}),[[1,8,130,8000],[4,8,132,16000],[2,8,130,-80]]);
 assert.deepEqual(run({pos:'CB',grade:8,ovr:131,pay:25}),[[4,8,132,16000],[5,8,141,0]]);
 assert.deepEqual(run({pos:'ST'}),[[4,1,121,2000]]);assert.deepEqual(run({pos:'GK'}),[]);
});
test('OVR follows the chosen position, not only the main one',()=>{
 assert.deepEqual(run({pos:'CDM',grade:1}),[[1,1,113,1000]]);assert.deepEqual(run({pos:'CDM',grade:1,ovr:114}),[]);
});
test('rarely traded and unpriced cards never lead the cheap list',()=>{
 assert.deepEqual(run({grade:5}).map(x=>x[0]),[3,1,4,2,5]);
 assert.deepEqual(run({grade:5,trade:true}).map(x=>x[0]),[3,1,4,2]);
 assert.deepEqual(run({grade:5},'ovr').map(x=>x[0]),[5,3,4,1,2]);
 assert.deepEqual(run({grade:5},'pdesc').map(x=>x[0]),[4,1,3,2,5]);
});
test('picking only the first rows gives the same order as a full sort',()=>{
 const cards=Array.from({length:3000},(_,i)=>[100000001+i,20,[['CB',100+i*7%30]],g=>(i*7919%997-300)*10]),[base,prices]=data(cards);
 const r=F.search(base,prices,{...none,grade:3},BONUS),first=i=>+(i%5===0);
 for(const s of ['pasc','pdesc','ovr','rel']){const all=plain(F.order(r,s,first));assert.equal(new Set(all).size,3000);for(const n of [1,60,240,2999,9000])assert.deepEqual(plain(F.order(r,s,first,n)),all.slice(0,n))}
});
test('without a grade each card shows its cheapest grade that reaches the target',()=>{
 assert.deepEqual(run({pos:'CB',ovr:130}),[[3,7,132,3500],[1,8,130,8000],[4,8,132,16000],[2,8,130,-80],[5,4,130,0]]);
 const mixed=[[100000009,20,[['CB',115]],g=>g===8?-5:g===9?900:g===10?700:0]];
 assert.deepEqual(run({ovr:130},'pasc',null,mixed),[[9,10,134,700]]);
 assert.deepEqual(run({ovr:130,budget:600},'pasc',null,mixed),[[9,8,130,-5]]);
 assert.deepEqual(plain(F.gradesFor({ovr:130})).length,13);assert.deepEqual(plain(F.gradesFor({pay:20})),[1]);
});
test('without a grade "highest OVR" shows the highest grade inside the conditions',()=>{
 assert.deepEqual(run({pos:'CB',pay:25,budget:10000},'ovr'),[[2,13,142,-130],[1,10,134,10000],[4,5,123,10000]]);
 assert.deepEqual(run({pos:'CB',ovr:130,budget:4000},'ovr').map(x=>x.slice(0,3)),[[2,13,142],[3,8,136]]);
 const gap=[[100000009,20,[['CB',115]],g=>g<12?g:0]];
 assert.deepEqual(run({pos:'CB'},'ovr',null,gap),[[9,11,136,11]]);
 assert.equal(plain(F.gradesFor({...none,pos:'CB',sort:'ovr'})).length,13);assert.deepEqual(plain(F.gradesFor({grade:8,sort:'ovr'})),[8]);
});
test('trade-restricted cards (price 0) drop out once a budget or "tradable only" is set',()=>{
 for(const cond of [{budget:1e8},{trade:true}])for(const s of ['ovr','pasc','pdesc'])assert.ok(!run({pos:'CB',grade:8,...cond},s).some(x=>x[0]===5));
 assert.ok(run({pos:'CB',grade:8},'ovr').some(x=>x[0]===5));
});
test('names stay right after the files are fetched again in a new order',()=>{
 const at=F.namer(),list=CARDS.map(c=>({id:c[0],name:'선수'+c[0]%10})),name=(b,cards)=>Array.from({length:b.n},(_,i)=>at(b,cards,i)?.name);
 const [old]=data(CARDS.filter(c=>c[0]!==100000002)),[fresh]=data();
 assert.deepEqual(name(old,list),['선수1','선수3','선수4','선수5']);
 assert.deepEqual(name(fresh,list),['선수1','선수2','선수3','선수4','선수5']);
 assert.deepEqual(name(fresh,list.map(c=>({...c,name:c.name+'!'}))),['선수1!','선수2!','선수3!','선수4!','선수5!']);
 assert.match(src,/cardAt=i=>nameAt\(base,CARDS,i\)/);
});
test('name and season filter is applied through the shared matcher',()=>{
 assert.deepEqual(run({grade:1},'pasc',i=>i===2).map(x=>x[0]),[3]);
 assert.match(app,/function cardMatcher\(\)/);assert.match(app,/window\.FGFinder\?\.draw\(cLimit\)/);
});
test('budget text',()=>{
 for(const [t,u,n] of [['1','억',1e8],['1.5','억',1.5e8],['5000','만',5e7],['1억 5,000만','만',1.5e8],['1억5000','만',1.5e8],['2조','만',2e12],['100,000,000','억',1e8],['3억 BP','만',3e8],['','억',0],['abc','억',0],['1.2.3','억',0],['0','억',0],['억','억',0]])assert.equal(F.parseBudget(t,u),n,t);
 for(const n of [1e8,1.5e8,5e7,12345e4,2e12,1.05e12,123456789])assert.equal(F.parseBudget(...F.splitBudget(n)),n);
 assert.deepEqual(plain(F.splitBudget(1.5e8)),['1.5','억']);
});
test('address keeps every condition and ignores broken values',()=>{
 const c={q:'손흥민',season:236,trade:true,sort:'ovr',pos:'CB',grade:8,ovr:130,pay:25,budget:1e8},q=F.toURL(new URLSearchParams('utm=a&card=100000001'),c);
 assert.equal(q.get('utm'),'a');assert.equal(q.get('card'),null);
 assert.deepEqual(plain(F.fromURL(new URLSearchParams(q.toString()))),c);
 assert.equal(F.toURL(new URLSearchParams(),{...none,pos:'CB'}).toString(),'pos=CB');
 assert.equal(F.toURL(new URLSearchParams('pos=CB&grade=8'),{...none,sort:'rel'}).toString(),'');
 assert.deepEqual(plain(F.fromURL(new URLSearchParams('pos=XX&grade=14&ovr=-3&pay=abc&budget=1e8&season=<b>&sort=x&trade=0'))),{...none,sort:''});
 assert.equal(F.fromURL(new URLSearchParams('pos=cb')).pos,'CB');
});
test('broken data is refused instead of showing wrong cards',()=>{
 assert.throws(()=>F.decode(null));assert.throws(()=>F.decode({key:'k',ids:[]}));
 assert.throws(()=>F.decode({key:'k',sets:[],ids:[1,2],pay:[1],set:[0,0],ovr:[1,1],diff:[]}));
});
