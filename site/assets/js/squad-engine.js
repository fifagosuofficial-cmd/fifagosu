/* Pure, deterministic, bounded roster optimizer. All prices are snapshot BP. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.FGSquad=api})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const BONUS=[0,0,1,2,4,6,8,11,15,17,19,21,24,27];
// Layouts run from goal to attack; one source for solver and pitch.
const D4="LB CB CB RB",D3="CB CB CB",D5="LWB CB CB CB RWB";
const SHAPES={
"4231":[D4,"CDM CDM","LM CAM RM","ST"],
"4231-2":[D4,"CDM CDM","CAM CAM CAM","ST"],
"4222":[D4,"CDM CDM","CAM CAM","ST ST"],
"4123":[D4,"CDM","CM CM","LW ST RW"],
"433":[D4,"CM CDM CM","LW ST RW"],
"433-2":[D4,"CDM","CM CM","LW ST RW"],
"433-3":[D4,"CDM CDM","CM","LW ST RW"],
"433-4":[D4,"CM CM","CAM","LW ST RW"],
"433-5":[D4,"CDM","CM CM","LW CF RW"],
"442":[D4,"LM CM CM RM","ST ST"],
"442-2":[D4,"LM CDM CDM RM","ST ST"],
"4132":[D4,"CDM","LM CM RM","ST ST"],
"4141":[D4,"CDM","LM CM CM RM","ST"],
"424":[D4,"CM CM","LW ST ST RW"],
"4312":[D4,"CM CM CM","CAM","ST ST"],
"4321":[D4,"CM CM CM","CF CF","ST"],
"41212":[D4,"CDM","LM RM","CAM","ST ST"],
"4411":[D4,"LM CM CM RM","CF","ST"],
"451":[D4,"CM","LM CAM CAM RM","ST"],
"42211":[D4,"CDM CDM","LM RM","CAM","ST"],
"4213":[D4,"CDM CDM","CAM","LW ST RW"],
"3412":[D3,"LM CM CM RM","CAM","ST ST"],
"3142":[D3,"CDM","LM CM CM RM","ST ST"],
"343":[D3,"LM CM CM RM","LW ST RW"],
"343-2":[D3,"CDM","LM CAM RM","LW ST RW"],
"31213":[D3,"CDM","CM CM","CAM","LW ST RW"],
"32212":[D3,"CDM CDM","LM RM","CAM","ST ST"],
"3232":[D3,"CDM CDM","LM CAM RM","ST ST"],
"5212":[D5,"CM CM","CAM","ST ST"],
"523":[D5,"CM CM","LW ST RW"],
"541":[D5,"LM CM CM RM","ST"],
"532":[D5,"CM CM CM","ST ST"],
"51211":[D5,"CDM","CM CM","CAM","ST"],
"41230":[D4,"CDM","CM CM","LAM CAM RAM"],
"41410":[D4,"CDM","LM CM CM RM","CAM"]};
const FORMATIONS={},LINES={};
for(const [id,shape] of Object.entries(SHAPES)){
 const rows=[["GK"],...shape.map(s=>s.split(" "))];let i=0;
 FORMATIONS[id]=rows.flat();LINES[id]=rows.map(row=>row.map(()=>i++)).reverse();
}
// Retain the original 433 slot ordering for saved squads.
LINES["433"]=[[8,9,10],[5,7],[6],[1,2,3,4],[0]];
// 감독모드 전용(최전방 공격수 없이 공미로 끝나는 전술). 일반 추천 목록에는 넣지 않아요.
const MANAGER_FORMATIONS=["41230","41410"];
const LABELS=Object.fromEntries(Object.keys(SHAPES).map(k=>[k,MANAGER_FORMATIONS.includes(k)?k.split("").join("-"):k.split("-")[0].split("").join("-")+(k.includes("-")?" ("+k.split("-")[1]+")":"")]));
const gradeRange=(min,max)=>Number.isInteger(min)&&Number.isInteger(max)&&min>=1&&max<=13&&min<=max?Array.from({length:max-min+1},(_,i)=>min+i):[];
const CORE={GK:["gkdiving","gkhandling","gkreflexes","gkpositioning"],CB:["sprintspeed","marking","standingtackle","interceptions","heading","strength"],LB:["sprintspeed","acceleration","standingtackle","interceptions","stamina","crossing"],RB:["sprintspeed","acceleration","standingtackle","interceptions","stamina","crossing"],CDM:["interceptions","standingtackle","strength","shortpassing","stamina"],CM:["shortpassing","longpassing","vision","ballcontrol","stamina"],CAM:["vision","shortpassing","dribbling","finishing","longshots"],LM:["sprintspeed","acceleration","crossing","dribbling","stamina"],RM:["sprintspeed","acceleration","crossing","dribbling","stamina"],LW:["sprintspeed","acceleration","dribbling","finishing","crossing"],RW:["sprintspeed","acceleration","dribbling","finishing","crossing"],ST:["finishing","positioning","shotpower","sprintspeed","strength"]};
// Position-specific tactical roles, not a generic OVR sort. Weights are initial heuristics.
const STYLES={
 balanced:{},speed:{ST:["sprintspeed","acceleration","positioning","finishing"],W:["sprintspeed","acceleration","dribbling","agility"],M:["shortpassing","vision","longpassing"],FB:["sprintspeed","acceleration","stamina"],CB:["sprintspeed","acceleration","marking"]},
 pass:{ST:["shortpassing","ballcontrol","positioning","finishing"],W:["shortpassing","ballcontrol","agility","dribbling"],M:["shortpassing","longpassing","vision","ballcontrol","composure","agility"],FB:["shortpassing","ballcontrol","stamina"],CB:["shortpassing","longpassing","composure"]},
 longshot:{ST:["longshots","shotpower","finishing","curve"],W:["longshots","shotpower","curve","dribbling"],M:["longshots","shotpower","curve","vision"],FB:["shortpassing","stamina"],CB:["marking","interceptions","strength"]},
 cross:{ST:["heading","jumping","positioning","strength","finishing"],W:["crossing","curve","acceleration","sprintspeed"],M:["longpassing","vision","crossing"],FB:["crossing","curve","stamina","sprintspeed"],CB:["heading","jumping","marking","strength"]},
 press:{ST:["stamina","aggression","acceleration","positioning"],W:["stamina","acceleration","aggression","interceptions"],M:["stamina","aggression","interceptions","standingtackle"],FB:["stamina","interceptions","sprintspeed"],CB:["acceleration","interceptions","marking","strength"]},
 counter:{ST:["sprintspeed","positioning","finishing","strength"],W:["sprintspeed","acceleration","dribbling"],M:["interceptions","longpassing","vision","shortpassing"],FB:["sprintspeed","standingtackle","interceptions"],CB:["sprintspeed","marking","strength","interceptions"]},
 defense:{M:["interceptions","standingtackle","strength","stamina"],FB:["marking","standingtackle","sprintspeed","stamina"],CB:["marking","standingtackle","strength","heading","interceptions"],GK:["gkreflexes","gkdiving","gkpositioning"]},
 attack:{ST:["finishing","positioning","shotpower","acceleration"],W:["finishing","dribbling","sprintspeed"],M:["vision","shortpassing","longshots"]},value:{}};
CORE.LAM=CORE.RAM=CORE.CAM;CORE.CF=CORE.ST;CORE.LWB=CORE.LB;CORE.RWB=CORE.RB;
const ROLE=p=>p==="GK"?"GK":p==="CB"?"CB":/^[LR]W?B$/.test(p)?"FB":/^[LR][MW]$/.test(p)?"W":/^(ST|CF)$/.test(p)?"ST":"M";
/* 감독모드 기준. 2026-12-31~2027-01-02 감독모드 랭킹 120위 안 구단주의 최근 경기 1,081경기(4-1-2-3-0 선발 1,848팀)에서 계산했어요.
   from  : 그 자리에 실제로 쓰는 카드의 원래 포지션. 가운데 공미의 73%가 ST, 양옆 공미는 윙어·CF·공미예요.
   stats : 같은 자리·같은 OVR 카드보다 높은 능력치와 그 차이(표준편차). height 는 그 자리에서 키가 중요할 때만 [기준 cm, 1cm당 점수].
   traits: 전체 카드보다 눈에 띄게 많이 쓰는 기본 특성. pay·bp 는 급여 평균과 선수 가격 중앙값의 비율이에요.
   약발은 어느 자리에서도 차이가 없어 점수에 넣지 않아요. */
