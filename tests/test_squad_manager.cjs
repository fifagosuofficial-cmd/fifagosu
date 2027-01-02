/* 감독모드 스쿼드: 랭커가 실제로 세우는 카드(가운데 공미=ST, 양옆 공미=윙어)를 기준으로 골라요 */
const test=require("node:test"),assert=require("node:assert/strict");
const E=require("../site/assets/js/squad-engine.js");
const stats=["sprintspeed","acceleration","finishing","stamina","strength","heading","standingtackle","interceptions","crossing","dribbling","shortpassing","agility","balance","longshots","positioning","vision","longpassing","ballcontrol","reactions","marking","slidingtackle","aggression","jumping"];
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
test("height counts for centre backs; weak foot only for the attacking midfielders",()=>{
 const pick=(x,y)=>E.solve(catalog({...files,CB:[x,y,row(3,90),row(4,90)]}),manifest,opts).players.filter(p=>p.pos==="CB").sort((p,q)=>q.quality-p.quality)[0].id;
 assert.equal(pick(row(1,115,{height:192}),row(2,115,{height:178})),1);
 const pair=pos=>{const weak=row(700000005,115),strong=row(700000006,115);weak[6]=3;strong[6]=4;const cards=E.alternatives([weak,strong],manifest,opts,"balanced",Array(11).fill(null),E.FORMATIONS["41230"].indexOf(pos));return Object.fromEntries(cards.map(c=>[c.id,c.quality]))};
 for(const pos of ["CB","CM","CDM"]){const q=pair(pos);assert.equal(q[700000005],q[700000006],pos)}
 for(const pos of ["LAM","CAM","RAM"]){const q=pair(pos);assert.ok(q[700000006]>q[700000005],pos)}
});
test("a card out of position uses the OVR of the slot it plays in",()=>{
 const keys=["sprintspeed","acceleration","finishing","longshots","positioning","shortpassing","vision","longpassing","dribbling","ballcontrol","agility","reactions"],m={stats:keys,teams:[]};
 const r=row(900000003,120);r[7]=keys.map(k=>k==="shortpassing"||k==="vision"?100:110);
 const one=(rows,i=9)=>E.alternatives(rows,m,opts,"balanced",Array(11).fill(null),i)[0];
 const st=one(E.mergeRows([[r],[]],["ST","CAM"]));assert.ok(st.base<110&&st.base>104,String(st.base));assert.equal(st.ovr,st.base+15);
 const cam=r.slice();cam[4]=117;assert.equal(one(E.mergeRows([[r],[cam]],["ST","CAM"])).base,117);
});
test("the build skips traits the card already has",()=>{
 assert.equal(E.managerBuild("CM",[]).grade8,"2개의 심장");assert.equal(E.managerBuild("CM",["2개의 심장"]).grade8,"라인 브레이커");assert.equal(E.managerBuild("CAM",["2개의 심장","라인 브레이커"]).grade8,"아크로바틱 피니셔");
 assert.equal(E.managerBuild("LB",[]).coach[2],"좌측 수비 강화");assert.equal(E.managerBuild("RB",[]).coach[2],"우측 수비 강화");
 for(const f of E.MANAGER_FORMATIONS)for(const p of E.FORMATIONS[f]){const b=E.managerBuild(p,["승부욕"]);assert.equal(b.coach.length,3);assert.ok(b.grade5&&b.grade5!=="승부욕"&&b.grade8&&b.grade11)}
});
test("rarely traded cards are never recommended in manager mode",()=>{
 const f=Object.fromEntries(Object.entries(files).map(([p,rows],i)=>[p,[row(800000000+i,125,{quiet:8191}),row(810000000+i,125,{active:0}),...rows]]));
 for(const mode of ["performance","balanced","value"]){const r=E.solve(catalog(f),manifest,opts,mode);assert.ok(r.ok);assert.ok(r.players.every(p=>p.active&&!p.quiet&&p.id<800000000),mode)}
});
test("salary and budget targets follow the measured shares",()=>{
 const t=E.targets(opts),sum=k=>E.FORMATIONS["41230"].reduce((n,p)=>n+t[p][k],0);
 assert.ok(Math.abs(sum("pay")-315)<1e-8);assert.ok(Math.abs(sum("budget")-1e9)<1);assert.ok(t.CAM.budget>t.CM.budget&&t.CM.budget>t.LB.budget&&t.CAM.pay>t.GK.pay);
 const rich=E.targets({...opts,budget:1e11}),share=(x,p,b)=>x[p].budget/b;
 assert.ok(share(rich,"CAM",1e11)>share(t,"CAM",1e9)&&share(rich,"LB",1e11)<share(t,"LB",1e9));
});

