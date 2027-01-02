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
/* 감독모드 기준. 2026-12-30~2027-01-02 감독모드 상위 120명의 경기 2,380판에서 그 구단주 본인 카드만 모아 계산했어요(상대 팀 카드는 제외).
   SLOT_OVR: 게임의 포지션 OVR 계산식. 카드 목록의 능력치와 OVR에서 거꾸로 구했고 90%가 정확히 같고 99.7%가 ±1 안이에요.
   stats   : 그 자리 OVR이 같을 때 랭커가 더 고르는 능력치. 값은 능력치 1이 OVR 몇 점 몫인지예요.
   peak    : 골키퍼 키. [가장 좋은 최소, 최대, 벗어난 1cm당 감점]. 랭커 키퍼는 185cm 이하가 41%(전체 키퍼는 13%), 188cm 이하가 71%예요.
             상위 120명 경기에서도 185cm 이하가 선방률이 가장 높고 189~192cm가 가장 낮았어요.
   height  : [기준 cm, 1cm당 점수]. weak 는 약발 4 이상일 때 더하는 점수(공미 세 자리는 랭커 카드의 95%가 약발 4 이상).
   traits  : 카드가 원래 가진 특성의 점수. pay 는 급여 평균이에요. */
const SLOT_OVR={
 CB:{sprintspeed:.02,shortpassing:.052,ballcontrol:.042,reactions:.05,marking:.141,standingtackle:.161,interceptions:.132,heading:.104,strength:.094,jumping:.027,aggression:.069,slidingtackle:.103},
 FB:{sprintspeed:.068,acceleration:.044,shortpassing:.073,crossing:.095,ballcontrol:.067,reactions:.085,marking:.083,standingtackle:.1,interceptions:.122,heading:.038,stamina:.076,slidingtackle:.143},
 CDM:{shortpassing:.121,vision:.046,longpassing:.108,ballcontrol:.099,reactions:.071,marking:.091,standingtackle:.126,interceptions:.142,strength:.036,stamina:.058,aggression:.049,slidingtackle:.049},
 CM:{finishing:.022,longshots:.043,positioning:.064,shortpassing:.152,vision:.132,longpassing:.136,dribbling:.071,ballcontrol:.131,reactions:.084,standingtackle:.051,interceptions:.052,stamina:.057},
 CAM:{sprintspeed:.029,acceleration:.039,finishing:.071,longshots:.051,positioning:.096,shortpassing:.15,vision:.141,longpassing:.044,dribbling:.132,ballcontrol:.14,agility:.025,reactions:.077},
 WM:{sprintspeed:.059,acceleration:.064,finishing:.062,positioning:.082,shortpassing:.103,vision:.072,crossing:.103,longpassing:.051,dribbling:.153,ballcontrol:.118,reactions:.077,stamina:.05},
 // 공식경기에서 선수를 다른 자리로 옮길 때 써요. 카드 2만 2천 장으로 맞춰 99.7%가 1 이내예요.
 ST:{sprintspeed:.05,acceleration:.037,finishing:.178,shotpower:.097,longshots:.028,positioning:.134,shortpassing:.051,dribbling:.069,ballcontrol:.09,reactions:.085,heading:.099,strength:.046,volleys:.025},
 CF:{sprintspeed:.051,acceleration:.046,finishing:.108,shotpower:.049,longshots:.04,positioning:.135,shortpassing:.082,vision:.082,crossing:.007,dribbling:.139,ballcontrol:.141,reactions:.094,heading:.02},
 WG:{sprintspeed:.059,acceleration:.066,finishing:.097,longshots:.038,positioning:.095,shortpassing:.089,vision:.06,crossing:.092,dribbling:.159,ballcontrol:.133,agility:.026,reactions:.077}};
const MANAGER={
 GK:{pay:19.3,saver:true,stats:{gkreflexes:.3,gkdiving:.2,reactions:.1,jumping:.05},peak:[183,185,1],traits:{"GK 적극적 크로스 수비":2.5,"강철몸":2}},
 FB:{pay:25.8,saver:true,stats:{crossing:.3,stamina:.25,dribbling:.2,acceleration:.15,sprintspeed:.1},traits:{"스피드 드리블러":2,"테크니컬 드리블러":1.5,"얼리 크로스 선호":1.5}},
 CB:{pay:29.9,stats:{standingtackle:.3,sprintspeed:.14,balance:.1,heading:.1,acceleration:.05,aggression:.05,strength:.05},height:[188,.34],traits:{"블로커":2.3,"타이탄":1.3}},
 CDM:{pay:29.7,stats:{standingtackle:.12,stamina:.08,longshots:.05,aggression:.05},height:[185,.5],traits:{"타이탄":3,"승부욕":.5,"플레이 메이커":.5,"2개의 심장":.5}},
 CM:{pay:29.8,stats:{standingtackle:.17,crossing:.08,finishing:.05,strength:.05,heading:.05,jumping:.05,stamina:.05,longshots:.04},height:[184,.22],traits:{"크로스 포쳐":4,"2개의 심장":1.5,"테크니컬 드리블러":.7}},
 CAM:{pay:31.6,stats:{finishing:.22,sprintspeed:.1,acceleration:.08,vision:.07,heading:.06,longshots:.05,strength:.04},height:[184,.34],weak:2.3,traits:{"라인 브레이커":6,"화려한 개인기":1.2,"파워 헤더":.5}},
 SAM:{pay:30.4,stats:{acceleration:.35,finishing:.3,vision:.2,shortpassing:.2,stamina:.15,agility:.1,balance:.09,longshots:.05},height:[178,-.2],weak:1.5,traits:{"라인 브레이커":6,"2개의 심장":5,"화려한 개인기":1.5,"테크니컬 드리블러":.7}}};
