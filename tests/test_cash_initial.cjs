const test=require('node:test'),assert=require('node:assert/strict');
const {generate,makeRequest,freshResponse}=require('../tools/build_cash_initial.cjs');
test('real calculation path retains unknown values and refuses fully unvalued products',async()=>{
 const pool=[[100004000,'선수',120,[1000000,2000000]]],seasons=[{seasonId:100,className:'ICON'}];
 const shop=[{pid:1,name:'BP팩',price:'1,000 FC',img:'https://ssl.nexon.com/a.png'},{pid:2,name:'미확인',price:'1,000 FC',img:'javascript:bad'}];
 const list=[{sn:1,name:'BP팩'},{sn:2,name:'미확인'}];
 const response=async u=>u.endsWith('=1')?{sn:1,name:'BP팩',rows:[{n:'BP · 1000000',amt:'1',p:50},{n:'BP 보상 미확인',amt:'1',p:50}]}:{sn:2,name:'미확인',rows:[{n:'미확인 BP 상자',amt:'1',p:100}]};
 const x=await generate(pool,seasons,shop,list,response,1800000000,'2026-12-18');
 assert.equal(x.cash.count,1);assert.equal(x.cash.total,2);assert.equal(x.cash.complete,0);assert.equal(x.cash.partial,1);assert.equal(x.cash.unavailable,1);assert.deepEqual(x.cash.coverage.map(r=>r.status),['partial','unavailable']);assert.match(x.cash.html,/50만/);assert.match(x.cash.html,/부분 추정/);assert.match(x.cash.html,/cash-row partial[^]*?cr-rank">-/);assert.match(x.cash.html,/cash-row off/);assert.doesNotMatch(x.pack.html,/javascript:/);assert.match(x.pack.html,/disabled/);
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
 assert.equal(remaining(), 98);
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


test('only validated official responses within six hours are eligible for build fallback',async()=>{
 const url='/api/prob?sn=9',now=Math.floor(Date.now()/1000);
 const body={checkedAt:now-60,sn:9,name:'팩',rows:[{n:'BP',amt:'1',p:100}]};
 assert.equal(freshResponse(url,body,now),true);
 assert.equal(freshResponse(url,{...body,checkedAt:now-21600},now),false);
 assert.equal(freshResponse(url,{...body,sn:10},now),false);
 assert.equal(freshResponse(url,{...body,rows:[{n:'BP',p:-1}]},now),false);
 const saved={[url]:body};
 const {request,oldest}=makeRequest('https://fifagosu.com',{saved,validate:true,pause:async()=>{},fetcher:async()=>new Response('error code: 502',{status:502})});
 assert.deepEqual(await request(url),body);
 assert.equal(oldest(),body.checkedAt);
 saved[url]={...body,checkedAt:now-21600};
 await assert.rejects(request(url),/collection paused/);
});
test('successful responses are validated before saving; upstream 403 does not cause repeated requests',async()=>{
 const now=Math.floor(Date.now()/1000),url='/api/prob?sn=9',saved={};
 const good={checkedAt:now,sn:9,rows:[{n:'BP',p:100}]};
 let calls=0;
 const r=makeRequest('https://fifagosu.com',{saved,validate:true,pause:async()=>{},fetcher:async()=>{calls++;return Response.json(calls===1?good:{code:'prob_upstream',message:'넥슨 확률 페이지 응답 오류(403)예요.'},{status:calls===1?200:502})}});
 assert.deepEqual(await r.request(url),good);
 assert.deepEqual(saved[url],good);
 await assert.rejects(r.request('/api/prob?sn=10'),/403/);
 assert.equal(calls,2);
});

test('edge-generated gateway errors keep their Ray ID and body in the build log', async () => {
 const edge = makeRequest('https://fifagosu.com', {
  fetcher: async () => new Response('error code: 502', {status:502, headers:{'content-type':'text/plain; charset=UTF-8', 'server':'cloudflare', 'cf-ray':'abc123-IAD'}}),
  pause: async () => {},
 });
 await assert.rejects(edge.request('/api/prob?sn=9'), err => /HTTP 502 non-JSON\/undetailed response; text\/plain; charset=UTF-8; server cloudflare; ray abc123-IAD; body "error code: 502"/.test(err.message));
});

test('failed live inputs show a short public reason, not request internals', async () => {
 const pool=[[100004000,'선수',120,[1000000,2000000]]],seasons=[{seasonId:100,className:'ICON'}];
 const shop=[{pid:1,name:'BP팩',price:'1,000 FC',img:''},{pid:2,name:'다른팩',price:'1,000 FC',img:''}];
 const list=[{sn:1,name:'BP팩'},{sn:2,name:'다른팩'}];
 const warn=console.warn;const logged=[];console.warn=(...a)=>logged.push(a.join(' '));
 try{
  const x=await generate(pool,seasons,shop,list,async u=>{if(u.endsWith('=2'))throw Error(u+' HTTP 502 non-JSON/undetailed response; text/plain; ray abc-IAD');return {sn:1,name:'BP팩',rows:[{n:'BP · 1000000',amt:'1',p:100}]}},1800000000,'2026-12-18');
  assert.equal(x.cash.mode,'live');assert.equal(x.cash.count,1);
  assert.match(x.cash.html,/넥슨 확률표를 확인하지 못했어요/);
  assert.doesNotMatch(x.cash.html,/HTTP|api\/prob|ray|non-JSON/);
  assert.ok(logged.some(l=>/CASH INPUT UNAVAILABLE \/api\/prob\?sn=2 HTTP 502/.test(l)));
 }finally{console.warn=warn}
});


test('fresh cache first and offline build never call upstream',async()=>{
 const now=Math.floor(Date.now()/1000),body={sn:9,checkedAt:now,rows:[{n:'BP',p:100}]},saved={'/api/prob?sn=9':body};
 for(const opts of [{preferFresh:true},{cacheOnly:true}]){
  const {request}=makeRequest('https://fifagosu.com',{...opts,saved,validate:true,fetcher:async()=>assert.fail('fresh cache must not make a network request')});
  assert.deepEqual(await request('/api/prob?sn=9'),body);
 }
 const {request}=makeRequest('https://fifagosu.com',{cacheOnly:true,saved,fetcher:async()=>assert.fail('offline build must not call upstream')});
 await assert.rejects(request('/api/prob?sn=10'),/snapshot missing or expired/);
});
test('explicit 429 stops the collection but validated cached data remains usable',async()=>{
 const calls=[],now=Math.floor(Date.now()/1000),body={sn:10,checkedAt:now,rows:[{n:'BP',p:100}]};
 const {request}=makeRequest('https://fifagosu.com',{saved:{'/api/prob?sn=10':body},preferFresh:true,pause:async()=>{},fetcher:async u=>{calls.push(u);return Response.json({code:'prob_upstream',message:'넥슨 확률 페이지 응답 오류(429)예요.'},{status:502})}});
 await assert.rejects(request('/api/prob?sn=9'),/429/);
 await assert.rejects(request('/api/prob?sn=11'),/collection paused/);
 assert.deepEqual(await request('/api/prob?sn=10'),body);
 assert.equal(calls.length,1);
});
test('repeated plain gateway errors stop new requests instead of alternating hostnames',async()=>{
 let calls=0;
 const {request}=makeRequest('https://fifagosu.com',{pause:async()=>{},fetcher:async()=>{calls++;return new Response('error code: 502',{status:502,headers:{server:'cloudflare','content-type':'text/plain'}})}});
 await assert.rejects(request('/api/prob?sn=9'),/HTTP 502/);
 await assert.rejects(request('/api/prob?sn=10'),/collection paused/);
 assert.equal(calls,2);
});
test('refreshing a still valid cached response preserves it when collection is limited',async()=>{
 const now=Math.floor(Date.now()/1000),body={sn:9,checkedAt:now-15000,rows:[{n:'BP',p:100}]};
 let calls=0;
 const {request}=makeRequest('https://fifagosu.com',{saved:{'/api/prob?sn=9':body},preferFresh:true,refreshAfter:14400,pause:async()=>{},fetcher:async()=>{calls++;return new Response('',{status:429})}});
 assert.deepEqual(await request('/api/prob?sn=9'),body);assert.equal(calls,1);
});

test('Retry-After persists across independent collection runs without blocking fresh verified inputs',async()=>{
 const now=Math.floor(Date.now()/1000),body={sn:10,checkedAt:now,rows:[{n:'BP',p:100}]},saved={'/api/prob?sn=10':body};
 let calls=0;
 const opts={saved,preferFresh:true,pause:async()=>{},fetcher:async()=>{calls++;return new Response('',{status:429,headers:{'retry-after':'7200'}})}};
 await assert.rejects(makeRequest('https://fifagosu.com',opts).request('/api/prob?sn=9'),/429/);
 assert.ok(saved.__cooldownUntil>=now+7200);
 const resumed=makeRequest('https://fifagosu.com',opts);
 await assert.rejects(resumed.request('/api/prob?sn=11'),/saved upstream cooldown/);
 assert.deepEqual(await resumed.request('/api/prob?sn=10'),body);
 assert.equal(calls,1);
});

test('official fixed BP cards need no random table; MP never enters FC ranking',async()=>{
 const pool=[[100004000,'선수',120,[1000000,2000000]]],shop=[{pid:48227,name:'BP 카드 1만',price:'100 FC'},{pid:31690,name:'[마일리지] BP 카드 500만',price:'10,000 MP'},{pid:31691,name:'[마일리지] BP 카드 1만 X 10',price:'1,000 MP'},{pid:4,name:'행운의 BP 카드 (1만~2만)',price:'100 FC'}],list=[{sn:1,name:shop[0].name},{sn:2,name:shop[1].name},{sn:4,name:shop[3].name}];
 const calls=[];
 const x=await generate(pool,[],shop,list,async u=>{calls.push(u);if(u==='/api/shop?pid=31691')return {parts:[{name:'[마일리지] BP 카드 1만',count:10}]};throw Error('official probability unavailable')},1800000000,'2026-12-18');
 assert.equal(x.cash.count,3);assert.equal(x.cash.complete,1);assert.equal(x.cash.nonFc,2);assert.equal(x.cash.nonFcComplete,2);assert.equal(x.cash.nonFcValued,2);assert.equal(x.cash.unavailable,1);
 assert.deepEqual(x.cash.coverage.map(r=>[r.unit,r.status,r.expectedBp]),[['FC','complete',10000],['MP','complete',5000000],['MP','complete',100000],['FC','unavailable',null]]);
 assert.match(x.cash.html,/마일리지\(MP\) 상품[^]*1,000 MP당/);assert.doesNotMatch(x.cash.html.split('마일리지(MP) 상품')[0],/MP당/);
 assert.deepEqual(calls,['/api/shop?pid=31691','/api/prob?sn=4']);
 assert.match(x.cash.html,/500만/);
});
