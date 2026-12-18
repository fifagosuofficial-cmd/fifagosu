const test=require('node:test'),assert=require('node:assert/strict');
const {generate}=require('../tools/build_cash_initial.cjs');
test('real calculation path retains unknown values and refuses fully unvalued products',async()=>{
 const pool=[[100004000,'선수',120,[1000000,2000000]]],seasons=[{seasonId:100,className:'ICON'}];
 const shop=[{pid:1,name:'BP팩',price:'1,000 FC',img:'https://ssl.nexon.com/a.png'},{pid:2,name:'미확인',price:'1,000 FC',img:'javascript:bad'}];
 const list=[{sn:1,name:'BP팩'},{sn:2,name:'미확인'}];
 const response=async u=>u.endsWith('=1')?{sn:1,name:'BP팩',rows:[{n:'BP · 1000000',amt:'1',p:50},{n:'모르는 보상',amt:'1',p:50}]}:{sn:2,name:'미확인',rows:[{n:'미확인 보상',amt:'1',p:100}]};
 const x=await generate(pool,seasons,shop,list,response,1800000000,'2026-12-18');
 assert.equal(x.cash.count,1);assert.equal(x.cash.total,2);assert.match(x.cash.html,/50만/);assert.match(x.cash.html,/부분 추정/);assert.match(x.cash.html,/cash-row off/);assert.doesNotMatch(x.pack.html,/javascript:/);assert.match(x.pack.html,/disabled/);
});
