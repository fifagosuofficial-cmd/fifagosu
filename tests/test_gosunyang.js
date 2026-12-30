"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),crypto=require("node:crypto"),path=require("node:path");
class FakeImage {set src(v){this.url=v;this.complete=true;const newArt=v.includes("stadium-v2-");this.naturalWidth=newArt?768:2880;this.naturalHeight=newArt?768:2240;this.onload?.()}}
global.Image=FakeImage;
const M=require("../site/assets/js/gosunyang.js");
assert.equal(M.isReady(),false,"the multi-megabyte atlas must not load until a report needs it");
M.ready;assert.equal(M.isReady(),true);
const base={n:30,win:.45,gf:1.8,ga:1.6,shN:30,shots:240,shotsPer:8,finish:.225,onTarget:.55,onFinish:.40,outside:.25,passRate:.81,posN:30,pos:50,duelRate:.52,aerialRate:.52,throughRate:.50,throughShare:.08,longShare:.1,clean:.2,tackleRate:.65,blockRate:.65,throughPer:3,passesPer:60,tacklesPer:10,oppOn:4,oppShots:8,yellows:.2,reds:0,drawRate:.16,volatility:1.5,maxWin:2,maxLoss:2,closeN:10,closeWin:.5,leadN:12,leadWin:.65,leadAnyN:15,leadLoss:.20,trailN:12,comebackWin:.25,timingN:30,against:48,forGoals:54,lateAgainst:10,lateFor:10,decisiveLate:2,earlyFirst:5,midN:30,crossN:30,cross:60,passes:1800,changes:0};
const good={gf:2.8,shotsPer:12,finish:.29,onTarget:.68,onFinish:.54,ga:1.3,clean:.51,tackleRate:.73,blockRate:.73,pos:57,passRate:.9,duelRate:.7,throughRate:.73,throughPer:5.5,leadWin:.88,leadLoss:.12,closeWin:.8,lateAgainst:6,lateFor:16,comebackWin:.45,volatility:1.2,maxLoss:2,win:.75};
const cases=[["bombard",{gf:4.2}],["finish",{finish:.05,shotsPer:13}],["off",{onTarget:.25}],["assassin",{shotsPer:5,finish:.4,gf:2}],["longshot",{outside:.65}],["cross",{cross:300,passes:1500}],["counter",{pos:38,gf:2.4}, {style:{name:"역습 성향"}}],["attack",{gf:3.5,ga:3.1}],["gate",{ga:4}],["wall",{ga:.5,clean:.6}],["bus",{pos:35,ga:.7,shotsPer:5}],["keeper",{oppOn:10}],["header",{headAgainst:.55}],["tackle",{tacklesPer:18,tackleRate:.35}],["cards",{yellows:1.5}],["defweak",{}, {enriched:true,lines:[{name:"수비",value:40},{name:"미드",value:80},{name:"공격",value:80}]}],["late",{lateAgainst:30}],["drama",{decisiveLate:10}],["comeback",{comebackWin:.7}],["first",{earlyFirst:20}],["hold",{leadWin:.95}],["donate",{leadLoss:.6}],["draw",{drawRate:.5}],["close",{closeWin:.95}],["possess",{pos:64,gf:.9}],["passfactory",{passesPer:110,passRate:.95}],["passfail",{passRate:.55}],["through",{throughShare:.22,throughRate:.85}],["longpass",{longShare:.30}],["midfield",{}, {enriched:true,lines:[{name:"수비",value:80},{name:"미드",value:40},{name:"공격",value:80}]}],["physical",{duelRate:.8,aerialRate:.8}],["tiki",{pos:63,passRate:.95,gf:2.8}],["swap",{changes:4}],["bp",{valueChange:{ratio:1.8,beforeWin:.7,afterWin:.3}}],["value",{valueChange:{ratio:.5,beforeWin:.3,afterWin:.7}}],["ace",{aceShare:.65}],["ranklow",{}, {ranker:{n:6,score:35}}],["roller",{volatility:3.8,maxWin:4,maxLoss:4}],["hex",good,{lines:[{name:"미드",value:75}]}],["master",{...good,win:.9,ga:.65,clean:.65},{lines:[{name:"미드",value:75}]}]];
assert.equal(cases.length,40);assert.equal(new Set(cases.map(c=>c[0])).size,40);
for(const [id,h,opts] of cases){const x=M.classify({health:{...base,...h},mode:"공식경기",...opts});assert.equal(x.candidates.some(v=>v.id===id),true,id);assert.equal(x.candidates[0].id,x.id);assert.equal(x.profile.axes.length,10);assert.ok(x.secondary.length<=2);assert.ok(x.candidates.every((v,i)=>i===0||x.candidates[i-1].score>=v.score));}
assert.equal(M.classify({health:{...base,n:4}}).id,"pending");assert.equal(M.profile({health:{...base,n:4}}).coverage,0);
assert.equal(M.classify({health:base}).id,"balanced");assert.equal(M.profile({health:base}).axes[8][1],null);assert.equal(M.profile({health:base}).axes[9][1],null);
const multi=M.classify({health:{...base,gf:4,ga:3.4,lateAgainst:35,finish:.05,shotsPer:13,onTarget:.25},mode:"공식경기"});assert.ok(multi.candidates.length>=4);assert.equal(multi.secondary.length,2);
assert.ok(M.profile({health:{...base,...good},mode:"공식경기"}).coverage>=8);
assert.notEqual(M.profile({health:base,mode:"공식경기"}).axes[0][1],M.profile({health:base,mode:"감독모드"}).axes[0][1]);
assert.equal(M.classify({health:{...base,timingN:3,against:10,lateAgainst:10}}).candidates.some(x=>x.id==="late"),false);
const lineup=(start)=>Array.from({length:11},(_,i)=>({spId:start+i,spGrade:5}));
const game=(result)=>({matchInfo:[{matchDetail:{matchResult:result,matchEndType:0},shoot:{goalTotal:1,shootTotal:8},shootDetail:[{result:3,goalTime:1200}],pass:{passTry:50,crossTry:3}},{matchDetail:{matchEndType:0},shoot:{goalTotal:1,shootTotal:8},shootDetail:[{result:3,goalTime:4800}]}]});
const games=(wins)=>Array.from({length:10},(_,i)=>game(i<wins?"승":"패"));
const before=lineup(100000),after=lineup(200000),changes=[{before:{ps:before,matches:games(7)},after:{ps:after,matches:games(3)},changes:[{type:"선수 변경"},{type:"시즌 변경"}]}];
const prices=[...before.map(p=>({spId:p.spId,grade:p.spGrade,price:100,priceAt:"2026-12-01"})),...after.map(p=>({spId:p.spId,grade:p.spGrade,price:200,priceAt:"2026-12-01"}))];
const comparison=M.priceComparison(changes,prices);assert.equal(comparison.ratio,2);assert.equal(comparison.beforeWin,.7);assert.equal(comparison.afterWin,.3);assert.equal(M.priceComparison(changes,prices.slice(1)),null);assert.equal(M.priceComparison(changes,prices.map((p,i)=>i===1?{...p,priceAt:"2026-11-30"}:p)),null);
const m=M.metrics([...games(7),...games(3)],changes,prices);assert.equal(m.n,20);assert.equal(m.timingN,20);assert.equal(m.lateAgainst,20);assert.equal(m.win,.5);assert.equal(m.valueChange.ratio,2);
assert.equal(M.classify({health:{...base,timingN:3,against:10,lateAgainst:10}}).id,"balanced");
let draws=[];const nop=()=>{},ctx=new Proxy({drawImage:(...args)=>draws.push(args),createLinearGradient:()=>({addColorStop:nop}),measureText:v=>({width:String(v).length*18}),roundRect:nop},{get:(o,k)=>k in o?o[k]:nop,set:(o,k,v)=>(o[k]=v,true)});
assert.equal(M.memeTypes.length,42);assert.equal(new Set(M.memeTypes).size,42);
for(const id of ["pending","balanced",...cases.map(c=>c[0])]){assert.ok(M.memeTypes.includes(id),id);assert.ok(M.memeQuips[id],id);const n=draws.length;assert.equal(M.heroScene(ctx,id,44,176,992,432),true);assert.equal(draws.length,n+1);assert.ok(draws.at(-1)[0].url.includes("football-memes.svg"))}
const report={getContext:()=>ctx};M.draw(report,{health:{...base},n:30,win:45,record:"13승 4무 13패",mode:"공식경기",gf:1.8,ga:1.6,lines:[]});assert.equal(report.width,1080);assert.equal(report.height,1716);
assert.equal(M.types.balanced[0],"뚜렷한 유형 없음");
assert.equal(M.classify({health:{...base,timingN:30,forGoals:50,lateFor:30,decisiveLate:0}}).candidates.some(x=>x.id==="drama"),false);
const js=fs.readFileSync(path.join(__dirname,"../site/assets/js/minigames.js"),"utf8");
const w={};vm.runInNewContext(js.replace("window.FGArcade={mount};","window.FGArcade={mount,penaltyFrame,liftPlayer};"),{window:w,Image:FakeImage});
draws=[];w.FGArcade.penaltyFrame(ctx,0);assert.equal(draws.length,0);assert.ok(js.includes("function footballer("));
draws=[];w.FGArcade.liftPlayer(ctx,128,0,0,1,1,false);assert.equal(draws.length,0);assert.ok(!js.includes("gosunyang-pixel.webp"));
console.log("42 football scenes, 40 scored types, ten axes and both human player game render paths passed.");