/* 팀 총액을 자리별로 나눠 쓰는 비율(%). 2027-01-02 감독모드 948팀의 선발 11명 가격을 팀마다 나눠 평균 냈어요.
   [팀 총액 상한(억), 비율]. FB·CB·CM·SAM 은 두 명 합계예요. 비싼 팀일수록 풀백을 줄이고 공미에 더 써요. */
const MANAGER_SHARE=[
 [60,{GK:8.5,FB:11.9,CB:16.4,CDM:7.4,CM:19.3,CAM:13.8,SAM:22.7}],
 [120,{GK:3.5,FB:10.1,CB:18.6,CDM:7.3,CM:19.6,CAM:15.9,SAM:25.2}],
 [300,{GK:2.6,FB:10.8,CB:17.8,CDM:5.7,CM:19.6,CAM:15.2,SAM:28.3}],
 [700,{GK:2.8,FB:7.7,CB:15.1,CDM:4.5,CM:18.7,CAM:19.5,SAM:31.7}],
 [Infinity,{GK:4,FB:4.1,CB:14.6,CDM:4.8,CM:16.9,CAM:28.4,SAM:27.4}]];
const managerShare=(pos,budget)=>{const role=MROLE(pos);return MANAGER_SHARE.find(([max])=>budget/1e8<max)[1][role]/(/^(FB|CB|CM|SAM)$/.test(role)?2:1)};
/* 상위 120명 가운데 그 자리에 이 카드를 쓴 구단주 수(3명 이상만). */
const RANKER_USE={
 GK:{856220901:35,300243675:21,265233306:7,848200389:7,207210257:4,517233306:4,206024630:3,280210257:3,852048940:3,866220901:3,867016254:3},
 FB:{834257711:12,834227678:10,856257711:10,863233084:10,851251805:9,291231936:8,810231936:6,848216267:5,863227678:5,885234574:5,885264846:5,291205988:4,840259584:4,846231281:4,885227678:4,834216267:3,834251805:3,840205988:3,851229880:3,863236401:3,863278773:3,866265693:3,867231591:3,878237646:3,878238009:3,878256769:3},
 CB:{866243715:29,856232580:22,866232580:17,877140601:14,863232488:12,856243715:10,877203376:9,878242453:8,861007289:7,878247263:7,878232658:6,856203376:4,868007289:4,848220440:3,861000388:3,863232580:3,866266039:3,867242453:3,868140601:3,877203574:3,883070419:3},
 CDM:{867176944:11,877001419:11,867001419:8,877246104:8,856234378:6,863248148:6,861176944:5,878208461:5,863225193:4,868001419:4,878243657:4,840191202:3,848197445:3,851210697:3,861001419:3,867238216:3},
 CM:{863225193:38,856234378:26,866237238:12,861121944:11,863234378:11,877121944:10,877239837:9,866236772:8,848226161:7,878243657:7,863212616:6,867238216:6,878244050:6,866234378:4,867000250:3,878246104:3},
 CAM:{848001625:16,848176580:9,878241651:8,877167198:7,845001625:6,881007826:6,856241084:5,877001625:5,878237034:4,878254117:4,852167198:3,856231747:3,883270203:3},
 SAM:{856246669:35,848202652:31,868230025:18,863246191:10,848184941:9,848209331:8,878243014:7,848194765:6,848208722:4,877006975:4,877208722:4,878246669:4,881015723:4,848222492:3,848226161:3,877001625:3,877028765:3,878232711:3}};
/* 랭커 105명의 감독모드 스쿼드에 실제로 장착된 특성·훈련코치에서 많이 쓴 순서예요.
   grade5 일반 특성, grade8 신규 특성, grade11 훈련 특성. 이미 가진 특성은 건너뛰고 다음 것을 권해요. */
