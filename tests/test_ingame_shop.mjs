// 게임 전용 상품: 공지에서 찾기 → 구성품 잇기 → 가격은 추측하지 않고 관리자가 넣은 값만 쓰기
import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {createRequire} from 'node:module';
import {FIXED,NO_PRICE,exchangeList,ingamePid,ingameParts,parseSales,salesNotice,setIngamePrice,unpricedIssues} from '../functions/api/_ingame.mjs';
const {onRequest}=await import('../functions/api/[[path]].js');
const {validResponse}=createRequire(import.meta.url)('../tools/prob_store.cjs');
const row=(...c)=>'<TR>'+c.map(x=>`<TD width=113><P class=MsoNormal><SPAN style='FONT: "맑은 고딕"'>${x}</SPAN></P></TD>`).join('')+'</TR>';
const head=row('구분','상품명','FC </SPAN><SPAN>온라인(PC)','FC 온라인 M(모바일)','웹 상점');
const NEW='[FCO 전용] [11강 20%] 11강팩 or BP 상자 X 2 + 2027 신년 운세 패키지';
const notice='<TABLE>'+head+row('신규',NEW,'판매 [쓸돌]','-','-')+row('웹상품','판매','판매','판매')+row('기존','BP 카드 1만','-','-','판매')+row('둘 다 상품','판매','판매','-')+'</TABLE>';
const list='<a href="/news/notice/view?n4ArticleSN=6500"><span>[1/5(화) 갱신] 1월 유료화 상품 판매 안내</span></a><a href="/news/notice/view?n4ArticleSN=6403"><span>12월 유료화 상품 판매 안내</span></a>';
function database(){const sql=new DatabaseSync(':memory:');const prepare=(s,a=[])=>({bind:(...n)=>prepare(s,n),first:async()=>sql.prepare(s).get(...a)??null,all:async()=>({results:sql.prepare(s).all(...a)}),run:async()=>sql.prepare(s).run(...a)});return {sql,prepare}}
test('only this month\'s notice is used',()=>{
 assert.equal(salesNotice(list,Date.parse('2027-01-05T00:00:00+09:00')),6500);
 assert.equal(salesNotice(list,Date.parse('2026-12-31T23:59:00+09:00')),6403);
 assert.equal(salesNotice(list,Date.parse('2027-02-01T00:00:00+09:00')),0);
});
test('the table gives products sold in the game but not in the web shop, in both layouts',()=>{
 assert.deepEqual(parseSales(notice),[{name:NEW,place:'PC 게임 안 상점 전용'},{name:'둘 다 상품',place:'게임 안 상점 전용'}]);
 assert.deepEqual(parseSales('<table>'+row('FC 온라인(PC)','FC 온라인 M(모바일)','웹 상점','상품명')+row('O','X','X','옛 상품')+row('O','O','O','웹 상품')+'</table>'),[{name:'옛 상품',place:'PC 게임 안 상점 전용'}]);
 assert.equal(parseSales('<p>표 없음</p>'),null);
});
const prob=[{sn:1,name:'[11강 20%] 11강팩 or BP 상자'},{sn:2,name:'[선수운] 2027 신년 운세 상자'},{sn:3,name:'[재물운] 2027 신년 운세 상자'},{sn:4,name:'[11강 20%] 2027 신년 금고'},{sn:5,name:'[A] 같은 이름'},{sn:6,name:'[B] 같은 이름'},{sn:7,name:'[복주머니 30개][동일 확률] 초대왕 복주머니'},{sn:8,name:'행운의 BP 카드 (2.5억~5억)'},{sn:9,name:'[스페셜SS] 행운의 BP 카드 (2.5억~5억)'}];
const shop=[{pid:44764,name:'2027 신년 운세 패키지'}],view=async()=>[{name:prob[1].name,count:1},{name:prob[2].name,count:1}];
test('a bundle name resolves to official tables, and unclear names stay visible',async()=>{
 const names=async n=>(await ingameParts(n,prob,shop,view)).map(p=>p.name+'*'+p.count);
 assert.deepEqual(await names(NEW),[prob[0].name+'*2',prob[1].name+'*1',prob[2].name+'*1']);
 assert.deepEqual(await names(FIXED[0].name),[prob[1].name+'*1',prob[2].name+'*1',prob[3].name+'*1']);
 assert.deepEqual(await names('[FCO 전용] 같은 이름 + [26.10] 도깨비 4개'),['같은 이름*1','[26.10] 도깨비 4개*1']);
});
test('exchange tokens list every official exchange with its count',()=>{
 assert.deepEqual(exchangeList('설명<br>[복주머니 30개] 초대왕 복주머니<br>[복주머니 1개] 행운의 BP 카드 (2.5억~5억)','2027 신년 복주머니',prob),[{need:30,name:prob[6].name},{need:1,name:prob[7].name}]);
 assert.equal(exchangeList('그냥 설명','2027 신년 복주머니',prob),null);
});
test('the live list adds the product by itself, keeps its price open, then shows the price the operator saved',async t=>{
 const db=database(),cache=new Map();
 const block='<div class="product-inner"><a href="?strPid=44764"></a><div class="thumb"><img src="https://x/p.png"></div><p class="text">2027 신년 운세 패키지</p><p class="price">9,900 FC</p><div class="date">2027.01.01</div></div>';
 const probHtml=prob.map(x=>`<a href="/probability/fco?sn=${x.sn}">${x.name}</a>`).join('');
 let noticeUp=true;
 t.mock.method(Date,'now',()=>Date.parse('2027-01-06T12:00:00+09:00'));
 t.mock.method(globalThis,'fetch',async u=>{u=String(u);if(u.includes('/news/notice/'))return noticeUp?new Response(u.endsWith('list')?list:notice):new Response('',{status:404});if(u.includes('iteminfo'))return new Response(probHtml);if(u.includes('/Shop/View'))return new Response('<ul class="product"><li class=\'item\'><p class=\'text\'><strong>'+prob[1].name+'</strong></p></li></ul>');return new Response(block)});
 globalThis.caches={default:{match:async k=>cache.get(k.url)?.clone(),put:async(k,v)=>{cache.set(k.url,v.clone())},delete:async k=>cache.delete(k.url)}};t.after(()=>{delete globalThis.caches});
 const call=async p=>{const wait=[];const r=await onRequest({request:new Request('https://fifagosu.com'+p),env:{COMMUNITY_DB:db},params:{path:p.split('?')[0].split('/').slice(2)},waitUntil:x=>wait.push(x)});await Promise.all(wait);return {status:r.status,ttl:r.headers.get('cache-control'),body:await r.json()}};
 let r=await call('/api/shop');assert.equal(r.status,200);assert.ok(validResponse('/api/shop',r.body));
 const find=b=>b.items.find(x=>x.name===NEW);
 assert.equal(find(r.body).price,NO_PRICE);assert.equal(find(r.body).img,'https://x/p.png');assert.equal(r.body.items.filter(x=>x.name===FIXED[0].name).length,1);
 const issues=await unpricedIssues(db);assert.equal(issues.length,2);assert.ok(issues.every(x=>x.text.length<=185&&/^ingame-price:\d+$/.test(x.key)));
 const parts=await call('/api/shop?pid='+ingamePid(NEW));assert.equal(parts.status,200);assert.ok(validResponse('/api/shop?pid='+ingamePid(NEW),parts.body));assert.deepEqual(parts.body.parts.map(p=>p.count),[2,1]);
 assert.equal(await setIngamePrice(db,NEW,99000),true);assert.equal(await setIngamePrice(db,'없는 상품',1),false);
 r=await call('/api/shop');assert.equal(find(r.body).price,'99,000 캐시');assert.match(r.ttl,/max-age=600/);
 noticeUp=false;cache.clear();r=await call('/api/shop');assert.equal(find(r.body).price,'99,000 캐시');
 t.mock.restoreAll();
});