const reportSource=fs.readFileSync(path.join(__dirname,"../site/assets/js/gosunyang.js"),"utf8");
class PixelImage {set src(v){this.url=v;this.naturalWidth=1848;this.naturalHeight=1584;this.onload?.()}}
const sandbox={module:{exports:{}},Image:PixelImage};
vm.runInNewContext(reportSource.replace("const pixelEnabled=false;","const pixelEnabled=true;"),sandbox);
const PM=sandbox.module.exports;assert.equal(PM.isReady(),false);PM.ready;assert.equal(PM.isReady(),true);
for(let i=0;i<42;i++){const id=PM.memeTypes[i],src=PM.sceneSource(id);assert.equal(src.kind,"pixel");assert.equal(src.tile,i);assert.equal(src.sx,i%7*264);assert.equal(src.sy,Math.floor(i/7)*264)}


const V2=require("../site/assets/js/match-diagnosis.js");
const mapped=V2.catalog.styles.map(x=>M.typeTiles[x.id]?.join(":")||x.art);
assert.ok(V2.catalog.styles.every(x=>M.typeTiles[x.id]||M.memeTypes.includes(x.art)));
assert.equal(new Set(mapped).size,V2.catalog.styles.length);
const winner=V2.catalog.styles.find(x=>x.id==="tackle-master");
M.loadTypeArt(winner.id);
const view=M.typeArtSource(winner.id);
assert.equal(view.sw,192);
assert.equal(view.sh,192);
assert.ok(view.src.url.includes("stadium-v2-0.png"));
const rendered=[];
ctx.fillText=s=>rendered.push(s);
const capture=ctx;
const diag={n:30,confidence:"높음",style:{...winner,n:30,score:80,short:"태클 성공률 74%",secondary:[]},
 profile:{axes:M.profile({health:base}).axes,overall:70,coverage:10,basis:"같은 경기 상대"},
 weak:[{weak:"박스 안 슈팅 허용"}],strong:[{strong:"태클 성공률 우세"}],recommendation:"수비 간격을 점검해 보세요."};
