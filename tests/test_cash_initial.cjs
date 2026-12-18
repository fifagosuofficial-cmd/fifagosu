const test=require('node:test'),assert=require('node:assert/strict');
const {generate,makeRequest}=require('../tools/build_cash_initial.cjs');
test('real calculation path retains unknown values and refuses fully unvalued products',async()=>{
 const pool=[[100004000,'선수',120,[1000000,2000000]]],seasons=[{seasonId:100,className:'ICON'}];
 const shop=[{pid:1,name:'BP팩',price:'1,000 FC',img:'https://ssl.nexon.com/a.png'},{pid:2,name:'미확인',price:'1,000 FC',img:'javascript:bad'}];
 const list=[{sn:1,name:'BP팩'},{sn:2,name:'미확인'}];
 const response=async u=>u.endsWith('=1')?{sn:1,name:'BP팩',rows:[{n:'BP · 1000000',amt:'1',p:50},{n:'모르는 보상',amt:'1',p:50}]}:{sn:2,name:'미확인',rows:[{n:'미확인 보상',amt:'1',p:100}]};
 const x=await generate(pool,seasons,shop,list,response,1800000000,'2026-12-18');
 assert.equal(x.cash.count,1);assert.equal(x.cash.total,2);assert.match(x.cash.html,/50만/);assert.match(x.cash.html,/부분 추정/);assert.match(x.cash.html,/cash-row partial[^]*?cr-rank">-/);assert.match(x.cash.html,/cash-row off/);assert.doesNotMatch(x.pack.html,/javascript:/);assert.match(x.pack.html,/disabled/);
});

test('build retries gateway failures and preserves the upstream error when they persist', async () => {
 const requests = [];
 const {request, remaining} = makeRequest('https://fifagosu.com', {
  fetcher: async url => {
   requests.push(url);
   return requests.length === 1
    ? Response.json({code:'prob_upstream'}, {status:502})
    : Response.json({items:[{sn:25982}]});
  },
  pause: async () => {},
 });
 assert.deepEqual(await request('/api/prob'), {items:[{sn:25982}]});
 assert.equal(requests.length, 2);
 assert.equal(remaining(), 73);
 const offline = makeRequest('https://fifagosu.com', {
  fetcher: async () => Response.json({code:'prob_parse',message:'bad table'}, {status:502}),
  pause: async () => {assert.fail('parse errors must not be retried');},
 });
 await assert.rejects(offline.request('/api/prob'), /HTTP 502 prob_parse bad table/);
 await assert.rejects(offline.request('/api/prob?pid=7'), /공개 데이터 경로/);
});

test('shop availability is independent of the live probability list',async()=>{
 const listed={pid:7,name:'실제 상점 상품',price:'1,000 FC',date:'12.31 08:00 판매 종료',img:'https://ssl.nexon.com/a.png'};
 const x=await generate([[100004000,'선수',120,[]]],[],[listed],[],async()=>{assert.fail('an offline probability list must not trigger detail requests');},1800000000,'2026-12-18');
 assert.equal(x.pack.mode,'shop-only');
 assert.equal(x.pack.total,1);
 assert.match(x.pack.html,/실제 상점 상품/);
 assert.doesNotMatch(x.pack.html,/윈터 금고/);
 assert.equal(x.cash.mode,'reference');
 assert.equal(x.cash.count,2);
 assert.match(x.cash.label,/2026-12-18 판매 당시/);
 assert.match(x.cash.html,/8억 6,300만/);
 assert.match(x.cash.html,/9,750만/);
 assert.equal((x.cash.html.match(/cr-rank">-/g)||[]).length,2);
 assert.equal((x.cash.html.match(/ disabled/g)||[]).length,2);
 assert.deepEqual(x.cash.sources.map(x=>new URL(x.url).hostname),["iteminfo.nexon.com","iteminfo.nexon.com"]);
});
test('an unavailable shop is shown only as a dated reference',async()=>{
 const x=await generate([[100004000,'선수',120,[]]],[],[],[],async()=>{assert.fail('no live input');},1800000000,'2026-12-18');
 assert.equal(x.pack.mode,'reference');
 assert.equal(x.cash.mode,'reference');
 assert.match(x.pack.label,/2026-12-18 판매 당시 참고 자료/);
});
