/* 거래 드묾 표시(AI 스쿼드·강화 순위)와 홈 지수 그래프 */
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const read=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
const E=require("../site/assets/js/squad-engine.js");
const manifest={stats:[],teams:[]};
const options={formation:"4231",budget:1e9,salary:315,team:0,grades:[5],style:"balanced",roles:{},traitMode:"stats"};
// row: id, name, season, pay, base OVR, prices, weak foot, stats, teams, at, games, height, traits, foot, quiet mask
const row=(id,base,price,mask)=>[id,"P"+id,"T",25,base,Array(13).fill(price),4,[],[],"2026-12-29",10,180,[],{},...(mask===undefined?[]:[mask])];
const catalog=build=>Object.fromEntries([...new Set(E.FORMATIONS["4231"])].map((pos,p)=>[pos,Array.from({length:6},(_,i)=>build(100000000+p*100+i,i))]));
const quietCount=r=>r.players.filter(p=>p.quiet).length;

test("rarely traded cards are never recommended, only kept when the user picks them",()=>{
 const mixed=catalog((id,i)=>row(id,110+(i%2?0:11),1e6,i%2?0:1<<4));
 const r=E.solve(mixed,manifest,options);
 assert.ok(r.ok);assert.equal(quietCount(r),0);assert.ok(E.validate(r,options));
 // The mark belongs to one grade only.
 assert.ok(E.solve(catalog((id,i)=>row(id,110+(i%2?0:1),1e6,i%2?0:1<<7)),manifest,options).players.some(p=>p.ovr===117));
 // Nothing else to offer: say so instead of filling the squad with them.
 const only=catalog(id=>row(id,110,1e6,8191)),none=E.solve(only,manifest,options);
 assert.equal(none.ok,false);assert.match(none.reason,/거래되는 카드가 없습니다/);
 // A card the user locked stays, and a manual search still finds it. Suggestions never list it.
 const id=mixed.GK[0][0],locked=E.solve(mixed,manifest,options,"balanced",{0:{id,grade:5,manual:true}});
 assert.ok(locked.ok);assert.equal(locked.players[0].id,id);assert.equal(quietCount(locked),1);
 assert.ok(E.alternatives(mixed.GK,manifest,options,"balanced",r.players,0,"",true).every(p=>!p.quiet));
 assert.ok(E.manualSearch(only.GK,manifest,options,"balanced",r.players,0,"P").length>0);
});
test("a price that only moved a few times is not recommended either",()=>{
 const withActive=(r,mask)=>{while(r.length<15)r.push(r.length===14?0:undefined);return [...r,mask]};
 const r=E.solve(catalog((id,i)=>withActive(row(id,110+(i%2?0:11),1e6,0),i%2?8191:0)),manifest,options);
 assert.ok(r.ok);assert.ok(r.players.every(p=>p.active&&p.base===110));
});
test("older catalogs without the mark behave as before",()=>{
 const r=E.solve(catalog((id,i)=>row(id,110+i,1e6)),manifest,options);
 assert.ok(r.ok);assert.equal(quietCount(r),0);
});
test("changing a grade by hand refreshes the mark",()=>{
 const p=E.solve(catalog(id=>row(id,110,1e6,1<<7)),manifest,options).players[0];
 assert.equal(p.quiet,false);assert.equal(E.changeGrade(p,8).quiet,true);assert.equal(E.changeGrade(E.changeGrade(p,8),9).quiet,false);
});
test("squad and ranking screens show the same mark with an explanation",()=>{
 const squad=read("site/assets/js/squad.js"),tip=read("site/assets/js/quiet-tip.js");
 assert.equal(squad.split("quietTag(p)").length-1,2);assert.match(squad,/data-quiet="buy" role="button" tabindex="0">거래 드묾</);
 assert.match(tip,/최근 한 달 가격이 거의 안 변해서 이 값에 /);assert.match(tip,/못 팔":"못 살"/);
 assert.match(read("site/templates/squad.html"),/quiet-tip\.js/);
 assert.match(read("site/templates/index.html"),/\{% if view=="sim"[^%]*%\}<script src="\{\{ root \}\}assets\/js\/quiet-tip\.js/);
});

function ranking(){
 const s=read("site/assets/js/sim.js"),ctx={SUCC:[100,81,64,50,26,15,7,5,4,3,2,1],MAX:13,bigImg:()=>"",bigBadge:()=>"",H:x=>x,gchip:String,currentOvr:(o,g)=>o+g};
 vm.createContext(ctx);
 for(const [a,b] of [["function calculateEffRows(","function effRows(){"],["function effLifeScore(","let effCtx="],["function effRow(","function effRender()"]])vm.runInContext(s.slice(s.indexOf(a),s.indexOf(b)),ctx);
 return ctx;
}
test("a rarely traded sale price goes last without changing any figure",()=>{
 const ctx=ranking(),prices=[1e6,3e6,9e6,...Array(10).fill(0)];
 const plain=ctx.calculateEffRows([[1,"A",110,prices],[2,"B",110,prices.map(x=>x*2)]],.4,false);
 // Card 2 is quiet at 3: only its 2→3 sale price is affected.
 const marked=ctx.calculateEffRows([[1,"A",110,prices],[2,"B",110,prices.map(x=>x*2),1<<2]],.4,false);
 const figures=rows=>JSON.stringify(Array.from(rows,r=>[r.id,r.g,r.inv,r.ret,r.rr,r.ev,r.win]));
 assert.equal(figures(marked),figures(plain));
 assert.deepEqual(Array.from(marked,r=>[r.id,r.g,r.quiet]).filter(r=>r[2]),[[2,2,true]]);
 for(const [mode,order] of [["win","score"],["win","profit"],["top","score"]]){
  const before=Array.from(ctx.effCandidateOrder(plain,mode,order),r=>r.id+":"+r.g),after=Array.from(ctx.effCandidateOrder(marked,mode,order),r=>r.id+":"+r.g);
  assert.equal(after.at(-1),"2:2");assert.deepEqual(after.slice(0,-1),before.filter(k=>k!=="2:2"));
 }
 const html=ctx.effRow({...marked.find(r=>r.quiet),mat:1},0,"win");
 assert.match(html,/성공 시 시세<i class="quiet-tag" data-quiet="sell"/);assert.ok(!ctx.effRow({...marked[0],mat:1},0,"win").includes("quiet-tag"));
});

test("the home graph shows the FG line only",()=>{
 const app=read("site/assets/js/app.js");
 for(const word of ["fgix-popular","fgPopularRows","popMark"])assert.ok(!app.includes(word),word);
 assert.ok(!read("site/templates/index.html").includes("popularIndex"));
});