const MANAGER_BUILD={
 GK:{grade5:["GK 침착한 1:1 수비","스위퍼 키퍼","GK 적극적 크로스 수비"],grade8:["GK 데드아이","GK 공중볼 장악"],grade11:"낮은 슛 방어",coach:["근거리 슛 방어","중거리 슛 방어","감아차기 방어"]},
 FB:{grade5:["승부욕","패스 마스터"],grade8:["2개의 심장","체이서","파이터"],grade11:"스탠딩 태클 향상",coach:["능숙한 몸싸움","재정비"]},
 CB:{grade5:["승부욕","화려한 걷어내기"],grade8:["2개의 심장","타이탄","파이터"],grade11:"티키타카 전술 이해",coach:["능숙한 몸싸움","스탠딩 태클 향상","재정비"]},
 CDM:{grade5:["승부욕","중거리 슛 선호"],grade8:["2개의 심장","타이탄","레이저 슈터"],grade11:"재정비",coach:["능숙한 몸싸움","중거리 슛 향상","재정비"]},
 CM:{grade5:["승부욕","테크니컬 드리블러"],grade8:["2개의 심장","라인 브레이커","크로스 포쳐"],grade11:"침착하게 골 찬스 만들기",coach:["능숙한 몸싸움","중거리 슛 향상","빠른 템포 공격"]},
 CAM:{grade5:["승부욕","중거리 슛 선호"],grade8:["2개의 심장","라인 브레이커","아크로바틱 피니셔"],grade11:"침착하게 골 찬스 만들기",coach:["빠른 템포 공격","능숙한 몸싸움","중거리 슛 향상"]},
 SAM:{grade5:["승부욕","중거리 슛 선호"],grade8:["2개의 심장","라인 브레이커","트릭스터"],grade11:"침착하게 골 찬스 만들기",coach:["능숙한 몸싸움","빠른 템포 공격","중거리 슛 향상"]},
 WM:{grade5:["승부욕","파워 헤더"],grade8:["2개의 심장","라인 브레이커","스피드스터"],grade11:"침착하게 골 찬스 만들기",coach:["능숙한 몸싸움","빠른 템포 공격","퍼스트 터치 후 바로 이동"]}};
