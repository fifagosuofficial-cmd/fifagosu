const test=require('node:test'),assert=require('node:assert/strict');
const {generate}=require('../tools/build_sim_initial.cjs');
test('snapshot reuses live enhancement engine, refuses unverified and expired costs',()=>{
 const now=1800000000, pool=[[100004000,'테스트 <선수>',120,[1000000,10000000]],[100005000,'만료',121,[1000000,10000000]],[100006000,'부분',122,[1000000,10000000]]];
 const cache={items:[{targetOvr:120,grade:1,generated:now-60,plan:{official:true,gauge:100,cost:500000}},
 {targetOvr:121,grade:1,generated:now-86401,plan:{official:true,gauge:100,cost:500000}},
 {targetOvr:122,grade:1,generated:now-60,plan:{official:true,gauge:99,cost:500000}}]};
 const x=generate(pool,[{seasonId:100,className:'ICON'}],cache,now,'2026-12-18');
 for(const m of ['win','top']){
  assert.equal(x[m].count,1);assert.equal(x[m].expires,now-60+86400);
  assert.match(x[m].html,/테스트 &lt;선수&gt;/);assert.match(x[m].html,/1,500,000 BP/);assert.match(x[m].html,/500,000 BP/);
  assert.doesNotMatch(x[m].html,/만료|>부분</);assert.equal(x[m].partial,true);
 }
 assert.equal(generate(pool,[],{items:[]},now,'2026-12-18').win,undefined);
});