const MANAGER={
 GK:{pay:20.7,bp:5,saver:true,stats:{gkreflexes:.41,gkdiving:.12,reactions:.11},traits:["강철몸","GK 적극적 크로스 수비","스위퍼 키퍼"]},
 FB:{pay:25.8,bp:12,saver:true,stats:{crossing:.75,stamina:.72,dribbling:.7,acceleration:.59,sprintspeed:.52,shortpassing:.44},traits:["스피드 드리블러","테크니컬 드리블러","얼리 크로스 선호"]},
 CB:{pay:29.8,bp:23,stats:{sprintspeed:.44,strength:.29,heading:.27,acceleration:.21,standingtackle:.11},height:[188,.3],traits:["블로커","파워 헤더","타이탄"]},
 CDM:{pay:29.8,bp:13,saver:true,stats:{stamina:.67,longshots:.54,aggression:.47,standingtackle:.44,vision:.43,shortpassing:.42,shotpower:.41},height:[185,.15],traits:["승부욕","2개의 심장","플레이 메이커"]},
 CM:{pay:29.9,bp:46,stats:{standingtackle:.71,strength:.7,jumping:.68,heading:.67,interceptions:.66,marking:.65,stamina:.59,longpassing:.27},height:[184,.2],traits:["2개의 심장","크로스 포쳐","파워 헤더","강철몸"]},
 CAM:{pay:31.7,bp:86,stats:{sprintspeed:.79,acceleration:.6,finishing:.48,stamina:.35,positioning:.33,jumping:.29,volleys:.29},height:[184,.2],traits:["라인 브레이커","스피드 드리블러"]},
 SAM:{pay:30.4,bp:72,stats:{stamina:.86,acceleration:.58,standingtackle:.56,interceptions:.55,agility:.48,balance:.47,shortpassing:.45,crossing:.43},traits:["라인 브레이커","2개의 심장","테크니컬 드리블러"]}};
