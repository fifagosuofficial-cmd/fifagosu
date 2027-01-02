/* 감독모드 스쿼드: 랭커가 실제로 세우는 카드(가운데 공미=ST, 양옆 공미=윙어)를 기준으로 골라요 */
const test=require("node:test"),assert=require("node:assert/strict");
const E=require("../site/assets/js/squad-engine.js");
const stats=["sprintspeed","acceleration","finishing","stamina","strength","heading","standingtackle","interceptions","crossing","dribbling","shortpassing","agility","balance"];
const manifest={stats,teams:[]},opts={game:"manager",formation:"41230",budget:1e9,salary:315,team:0,grades:[8],style:"balanced",roles:{},traitMode:"prefer"};
const row=(id,base,{pay=27,height=183,traits=[],v={},quiet=0,active=8191}={})=>[id,"P"+id,"T",pay,base,Array(13).fill(1e6),3,stats.map(k=>v[k]??base),[],"",10,height,traits,{},quiet,active];
const files={};[..."GK CB LB RB CDM CM CAM ST CF LM RM LW RW LWB RWB".split(" ")].forEach((p,i)=>{files[p]=Array.from({length:4},(_,j)=>row(100000000+i*100+j,110))});
const catalog=(f,o=opts)=>Object.fromEntries([...new Set(E.FORMATIONS[o.formation])].map(p=>{const n=E.sources(p,o);return [p,E.mergeRows(n.map(x=>f[x]),n)]}));
test("formations end with attacking midfielders and stay out of the normal list check",()=>{
 assert.deepEqual(E.FORMATIONS["41230"].slice(5),["CDM","CM","CM","LAM","CAM","RAM"]);
 for(const f of E.MANAGER_FORMATIONS){const o={...opts,formation:f},r=E.solve(catalog(files,o),manifest,o);assert.ok(r.ok,f+": "+r.reason);assert.ok(E.validate(r,o));assert.ok(!E.FORMATIONS[f].includes("ST"))}
});
test("a striker can take the central attacking midfield slot and wingers the sides",()=>{
 const f={...files,ST:[row(900000001,118,{height:188,traits:["라인 브레이커"]}),...files.ST],RW:[row(900000002,118,{traits:["라인 브레이커"]}),...files.RW]};
 const r=E.solve(catalog(f),manifest,opts),at=p=>r.players.find(x=>x.pos===p);
 assert.equal(at("CAM").id,900000001);assert.equal(at("CAM").natural,"ST");
 assert.ok([at("LAM").id,at("RAM").id].includes(900000002));
});
test("the same card listed in two positions appears once, at its best OVR",()=>{
 const a=row(1000001,115),b=row(1000001,120),m=E.mergeRows([[a],[b]],["CAM","ST"]);
 assert.equal(m.length,1);assert.equal(m[0][4],120);assert.equal(m[0][16],"ST");assert.equal(a.length,16);
});
test("height counts for centre backs; weak foot never does",()=>{
 const pick=(x,y)=>E.solve(catalog({...files,CB:[x,y,row(3,90),row(4,90)]}),manifest,opts).players.filter(p=>p.pos==="CB").sort((p,q)=>q.quality-p.quality)[0].id;
 assert.equal(pick(row(1,115,{height:192}),row(2,115,{height:178})),1);
 const weak=row(5,115),strong=row(6,115);weak[6]=1;strong[6]=5;
 const q=E.solve(catalog({...files,CB:[weak,strong]}),manifest,opts).players.filter(p=>p.pos==="CB");assert.equal(q[0].quality,q[1].quality);
});
test("rarely traded cards are never recommended in manager mode",()=>{
 const f=Object.fromEntries(Object.entries(files).map(([p,rows],i)=>[p,[row(800000000+i,125,{quiet:8191}),row(810000000+i,125,{active:0}),...rows]]));
 for(const mode of ["performance","balanced","value"]){const r=E.solve(catalog(f),manifest,opts,mode);assert.ok(r.ok);assert.ok(r.players.every(p=>p.active&&!p.quiet&&p.base===110),mode)}
});
test("salary and budget targets follow the measured shares",()=>{
 const t=E.targets(opts),sum=k=>E.FORMATIONS["41230"].reduce((n,p)=>n+t[p][k],0);
 assert.ok(Math.abs(sum("pay")-315)<1e-8);assert.ok(Math.abs(sum("budget")-1e9)<1);assert.ok(t.CAM.budget>t.CM.budget&&t.CM.budget>t.LB.budget&&t.CAM.pay>t.GK.pay);
});
