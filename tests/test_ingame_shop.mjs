import test from 'node:test';import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {onRequest,INGAME}=await import('../functions/api/[[path]].js');
const {validResponse}=createRequire(import.meta.url)('../tools/prob_store.cjs');
const call=async p=>{const r=await onRequest({request:new Request('https://fifagosu.com'+p),env:{},params:{path:p.split('?')[0].split('/').slice(2)},waitUntil(){}});return {status:r.status,body:await r.json()}};
const block='<div class="product-inner"><a href="?strPid=44764"></a><div class="thumb"><img src="https://x/p.png"></div><p class="text">2027 신년 운세 패키지</p><p class="price">9,900 FC</p><div class="date">2027.01.01</div></div>';
async function at(iso,fn){const now=Date.now,f=globalThis.fetch,c=globalThis.caches;Date.now=()=>Date.parse(iso);globalThis.fetch=async()=>new Response(block,{headers:{'content-type':'text/html'}});globalThis.caches={default:{match:async()=>undefined,put:async()=>{}}};try{return await fn()}finally{Date.now=now;globalThis.fetch=f;globalThis.caches=c}}
test('in-game only products join the shop list while on sale and leave by themselves',async()=>{
 const p=INGAME[0];
 const on=await at('2027-01-02T12:00:00+09:00',()=>call('/api/shop'));
 assert.equal(on.status,200);assert.equal(on.body.items[0].pid,p.pid);assert.equal(on.body.items[0].price,'99,000 캐시');assert.equal(on.body.items[0].img,'https://x/p.png');assert.ok(validResponse('/api/shop',on.body));
 const off=await at('2027-01-28T08:00:01+09:00',()=>call('/api/shop'));
 assert.ok(!off.body.items.some(x=>x.pid===p.pid));
 const parts=await at('2027-01-02T12:00:00+09:00',()=>call('/api/shop?pid='+p.pid));
 assert.equal(parts.body.parts.length,3);assert.ok(validResponse('/api/shop?pid='+p.pid,parts.body));
});