test("leftover budget is spent on better cards",()=>{
 const steps=Array.from({length:13},(_,i)=>1e7*(i+1)**2),f=Object.fromEntries(Object.entries(files).map(([p,rows])=>[p,rows.map(r=>{const c=r.slice();c[5]=steps;return c})])),o={...opts,grades:[8,9,10,11,12,13],budget:1.3e10};
 const spent=m=>{const r=E.solve(catalog(f,o),manifest,o,m);assert.ok(E.validate(r,o),m);return r.price/o.budget};
 const all=["performance","balanced"].map(spent);assert.ok(all[0]>.93&&all[1]>.9,String(all));
});
test("goalkeepers up to 185cm are preferred to taller ones",()=>{
 const pick=(...h)=>E.solve(catalog({...files,GK:h.map((x,i)=>row(600000001+i,115,{height:x}))}),manifest,opts).players[0].height;
 assert.equal(pick(194,185),185);assert.equal(pick(190,188),188);assert.equal(pick(206,184),184);
 // 더 강한 큰 키퍼가 있어도 188cm 이하를 골라요. 없으면 가장 작은 키예요.
 const strong=(...xs)=>E.solve(catalog({...files,GK:xs.map(([h,b],i)=>row(600000001+i,b,{height:h}))}),manifest,opts).players[0].height;
 assert.equal(strong([196,125],[188,105]),188);assert.equal(strong([196,125],[190,105]),190);
});

test("one player does not take most of the budget unless rankers really use the card",()=>{
 const o={...opts,grades:[8],budget:1e9},star=id=>{const c=row(id,121,{height:178});c[5]=Array(13).fill(5.5e8);return c};
 const has=id=>{const r=E.solve(catalog({...files,LW:[star(id),...files.LW]},o),manifest,o,"performance");assert.ok(E.validate(r,o));return r.players.some(p=>p.id===id)};
 assert.equal(has(999000111),false);assert.equal(has(848202652),true);
});
test("money goes to the scorers before the full-backs",()=>{
 const steps=Array.from({length:13},(_,i)=>1e6*2**i),f=Object.fromEntries(Object.entries(files).map(([p,rows])=>[p,rows.map(r=>{const c=r.slice();c[5]=steps;return c})])),o={...opts,grades:[8,9,10,11,12,13],budget:8e9};
 for(const mode of ["performance","balanced"]){const r=E.solve(catalog(f,o),manifest,o,mode),sum=re=>r.players.filter(p=>re.test(p.pos)).reduce((n,p)=>n+p.price,0);
 assert.ok(sum(/AM$/)>2*sum(/^[LR]B$/),mode+" "+sum(/AM$/)+" "+sum(/^[LR]B$/))}
});