M.draw({getContext:()=>capture},{diagnosis:diag,n:30,win:30,mode:"공식경기",gf:1.2,ga:2,lines:[]});
assert.ok(rendered.includes(winner.name));
assert.ok(rendered.includes(diag.weak[0].weak));
assert.ok(rendered.includes(diag.strong[0].strong));
assert.ok(draws.at(-1)[0].url.includes("stadium-v2-0.png"));

// Each result type downloads one small picture and draws the same pixels as the atlas would.
{
 const loaded=[];
 class SceneImage {set src(v){this.url=v;loaded.push(v);const size=v.includes("/scene-")?264:v.includes("stadium-v2-")?768:0;this.naturalWidth=size;this.naturalHeight=size;if(size)this.onload?.();else this.onerror?.()}}
 const box={module:{exports:{}},Image:SceneImage,setTimeout,clearTimeout};
 vm.runInNewContext(reportSource.replace("const pixelEnabled=false;","const pixelEnabled=true;"),box);
 const S=box.module.exports;
 assert.deepEqual(loaded,[]);
 for(const style of V2.catalog.styles){
  loaded.length=0;S.prepare(style);
  const own=S.typeTiles[style.id];
  assert.ok(loaded.every(u=>u.includes(own?"/stadium-v2-":"/scene-"+S.memeTypes.indexOf(style.art)+".webp")),style.id+" "+loaded);
 }
}
console.log("Every report type loads only its own picture.");
