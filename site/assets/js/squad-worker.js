"use strict";
const version=new URL(self.location.href).searchParams.get("v")||"";
importScripts("squad-engine.js?v="+encodeURIComponent(version));
const base="/assets/squad-data/";
const cache=new Map();
async function load(name){
 if(!cache.has(name))cache.set(name,fetch(base+name+".json?v="+encodeURIComponent(version)).then(r=>{if(!r.ok)throw Error("선수 데이터 조회 실패: "+name);return r.json()}).catch(e=>{cache.delete(name);throw e}));
 return cache.get(name);
}
self.onmessage=async e=>{
 const {id,opts,locks,bans,modes}=e.data;
 try{
   const manifest=await load("manifest");
   const positions=FGSquad.FORMATIONS[opts.formation];
   if(!positions)throw Error("포메이션 오류");
   const catalog=Object.fromEntries(await Promise.all([...new Set(positions)].map(async p=>{const names=FGSquad.sources(p,opts);return [p,FGSquad.mergeRows(await Promise.all(names.map(load)),names)]})));
   // 팀컬러를 골랐으면 그 팀 랭커 기록을 점수에 더해요. 기록이 없으면 그냥 넘어가요.
   const board=opts.team?await fetch("/assets/managers/"+(opts.game==="manager"?"":"official/")+"team/"+opts.team+".json?v="+encodeURIComponent(version)).then(r=>r.ok?r.json():null).catch(()=>null):null;
   FGSquad.setUsage(board?.use,opts.game==="manager"?"manager":"official");
   const results={};
   for(const [i,mode] of modes.entries()){
     self.postMessage({id,progress:{mode,index:i+1,total:modes.length,done:i}});
     let r=FGSquad.solve(catalog,manifest,opts,mode,locks,bans);
     if(!r.ok){self.postMessage({id,progress:{mode,index:i+1,total:modes.length,done:i,retry:true}});r=FGSquad.solve(catalog,manifest,opts,mode,locks,bans,true)}
     if(r.ok&&!FGSquad.validate(r,opts,locks))throw Error("추천 검증 실패");results[mode]=r;
   }
   if(modes.length>1){
     const seeds=Object.values(results).filter(r=>r.ok);
     if(seeds.length)for(const [i,mode] of modes.entries())if(!results[mode].ok){
       self.postMessage({id,progress:{mode,index:i+1,total:modes.length,done:modes.length-1,retry:true}});
       const options=seeds.map(s=>FGSquad.refineSeed(catalog,manifest,opts,mode,s,locks,bans)).filter(Boolean).sort((a,b)=>b.score-a.score);
       if(options.length)results[mode]=options[0];
     }
   }
   self.postMessage({id,results});
 }catch(err){self.postMessage({id,error:err.message||String(err)})}
};