test("the three attacking midfielders own 라인 브레이커 or 2개의 심장",()=>{
 const plain=row(810000001,118,{traits:["파워 헤더"]}),runner=row(810000002,112,{traits:["라인 브레이커"]}),heart=row(810000003,112,{traits:["2개의 심장"]});
 const f={...files,ST:[plain,runner],LW:[row(810000011,118,{traits:[]}),row(810000012,112,{traits:["2개의 심장"]})],RW:[row(810000021,118,{traits:[]}),row(810000022,112,{traits:["라인 브레이커"]})],CF:[],CAM:[heart]};
 const r=E.solve(catalog(f),manifest,opts);assert.ok(r.ok);
 for(const p of r.players.filter(p=>/AM$/.test(p.pos)))assert.ok(p.traits.includes("라인 브레이커")||p.traits.includes("2개의 심장"),p.pos+p.id);
 const none=E.alternatives([plain],manifest,opts,"balanced",Array(11).fill(null),9);assert.equal(none.length,1);
});
test("multi-position players can play full-back, behind a natural one of the same strength",()=>{
 for(const p of ["CM","CDM","LM","RM"])assert.ok(E.sources("LB",opts).includes(p)&&E.sources("RB",opts).includes(p));
 const a=row(820000001,110),b=row(820000002,110),q=rows=>E.alternatives(rows,manifest,opts,"balanced",Array(11).fill(null),1);
 const full=q(E.mergeRows([[a],[]],["LB","CM"]))[0],multi=q(E.mergeRows([[],[b]],["LB","CM"]))[0];
 assert.ok(multi&&full.quality>multi.quality);
});
test("salary range for the goalkeeper and full-backs is respected",()=>{
 const pays=(pos,o)=>E.solve(catalog({...files,GK:[18,25].map((p,i)=>{const c=row(830000001+i,115,{height:184});c[3]=p;return c})}),manifest,{...opts,...o}).players?.filter(p=>p.pos===pos).map(p=>p.pay);
 assert.deepEqual(pays("GK",{payGK:[1,20]}),[18]);assert.deepEqual(pays("GK",{payGK:[24,99]}),[25]);
 assert.equal(E.solve(catalog(files),manifest,{...opts,payFB:[98,99]}).ok,false);
});

test("a ranker lineup maps to our two manager formations, others stay view-only",()=>{
 const L=require("../site/assets/js/lineup.js"),line=ids=>ids.map(n=>[n,n+1,8]);
 const a=L.formation(line([0,3,4,6,7,10,13,15,17,18,19]),E);assert.equal(a.id,"41230");
 assert.deepEqual(a.slots.map(x=>L.NAMES[x[0]]),["GK","LB","LCB","RCB","RB","CDM","LCM","RCM","LAM","CAM","RAM"]);
 const b=L.formation(line([0,2,4,6,8,10,12,13,15,16,18]),E);assert.equal(b.id,"41410");
 assert.deepEqual(b.slots.map(x=>L.NAMES[x[0]]),["GK","LWB","LCB","RCB","RWB","CDM","LM","LCM","RCM","RM","CAM"]);
 assert.equal(L.formation(line([0,3,4,6,7,9,11,17,18,19,25]),E),null);
 assert.deepEqual(L.rows(line([0,3,7,25,18])).map(r=>r.map(x=>L.NAMES[x[0]]).join(" ")),["ST","CAM","LB RB","GK"]);
});

test("cards the team's rankers really use in that role move up, and clear again",()=>{
 const rows=[row(840000001,112),row(840000002,112)],q=()=>Object.fromEntries(E.alternatives(rows,manifest,opts,"balanced",Array(11).fill(null),2).map(c=>[c.id,c.quality]));
 const before=q();E.setUsage([["CB",840000002,0,9,8],["ST",840000001,0,9,8]]);const after=q();E.setUsage(null);
 assert.equal(before[840000001],before[840000002]);assert.ok(after[840000002]>after[840000001]+2);assert.deepEqual(q(),before);
});

test("official ranker lineups map to one of our formations by their positions",()=>{
 const L=require("../site/assets/js/lineup.js"),line=ids=>ids.map(n=>[n,n+1,8]),names=x=>x.slots.map(s=>L.NAMES[s[0]]);
 const a=L.official(line([0,3,4,6,7,9,11,12,16,18,25]),E);assert.equal(a.id,"4231");assert.deepEqual(names(a),["GK","LB","LCB","RCB","RB","LDM","RDM","LM","CAM","RM","ST"]);
 const b=L.official(line([0,3,4,6,7,10,13,15,23,25,27]),E);assert.deepEqual(names(b).slice(-3),["LW","ST","RW"]);
 const c=L.official(line([0,3,4,6,7,9,11,17,18,19,25]),E);assert.ok(c);assert.equal(new Set(names(c)).size,11);
 assert.equal(L.official(line([0,3,4]),E),null);
 assert.match(L.trait("라인 브레이커"),/trait_icon_52\.png/);assert.match(L.trait("강철몸"),/trait_icon_05\.png/);assert.doesNotMatch(L.trait("없는 특성"),/img/);
 for(const t of E.NEW_TRAITS)assert.ok(L.ICONS[t],t);
});