/* 같은 105명의 팀 전술에서 가장 많은 값(대부분 90% 이상, 공격 폭은 73%). */
const MANAGER_TACTICS=[["수비 스타일","지속적인 압박"],["수비 폭","5"],["수비 깊이","10"],["빌드업","긴 패스"],["기회 창출","긴 패스"],["공격 폭","7"],["박스 안 인원","1"],["코너킥·프리킥","1"],["전술 성향","매우 공격적"],["참여도","수비수 공격 1·수비 3, 미드필더 3·3"]];
const WIDE=["LB","LWB","RB","RWB","CB"],MULTI=["CDM","CM","LM","RM"]; // 박지성·하미레스처럼 풀백 자리 능력치가 되는 멀티 선수도 후보에 넣어요.
const MANAGER_FROM={CM:["CM","CDM","CAM","LM","RM"],CDM:["CDM","CM","LB","RB"],CAM:["ST","CF","CAM","LW","RW"],LAM:["LW","RW","CF","CAM","ST","CM","LM","RM"],LM:["LM","RM","LW","RW","CF","ST","CAM"],LB:[...WIDE,...MULTI],RB:[...WIDE,...MULTI]};
MANAGER_FROM.RAM=MANAGER_FROM.LAM;MANAGER_FROM.RM=MANAGER_FROM.LM;
const isManager=o=>o?.game==="manager";
const MROLE=p=>p==="GK"||p==="CB"||p==="CDM"||p==="CM"||p==="CAM"?p:/^[LR]W?B$/.test(p)?"FB":"SAM";
const slotName=p=>/^[LR]AM$/.test(p)?"CAM":p;
/* 이 자리에 쓸 카드 목록 파일. 감독모드는 여러 포지션 카드를 한 자리에 모아요. */
const sources=(pos,opts)=>isManager(opts)?MANAGER_FROM[pos]||[pos]:[pos];
/* 여러 포지션 목록을 합쳐요. 같은 카드는 가장 높은 포지션 OVR 한 줄만 남기고, 그 포지션을 줄 끝(16번째)에, 포지션별 OVR을 17번째에 적어요. */
function mergeRows(lists,names){
 if(lists.length<2)return lists[0]||[];
 const best=new Map();
 lists.forEach((rows,i)=>{for(const row of rows){
   const old=best.get(row[0]);
   if(old){old[17][names[i]]=row[4];if(old[4]>=row[4])continue;old[4]=row[4];old[16]=names[i];continue}
   const copy=row.slice();while(copy.length<16)copy.push(undefined);copy[16]=names[i];copy[17]={[names[i]]:row[4]};best.set(row[0],copy);
 }});
 return [...best.values()];
}
/* 그 자리에 세웠을 때의 기본 OVR. 카드에 그 포지션이 적혀 있으면 그 값, 아니면 계산식으로 구해요. 능력치를 모르면 null. */
function slotBase(pos,base,stats,keys,natural,bases){
 const name=slotName(pos);
 if(bases?.[name])return bases[name];
 if(!natural||natural===name)return base;
 const formula=SLOT_OVR[/^[LR]W?B$/.test(name)?"FB":/^[LR]M$/.test(name)?"WM":/^[LR]W$/.test(name)?"WG":name];
 if(!formula)return base;
 let sum=0;
 for(const [k,w] of Object.entries(formula)){const v=stats?.[keys.indexOf(k)];if(!(v>0))return null;sum+=w*v}
 return Math.round(sum);
}
/* 그 자리 OVR이 바탕이고, 랭커가 더 고르는 능력치·키·약발·원래 특성·랭커 사용을 OVR 점수로 바꿔 더해요. */
/* 고른 팀컬러의 랭커가 실제로 그 자리에 쓴 횟수. 팀 기록 파일(/assets/managers/team/…)의 use 목록에서 만들어요. */
let teamUse=null;
const USE_MAX=10,USE_LOG=3; // 공식경기 점수는 신특 비중이 커서 기용 점수도 그만큼 크게 줘요.
function setUsage(use,game="manager"){
 teamUse=Array.isArray(use)&&use.length?{}:null;
 for(const [role,id,,n] of teamUse?use:[]){const k=game!=="manager"?role:role==="ST"?"CAM":MROLE(role),m=teamUse[k]||={};m[id]=(m[id]||0)+n}
}
function managerQuality(pos,ovr,bonus,stats,keys,height,traits,weak,id){
 const role=MROLE(pos),m=MANAGER[role];let q=ovr;
 for(const [k,w] of Object.entries(m.stats)){const v=stats?.[keys.indexOf(k)];if(Number.isFinite(v)&&v>0)q+=w*(v+bonus-ovr)}
 if(m.height&&Number.isFinite(height)&&height>0)q+=m.height[1]*Math.max(-10,Math.min(10,height-m.height[0]));
 if(m.peak&&height>0)q-=Math.min(10,m.peak[2]*Math.max(0,m.peak[0]-height,height-m.peak[1]));
 if(m.weak&&weak>=4)q+=m.weak;
 const matched=Object.keys(m.traits).filter(t=>(traits||[]).includes(t)),used=RANKER_USE[role]?.[id]||0;
 for(const t of matched)q+=m.traits[t];
 const team=teamUse?.[role]?.[id]||0;
 return {quality:q+Math.min(2.5,Math.log1p(used)*.7)+Math.min(4,Math.log1p(team)*1.4),matched,used:Math.max(used,0),team};
}
/* 선수에게 권할 특성 3개와 훈련코치 3명. 이미 가진 특성은 건너뛰어요. */
function managerBuild(pos,traits){
 const b=MANAGER_BUILD[/^[LR]M$/.test(pos)?"WM":MROLE(pos)],pick=xs=>xs.find(t=>!(traits||[]).includes(t))||xs[0];
 const coach=b.coach.length<3?[...b.coach,/^L/.test(pos)?"좌측 수비 강화":"우측 수비 강화"]:b.coach;
 return {grade5:pick(b.grade5),grade8:pick(b.grade8),grade11:b.grade11,coach};
}
// Single standard roster allocation. Tactical style changes evaluation, never the budget profile.
const ROLE_PAY={ST:34,CAM:34,CB:33,M:29,W:29,FB:23,GK:19};
const ROLE_BP={ST:2.1,CAM:1.8,CB:1.8,M:1,W:1,FB:.35,GK:.25};
function targets(opts){
 const ps=FORMATIONS[opts.formation],w=p=>p==="CAM"?"CAM":ROLE(p);
 if(isManager(opts)){
   const of=p=>MANAGER[MROLE(p)],pays=ps.reduce((n,p)=>n+of(p).pay,0),bps=ps.reduce((n,p)=>n+managerShare(p,opts.budget),0);
   return Object.fromEntries(ps.map(p=>[p,{pay:opts.salary*of(p).pay/pays,budget:opts.budget*managerShare(p,opts.budget)/bps}]));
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
 const [id,name,season,pay,base,prices,weak,stats,teams,at,games,height,traits=[],foot={},quietGrades=0,activeGrades=null,natural=null,bases=null]=row;
 const price=prices?.[grade-1];
 if(!safe(id)||!safe(pay)||!safe(base)||!safe(price)||pay>options.salary||price>options.budget)return null;
 if(options.team&&!teams?.includes(options.team))return null;
 const wage=pos==="GK"?options.payGK:/^[LR]W?B$/.test(pos)?options.payFB:null;
 if(wage&&(pay<wage[0]||pay>wage[1]))return null;
 const bonus=BONUS[grade];
 if(bonus==null)return null;
 if(isManager(options)){
   const own=slotBase(pos,base,stats,keys,natural,bases);if(!safe(own))return null;
   const ovr=own+bonus,m=MANAGER[MROLE(pos)],{quality:fit,matched,used,team:teamUsed}=managerQuality(pos,ovr,bonus,stats,keys,height,traits,weak,id);
   // 풀백·센터백 포지션이 없는 멀티 선수는 조금 뒤로. 본업 풀백이 마땅치 않을 때 올라와요.
   const quality=fit-(MROLE(pos)==="FB"&&bases&&!WIDE.some(p=>bases[p])?1.5:0)-(/AM$|^[LR]M$/.test(pos)&&!attackTrait({traits})?8:0);
   const core=Object.keys(m.stats).map(k=>[k,stats?.[keys.indexOf(k)]]).filter(x=>Number.isFinite(x[1])&&x[1]>0).map(([k,v])=>[k,v+bonus]);
   return {id,pid:id%1000000,name,season,pay,base:own,grade,price,ovr,weak,quality,pos,natural:natural||pos,core,teams:teams||[],at,detail:core.length>0,games:Number.isInteger(games)&&games>=0?games:null,used,teamUsed,height:height||null,matched,traits,foot,stats:stats||[],prices:prices||[],quietGrades,activeGrades,quiet:isQuiet(quietGrades,grade),active:trades(quietGrades,activeGrades,grade)};
 }
 const role=ROLE(pos),group=ROLE_PROFILES[pos]||ROLE_PROFILES[role]||{},selected=options.roles?.[pos]||options.roles?.[role]||options.style,profile=group[selected]||group.balanced||{traits:[],stats:[]},tactical=[...new Set([...(STYLES[options.style]||{})[role]||[],...profile.stats])],coreKeys=[...new Set([...(CORE[pos]||[]),...tactical])];
 const vals=coreKeys.map(k=>[k,stats?.[keys.indexOf(k)]]).filter(x=>Number.isFinite(x[1])&&x[1]>0);
 const ovr=base+bonus, avg=xs=>xs.length?xs.reduce((s,x)=>s+x[1]+bonus,0)/xs.length:null;
 const mean=avg(vals.filter(x=>(CORE[pos]||[]).includes(x[0]))),style=avg(vals.filter(x=>tactical.includes(x[0])));
 const preferred=profile.traits;
 const matched=preferred.filter(t=>traits.some(x=>String(x).replace(/\s/g,"").includes(t.replace(/\s/g,""))));
 if(options.traitMode==="required"&&preferred.length&&!matched.length)return null;
 const teamUsed=teamUse?.[pos==="LWB"?"LB":pos==="RWB"?"RB":pos]?.[id]||0;
 const traitBonus=options.traitMode==="stats"?0:matched.reduce((n,t)=>n+(preferred.indexOf(t)===0?12:8),0);
 const physical=options.style==="cross"&&role==="ST"&&Number.isFinite(height)?Math.max(-2,Math.min(2,(height-180)*.1)):0;
 const roleMean=avg(vals.filter(x=>profile.stats.includes(x[0])));const quality=ovr*.40+(mean??ovr)*.25+(style??mean??ovr)*.15+(roleMean??mean??ovr)*.20+(pos!=="GK"&&Number.isFinite(weak)?(weak-3)*.65:0)+physical+Math.min(28,traitBonus)+Math.min(USE_MAX,Math.log1p(teamUsed)*USE_LOG);
 return {id,pid:id%1000000,name,season,pay,base,grade,price,ovr,weak,quality,pos,teamUsed,core:vals.map(([k,v])=>[k,v+bonus]),teams:teams||[],at,detail:vals.length>0,games:Number.isInteger(games)&&games>=0?games:null,height:height||null,matched,traits,foot,stats:stats||[],prices:prices||[],quietGrades,activeGrades,quiet:isQuiet(quietGrades,grade),active:trades(quietGrades,activeGrades,grade)};
}
/* 직접 고르거나 옮긴 선수: 예산·급여·팀컬러 조건 없이, 그 자리 OVR로 만들어요. */
const LOOSE={budget:9e15,salary:9999,team:0,payGK:null,payFB:null,traitMode:"prefer"};
function place(row,pos,grade,opts,keys){
 if(!isManager(opts)&&row[16]&&row[16]!==pos){const base=slotBase(pos,row[4],row[7],keys,row[16],row[17]);if(!safe(base))return null;row=row.slice();row[4]=base}
 return candidate(row,pos,grade,{...opts,...LOOSE},keys);
}
function score(c,mode,opts,target){
 const relative=c.price/Math.max(1,target.budget),gap=Math.abs(c.pay-target.pay);
 // Observed card games are only a card-level popularity tie-break; not grade-specific ranker use.
 const pop=c.games==null||isManager(opts)?0:Math.min(1.6,Math.log1p(c.games)*.18);
 const strength=mode==="performance"?1.14:1;
 const manager=isManager(opts)?MANAGER[MROLE(c.pos)]:null;
 const priority=manager?(/^(CAM|LAM|RAM|CB)$/.test(c.pos)?1.2:1):/^(ST|CF|CAM|CB)$/.test(c.pos)?1.2:1;
 const cost=mode==="value"?2.5:mode==="balanced"?1.2:.35;
 const saver=manager?!!manager.saver:c.pos==="GK"||/^[LR]W?B$/.test(c.pos);
 const excess=Math.max(0,c.pay-target.pay),shortage=Math.max(0,target.pay-c.pay);
 // Prefer high-pay core players and efficient fullbacks/GK without forcing a rigid per-slot cap.
 return c.quality*strength*priority+pop-cost*Math.log1p(relative)-(saver?1.15:.65)*excess-(saver?.18:.72)*shortage-gap*.12-(saver?1.5:.3)*Math.log1p(Math.max(0,relative-1));
}
/* 감독모드 골키퍼는 키가 먼저예요. 188cm 이하가 있으면 그중에서만 고르고, 없으면 가장 작은 키 쪽에서 골라요. */
const KEEPER_MAX=188;
function shortKeepers(list,pos,opts){
 if(pos!=="GK"||!isManager(opts)||!list.length)return list;
 const fair=list.filter(c=>c.height&&c.price<=opts.budget*.25),from=fair.length?fair:list;
 const min=Math.min(...from.map(c=>c.height||999)),limit=min<=KEEPER_MAX?KEEPER_MAX:min+1,short=from.filter(c=>c.height&&c.height<=limit);
 return short.length?short:list;
}
/* 감독모드 공미 세 자리는 원래 라인 브레이커나 2개의 심장을 가진 카드만 골라요. 살 수 있는 선수가 여섯 명도 안 되는 작은 팀에서만 다른 카드도 열어 주고, 그때도 8점을 깎아 뒤로 미뤄요. */
const ATTACK_TRAITS=["라인 브레이커","2개의 심장"];
const attackTrait=c=>ATTACK_TRAITS.some(t=>c.traits?.includes(t));
function slotRules(list,pos,opts){
 if(!isManager(opts))return list;
 if(pos==="GK")return shortKeepers(list,pos,opts);
 if(!/AM$|^[LR]M$/.test(pos))return list;
 const fit=list.filter(attackTrait);
 return new Set(fit.filter(c=>c.price<=opts.budget*.3).map(c=>c.pid)).size>5?fit:list;
}
/* 한 선수에게 쓸 수 있는 예산 비율. 한 명에게 몰리면 다른 자리가 약해져요.
   랭커 5명 이상이 그 자리에 쓰는 검증된 카드는 두 배까지 허용해요. */
const ONE_PLAYER={performance:.25,balanced:.2,value:.16};
/* 그 자리 목표 금액의 2.5배(풀백은 1.5배, 골키퍼는 1.8배)까지만 써요. 상한을 풀 때는 share 와 함께 늘어나요. */
const withinShare=(c,share,mode,opts,target)=>{
 const proven=c.used>=5?2:1,base=ONE_PLAYER[mode]||.2;
 return c.price<=opts.budget*share*proven&&c.price<=target.budget*(/^[LR]W?B$/.test(c.pos)?1.5:c.pos==="GK"?1.8:2.5)*share/base;
};
function unique(xs){const seen=new Set();return xs.filter(c=>{const k=c.id+":"+c.grade;if(seen.has(k))return false;seen.add(k);return true})}
function poolFor(rows,pos,opts,keys,mode,lock,ban,target,wide=false){
 const all=[];
 const grades=lock?((opts.grades.includes(lock.grade)||lock.manual===true)&&Number.isInteger(lock.grade)&&lock.grade>=1&&lock.grade<=13?[lock.grade]:[]):opts.grades;
 for(const row of rows||[]){
   if(lock&&row[0]!==lock.id)continue;
   for(const g of grades){if(!lock&&!trades(row[14]||0,row[15],g))continue;const c=candidate(row,pos,g,opts,keys);if(c&&(lock||c.active)&&(!ban||c.pid!==ban.id%1000000))all.push(c)}
 }
 if(lock)return all;
 const fit=slotRules(all,pos,opts);if(fit!==all){all.length=0;for(const c of fit)all.push(c)}
 // Retain strong cards as well as cheap/low-pay and different price bands.
 // Do not fill a squad with a severely underpowered bargain just to meet wage limits.
 // Benchmark only candidates affordable within a generous position allocation.
 let top=-Infinity;
 for(const c of all)if(c.price<=target.budget*2.5&&c.pay<=target.pay+5)top=Math.max(top,c.ovr);
 if(!Number.isFinite(top))for(const c of all)top=Math.max(top,c.ovr);
 const eligible=wide?all.slice():all.filter(c=>c.ovr>=top-12||c.matched?.length>0&&opts.traitMode!=="stats"&&!isManager(opts));
 all.length=0;for(const c of eligible)all.push(c);
 // 한 선수에게 예산이 몰리지 않게 해요. 넓은 재탐색에서는 풀어요.
 if(!wide){const fair=all.filter(c=>withinShare(c,ONE_PLAYER[mode]||.2,mode,opts,target));if(fair.length){all.length=0;for(const c of fair)all.push(c)}}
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
 const empty=slots.find(s=>!s.pool.length);if(empty)return {ok:false,reason:empty.p+" 포지션에 조건에 맞고 거래되는 카드가 없습니다. "+((empty.p==="GK"?opts.payGK:/^[LR]W?B$/.test(empty.p)?opts.payFB:null)?(empty.p==="GK"?"키퍼":"풀백")+" 급여 조건이나 ":"")+"예산, 강화 범위를 넓혀 주세요."};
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
   for(const s of beam)if(s.players.length===11){const field=s.players.filter(p=>p.pos!=="GK");const sorted=field.map(p=>p.ovr).sort((a,b)=>a-b);const median=(sorted[4]+sorted[5])/2;if(s.players.some(p=>!locks[p.slot]&&p.ovr<median-18&&!(p.pos==="GK"&&isManager(opts))))continue;finalists.push(s)}
 }
 const bestQuality=Math.max(...finalists.map(s=>s.total));
 // Try to fill all 315, without sacrificing more than 2 points per player on our score.
 const best=finalists.filter(s=>s.total>=bestQuality-22).sort((a,b)=>b.pay-a.pay||b.total-a.total||a.price-b.price)[0];
 if(!best)return {ok:false,reason:"탐색 범위에서 완성 조합을 찾지 못했습니다. 예산·급여·팀컬러·강화 조건을 조정해 주세요."};
 return spend(catalog,keys,opts,mode,{ok:true,players:best.players.sort((a,b)=>a.slot-b.slot),price:best.price,pay:best.pay,score:best.total/11,mode,targets:allocation},locks,bans);
}
/* 남은 예산으로 전력을 더 올려요. 한 명 또는 두 명을 함께 바꿔 보며 선수 점수 합이 오르는 교체만 반복해요.
   가성비형은 예산의 70%까지만 더 써요. */
