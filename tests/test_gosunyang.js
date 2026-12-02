"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),crypto=require("node:crypto"),path=require("node:path");
class FakeImage {set src(v){this.url=v;this.complete=true;this.naturalWidth=v.includes("pixel")?512:1200;this.naturalHeight=v.includes("pixel")?384:1050;this.onload?.()}}
global.Image=FakeImage;
const M=require("../site/assets/js/gosunyang.js");
const expected={"gosunyang-art.webp":"e80536c366ca41babb2809491504f6babb10449ea71122ab269672cbd6e8ee0f","gosunyang-pixel.webp":"9bebdbee5744d14f4ba3f4597ce9227ac0e6af7c7c6a065c1d441306c673d36d"};
for(const [name,sha] of Object.entries(expected)){const bytes=fs.readFileSync(path.join(__dirname,"../site/assets/mascot",name));assert.equal(bytes.toString("ascii",0,4),"RIFF");assert.equal(bytes.toString("ascii",8,12),"WEBP");assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"),sha)}
assert.equal(M.isReady(),true);
const base={n:30,win:.45,gf:1.8,ga:1.6};
const cases=[["pending",{n:4}],["master",{win:.8,ga:1}],["wall",{win:.55,ga:.7}],["late",{timingN:30,against:20,lateAgainst:10}],["first",{timingN:30,against:20,lateAgainst:2,earlyFirst:15}],["attack",{gf:3,ga:2.4}],["gate",{ga:3}],["finish",{shN:30,shots:200,finish:.1}],["swap",{changes:3}],["bp",{valueChange:{ratio:1.5,beforeWin:.6,afterWin:.3}}],["value",{valueChange:{ratio:.6,beforeWin:.3,afterWin:.6}}],["drama",{timingN:30,decisiveLate:8,win:.6}],["cross",{crossN:30,passes:1000,cross:180}],["midfield",{midN:30}],["counter",{posN:30,pos:42}],["possess",{posN:30,pos:62}],["balanced",{}]];
for(const [id,v] of cases)assert.equal(M.classify({health:{...base,...v},enriched:true,lines:id==="midfield"?[{name:"미드",value:50},{name:"공격",value:80},{name:"수비",value:80}]:[],style:{name:id==="counter"?"역습 성향":id==="possess"?"점유형":"균형형",short:"검증"}}).id,id);
const lineup=(start)=>Array.from({length:11},(_,i)=>({spId:start+i,spGrade:5}));
const game=(result)=>({matchInfo:[{matchDetail:{matchResult:result,matchEndType:0},shoot:{goalTotal:1,shootTotal:8},shootDetail:[{result:3,goalTime:1200}],pass:{passTry:50,crossTry:3}},{matchDetail:{matchEndType:0},shoot:{goalTotal:1,shootTotal:8},shootDetail:[{result:3,goalTime:4800}]}]});
const games=(wins)=>Array.from({length:10},(_,i)=>game(i<wins?"승":"패"));
const before=lineup(100000),after=lineup(200000),changes=[{before:{ps:before,matches:games(7)},after:{ps:after,matches:games(3)},changes:[{type:"선수 변경"},{type:"시즌 변경"}]}];
const prices=[...before.map(p=>({spId:p.spId,grade:p.spGrade,price:100,priceAt:"2026-12-01"})),...after.map(p=>({spId:p.spId,grade:p.spGrade,price:200,priceAt:"2026-12-01"}))];
const comparison=M.priceComparison(changes,prices);assert.equal(comparison.ratio,2);assert.equal(comparison.beforeWin,.7);assert.equal(comparison.afterWin,.3);assert.equal(M.priceComparison(changes,prices.slice(1)),null);assert.equal(M.priceComparison(changes,prices.map((p,i)=>i===1?{...p,priceAt:"2026-11-30"}:p)),null);
const m=M.metrics([...games(7),...games(3)],changes,prices);assert.equal(m.n,20);assert.equal(m.timingN,20);assert.equal(m.lateAgainst,20);assert.equal(m.win,.5);assert.equal(m.valueChange.ratio,2);
assert.equal(M.classify({health:{...base,timingN:3,against:10,lateAgainst:10}}).id,"balanced");
let draws=[];const nop=()=>{},ctx=new Proxy({drawImage:(...args)=>draws.push(args),createLinearGradient:()=>({addColorStop:nop}),measureText:v=>({width:String(v).length*18}),roundRect:nop},{get:(o,k)=>k in o?o[k]:nop,set:(o,k,v)=>(o[k]=v,true)});
for(const id of Object.keys(M.types)){const n=draws.length;assert.equal(M.scene(ctx,id),true);assert.equal(draws.length,n+1);const a=draws.at(-1);assert.equal(a[0].url.includes("gosunyang-art.webp"),true);assert.equal(a[1],M.tiles[id]%4*300);assert.equal(a[2],Math.floor(M.tiles[id]/4)*210)}
M.draw({getContext:()=>ctx},{health:{...base},n:30,win:45,record:"13승 4무 13패",mode:"공식경기",gf:1.8,ga:1.6,lines:[]});
assert.equal(M.types.balanced[0],"뚜렷한 유형 없음");
assert.equal(M.classify({health:{...base,timingN:30,forGoals:50,lateFor:30,decisiveLate:0}}).id,"balanced");
const js=fs.readFileSync(path.join(__dirname,"../site/assets/js/minigames.js"),"utf8");
const w={};vm.runInNewContext(js.replace("window.FGArcade={mount};","window.FGArcade={mount,penaltyFrame,liftPlayer};"),{window:w,Image:FakeImage});
draws=[];w.FGArcade.penaltyFrame(ctx,0);assert.equal(draws.length,2);assert.equal(draws.every(a=>a[0].url.includes("gosunyang-pixel.webp")),true);
draws=[];w.FGArcade.liftPlayer(ctx,128,0,0,1,1,false);assert.equal(draws.length,1);assert.equal(draws[0][0].url.includes("gosunyang-pixel.webp"),true);
console.log("Original artwork checksums, 17 diagnostic branches, 25 actual image tiles and both game sprite render paths passed.");
