const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../site/assets/js/sim.js'),'utf8');
const part=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const price=n=>Array(13).fill(0).map((_,i)=>i===10?n:0);
function engine(items={}){
 const c=vm.createContext({POOL:[[100000001,'펠레',124,price(500)],[100000002,'지우베르투',118,price(300)],[880000001,'지우베르투',115,price(70)]],SEASONS:{100:['ICON TM'],880:['DR']},GRADE_BONUS:{11:21},sname:i=>'',won:String,findItem:n=>Object.values(items).find(x=>x.name===n)||null,getItem:async sn=>items[sn]});
 vm.runInContext(part('function pick(rows)','/* \'기준가 TOP N\'')+part('const POOLC=','async function openOnce')+part('const namedCashKey=','let cashRows=null'),c);return c;
}
test('a pack that lists player names gives the season card, OVR and price of every row',async()=>{
 const c=engine();c.item={sn:1,name:'11강 선수팩',rows:[{n:'ICON TM · 펠레 (11강)',amt:'1',p:0},{n:'지우베르투 (11강)',amt:'1',p:100}]};
 const [r]=await vm.runInContext('openChains(item).then(x=>x.map(resolve))',c);
 assert.equal(r.kind,'pl');assert.equal(r.pl.id,100000002);assert.equal(r.pl.sid,100);assert.equal(r.pl.g,11);assert.equal(r.pl.ovr,139);assert.equal(r.pl.v,300);assert.equal(r.pl.name,'지우베르투');
});
test('a player without a known price keeps the season in the label and never borrows another card',async()=>{
 const c=engine();c.item={sn:1,name:'11강 선수팩',rows:[{n:'ICON TM · 펠레 (11강)',amt:'1',p:0},{n:'없는 선수 (11강)',amt:'1',p:100}]};
 const [r]=await vm.runInContext('openChains(item).then(x=>x.map(resolve))',c);
 assert.equal(r.pl,null);assert.equal(r.label,'ICON TM · 없는 선수 (11강)');
});
test('Nexon cash is counted at the official 10 cash = 1 FC rate; MP stays apart',()=>{
 const c=engine();assert.deepEqual({...c.cashCost('99,000 캐시')},{unit:'FC',amount:9900});assert.deepEqual({...c.cashCost('5,700 5,500 FC')},{unit:'FC',amount:5500});assert.deepEqual({...c.cashCost('100 MP')},{unit:'MP',amount:100});
});