const MANAGER_FROM={CM:["CM","CDM","CAM"],CDM:["CDM","CM"],CAM:["ST","CF","CAM"],LAM:["LW","RW","CF","CAM","ST"],LM:["LM","RM","LW","RW","CAM"],LB:["LB","LWB"],RB:["RB","RWB"]};
MANAGER_FROM.RAM=MANAGER_FROM.LAM;MANAGER_FROM.RM=MANAGER_FROM.LM;
const isManager=o=>o?.game==="manager";
const MROLE=p=>p==="GK"||p==="CB"||p==="CDM"||p==="CM"||p==="CAM"?p:/^[LR]W?B$/.test(p)?"FB":"SAM";
/* 이 자리에 쓸 카드 목록 파일. 감독모드는 여러 포지션 카드를 한 자리에 모아요. */
const sources=(pos,opts)=>isManager(opts)?MANAGER_FROM[pos]||[pos]:[pos];
/* 여러 포지션 목록을 합쳐요. 같은 카드는 가장 높은 포지션 OVR 한 줄만 남기고, 그 포지션을 줄 끝(16번째)에 적어요. */
function mergeRows(lists,names){
 if(lists.length<2)return lists[0]||[];
 const best=new Map();
 lists.forEach((rows,i)=>{for(const row of rows){const old=best.get(row[0]);if(old&&old[4]>=row[4])continue;const copy=row.slice();while(copy.length<16)copy.push(undefined);copy[16]=names[i];best.set(row[0],copy)}});
 return [...best.values()];
}
const MANAGER_WEIGHT=Object.fromEntries(Object.entries(MANAGER).map(([k,v])=>[k,Object.values(v.stats).reduce((a,b)=>a+b,0)]));
/* OVR이 바탕이고, 랭커가 고르는 능력치가 OVR보다 얼마나 높은지·키·기본 특성을 더해요. */
function managerQuality(pos,ovr,bonus,stats,keys,height,traits){
 const m=MANAGER[MROLE(pos)],role=MROLE(pos);let edge=0,seen=0;
 for(const [k,w] of Object.entries(m.stats)){const v=stats?.[keys.indexOf(k)];if(Number.isFinite(v)&&v>0){edge+=w*(v+bonus-ovr);seen+=w}}
 const tall=m.height&&Number.isFinite(height)&&height>0?Math.max(-3,Math.min(2,(height-m.height[0])*m.height[1])):0;
 const matched=m.traits.filter(t=>(traits||[]).includes(t));
 return {quality:ovr+(seen?edge/MANAGER_WEIGHT[role]*.45:0)+tall+Math.min(5,matched.reduce((n,t)=>n+(t===m.traits[0]?3:1.5),0)),matched};
}
// Single standard roster allocation. Tactical style changes evaluation, never the budget profile.
const ROLE_PAY={ST:34,CAM:34,CB:33,M:29,W:29,FB:23,GK:19};
const ROLE_BP={ST:2.1,CAM:1.8,CB:1.8,M:1,W:1,FB:.35,GK:.25};
function targets(opts){
 const ps=FORMATIONS[opts.formation],w=p=>p==="CAM"?"CAM":ROLE(p);
 if(isManager(opts)){
   const of=p=>MANAGER[MROLE(p)],pays=ps.reduce((n,p)=>n+of(p).pay,0),bps=ps.reduce((n,p)=>n+of(p).bp,0);
   return Object.fromEntries(ps.map(p=>[p,{pay:opts.salary*of(p).pay/pays,budget:opts.budget*of(p).bp/bps}]));
 }
 const sum=ps.reduce((n,p)=>n+ROLE_PAY[w(p)],0),bp=ps.reduce((n,p)=>n+ROLE_BP[w(p)],0);
 return Object.fromEntries(ps.map(p=>[p,{pay:opts.salary*ROLE_PAY[w(p)]/sum,budget:opts.budget*ROLE_BP[w(p)]/bp}]));
}
// 추천은 거래되는 카드만: 거래 드묾 표시가 없고, 가격이 3일에 한 번꼴로 움직이며 최근 7일 안에도 움직인 강화(crawler/fg_index.py active).
// 직접 고르거나 고정한 카드만 예외예요.
const isQuiet=(mask,grade)=>!!(mask>>(grade-1)&1);
const trades=(quiet,active,grade)=>!isQuiet(quiet,grade)&&(active==null||isQuiet(active,grade));
function safe(n){return Number.isSafeInteger(n)&&n>0}
const ROLE_PROFILES={"ST":{"balanced":{"traits":["크로스 포쳐","라인 브레이커","아크로바틱"],"stats":["finishing","positioning","strength"]},"cross":{"traits":["타이탄","크로스 포쳐","아크로바틱"],"stats":["heading","jumping","strength"]},"speed":{"traits":["라인 브레이커","크로스 포쳐","스피드스터"],"stats":["sprintspeed","acceleration","positioning"]},"finish":{"traits":["아크로바틱","크로스 포쳐"],"stats":["finishing","shotpower","volleys"]},"link":{"traits":["트릭스터","라인 브레이커"],"stats":["shortpassing","ballcontrol","vision"]}},"W":{"balanced":{"traits":["스피드스터","트릭스터","라인 브레이커"],"stats":["sprintspeed","acceleration","dribbling"]},"dribble":{"traits":["트릭스터","스피드스터"],"stats":["dribbling","agility","balance"]},"cross":{"traits":["스피드스터","커맨더"],"stats":["crossing","curve","sprintspeed"]},"inside":{"traits":["라인 브레이커","트릭스터"],"stats":["positioning","finishing","acceleration"]}},"CAM":{"balanced":{"traits":["커맨더","트릭스터"],"stats":["vision","shortpassing","ballcontrol"]},"dribble":{"traits":["트릭스터","스피드스터"],"stats":["dribbling","agility","ballcontrol"]},"shot":{"traits":["레이저 슈터","트릭스터"],"stats":["longshots","shotpower","curve"]},"inside":{"traits":["라인 브레이커","크로스 포쳐"],"stats":["positioning","finishing","acceleration"]}},"CM":{"balanced":{"traits":["2개의 심장","파이터","레이저 슈터"],"stats":["stamina","shortpassing","interceptions"]},"pass":{"traits":["커맨더","2개의 심장"],"stats":["shortpassing","longpassing","vision"]},"attack":{"traits":["레이저 슈터","라인 브레이커"],"stats":["longshots","finishing","positioning"]},"defense":{"traits":["파이터","블로커"],"stats":["interceptions","standingtackle","strength"]}},"CDM":{"balanced":{"traits":["파이터","블로커","와일드 태클러"],"stats":["interceptions","standingtackle","marking"]},"physical":{"traits":["파이터","와일드 태클러"],"stats":["strength","aggression","stamina"]},"pass":{"traits":["커맨더","2개의 심장"],"stats":["shortpassing","longpassing","vision"]},"attack":{"traits":["레이저 슈터","커맨더","파이터"],"stats":["longshots","shortpassing","interceptions"]}},"CB":{"balanced":{"traits":["체이서","프레데터","파이터"],"stats":["sprintspeed","acceleration","marking"]},"physical":{"traits":["파이터","와일드 태클러","블로커"],"stats":["strength","heading","jumping"]},"defense":{"traits":["블로커","와일드 태클러","체이서"],"stats":["marking","interceptions","standingtackle"]},"pass":{"traits":["커맨더","체이서"],"stats":["shortpassing","longpassing","composure"]}},"FB":{"balanced":{"traits":["체이서","파이터","블로커"],"stats":["standingtackle","interceptions","marking"]},"attack":{"traits":["스피드스터","2개의 심장"],"stats":["stamina","acceleration","crossing"]},"speed":{"traits":["스피드스터","체이서"],"stats":["sprintspeed","acceleration","stamina"]},"cross":{"traits":["커맨더","스피드스터"],"stats":["crossing","curve","longpassing"]}}};
function candidate(row,pos,grade,options,keys){
 const [id,name,season,pay,base,prices,weak,stats,teams,at,games,height,traits=[],foot={},quietGrades=0,activeGrades=null,natural=null]=row;
 const price=prices?.[grade-1];
 if(!safe(id)||!safe(pay)||!safe(base)||!safe(price)||pay>options.salary||price>options.budget)return null;
 if(options.team&&!teams?.includes(options.team))return null;
 const bonus=BONUS[grade];
 if(bonus==null)return null;
 if(isManager(options)){
   const ovr=base+bonus,m=MANAGER[MROLE(pos)],{quality,matched}=managerQuality(pos,ovr,bonus,stats,keys,height,traits);
   const core=Object.keys(m.stats).map(k=>[k,stats?.[keys.indexOf(k)]]).filter(x=>Number.isFinite(x[1])&&x[1]>0).map(([k,v])=>[k,v+bonus]);
   return {id,pid:id%1000000,name,season,pay,base,grade,price,ovr,weak,quality,pos,natural:natural||pos,core,teams:teams||[],at,detail:core.length>0,games:Number.isInteger(games)&&games>=0?games:null,height:height||null,matched,traits,foot,stats:stats||[],prices:prices||[],quietGrades,activeGrades,quiet:isQuiet(quietGrades,grade),active:trades(quietGrades,activeGrades,grade)};
 }
 const role=ROLE(pos),group=ROLE_PROFILES[pos]||ROLE_PROFILES[role]||{},selected=options.roles?.[pos]||options.roles?.[role]||options.style,profile=group[selected]||group.balanced||{traits:[],stats:[]},tactical=[...new Set([...(STYLES[options.style]||{})[role]||[],...profile.stats])],coreKeys=[...new Set([...(CORE[pos]||[]),...tactical])];
 const vals=coreKeys.map(k=>[k,stats?.[keys.indexOf(k)]]).filter(x=>Number.isFinite(x[1])&&x[1]>0);
 const ovr=base+bonus, avg=xs=>xs.length?xs.reduce((s,x)=>s+x[1]+bonus,0)/xs.length:null;
 const mean=avg(vals.filter(x=>(CORE[pos]||[]).includes(x[0]))),style=avg(vals.filter(x=>tactical.includes(x[0])));
 const preferred=profile.traits;
 const matched=preferred.filter(t=>traits.some(x=>String(x).replace(/\s/g,"").includes(t.replace(/\s/g,""))));
 if(options.traitMode==="required"&&preferred.length&&!matched.length)return null;
 const traitBonus=options.traitMode==="stats"?0:matched.reduce((n,t)=>n+(preferred.indexOf(t)===0?12:8),0);
 const physical=options.style==="cross"&&role==="ST"&&Number.isFinite(height)?Math.max(-2,Math.min(2,(height-180)*.1)):0;
 const roleMean=avg(vals.filter(x=>profile.stats.includes(x[0])));const quality=ovr*.40+(mean??ovr)*.25+(style??mean??ovr)*.15+(roleMean??mean??ovr)*.20+(pos!=="GK"&&Number.isFinite(weak)?(weak-3)*.65:0)+physical+Math.min(28,traitBonus);
 return {id,pid:id%1000000,name,season,pay,base,grade,price,ovr,weak,quality,pos,core:vals.map(([k,v])=>[k,v+bonus]),teams:teams||[],at,detail:vals.length>0,games:Number.isInteger(games)&&games>=0?games:null,height:height||null,matched,traits,foot,stats:stats||[],prices:prices||[],quietGrades,activeGrades,quiet:isQuiet(quietGrades,grade),active:trades(quietGrades,activeGrades,grade)};
}
function score(c,mode,opts,target){
 const relative=c.price/Math.max(1,target.budget),gap=Math.abs(c.pay-target.pay);
 // Observed card games are only a card-level popularity tie-break; not grade-specific ranker use.
 const pop=c.games==null?0:Math.min(1.6,Math.log1p(c.games)*.18);
 const strength=mode==="performance"?1.14:1;
 const manager=isManager(opts)?MANAGER[MROLE(c.pos)]:null;
 const priority=manager?(/^(CAM|LAM|RAM|CB)$/.test(c.pos)?1.2:1):/^(ST|CF|CAM|CB)$/.test(c.pos)?1.2:1;
 const cost=mode==="value"?2.5:mode==="balanced"?1.2:.35;
 const saver=manager?!!manager.saver:c.pos==="GK"||/^[LR]W?B$/.test(c.pos);
 const excess=Math.max(0,c.pay-target.pay),shortage=Math.max(0,target.pay-c.pay);
 // Prefer high-pay core players and efficient fullbacks/GK without forcing a rigid per-slot cap.
 return c.quality*strength*priority+pop-cost*Math.log1p(relative)-(saver?1.15:.65)*excess-(saver?.18:.72)*shortage-gap*.12-(saver?1.5:.3)*Math.log1p(Math.max(0,relative-1));
}
function unique(xs){const seen=new Set();return xs.filter(c=>{const k=c.id+":"+c.grade;if(seen.has(k))return false;seen.add(k);return true})}
function poolFor(rows,pos,opts,keys,mode,lock,ban,target,wide=false){
 const all=[];
 const grades=lock?((opts.grades.includes(lock.grade)||lock.manual===true)&&Number.isInteger(lock.grade)&&lock.grade>=1&&lock.grade<=13?[lock.grade]:[]):opts.grades;
 for(const row of rows||[]){
   if(lock&&row[0]!==lock.id)continue;
   for(const g of grades){const c=candidate(row,pos,g,opts,keys);if(c&&(lock||c.active)&&(!ban||c.pid!==ban.id%1000000))all.push(c)}
 }
 if(lock)return all;
 // Retain strong cards as well as cheap/low-pay and different price bands.
 // Do not fill a squad with a severely underpowered bargain just to meet wage limits.
 // Benchmark only candidates affordable within a generous position allocation.
 let top=-Infinity;
 for(const c of all)if(c.price<=target.budget*2.5&&c.pay<=target.pay+5)top=Math.max(top,c.ovr);
 if(!Number.isFinite(top))for(const c of all)top=Math.max(top,c.ovr);
 const eligible=wide?all.slice():all.filter(c=>c.ovr>=top-12||c.matched?.length>0&&opts.traitMode!=="stats"&&!isManager(opts));
 all.length=0;for(const c of eligible)all.push(c);
 const byScore=(a,b)=>score(b,mode,opts,target)-score(a,mode,opts,target)||(b.games??-1)-(a.games??-1)||a.price-b.price||a.id-b.id;
 all.sort(byScore);
 const buckets=new Map();
 for(const c of all){const k=c.pay+":"+Math.floor(Math.log10(c.price)*2);const a=buckets.get(k)||[];if(a.length<2){a.push(c);buckets.set(k,a)}}
 const diverse=[...buckets.values()].flat().sort(byScore).slice(0,110);
 const cheap=[...all].sort((a,b)=>a.price-b.price||b.quality-a.quality).slice(0,32);
 const wage=[...all].sort((a,b)=>a.pay-b.pay||b.quality-a.quality).slice(0,32);
 const lowWage=new Map();for(const c of all)if(!lowWage.has(c.pay))lowWage.set(c.pay,c);
 const bestByPlayer=new Map();for(const c of all)if(!bestByPlayer.has(c.pid))bestByPlayer.set(c.pid,c);
 if(wide){
 const budgetByPlayer=new Map(),payByPlayer=new Map();
 for(const c of all){if(!budgetByPlayer.has(c.pid)||c.price<budgetByPlayer.get(c.pid).price)budgetByPlayer.set(c.pid,c);if(!payByPlayer.has(c.pid)||c.pay<payByPlayer.get(c.pid).pay)payByPlayer.set(c.pid,c)}
 const cheapest=[...budgetByPlayer.values()].sort((a,b)=>a.price-b.price||b.quality-a.quality).slice(0,70);
 const lowPay=[...payByPlayer.values()].sort((a,b)=>a.pay-b.pay||b.quality-a.quality).slice(0,50);
 return unique([...all.slice(0,90),...[...bestByPlayer.values()].slice(0,110),...diverse,...cheapest,...lowPay,...lowWage.values()]);
 }
 return unique([...all.slice(0,70),...[...bestByPlayer.values()].slice(0,70),...diverse,...cheap,...wage,...lowWage.values()]);
}
function solve(catalog,manifest,opts,mode="balanced",locks={},bans={},wide=false){
 const positions=FORMATIONS[opts.formation];
 if(!positions||!safe(opts.budget)||!safe(opts.salary)||!Array.isArray(opts.grades)||!opts.grades.length||opts.grades.some(g=>!Number.isInteger(g)||g<1||g>13))return {ok:false,reason:"입력 조건을 확인해 주세요."};
 const keys=manifest.stats||[],allocation=targets(opts);
 const poolCache=new Map();
 const slots=positions.map((p,i)=>{
   const lock=locks[i],ban=bans[i],k=p;
   let pool;
   if(lock||ban)pool=poolFor(catalog[p],p,opts,keys,mode,lock,ban,allocation[p],wide);
   else{if(!poolCache.has(k))poolCache.set(k,poolFor(catalog[p],p,opts,keys,mode,null,null,allocation[p],wide));pool=poolCache.get(k)}
   return {p,i,pool};
 }).sort((a,b)=>a.pool.length-b.pool.length||a.i-b.i);
 const empty=slots.find(s=>!s.pool.length);if(empty)return {ok:false,reason:empty.p+" 포지션에 조건에 맞고 거래되는 카드가 없습니다. 예산이나 강화 범위를 넓혀 주세요."};
 const minP=Array(12).fill(0),minW=Array(12).fill(0);
 for(let i=10;i>=0;i--){minP[i]=minP[i+1]+Math.min(...slots[i].pool.map(c=>c.price));minW[i]=minW[i+1]+Math.min(...slots[i].pool.map(c=>c.pay))}
 if(minP[0]>opts.budget||minW[0]>opts.salary)return {ok:false,reason:"최소 후보 비용 또는 급여가 제한을 초과합니다."};
 const finalists=[];
 // Separate resource penalties explore different trade-offs rather than claiming global optimality.
 for(const [bpPenalty,wagePenalty] of (wide?[[8,4],[20,2],[30,0],[8,12],[2,-5]]:[[0,-5],[3,-2],[6,4],[2,8],[0,-10]])){
   let beam=[{price:0,pay:0,total:0,used:[],players:[]}];
   for(let j=0;j<11&&beam.length;j++){
     const slot=slots[j],next=[];
     for(const s of beam)for(const c of slot.pool){
       if(s.used.includes(c.pid))continue;
       const price=s.price+c.price,pay=s.pay+c.pay;
       if(!Number.isSafeInteger(price)||price+minP[j+1]>opts.budget||pay+minW[j+1]>opts.salary)continue;
       const total=s.total+score(c,mode,opts,allocation[slot.p]);
       next.push({price,pay,total,used:[...s.used,c.pid],players:[...s.players,{...c,pos:slot.p,slot:slot.i}],rank:total-bpPenalty*price/(opts.budget/11)-wagePenalty*pay/(opts.salary/11)});
     }
     next.sort((a,b)=>b.rank-a.rank||a.price-b.price);
     // Keep alternatives at different salary totals; don't let a single salary path crowd them out.
     const byPay=new Map(),kept=[];
     for(const state of next){const bucket=wide?state.pay+":"+Math.floor(state.price/(Math.max(1,opts.budget)/20)):state.pay;const n=byPay.get(bucket)||0;if(n>=5)continue;byPay.set(bucket,n+1);kept.push(state);if(kept.length>=(wide?120:64))break}
     beam=kept;
   }
   for(const s of beam)if(s.players.length===11){const field=s.players.filter(p=>p.pos!=="GK");const sorted=field.map(p=>p.ovr).sort((a,b)=>a-b);const median=(sorted[4]+sorted[5])/2;if(s.players.some(p=>!locks[p.slot]&&p.ovr<median-18))continue;finalists.push(s)}
 }
 const bestQuality=Math.max(...finalists.map(s=>s.total));
 // Try to fill all 315, without sacrificing more than 2 points per player on our score.
 const best=finalists.filter(s=>s.total>=bestQuality-22).sort((a,b)=>b.pay-a.pay||b.total-a.total||a.price-b.price)[0];
 if(!best)return {ok:false,reason:"탐색 범위에서 완성 조합을 찾지 못했습니다. 예산·급여·팀컬러·강화 조건을 조정해 주세요."};
 return {ok:true,players:best.players.sort((a,b)=>a.slot-b.slot),price:best.price,pay:best.pay,score:best.total/11,mode,targets:allocation};
}
// Manual selection and one-slot replacement use exactly the same constraint/price rules.
function alternatives(rows,manifest,opts,mode,players,slot,query="",excludeCurrent=false,manual=false){
 const pos=FORMATIONS[opts.formation]?.[slot];if(!pos)return [];
 const other=players.filter((p,i)=>p&&i!==slot),used=new Set(other.map(p=>p.pid));
 const remainBP=opts.budget-other.reduce((n,p)=>n+p.price,0),remainPay=opts.salary-other.reduce((n,p)=>n+p.pay,0);
 const old=players[slot],norm=v=>String(v||"").toLowerCase().replace(/\s+/g,""),words=String(query).trim().split(/\s+/).filter(Boolean).map(norm);
 const target=targets(opts)[pos],keys=manifest.stats||[],out=[];
 const field=other.filter(p=>p.pos!=="GK").map(p=>p.ovr).sort((a,b)=>a-b),median=field.length>=5?field[Math.floor(field.length/2)]:null;
 for(const row of rows||[]){
   if(used.has(row[0]%1000000)||(excludeCurrent&&old&&row[0]%1000000===old.pid))continue;
   if(!words.every(w=>norm(row[1]+" "+row[2]).includes(w)))continue;
   for(const grade of opts.grades){
     const c=candidate(row,pos,grade,opts,keys);
     if(!c||!c.active&&!manual||c.price>remainBP||c.pay>remainPay)continue;
     out.push({...c,slot,weakAlternative:median!=null&&c.ovr<median-18});
   }
 }
 const sorted=out.sort((a,b)=>score(b,mode,opts,target)-score(a,mode,opts,target)||(b.games??-1)-(a.games??-1)||a.price-b.price||a.id-b.id);
 if(!excludeCurrent)return sorted.slice(0,80);
 // Offer different real players first, prioritizing quality and wage utilization.
 // Weaker feasible candidates are explicitly marked, never used as automatic substitutes.
 const strong=sorted.filter(c=>!c.weakAlternative),weak=sorted.filter(c=>c.weakAlternative);
 const best=strong[0],preferred=best?strong.filter(c=>score(c,mode,opts,target)>=score(best,mode,opts,target)-3).sort((a,b)=>b.pay-a.pay||score(b,mode,opts,target)-score(a,mode,opts,target)):[];
 const seen=new Set(),recommended=[];
 for(const c of [...preferred,...strong,...weak]){
   if(seen.has(c.pid))continue;
   seen.add(c.pid);recommended.push(c);
   if(recommended.length>=10)break;
 }
 return recommended;
}
// Manual search is one result per season card, always at grade 1.
function manualSearch(rows,manifest,opts,mode,players,slot,query){
 const found=alternatives(rows,manifest,{...opts,grades:[1]},mode,players,slot,query,false,true);
 const seen=new Set();return found.filter(p=>{if(seen.has(p.id))return false;seen.add(p.id);return true});
}
// Change grade without changing the player's card, wage or position.
function changeGrade(p,grade){
 if(!p||!Number.isInteger(grade)||grade<1||grade>13)return null;
 const price=p.prices?.[grade-1];if(!safe(price))return null;
 const delta=BONUS[grade]-BONUS[p.grade];
 return {...p,grade,price,quiet:isQuiet(p.quietGrades,grade),active:trades(p.quietGrades,p.activeGrades,grade),ovr:p.base+BONUS[grade],quality:p.quality+delta,core:p.core.map(([k,v])=>[k,v+delta])};
}
function validate(result,opts,locks={}){
 if(!result?.ok||result.players?.length!==11||!FORMATIONS[opts.formation])return false;
 const ps=result.players;
 return ps.every((p,i)=>p.pos===FORMATIONS[opts.formation][i]&&safe(p.price)&&safe(p.pay)&&(opts.grades.includes(p.grade)||(locks[i]?.manual===true&&locks[i].id===p.id&&locks[i].grade===p.grade))&&(!opts.team||p.teams.includes(opts.team)))&&new Set(ps.map(p=>p.pid)).size===11&&ps.reduce((s,p)=>s+p.price,0)===result.price&&ps.reduce((s,p)=>s+p.pay,0)===result.pay&&result.price<=opts.budget&&result.pay<=opts.salary;
}

