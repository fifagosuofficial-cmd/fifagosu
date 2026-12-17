const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../site/assets/js/sim.js'),'utf8');
const code=src.slice(src.indexOf('const namedCashKey='),src.indexOf('let cashRows=null,cashBusy=false;'));
function engine(){
 const p=(a,b)=>[0,0,0,0,0,0,0,a,0,0,b];
 const c=vm.createContext({POOL:[[877000001,'크리스티아누 호날두',120,p(10,110)],[877000002,'티에리 앙리',120,p(20,220)],[880000001,'크리스티아누 호날두',120,p(30,330)],[880000002,'티에리 앙리',120,p(40,440)]],SEASONS:{877:['UC'],880:['DR']},amtOf:Number,findItem:()=>null,bpOf:()=>0});
 vm.runInContext(code,c);return c;
}
test('named packs match the explicit season and grade and carry rowspan class',async()=>{
 const c=engine(),rows=[{n:'UC · 크리스티아누 호날두 (11강)',p:25,amt:1},{n:'티에리 앙리 (11강)',p:25,amt:1},{n:'DR · 크리스티아누 호날두 (8강)',p:25,amt:1},{n:'티에리 앙리 (8강)',p:25,amt:1}];
 c.item={sn:1,name:'최종 OVR 134+ 선수팩',rows};const x=await vm.runInContext('evItem(item)',c);
 assert.equal(x.pv,100);assert.equal(x.miss,0);assert.equal(x.bp,0);
});
test('unknown season, absent player and absent grade price are not silently matched',async()=>{
 const c=engine();c.item={sn:2,name:'최종 OVR 135+ 선수팩',rows:[{n:'UC · 크리스티아누 호날두 (11강)',p:20,amt:1},{n:'미공개 시즌 · 크리스티아누 호날두 (11강)',p:20,amt:1},{n:'티에리 앙리 (11강)',p:20,amt:1},{n:'DR · 없는 선수 (11강)',p:20,amt:1},{n:'크리스티아누 호날두 (10강)',p:20,amt:1}]};
 const x=await vm.runInContext('evItem(item)',c);assert.equal(x.pv,22);assert.equal(x.miss,.8);
});
