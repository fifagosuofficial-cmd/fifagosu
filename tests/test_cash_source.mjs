import test from 'node:test';
import assert from 'node:assert/strict';
import {durableSource} from '../functions/api/[[path]].js';
const makeDB=()=>{const data=new Map();return {data,prepare(sql){let args=[];return {bind(...x){args=x;return this},async first(){return data.get(args[0])||null},async run(){if(sql.startsWith('INSERT')){const [k,payload,fetched_at]=args;if(!data.has(k)||data.get(k).fetched_at<fetched_at)data.set(k,{payload,fetched_at})}return {success:true}}}}}};
const key='prob:25810',body={rows:[{n:'BP · 15000000',p:100,amt:'1'}],fetchedAt:new Date().toISOString()};
const response=b=>new Response(JSON.stringify(b),{headers:{'content-type':'application/json'}});
test('D1 keeps good official data and serves fresh reads without contacting origin',async()=>{
 const db=makeDB(),pending=[];const wait=p=>pending.push(p);
 const first=await durableSource(db,key,21600,async()=>response(body),wait);
 assert.equal((await first.json()).sourceStatus,'fresh');await Promise.all(pending);
 const second=await durableSource(db,key,21600,async()=>{throw Error('must not fetch')},wait);
 assert.equal((await second.json()).rows[0].p,100);
 assert.equal(db.data.size,1);
});
test('D1 stale fallback retains source timestamp when upstream returns 403 or invalid data',async()=>{
 const db=makeDB();const fetched_at=Date.now()-7*3600000;db.data.set(key,{payload:JSON.stringify(body),fetched_at});
 const pending=[];const wait=p=>pending.push(p);
 const a=await durableSource(db,key,21600,async()=>new Response('Forbidden',{status:403}),wait);
 const saved=await a.json();assert.equal(saved.sourceStatus,'stale');assert.equal(Date.parse(saved.fetchedAt),fetched_at);
 const b=await durableSource(db,key,21600,async()=>response({...body,rows:[{p:null}]}),wait);
 assert.equal((await b.json()).rows[0].p,100);assert.equal(pending.length,0);
});