function spend(catalog,keys,opts,mode,result,locks,bans){
 const share=ONE_PLAYER[mode]||.2,memo=new Map();
 result=fill(catalog,keys,opts,mode,result,locks,bans,share,2,memo);
 // 고르게 나눠 쓰고도 예산이 8% 넘게 남을 때만 몰아주기 제한을 차례로 풀어요.
 for(const [extra,penalty] of [[0,.8],[.1,.3],[.25,0]])if(mode!=="value"&&result.price<opts.budget*.92)result=fill(catalog,keys,opts,mode,result,locks,bans,share+extra,penalty,memo);
 return result;
}
function fill(catalog,keys,opts,mode,result,locks,bans,share,penalty,memo){
 const budget=mode==="value"?Math.max(result.price,Math.floor(opts.budget*.7)):opts.budget;
 const players=result.players.slice(),weight=p=>p==="GK"?1:Math.max(.5,result.targets[p].budget/(opts.budget/11)); // 점수 1점의 값어치를 자리별 목표 금액에 맞춰요. 그래야 돈이 골 넣는 자리부터 가요.
 // 그 자리 목표 금액을 넘는 돈은 두 배가 될 때마다 penalty 점씩 깎아요. 한 명의 강화 한 단계에 몇 억을 쓰기보다 나눠 쓰게 돼요.
 const worth=(c,pos)=>weight(pos)*(c.quality-penalty*Math.max(0,Math.log2(c.price/result.targets[pos].budget)));
 const field=players.filter(p=>p.pos!=="GK").map(p=>p.ovr).sort((a,b)=>a-b),floor=field[5]-8,minPay=Math.min(result.pay,opts.salary-2),cache=new Map();
 const options=i=>{
   const pos=players[i].pos,ban=bans[i],key=pos+":"+(ban?i:"");
   if(cache.has(key))return cache.get(key);
   const best=new Map();
   if(!memo.has(pos)){const all=[];for(const row of catalog[pos]||[])for(const g of opts.grades){if(!trades(row[14]||0,row[15],g))continue;const c=candidate(row,pos,g,opts,keys);if(c)all.push(c)}memo.set(pos,all)}
   for(const c of memo.get(pos)){
     if(!withinShare(c,share,mode,opts,result.targets[pos])||pos!=="GK"&&c.ovr<floor||ban&&c.pid===ban.id%1000000)continue;
     const list=best.get(c.pay)||[];list.push(c);best.set(c.pay,list);
   }
   {const ok=new Set(slotRules([...best.values()].flat(),pos,opts));for(const [k,l] of best)best.set(k,l.filter(c=>ok.has(c)))}
   // 급여별로, 더 비싸면서 점수가 낮은 카드는 버려요.
   const out=[];
   for(const list of best.values()){list.sort((a,b)=>a.price-b.price||b.quality-a.quality);let top=-Infinity;const keep=[];for(const c of list)if(c.quality>top+.05){top=c.quality;keep.push(c)}out.push(...keep.slice(-14))}
   cache.set(key,out);return out;
 };
 let price=result.price,pay=result.pay;
 for(let round=0;round<80;round++){
   let pick=null;
   const moves=players.map((old,i)=>locks[i]?[]:options(i).filter(c=>c.id!==old.id||c.grade!==old.grade).map(c=>({i,c,gain:worth(c,old.pos)-worth(old,old.pos),price:c.price-old.price,pay:c.pay-old.pay})));
   const fits=(dp,dw)=>price+dp<=budget&&pay+dw<=opts.salary&&pay+dw>=minPay;
   const free=(c,...skip)=>players.every((p,j)=>skip.includes(j)||p.pid!==c.pid);
   // 돈을 덜 쓰고 많이 오르는 교체부터 해요. 그래야 비싼 한 명 대신 여러 자리가 함께 좋아져요.
   const unit=opts.budget*.005,rate=(gain,dp)=>gain/(unit+Math.max(0,dp));
   for(const list of moves)for(const m of list)if(m.gain>.05&&rate(m.gain,m.price)>(pick?.rate??0)&&fits(m.price,m.pay)&&free(m.c,m.i))pick={gain:m.gain,rate:rate(m.gain,m.price),set:[m]};
   if(!pick){
     const short=moves.map(list=>[...list].sort((a,b)=>b.gain-a.gain).filter((m,k)=>k<45||m.price<0&&m.gain>-5&&k<400));
     for(let a=0;a<short.length;a++)for(let b=a+1;b<short.length;b++)for(const x of short[a]){
       for(const y of short[b]){
         if(x.gain+y.gain<=(pick?.gain??.05))break;
         if(x.c.pid!==y.c.pid&&fits(x.price+y.price,x.pay+y.pay)&&free(x.c,a,b)&&free(y.c,a,b))pick={gain:x.gain+y.gain,set:[x,y]};
       }
     }
   }
   if(!pick)break;
   for(const m of pick.set){players[m.i]={...m.c,slot:m.i};price+=m.price;pay+=m.pay}
 }
 return {...result,players,price,pay};
}
// Manual selection and one-slot replacement use exactly the same constraint/price rules.
function alternatives(rows,manifest,opts,mode,players,slot,query="",excludeCurrent=false,manual=false){
 const pos=FORMATIONS[opts.formation]?.[slot];if(!pos)return [];
 const other=players.filter((p,i)=>p&&i!==slot),used=new Set(other.map(p=>p.pid));
 const remainBP=manual?Infinity:opts.budget-other.reduce((n,p)=>n+p.price,0),remainPay=manual?Infinity:opts.salary-other.reduce((n,p)=>n+p.pay,0);
 const old=players[slot],norm=v=>String(v||"").toLowerCase().replace(/\s+/g,""),words=String(query).trim().split(/\s+/).filter(Boolean).map(norm);
 const target=targets(opts)[pos],keys=manifest.stats||[],out=[];
 const field=other.filter(p=>p.pos!=="GK").map(p=>p.ovr).sort((a,b)=>a-b),median=field.length>=5?field[Math.floor(field.length/2)]:null;
 for(const row of rows||[]){
   if(used.has(row[0]%1000000)||(excludeCurrent&&old&&row[0]%1000000===old.pid))continue;
   if(!words.every(w=>norm(row[1]+" "+row[2]).includes(w)))continue;
   for(const grade of opts.grades){
     const c=candidate(row,pos,grade,manual?{...opts,...LOOSE}:opts,keys);
     if(!c||!c.active&&!manual||c.price>remainBP||c.pay>remainPay)continue;
     out.push({...c,slot,weakAlternative:median!=null&&c.ovr<median-18});
   }
 }
 const listed=manual?out:slotRules(out,pos,opts);
 const mine=c=>manual&&opts.team&&c.teams.includes(opts.team)?1:0;
 const sorted=listed.sort((a,b)=>mine(b)-mine(a)||score(b,mode,opts,target)-score(a,mode,opts,target)||(b.games??-1)-(a.games??-1)||a.price-b.price||a.id-b.id);
 if(!excludeCurrent)return sorted.slice(0,80);
 // Offer different real players first, prioritizing quality and wage utilization.
 // Weaker feasible candidates are explicitly marked, never used as automatic substitutes.
 const strong=sorted.filter(c=>!c.weakAlternative),weak=sorted.filter(c=>c.weakAlternative);
 const best=strong[0],preferred=best&&!isManager(opts)?strong.filter(c=>score(c,mode,opts,target)>=score(best,mode,opts,target)-3).sort((a,b)=>b.pay-a.pay||score(b,mode,opts,target)-score(a,mode,opts,target)):[];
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
const NEW_TRAITS=["아크로바틱 피니셔","크로스 포쳐","라인 브레이커","와일드 태클러","체이서","2개의 심장","파이터","GK 빠른 반응","커맨더","GK 공중볼 장악","블로커","스피드스터","타이탄","트릭스터","레이저 슈터","프레데터","GK 데드아이"];
return {place,setUsage,NEW_TRAITS,MANAGER,MANAGER_FORMATIONS,MANAGER_TACTICS,managerBuild,sources,mergeRows,isManager,FORMATIONS,LINES,LABELS,CORE,BONUS,solve,validate,targets,gradeRange,alternatives,manualSearch,changeGrade,refineSeed};
});