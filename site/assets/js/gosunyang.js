/* 고수냥 — original approved illustration atlas, no programmatically drawn character.
   Every classification uses measured match data; absent evidence never becomes a diagnosis. */
(function(root){"use strict";
const finite=Number.isFinite,ratio=(n,d)=>finite(n)&&finite(d)&&d>0?n/d:null;
const pct=v=>v==null?"—":Math.round(v*100)+"%";
const types={
 pending:["기록 부족","아직은 판단하기 이릅니다. 조금 더 뛰어보세요.","유효한 경기 기록을 더 쌓은 뒤 다시 검진하세요.","#50665d"],
 balanced:["뚜렷한 유형 없음","특정 경기 패턴이 두드러지지 않습니다.","강점을 유지하고 낮은 평가 포지션을 점검하세요.","#28775a"],
 late:["후반 와르르형","75분까지만 축구하는 계약이라도 하셨나요?","후반 수비 간격과 교체 타이밍을 점검하세요.","#a54b3c"],
 gate:["수비 자동문형","상대 공격수에게 무료 입장권을 나눠주고 있네요.","센터백 전환과 수비 간격을 먼저 점검하세요.","#a34f3a"],
 attack:["공격 몰빵형","3골 먹히면 4골 넣으면 된다는 그 전술인가요?","공격 강점을 유지하고 수비 전환을 보완하세요.","#bc6232"],
 finish:["골 결정력 실종형","슈팅은 축구인데 마무리는 럭비입니다.","박스 안 슈팅 기회와 마무리 선택을 복기하세요.","#a96e36"],
 bp:["BP 탕진형","구단가치는 올랐는데 승률이 뒷걸음질 치네요.","비용과 경기력 변화의 관계를 다시 점검하세요.","#93733e"],
 swap:["팀갈 중독형","이적시장 방문 횟수가 경기 수를 따라잡겠습니다.","스쿼드 변경 전후의 같은 수의 경기를 비교하세요.","#7d569d"],
 cross:["무한 크로스형","공이 땅에 떨어질 시간이 없네요.","크로스 외에 중앙 전개와 낮은 패스도 시도하세요.","#477e9b"],
 midfield:["중원 실종형","미드필더들 단체로 외출하셨나요?","미드필더의 평가와 패스 연결을 점검하세요.","#80734e"],
 counter:["역습 원툴형","공 뺏는 순간 상대 수비가 퇴근할 시간이네요.","역습 강점을 살리되 지공 상황도 준비하세요.","#377e83"],
 possess:["점유율 집착형","공에 소유권 등기라도 하셨나요?","점유를 슈팅 기회로 연결하는 패스를 점검하세요.","#4b8d65"],
 first:["선제골 헌납형","경기 시작 인사를 골로 하시는 편이군요.","경기 초반 수비와 선제 실점 이후 운영을 점검하세요.","#a45b6c"],
 drama:["극장골 장인형","관중들 경기 끝날 때까지 못 나가겠네요.","후반 득점 패턴은 유지하고 리드를 안정적으로 지키세요.","#7d62ad"],
 wall:["철벽 수비형","상대 공격수가 골대 구경도 못 하고 가겠네요.","낮은 실점의 강점을 유지하며 공격 효율을 높이세요.","#526d86"],
 value:["가성비 장인형","구단가치는 줄었는데 승률은 더 올랐네요.","현재 효율적인 스쿼드 운영을 유지하세요.","#55805d"],
 master:["진짜 피파고수형","이 정도면 제가 전적진단을 받아야겠네요.","좋은 경기 패턴을 유지하고 꾸준히 복기하세요.","#987431"],
 loading:["분석 중","","","#47795d"],error:["검색 오류","","","#795a52"],success:["강화 성공","","","#a77a34"],failure:["강화 실패","","","#68536b"],rise:["시세 급등","","","#388263"],fall:["시세 급락","","","#5d729b"],game:["킥킥","","","#527d4a"],notice:["운영자 공지","","","#837044"]
};
Object.assign(types,{
 bombard:["골 폭격기","상대 골키퍼가 야근 수당을 청구하겠네요.","높은 득점력을 유지하면서 경기 운영도 챙기세요.","#b76b32"],
 off:["유효슈팅 실종형","골대가 아니라 광고판과 계약하셨나요?","슈팅 각도와 유효슈팅 비율을 점검하세요.","#a65a47"],
 assassin:["한 방의 암살자","슈팅은 적게, 골은 정확하게.","좋은 슈팅 기회를 만드는 패턴을 유지하세요.","#477f61"],
 longshot:["중거리 중독형","페널티박스 안이 출입금지인가요?","중거리 외에도 박스 안 슈팅을 만들어 보세요.","#a47a3e"],
 bus:["버스 주차 전문가","골문 앞에 버스 주차 완료.","수비 강점을 유지하되 공격 전환 기회도 챙기세요.","#496f88"],
 keeper:["골키퍼 혹사형","골키퍼 혼자 근무시간이 두 배입니다.","상대의 유효슈팅 허용부터 줄여 보세요.","#836646"],
 header:["헤딩 맛집","상대 공격수들이 공중볼 뷔페를 찾았습니다.","측면 크로스 차단과 공중볼 경합을 점검하세요.","#8b5a4b"],
 tackle:["태클 난사형","공보다 잔디를 더 많이 걷어내는 중.","무리한 태클 대신 위치 선정과 차단을 우선하세요.","#8c584a"],
 cards:["카드 수집가","선수 카드보다 심판 카드가 많겠네요.","불필요한 반칙과 경고를 줄이는 플레이를 점검하세요.","#a87936"],
 defweak:["수비수 직무유기형","수비진도 관중석 티켓을 끊었나 봅니다.","수비진 역할별 기록과 포지션을 확인하세요.","#8b5b53"],
 comeback:["역전의 명수","한 골 먹혀야 시동이 걸리시는군요.","역전 패턴은 살리고 선제 실점을 줄여 보세요.","#467955"],
 hold:["선제골 사수형","한 골 먼저 넣으면 철통 보안입니다.","리드 유지 패턴을 계속 활용하세요.","#4c8272"],
 donate:["다 이긴 경기 기부형","승점 무료 나눔 행사가 열렸습니다.","리드 상황의 수비 전환과 공격 선택을 점검하세요.","#a54b3c"],
 draw:["무승부 수집가","양 팀이 사이좋게 승점을 나눕니다.","동점 상황에서 승부를 가르는 공격 패턴을 점검하세요.","#657d83"],
 close:["1골 차 장인","한 골 차면 충분하다는 실리 축구.","접전 운영의 강점을 유지하세요.","#507f65"],
 passfactory:["패스 공장장","공이 쉴 틈이 없습니다.","높은 패스 성공률을 득점 기회로 연결하세요.","#517b87"],
 passfail:["패스 배달 사고형","공이 자꾸 다른 주소로 배송됩니다.","패스 방향과 압박 상황에서의 선택을 점검하세요.","#a16a40"],
 through:["침투패스 장인","수비 뒷공간에 고속도로를 뚫으셨네요.","침투 타이밍과 패스의 강점을 유지하세요.","#377e83"],
 longpass:["택배 축구형","공이 전국 당일배송 중입니다.","롱패스가 막힐 때의 짧은 전개도 준비하세요.","#9c7a45"],
 physical:["피지컬 깡패","몸싸움에서 상대가 먼저 물러납니다.","경합 강점을 전진 패스와 연결해 보세요.","#637c54"],
 tiki:["티키타카 장인","상대는 공 구경만 하다가 끝나겠네요.","패스와 점유의 강점을 유지하세요.","#3e8661"],
 ace:["에이스 의존형","한 명이 열한 명 몫을 하는 중입니다.","득점 경로와 공격수의 기여를 분산해 보세요.","#927047"],
 ranklow:["랭커 따라하기형","같은 카드인데 경기 기록은 조금 다르네요.","같은 선수·포지션 비교에서 낮은 지표를 점검하세요.","#7d6295"],
 roller:["롤러코스터형","어제는 챔피언, 오늘은 롤러코스터.","대승과 대패 경기의 차이를 비교해 보세요.","#98654d"],
 hex:["육각형 구단주","특별히 구멍이 없는 실속 있는 팀입니다.","균형을 유지하고 가장 약한 항목부터 다듬으세요.","#437c62"]
});
types.finish[0]="슈팅 난사범";types.counter[0]="딸깍 장인";types.cross[0]="크로스 공장장";types.possess[0]="공 소유권 등기형";
types.balanced[1]="아직 눈에 띄는 특징이 없습니다.";types.ranklow[1]="같은 선수·포지션의 비교 지표가 아쉽네요.";
function priceComparison(changes,prices){
 // Compare exactly ten normal matches on each side using the same price snapshot,
 // never treat squad value as actual purchases or cash expenditure.
 const by=new Map((prices||[]).filter(p=>Number.isSafeInteger(p.price)&&p.price>0&&Number.isSafeInteger(+p.spId)&&Number.isInteger(+p.grade)&&/^\d{4}-\d{2}-\d{2}/.test(p.priceAt||"")).map(p=>[p.spId+":"+p.grade,{price:p.price,day:p.priceAt.slice(0,10)}]));
 const priced=ps=>{if(ps?.length!==11)return null;const values=ps.map(p=>by.get(p.spId+":"+p.spGrade));if(values.some(v=>!v)||new Set(values.map(v=>v.day)).size!==1)return null;const total=values.reduce((n,v)=>n+v.price,0);return Number.isSafeInteger(total)?{total,day:values[0].day}:null};
 const win=ms=>{const md=ms.map(m=>m.matchInfo?.[0]?.matchDetail);if(md.length!==10||md.some(d=>!["승","무","패"].includes(d?.matchResult)||(d.matchEndType!=null&&d.matchEndType!==0)))return null;return md.filter(d=>d.matchResult==="승").length/10};
 for(const e of changes||[]){if(e.before?.matches?.length<10||e.after?.matches?.length<10)continue;const a=priced(e.before?.ps),b=priced(e.after?.ps);if(!a||!b||a.day!==b.day||a.total===b.total)continue;const wa=win(e.before.matches.slice(-10)),wb=win(e.after.matches.slice(0,10));if(wa==null||wb==null)continue;return {ratio:b.total/a.total,beforeWin:wa,afterWin:wb,day:a.day}}
 return null;
}
function metrics(matches,changes,prices=[]){
 const rows=(matches||[]).filter(m=>{const [s,o]=m.matchInfo||[];return ["승","무","패"].includes(s?.matchDetail?.matchResult)&&[s,o].every(x=>x&&(x.matchDetail?.matchEndType==null||x.matchDetail.matchEndType===0)&&Number.isInteger(x.shoot?.goalTotal)&&x.shoot.goalTotal>=0)});
 const sum=(xs,f)=>xs.reduce((n,x)=>n+f(x),0),n=rows.length;
 const sh=rows.filter(m=>{const s=m.matchInfo[0].shoot;return finite(s.shootTotal)&&s.shootTotal>=s.goalTotal&&s.shootTotal>=0});
 const shots=sum(sh,m=>m.matchInfo[0].shoot.shootTotal),goals=sum(sh,m=>m.matchInfo[0].shoot.goalTotal);
 const timing=rows.map(m=>{const [s,o]=m.matchInfo;const g=x=>{const a=x.shootDetail;if(!Array.isArray(a))return null;const ts=a.filter(v=>v.result===3).map(v=>v.goalTime);return ts.length===x.shoot.goalTotal&&ts.every(v=>finite(v)&&v>=0&&v<=7200)?ts:null};const f=g(s),a=g(o);return f&&a?{f,a,w:s.matchDetail.matchResult==="승"}:null}).filter(Boolean);
 const decisiveLate=timing.filter(x=>x.f.some(t=>t>=4500&&!x.a.includes(t)&&x.f.filter(v=>v<t).length-x.a.filter(v=>v<t).length>=-1&&x.f.filter(v=>v<t).length-x.a.filter(v=>v<t).length<=0&&x.f.length>=x.a.length)).length;
 const against=sum(timing,x=>x.a.length),forGoals=sum(timing,x=>x.f.length),lateAgainst=sum(timing,x=>x.a.filter(t=>t>=4500).length),lateFor=sum(timing,x=>x.f.filter(t=>t>=4500).length),earlyFirst=timing.filter(x=>Math.min(...x.a)<900&&Math.min(...x.a)<Math.min(...x.f)).length;
 const cr=rows.filter(m=>{const p=m.matchInfo[0].pass;return finite(p?.crossTry)&&p.crossTry>=0&&finite(p.passTry)&&p.passTry>=p.crossTry&&p.passTry>0});
 const cross=sum(cr,m=>m.matchInfo[0].pass.crossTry),passes=sum(cr,m=>m.matchInfo[0].pass.passTry);
 const pos=rows.filter(m=>{const [s,o]=m.matchInfo;return [s,o].every(x=>finite(x.matchDetail?.possession)&&x.matchDetail.possession>=0&&x.matchDetail.possession<=100)&&Math.abs(s.matchDetail.possession+o.matchDetail.possession-100)<=2});
 const mids=rows.filter(m=>{const a=m.matchInfo[0].player;return Array.isArray(a)&&a.filter(p=>/DM$|CM$|^LM$|^RM$/.test(p.pos)&&finite(p.status?.spRating)&&p.status.spRating>0).length>=2});
 const covered=k=>k>=10&&k>=n*.8;
 const readPair=(get,min=30)=>{const rr=rows.map(m=>get(m.matchInfo[0],m.matchInfo[1])).filter(v=>Array.isArray(v)&&v.length===2&&v.every(finite)&&v[0]>=0&&v[1]>=v[0]&&v[1]>0);const den=sum(rr,v=>v[1]);return covered(rr.length)&&den>=min?sum(rr,v=>v[0])/den:null};
 const mean=(get)=>{const rr=rows.map(m=>get(m.matchInfo[0],m.matchInfo[1])).filter(v=>finite(v)&&v>=0);return covered(rr.length)?sum(rr,v=>v)/rr.length:null};
 const per=(get)=>mean(get),onTarget=readPair(x=>[x.shoot?.effectiveShootTotal,x.shoot?.shootTotal]),onFinish=readPair(x=>[x.shoot?.goalTotal,x.shoot?.effectiveShootTotal]),outside=readPair(x=>[x.shoot?.shootOutPenalty,x.shoot?.shootTotal]);
 const passRate=readPair(x=>[x.pass?.passSuccess,x.pass?.passTry],100),throughRate=readPair(x=>[x.pass?.throughPassSuccess,x.pass?.throughPassTry]),throughShare=readPair(x=>[x.pass?.throughPassTry,x.pass?.passTry],100),longShare=readPair(x=>[x.pass?.longPassTry,x.pass?.passTry],100);
 const tackleRate=readPair(x=>[x.defence?.tackleSuccess,x.defence?.tackleTry]),blockRate=readPair(x=>[x.defence?.blockSuccess,x.defence?.blockTry]);
 const duelRate=readPair(x=>{const ps=x.player||[];const rr=ps.map(p=>[p.status?.ballPossesionSuccess,p.status?.ballPossesionTry]).filter(v=>v.every(finite)&&v[0]>=0&&v[1]>=v[0]);return rr.length>=8?[sum(rr,v=>v[0]),sum(rr,v=>v[1])]:null}),aerialRate=readPair(x=>{const ps=x.player||[];const rr=ps.map(p=>[p.status?.aerialSuccess,p.status?.aerialTry]).filter(v=>v.every(finite)&&v[0]>=0&&v[1]>=v[0]);return rr.length>=8?[sum(rr,v=>v[0]),sum(rr,v=>v[1])]:null});
 const ft=x=>Math.min(...x.f),at=x=>Math.min(...x.a),led=timing.filter(x=>ft(x)<at(x)),trailed=timing.filter(x=>at(x)<ft(x)),leadAny=timing.filter(x=>x.f.some(t=>x.f.filter(v=>v<=t).length>x.a.filter(v=>v<=t).length));
 const clean=n?sum(rows,m=>+(m.matchInfo[1].shoot.goalTotal===0))/n:null,drawRate=n?sum(rows,m=>+(m.matchInfo[0].matchDetail.matchResult==="무"))/n:null;
 const close=rows.filter(m=>Math.abs(m.matchInfo[0].shoot.goalTotal-m.matchInfo[1].shoot.goalTotal)===1);
 const gd=rows.map(m=>m.matchInfo[0].shoot.goalTotal-m.matchInfo[1].shoot.goalTotal),gdMean=n?sum(gd,v=>v)/n:0,volatility=n?Math.sqrt(sum(gd,v=>(v-gdMean)**2)/n):null;
 const headRows=rows.filter(m=>Array.isArray(m.matchInfo[1].shootDetail)&&m.matchInfo[1].shootDetail.filter(x=>x.result===3).length===m.matchInfo[1].shoot.goalTotal&&m.matchInfo[1].shootDetail.filter(x=>x.result===3).every(x=>typeof x.type==="string"));
 const headGoals=sum(headRows,m=>m.matchInfo[1].shoot.goalTotal),headAgainst=covered(headRows.length)&&headGoals>=10?sum(headRows,m=>m.matchInfo[1].shootDetail.filter(x=>x.result===3&&x.type==="header").length)/headGoals:null;
 const contrib=new Map();let playerGoals=0,goalRows=0;for(const m of rows){const [x]=m.matchInfo;const ps=x.player||[],rr=ps.filter(p=>finite(p.status?.goal)&&p.status.goal>=0&&finite(p.spId));if(rr.length<8)continue;const total=sum(rr,p=>p.status.goal);if(total!==x.shoot.goalTotal)continue;goalRows++;playerGoals+=total;for(const p of rr){const k=p.spId+":"+p.spGrade;contrib.set(k,(contrib.get(k)||0)+p.status.goal)}}
 const aceShare=covered(goalRows)&&playerGoals>=20?Math.max(0,...contrib.values())/playerGoals:null;
 const recent=rows.slice().sort((a,b)=>Date.parse(b.matchDate||"")-Date.parse(a.matchDate||"")).map(m=>m.matchInfo[0].matchDetail.matchResult);let maxWin=0,maxLoss=0,wRun=0,lRun=0;for(const r of recent){wRun=r==="승"?wRun+1:0;lRun=r==="패"?lRun+1:0;maxWin=Math.max(maxWin,wRun);maxLoss=Math.max(maxLoss,lRun)}
 const extra={onTarget,onFinish,outside,passRate,throughRate,throughShare,longShare,tackleRate,blockRate,duelRate,aerialRate,clean,drawRate,volatility,headAgainst,aceShare,maxWin,maxLoss,closeN:close.length,closeWin:close.length?sum(close,m=>+(m.matchInfo[0].matchDetail.matchResult==="승"))/close.length:null,leadN:led.length,leadWin:led.length?led.filter(x=>x.w).length/led.length:null,leadAnyN:leadAny.length,leadLoss:leadAny.length?leadAny.filter(x=>x.f.length<x.a.length).length/leadAny.length:null,trailN:trailed.length,comebackWin:trailed.length?trailed.filter(x=>x.w).length/trailed.length:null,shotsPer:covered(sh.length)?shots/sh.length:null,oppOn:per((x,o)=>o.shoot?.effectiveShootTotal),oppShots:per((x,o)=>o.shoot?.shootTotal),passesPer:per(x=>x.pass?.passTry),tacklesPer:per(x=>x.defence?.tackleTry),fouls:per(x=>x.matchDetail?.foul),yellows:per(x=>x.matchDetail?.yellowCards),reds:per(x=>x.matchDetail?.redCards),throughPer:per(x=>x.pass?.throughPassSuccess)};
 return {...extra,n,win:n?sum(rows,m=>+(m.matchInfo[0].matchDetail.matchResult==="승"))/n:null,gf:n?sum(rows,m=>m.matchInfo[0].shoot.goalTotal)/n:null,ga:n?sum(rows,m=>m.matchInfo[1].shoot.goalTotal)/n:null,shN:sh.length,shots,finish:ratio(goals,shots),timingN:timing.length,against,forGoals,lateAgainst,lateFor,decisiveLate,earlyFirst,crossN:cr.length,cross,passes,posN:pos.length,pos:pos.length?sum(pos,m=>m.matchInfo[0].matchDetail.possession)/pos.length:null,changes:(changes||[]).filter(e=>e.changes?.filter(v=>v.type==="선수 변경"||v.type==="시즌 변경").length>=2).length,midN:mids.length,valueChange:priceComparison(changes,prices)};
}
// 0–100 heuristic strength, NOT probability or percentile. Mode-specific team thresholds.
// Each feature is evaluated independently. Missing metrics do not become zero.
const clamp=v=>Math.max(0,Math.min(100,v)),mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const high=(v,lo,hi)=>finite(v)?clamp(60+40*(v-lo)/(hi-lo)):null;
const low=(v,lo,hi)=>finite(v)?clamp(60+40*(lo-v)/(lo-hi)):null;
const all=(...vs)=>vs.every(finite)?Math.min(...vs):null;
const fmt=v=>finite(v)?v.toFixed(2):"—";
function profile(d){
 const m=d.health||{},dm=d.mode==="감독모드",r=d.reference||{},line=n=>d.lines?.find(x=>x.name===n)?.value;
 const refScore=(k,v,dir,fallback)=>{const b=r[k];return finite(v)&&b?.n>=30&&finite(b.avg)&&b.avg>0?clamp(75+dir*(v-b.avg)/b.avg*60):fallback};
 const scale=(v,a,b)=>finite(v)?clamp((v-a)/(b-a)*100):null;
 const weighted=xs=>{const good=xs.filter(x=>finite(x[0]));return good.length>=2?Math.round(good.reduce((a,x)=>a+x[0]*x[1],0)/good.reduce((a,x)=>a+x[1],0)):null};
 const timing=m.timingN>=10&&m.timingN>=m.n*.8;
 const v=m.valueChange,rank=d.ranker,shot=m.shN>=10&&m.shN>=m.n*.8&&m.shots>=60,poss=m.posN>=10&&m.posN>=m.n*.8;
 const axes=[
 ["공격력",weighted([[refScore("goals",m.gf,1,scale(m.gf,.3,dm?3.6:4)),55],[refScore("shots",m.shotsPer,1,scale(m.shotsPer,2,dm?15:16)),25],[refScore("on_target",m.onTarget,1,scale(m.onTarget,.25,.8)),20]])],
 ["골 결정력",weighted([[shot?refScore("finish",m.finish,1,scale(m.finish,.04,dm?.33:.36)):null,60],[scale(m.onFinish,.1,.65),40]])],
 ["수비력",weighted([[refScore("against",m.ga,-1,scale(m.ga,dm?4:4.5,.2)),50],[scale(m.clean,0,.7),20],[refScore("tackle",m.tackleRate,1,scale(m.tackleRate,.25,.9)),15],[refScore("block",m.blockRate,1,scale(m.blockRate,.25,.9)),15]])],
 ["중원 장악",weighted([[poss?scale(m.pos,35,65):null,25],[refScore("pass",m.passRate,1,scale(m.passRate,.55,.96)),40],[scale(m.duelRate,.3,.8),20],[finite(line("미드"))?line("미드"):null,15]])],
 ["공격 전개",weighted([[refScore("through",m.throughRate,1,scale(m.throughRate,.25,.85)),35],[scale(m.throughPer,0,8),25],[refScore("pass",m.passRate,1,scale(m.passRate,.55,.95)),20],[refScore("shots",m.shotsPer,1,scale(m.shotsPer,2,15)),20]])],
 ["경기 운영",timing?weighted([[m.leadN>=5?scale(m.leadWin,.2,1):null,45],[m.leadAnyN>=5?scale(m.leadLoss,.7,0):null,35],[m.closeN>=5?scale(m.closeWin,.1,.9):null,20]]):null],
 ["뒷심",timing&&m.against>=5?weighted([[scale(m.lateAgainst/m.against,.6,.05),55],[m.forGoals>=5?scale(m.lateFor/m.forGoals,.03,.4):null,20],[m.trailN>=5?scale(m.comebackWin,0,.65):null,25]]):null],
 ["안정성",m.n>=10?weighted([[scale(m.volatility,4,.4),60],[scale(m.maxLoss,8,0),20],[scale(m.win,0,.85),20]]):null],
 ["선수 활용",rank?.n>=3&&finite(rank.score)?Math.round(clamp(rank.score)):null],
 ["스쿼드 효율",v&&[v.ratio,v.beforeWin,v.afterWin].every(finite)?Math.round(clamp(65+(v.afterWin-v.beforeWin)*100-(v.ratio-1)*22)):null]
 ];
 if(!finite(m.n)||m.n<10)return {axes:axes.map(x=>[x[0],null]),overall:null,coverage:0,basis:"유효 경기 부족"};
 const rated=axes.map(x=>x[1]).filter(finite);
 return {axes,overall:rated.length>=6?Math.round(mean(rated)):null,coverage:rated.length,basis:Object.values(r).some(x=>x?.n>=30&&finite(x.avg)&&x.avg>0)?"동일 등급 수집 표본 + 자체 기준":"모드별 자체 기준"};
}
function classify(d){
 const m=d.health||{},dm=d.mode==="감독모드",style=d.style?.name,line=n=>d.lines?.find(x=>x.name===n)?.value,mid=line("미드"),atk=line("공격"),def=line("수비"),q=profile(d);
 const pick=(id,evidence,score=0)=>({id,name:types[id][0],quip:types[id][1],tip:types[id][2],color:types[id][3],evidence,score});
 if(m.n<10||![m.n,m.win,m.gf,m.ga].every(finite))return {...pick("pending","유효 경기 10개 이상 필요"),secondary:[],profile:q};
 const candidates=[],add=(id,v,e)=>{if(finite(v)&&v>=60)candidates.push(pick(id,e,Math.round(v)))};
 const timed=m.timingN>=10&&m.timingN>=m.n*.8,shot=m.shN>=10&&m.shN>=m.n*.8&&m.shots>=60,hasPos=m.posN>=10&&m.posN>=m.n*.8;
 const f=m.finish,sp=m.shotsPer,lp=m.against>=10?m.lateAgainst/m.against:null;
 add("bombard",high(m.gf,dm?2.8:3.1,4.6),"경기당 득점 "+fmt(m.gf));
 if(shot)add("finish",all(low(f,.11,.035),high(sp,8,14)),"슈팅 "+fmt(sp)+"회/경기 · 득점률 "+pct(f));
 if(shot)add("off",low(m.onTarget,.40,.19),"유효슈팅 비율 "+pct(m.onTarget));
 if(shot)add("assassin",all(low(sp,8,3),high(f,.26,.48),high(m.gf,1.3,2.8)),"슈팅 "+fmt(sp)+"회/경기 · 득점률 "+pct(f));
 if(shot)add("longshot",high(m.outside,.45,.75),"박스 밖 슈팅 "+pct(m.outside));
 if(m.crossN>=10&&m.crossN>=m.n*.8&&m.passes>=100)add("cross",all(high(m.cross/m.passes,.13,.29),high(m.cross/m.crossN,4,10)),"크로스 "+fmt(m.cross/m.crossN)+"회/경기");
 if(hasPos&&style==="역습 성향")add("counter",all(low(m.pos,45,33),high(m.gf,1.3,3.0)),"점유율 "+Math.round(m.pos)+"% · 경기당 "+fmt(m.gf)+"득점");
 add("attack",all(high(m.gf,dm?2.4:2.5,4),high(m.ga,2.2,4.2)),"경기당 "+fmt(m.gf)+"득점 / "+fmt(m.ga)+"실점");
 add("gate",high(m.ga,dm?2.5:2.7,4.7),"경기당 실점 "+fmt(m.ga));
 add("wall",all(low(m.ga,.85,.15),high(m.clean,.35,.75)),"실점 "+fmt(m.ga)+" · 무실점 "+pct(m.clean));
 if(hasPos)add("bus",all(low(m.pos,45,32),low(m.ga,1.2,.2),low(sp,8,3)),"점유율 "+Math.round(m.pos)+"% · 실점 "+fmt(m.ga));
 add("keeper",high(m.oppOn,7,13),"상대 유효슈팅 "+fmt(m.oppOn)+"회/경기");
 add("header",high(m.headAgainst,.35,.65),"헤딩 실점 비중 "+pct(m.headAgainst));
 add("tackle",all(high(m.tacklesPer,12,24),low(m.tackleRate,.50,.25)),"태클 "+fmt(m.tacklesPer)+"회 · 성공률 "+pct(m.tackleRate));
 add("cards",Math.max(high(m.yellows,.7,2.0)??-1,high(m.reds,.12,.35)??-1),"경고 "+fmt(m.yellows)+" · 퇴장 "+fmt(m.reds)+"/경기");
 if(d.enriched&&[def,mid,atk].every(finite))add("defweak",all(low(def,65,35),high(Math.min(mid,atk)-def,12,35)),"수비 평가 "+def+"점 · 다른 라인 대비 열세");
 if(timed){
 if(m.lateAgainst>=6)add("late",high(lp,.40,.75),"75분 이후 실점 "+pct(lp));
 if(m.decisiveLate>=4)add("drama",high(m.decisiveLate/m.timingN,.18,.42),"75분 이후 역전·동점골 "+m.decisiveLate+"경기");
 if(m.trailN>=6)add("comeback",high(m.comebackWin,.40,.8),"선제 실점 후 승률 "+pct(m.comebackWin)+" · "+m.trailN+"경기");
 if(m.earlyFirst>=5)add("first",high(m.earlyFirst/m.timingN,.40,.72),"15분 이내 선제 실점 "+m.earlyFirst+"/"+m.timingN+"경기");
 if(m.leadN>=8)add("hold",high(m.leadWin,.80,1),"선제골 이후 승률 "+pct(m.leadWin));
 if(m.leadAnyN>=6)add("donate",high(m.leadLoss,.30,.70),"리드 후 패배 "+pct(m.leadLoss)+" · "+m.leadAnyN+"경기");
 }
 add("draw",high(m.drawRate,.30,.60),"무승부 비율 "+pct(m.drawRate));
 if(m.closeN>=6)add("close",high(m.closeWin,.75,1),"1골 차 경기 승률 "+pct(m.closeWin)+" · "+m.closeN+"경기");
 if(hasPos)add("possess",all(high(m.pos,57,68),low(m.gf,1.6,.5)),"점유율 "+Math.round(m.pos)+"% · 득점 "+fmt(m.gf));
 add("passfactory",all(high(m.passesPer,75,130),high(m.passRate,.86,.97)),"패스 "+fmt(m.passesPer)+"회 · 성공률 "+pct(m.passRate));
 add("passfail",low(m.passRate,.72,.48),"패스 성공률 "+pct(m.passRate));
 add("through",all(high(m.throughShare,.13,.25),high(m.throughRate,.65,.95)),"침투패스 비중 "+pct(m.throughShare)+" · 성공률 "+pct(m.throughRate));
 add("longpass",high(m.longShare,.18,.36),"롱패스 비중 "+pct(m.longShare));
 if(d.enriched&&m.midN>=10&&[mid,atk,def].every(finite))add("midfield",all(low(mid,65,35),high(Math.min(atk,def)-mid,12,35)),"중원 평가 "+mid+"점 · 다른 라인 대비 열세");
 add("physical",all(high(m.duelRate,.65,.85),high(m.aerialRate,.65,.85)),"볼 경합 "+pct(m.duelRate)+" · 공중볼 "+pct(m.aerialRate));
 if(hasPos)add("tiki",all(high(m.pos,55,68),high(m.passRate,.88,.98),high(m.gf,1.8,3.5)),"점유율 "+Math.round(m.pos)+"% · 패스 "+pct(m.passRate));
 if(m.n>=15&&m.changes>=2)add("swap",high(m.changes*30/m.n,2,5),"안정된 스쿼드 변경 "+m.changes+"회");
 const v=m.valueChange;
 if(v&&[v.ratio,v.beforeWin,v.afterWin].every(finite)&&m.n>=20){const e="동일 시세 환산 "+Math.round((v.ratio-1)*100)+"% · 승률 "+pct(v.beforeWin)+"→"+pct(v.afterWin);add("bp",all(high(v.ratio,1.4,2.5),high(v.beforeWin-v.afterWin,.2,.5)),e);add("value",all(low(v.ratio,.65,.3),high(v.afterWin-v.beforeWin,.2,.5)),e)}
 add("ace",high(m.aceShare,.48,.75),"최다 득점 선수 비중 "+pct(m.aceShare));
 if(d.ranker?.n>=3)add("ranklow",low(d.ranker.score,55,20),"동일 선수·포지션 비교 "+d.ranker.n+"명 · "+d.ranker.score+"점");
 if(m.n>=20&&m.maxWin>=2&&m.maxLoss>=2)add("roller",high(m.volatility,2.5,4.5),"골득실 표준편차 "+fmt(m.volatility)+" · "+m.maxWin+"연승/"+m.maxLoss+"연패");
 const axes=q.axes.slice(0,8).map(x=>x[1]).filter(finite);
 if(axes.length>=7)add("hex",all(high(Math.min(...axes),62,82),low(Math.max(...axes)-Math.min(...axes),23,7)),"8개 핵심 평가 중 "+axes.length+"개 · 최소 "+Math.min(...axes)+"점");
 if(axes.length>=6&&m.n>=20)add("master",all(high(m.win,.72,.95),high(m.gf,1.8,3.5),low(m.ga,1.3,.3),high(mean(axes),68,90)),"승률 "+pct(m.win)+" · 득점 "+fmt(m.gf)+" · 실점 "+fmt(m.ga));
 // Separate closely related diagnoses so secondary tags add information.
 const families=[["late","donate"],["gate","keeper","defweak"],["finish","off"],["passfactory","tiki"],["wall","bus"],["assassin","counter"]];
 candidates.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
 const top=candidates[0]||pick("balanced","유효 경기 "+m.n+"개 · 뚜렷한 유형 없음");
 const duplicate=(a,b)=>families.some(g=>g.includes(a)&&g.includes(b));
 const secondary=[];for(const x of candidates.slice(1)){if(x.score<65||duplicate(x.id,top.id)||secondary.some(y=>duplicate(x.id,y.id)))continue;secondary.push(x);if(secondary.length===2)break}
 return {...top,secondary,profile:q,candidates};
}
// Original football situation comics. One illustration per report type, no mascot.
const memeTypes=["pending","balanced","late","gate","attack","finish","bp","swap","cross","midfield","counter","possess","first","drama","wall","value","master","bombard","off","assassin","longshot","bus","keeper","header","tackle","cards","defweak","comeback","hold","donate","draw","close","passfactory","passfail","through","longpass","physical","tiki","ace","ranklow","roller","hex"],memeQuips={"pending":"기록이 더 필요합니다.","balanced":"오늘도 무난하게.","late":"75분 칼퇴근.","gate":"어서 오세요.","attack":"수비는 다음 경기부터.","finish":"골대 빼고 다 맞힘.","bp":"성능은 다음 달에.","swap":"또 이사합니다.","cross":"공이 땅을 싫어함.","midfield":"중원 단체 휴가.","counter":"축구 참 쉽죠?","possess":"공 소유권 등기 완료.","first":"시작 인사는 실점으로.","drama":"쿠키영상까지 보고 가세요.","wall":"골문 출입 금지.","value":"가성비로 우승.","master":"상대도 사람입니다.","bombard":"골키퍼 야근 확정.","off":"관중석 유효슈팅 1위.","assassin":"한 발이면 충분.","longshot":"박스 안 출입 금지.","bus":"주차 완료.","keeper":"퇴사하겠습니다.","header":"공중볼 뷔페 개장.","tackle":"잔디 철거 전문.","cards":"선수 카드보다 심판 카드.","defweak":"수비수 관중석 직관 중.","comeback":"실점해야 시동 걸림.","hold":"선제골 철통 보안.","donate":"승점 무료 나눔.","draw":"승점 1점씩 사이좋게.","close":"한 골이면 됐습니다.","passfactory":"슈팅은 외주 줌.","passfail":"배송지 주소 오류.","through":"하이패스 전용.","longpass":"전국 당일배송.","physical":"몸싸움은 자신 있습니다.","tiki":"상대는 공 구경 중.","ace":"1인 기업 운영 중.","ranklow":"같은 카드, 다른 결과.","roller":"어제는 챔피언.","hex":"구멍 없는 육각형."};
// Approved pixel atlas: 7 columns x 6 rows, in the exact memeTypes order.
const pixelEnabled=false; // enabled by build.py only when the verified artwork is present
const pixelArt="/assets/report/football-pixel.webp?v=62586471";
let atlas=null,loaded=false,pixel=false;
let atlasRequest=null;
// The whole atlas is several MB, so it is only a fallback for the single-scene files below.
function loadScenes(){return atlasRequest||(atlasRequest=typeof Image==="undefined"?Promise.resolve(false):new Promise(resolve=>{
 function loadFallback(){atlas=new Image();atlas.onload=()=>{loaded=atlas.naturalWidth===2880&&atlas.naturalHeight===2240;resolve(loaded)};atlas.onerror=()=>resolve(false);atlas.src="/assets/report/football-memes.svg?v=1"}
 if(!pixelEnabled){loadFallback();return}
 atlas=new Image();atlas.onload=()=>{if(atlas.naturalWidth!==1848||atlas.naturalHeight!==1584){loadFallback();return}pixel=true;loaded=true;resolve(true)};atlas.onerror=loadFallback;atlas.src=pixelArt;
}))}
// build.py cuts the approved atlas into lossless 264px files, in memeTypes order.
const sceneTiles=new Map(),sceneRequests=new Map();
function loadScene(id){
 const tile=memeTypes.indexOf(id);
 if(!pixelEnabled||tile<0||typeof Image==="undefined")return Promise.resolve(false);
 if(!sceneRequests.has(tile))sceneRequests.set(tile,new Promise(resolve=>{
  const image=new Image();
  image.onload=()=>{const valid=image.naturalWidth===264&&image.naturalHeight===264;if(valid)sceneTiles.set(tile,image);resolve(valid)};
  image.onerror=()=>resolve(false);
  image.src="/assets/report/scene-"+tile+".webp?v=62586471";
 }));
 return sceneRequests.get(tile);
}
function sceneTile(id){const src=sceneTiles.get(memeTypes.indexOf(id));return src?{src,sw:264,sh:264,sx:0,sy:0}:null}
// Loads just the picture for this result type; falls back to the full artwork.
function prepare(style){const id=style?.id;return (typeTiles[id]?loadTypeArt(id):loadScene(style?.art||id)).then(ok=>ok||loadScenes())}
const isReady=()=>loaded;
function sceneSource(id){const tile=Math.max(0,memeTypes.indexOf(id));const cols=pixel?7:6,sw=pixel?264:480,sh=pixel?264:320;return {src:atlas,tile,sw,sh,sx:tile%cols*sw,sy:Math.floor(tile/cols)*sh,kind:pixel?"pixel":"football"}}
function heroScene(c,id,x,y,w,h,newArt=null){
 c.save();c.beginPath();if(c.roundRect)c.roundRect(x,y,w,h,18);else c.rect(x,y,w,h);c.clip();
 c.fillStyle="#173b31";c.fillRect(x,y,w,h);
 const pixelScene=!!newArt||pixel;
 if(newArt||loaded){const {src,sx,sy,sw,sh}=newArt||sceneSource(id);const aw=pixelScene?Math.min(w*.58,h*sw/sh):w*.58;c.imageSmoothingEnabled=!pixelScene;c.drawImage(src,sx,sy,sw,sh,x+w-aw,y,aw,h);}
 const shade=c.createLinearGradient(x,y,x+w,y);shade.addColorStop(0,"#142d2b");shade.addColorStop(.40,"#142d2b");shade.addColorStop(.54,"rgba(20,45,43,.75)");shade.addColorStop(pixelScene?.63:.68,"rgba(20,45,43,0)");c.fillStyle=shade;c.fillRect(x,y,w,h);c.restore();return loaded||!!newArt;
}

const typeTiles=Object.freeze({"tackle-master":[0,0],"tackle-selective":[0,1],"tackle-shy":[0,2],"body-block":[0,3],"intercepts":[0,4],"leaky-box":[0,5],"red":[0,6],"offside":[0,7],"sniper":[0,8],"finisher":[0,9],"headed":[0,10],"finishing-gap":[0,11],"goalless":[0,12],"box-scorer":[0,13],"box-chances":[0,14],"possession":[0,15],"long-ball-master":[1,0],"through-master":[1,1],"lob":[1,2],"driven":[1,3],"driven-master":[1,4],"dribble-spam":[1,5],"dribble-master":[1,6],"dribble-efficient":[1,7],"duel-weak":[1,8],"aerial-master":[1,9],"aerial-weak":[1,10],"header-shield":[1,11],"second-start":[1,12],"fast-start":[1,13],"late-loser":[1,14],"second-wind":[1,15],"close-loss":[2,0],"attack-only":[2,1],"defence-only":[2,2],"low-possession":[2,3],"pinned-back":[2,4],"clear-winning":[2,5],"scoring-balance":[2,6]});
const typeSheets=new Map();
const typeRequests=new Map();
function loadTypeArt(id){
 const tile=typeTiles[id];
 if(!tile||typeof Image==="undefined")return Promise.resolve(false);
 const [sheet]=tile;
 if(typeRequests.has(sheet))return typeRequests.get(sheet);
 const request=new Promise(resolve=>{
  const image=new Image();
  const timer=setTimeout(()=>resolve(false),4500);
  image.onload=()=>{
   clearTimeout(timer);
   const valid=image.naturalWidth===768&&image.naturalHeight===768;
   if(valid)typeSheets.set(sheet,image);
   resolve(valid);
  };
  image.onerror=()=>{clearTimeout(timer);resolve(false)};
  image.src="/assets/report/stadium-v2-"+sheet+".png";
 });
 typeRequests.set(sheet,request);
 return request;
}
function typeArtSource(id){
 const tile=typeTiles[id],src=tile&&typeSheets.get(tile[0]);
 if(!src)return null;
 const size=192,slot=tile[1];
 return {src,sw:size,sh:size,sx:slot%4*size,sy:Math.floor(slot/4)*size};
}

function draw(canvas,d){
 const c=canvas.getContext("2d");if(!c)throw Error("이미지 생성 미지원");
 const W=1080,H=1716;canvas.width=W;canvas.height=H;
 const selected=d.diagnosis?.style;
 const t=selected?{...selected,color:"#d6be7a",quip:selected.short,secondary:selected.secondary.map(x=>({...x,color:"#287553"})),tip:d.diagnosis.recommendation||d.diagnosis.note}:classify(d);
 const q=d.diagnosis?.profile||t.profile,fg="#213c32",muted="#64776b",base="#f3f5f4",green="#287553";
 function rect(x,y,w,h,color,r=18){c.fillStyle=color;c.beginPath();if(c.roundRect)c.roundRect(x,y,w,h,r);else c.rect(x,y,w,h);c.fill()}
 function text(v,x,y,size,color=fg,weight=600,align="left",max=980){c.font=weight+" "+size+"px system-ui, -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";c.fillStyle=color;c.textAlign=align;c.textBaseline="middle";let s=String(v??"—"),o=s;while(s.length>1&&c.measureText(s).width>max)s=s.slice(0,-1);c.fillText(s===o?s:s.slice(0,-1)+"…",x,y)}
 function wrap(v,x,y,size,max,lines,color=fg){c.font="700 "+size+"px system-ui, 'Malgun Gothic', sans-serif";let out=[],part="";for(const w of String(v).split(" ")){const a=part?part+" "+w:w;if(part&&c.measureText(a).width>max){out.push(part);part=w}else part=a}if(part)out.push(part);out.slice(0,lines).forEach((v,i)=>text(v,x,y+i*(size+12),size,color,700,"left",max))}
 const rule=(x,y,w)=>{c.fillStyle="#e0dfd4";c.fillRect(x,y,w,1)};
 c.fillStyle=base;c.fillRect(0,0,W,H);rect(0,0,W,104,"#153b30",0);c.fillStyle="#cdb779";c.fillRect(0,102,W,2);
 if(d.logo?.complete&&d.logo.naturalWidth){const h=50,w=Math.min(285,h*d.logo.naturalWidth/d.logo.naturalHeight);c.drawImage(d.logo,42,26,w,h)}else text("FIFAGOSU",42,52,33,"#e0d5a2",800);
 text("내 스쿼드 분석 결과표",1036,52,33,"#ffffff",850,"right");
 text(d.nickname||"구단주명 비공개",44,142,27,fg,750,"left",520);text(d.mode+" · "+(d.diagnosis?.n??d.n)+"경기"+(d.diagnosis?" · 신뢰도 "+d.diagnosis.confidence:""),1036,142,25,muted,600,"right",440);
 const hx=44,hy=176,hw=992,hh=432;
 rect(hx,hy,hw,hh,"#ffffff",18);
 heroScene(c,t.art||t.id,hx,hy,hw,hh,typeArtSource(t.id)||sceneTile(t.art||t.id));
 rect(70,201,154,42,"#173b31",10);
 c.save();c.beginPath();if(c.roundRect)c.roundRect(70,201,154,42,10);else c.rect(70,201,154,42);c.strokeStyle="#d6be7a";c.lineWidth=1.5;c.stroke();c.restore();
 text("대표 유형",147,222,23,"#f9e9ba",850,"center");
 const titleSize=t.name.length>10?45:t.name.length>8?49:55;
 text(t.name,70,289,titleSize,"#fff8e8",900,"left",535);
 c.fillStyle=t.color;c.fillRect(70,326,85,5);
 wrap("“"+(memeQuips[t.id]||t.quip)+"”",70,365,31,490,2,"#fff8e8");
 wrap(selected?"유효 "+t.n+"경기 · "+d.mode:t.evidence||t.short,70,500,23,490,2,"#d7e5dc");
 text(t.group==="everyday"?"최근 경기로 본 플레이 성향":t.id==="pending"?t.short:t.id==="balanced"?"자유 전술형":"적합도 "+t.score+"점 · 자체 지표",70,566,22,"#f0d38b",750,"left",490);
 if(["late","drama"].includes(t.id)){rect(839,196,172,41,"#eef2ef",9);text("75분 이후",925,216,22,green,850,"center")}
 c.save();c.translate(0,56);
 rect(44,572,992,104,"#173d31",16);c.save();c.beginPath();if(c.roundRect)c.roundRect(44,572,992,104,16);else c.rect(44,572,992,104);c.strokeStyle="#cdb779";c.lineWidth=1.5;c.stroke();c.restore();
 const summary=[["종합 점수",q.overall==null?"—":q.overall+"점"],["승률",d.win+"%"],["평균 득점",d.gf+"골"],["평균 실점",d.ga+"골"]];
 summary.forEach(([label,v],i)=>{const xx=168+i*248;text(label,xx,599,22,"#c9dbcc",600,"center");text(v,xx,642,39,"#fff6dd",850,"center");if(i<3){c.fillStyle="#ffffff25";c.fillRect(xx+124,587,1,72)}});
 rect(44,698,992,422,"#ffffff",18);text("세부 평가",69,730,28,fg,850);text("평가 "+q.coverage+"/10 · "+q.basis,1009,730,20,muted,600,"right");
 const axes=q.axes.slice(0,8),cx=278,cy=913,R=100;
 const point=(i,r)=>[cx+Math.cos(-Math.PI/2+i*Math.PI/4)*r,cy+Math.sin(-Math.PI/2+i*Math.PI/4)*r];
 function polygon(r,color){c.beginPath();for(let i=0;i<8;i++){const [x,y]=point(i,r);if(i)c.lineTo(x,y);else c.moveTo(x,y)}c.closePath();c.strokeStyle=color;c.lineWidth=1.5;c.stroke()}
 for(const r of [30,60,90,121])polygon(r,"#d5ded1");
 axes.forEach(([label,v],i)=>{const [x,y]=point(i,R);c.beginPath();c.moveTo(cx,cy);c.lineTo(x,y);c.strokeStyle="#d5ded1";c.stroke();const [lx,ly]=point(i,R+46);text(label,lx,ly,20,fg,650,"center",125);text(finite(v)?v:"—",lx,ly+25,22,finite(v)?green:muted,800,"center")});
 // Missing scores are not plotted at zero or joined into a misleading complete shape.
 if(axes.every(x=>finite(x[1]))){c.beginPath();axes.forEach(([_,v],i)=>{const [x,y]=point(i,R*v/100);if(i)c.lineTo(x,y);else c.moveTo(x,y)});c.closePath();c.fillStyle="#2e91663b";c.fill();c.strokeStyle=green;c.lineWidth=3;c.stroke()}
 else{for(let i=0;i<8;i++){const next=(i+1)%8;if(finite(axes[i][1])&&finite(axes[next][1])){c.beginPath();c.moveTo(...point(i,R*axes[i][1]/100));c.lineTo(...point(next,R*axes[next][1]/100));c.strokeStyle=green;c.lineWidth=3;c.stroke()}}}
 axes.forEach(([_,v],i)=>{if(!finite(v))return;const [x,y]=point(i,R*v/100);c.beginPath();c.arc(x,y,4,0,Math.PI*2);c.fillStyle=green;c.fill()});
 q.axes.forEach(([label,v],i)=>{const yy=770+i*33;text(label,529,yy,22,fg,650);rect(680,yy-5,235,10,"#e5e8de",5);if(finite(v))rect(680,yy-5,235*v/100,10,v>=70?"#348361":v<45?"#b76a4b":"#9e974d",5);text(finite(v)?v+"점":"—",1008,yy,22,muted,700,"right")});
 text("— : 비교 표본 또는 기록 부족",69,1101,19,muted,600);
 rect(44,1140,992,180,"#ffffff",16);text("추가 발견된 특징",69,1170,28,fg,850);
 if(!t.secondary.length)text("추가로 두드러지는 유형 없음",69,1232,25,muted,600);
 t.secondary.forEach((item,i)=>{const yy=1214+i*50;text(item.name,69,yy,25,item.color,800,"left",390);text(item.evidence,1007,yy,21,muted,650,"right",540)});
 rect(44,1338,992,150,"#ffffff",16);
 const facts=d.diagnosis?[["대표 강점",d.diagnosis.strong[0]?.strong||"판정 보류"],["대표 약점",d.diagnosis.weak[0]?.weak||"판정 보류"],["취약 시간대",d.worstTime||"판정 보류"],["우선 점검 선수",d.review?.label||"판단 보류"],["스쿼드 MVP",d.best?.label||"평가 보류"],["천적 팀컬러",d.nemesis||"비교 표본 부족"]]:[["스쿼드 MVP",d.best?.label||"평가 보류"],["우선 점검 선수",d.review?.label||"판단 보류"],["취약 시간대",d.worstTime||"판정 보류"],["천적 팀컬러",d.nemesis||"비교 표본 부족"]];
 facts.forEach(([label,v],i)=>{const xx=69+(i%2)*482,yy=(d.diagnosis?1357:1371)+Math.floor(i/2)*(d.diagnosis?47:62);text(label,xx,yy,19,muted,650);text(v,xx,yy+22,23,fg,780,"left",455)});
 rect(44,1506,992,103,"#dce7d6",15);text("분석 소견",67,1531,23,green,850);wrap(t.tip,67,1566,24,945,2);
 text("FIFAGOSU.COM",44,1630,31,"#235347",900);text("선수 비교는 동일 카드·포지션 / 강화 구분 없음",1036,1630,19,muted,600,"right");c.restore();
}
const api={types,metrics,priceComparison,classify,profile,sceneSource,heroScene,draw,memeTypes,memeQuips,get ready(){return loadScenes()},isReady,prepare,loadTypeArt,typeTiles,typeArtSource};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.FGMascot=api;
})(typeof window!=="undefined"?window:globalThis);
