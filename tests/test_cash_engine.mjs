import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvaluator,fixedBP,costOf,currency} from '../site/assets/js/cash-engine.mjs';
const items=[{sn:1,name:'확정 상자'},{sn:2,name:'중첩 상자'},{sn:3,name:'DR Top Price ALL (8강)'}];
const data={
 1:{name:'확정 상자',rows:[{n:'BP 카드 1억',amt:'1',p:100},{n:'중첩 상자',amt:'2',p:100},{n:'쓸돌 코인',amt:'30',p:100}]},
 2:{name:'중첩 상자',rows:[{n:'BP · 20000000',amt:'1',p:50},{n:'BP 카드 4000만',amt:'1',p:50}]},
 3:{name:'DR Top Price ALL (8강)',rows:[{n:'DR · 기준가 TOP 1',amt:'1',p:100}]}
};
const e=createEvaluator({items,getItem:async id=>data[id],pool:[[881000001,'A',120,[0,0,0,0,0,0,0,12345]]],seasons:[[881,'DR']]});
test('guaranteed items sum rather than normalize 300% and nested counts multiply',async()=>{const x=await e.evaluate(1);assert.equal(x.bp,160000000);assert.equal(x.tokens['쓸돌 코인'],30);assert.deepEqual(x.skip,[])});
test('ALL rank and grade-specific market value',async()=>{assert.equal((await e.evaluate(3)).pv,12345)});
test('fixed BP, unit and fractional rewards',()=>{assert.equal(fixedBP('BP 카드 1.5억'),150000000);assert.equal(fixedBP('행운의 BP 카드 (1억~2억)'),null);assert.deepEqual(costOf('14,900 FC'),{cost:14900,unit:'FC'});assert.equal(currency('눈꽃 설탕 1/2개').factor,.5)});
test('package components and unsupported currencies remain visible',async()=>{const x=await e.product({pid:1,name:'패키지',price:'9,900 FC'},async()=>[{name:'확정 상자',count:2},{name:'마일리지',count:10}]);assert.equal(x.bp,320000000);assert.equal(x.tokens['쓸돌 코인'],60);assert.equal(x.tokens['마일리지'],10);assert.equal(x.ok,true)});

test('guaranteed double pack sums both components, not their average',async()=>{const q=createEvaluator({items:[{sn:1,name:'더블 선수팩 상자'},{sn:2,name:'UC 포함 팩'},{sn:3,name:'DR 팩'}],pool:[],seasons:[],getItem:async id=>({name:'팩',rows:id===1?[{n:'UC 포함 팩',amt:'1',p:100},{n:'DR 팩',amt:'1',p:100}]:[{n:id===2?'BP 카드 5.94억':'BP 카드 1.71억',amt:'1',p:100}]})});assert.equal((await q.evaluate(1)).bp,765000000)});

test('MP cost is mileage and named player rows inherit explicit season safely',async()=>{
 assert.deepEqual(costOf('100,000 MP'),{cost:100000,unit:'마일리지'});
 const q=createEvaluator({items:[{sn:1,name:'선수팩'}],pool:[[881000001,'선수 A',120,[10,20]],[882000001,'선수 A',120,[90,100]]],seasons:[[881,'DR'],[882,'UC']],getItem:async()=>({name:'선수팩',rows:[{n:'DR · 선수 A (1강)',p:50,amt:'1'},{n:'선수 A (2강)',p:50,amt:'1'}]})});
 assert.equal((await q.evaluate(1)).pv,15);
});