// A feasible lineup from another mode is a safe seed when heuristic search misses a mode.
// Re-evaluate it against this mode's own score; only use validated, non-weaker one-slot substitutions.
function refineSeed(catalog,manifest,opts,mode,seed,locks={},bans={}){
 const allocation=targets(opts),players=seed.players.map(p=>({...p})),value=p=>score(p,mode,opts,allocation[p.pos]);
 let changed=false;
 for(let i=0;i<players.length;i++){
  if(locks[i])continue;
  const old=players[i],found=alternatives(catalog[old.pos],manifest,opts,mode,players,i,"",false);
  const best=found.find(p=>p.pid!==old.pid&&!p.weakAlternative&&(!bans[i]||p.pid!==bans[i].id%1000000)&&value(p)>value(old)+.01);
  if(best){players[i]=best;changed=true}
 }
 const r={ok:true,players,price:players.reduce((n,p)=>n+p.price,0),pay:players.reduce((n,p)=>n+p.pay,0),score:players.reduce((n,p)=>n+value(p),0)/11,mode,targets:allocation,sharedFallback:!changed};
 return validate(r,opts,locks)?r:null;
}
return {MANAGER,MANAGER_FORMATIONS,sources,mergeRows,isManager,FORMATIONS,LINES,LABELS,CORE,BONUS,solve,validate,targets,gradeRange,alternatives,manualSearch,changeGrade,refineSeed};
});