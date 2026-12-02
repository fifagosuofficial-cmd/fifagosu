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
 return {n,win:n?sum(rows,m=>+(m.matchInfo[0].matchDetail.matchResult==="승"))/n:null,gf:n?sum(rows,m=>m.matchInfo[0].shoot.goalTotal)/n:null,ga:n?sum(rows,m=>m.matchInfo[1].shoot.goalTotal)/n:null,shN:sh.length,shots,finish:ratio(goals,shots),timingN:timing.length,against,forGoals,lateAgainst,lateFor,decisiveLate,earlyFirst,crossN:cr.length,cross,passes,posN:pos.length,pos:pos.length?sum(pos,m=>m.matchInfo[0].matchDetail.possession)/pos.length:null,changes:(changes||[]).filter(e=>e.changes?.filter(v=>v.type==="선수 변경"||v.type==="시즌 변경").length>=2).length,midN:mids.length,valueChange:priceComparison(changes,prices)};
}
function classify(d){
 const m=d.health||{}, style=d.style?.name, mid=d.lines?.find(x=>x.name==="미드")?.value, atk=d.lines?.find(x=>x.name==="공격")?.value,def=d.lines?.find(x=>x.name==="수비")?.value;
 const pick=(id,evidence)=>({id,name:types[id][0],quip:types[id][1],tip:types[id][2],color:types[id][3],evidence});
 if(m.n<10||![m.n,m.win,m.gf,m.ga].every(finite))return pick("pending","유효 경기 10개 이상 필요");
 const timed=m.timingN>=10&&m.timingN>=m.n*.8;
 if(m.win>=.75&&m.gf>=1.8&&m.ga<=1.3)return pick("master","승률 "+pct(m.win)+" · 경기당 실점 "+m.ga.toFixed(2));
 if(m.ga<=.8&&m.win>=.5)return pick("wall","경기당 실점 "+m.ga.toFixed(2));
 if(timed&&m.against>=10&&m.lateAgainst/m.against>=.40&&m.lateAgainst>=6)return pick("late","75분 이후 실점 "+pct(m.lateAgainst/m.against));
 if(timed&&m.earlyFirst>=5&&m.earlyFirst/m.timingN>=.45)return pick("first","15분 이내 선제 실점 "+m.earlyFirst+"/"+m.timingN+"경기");
 if(m.gf>=2.5&&m.ga>=2.2)return pick("attack","경기당 "+m.gf.toFixed(2)+"득점 / "+m.ga.toFixed(2)+"실점");
 if(m.ga>=2.7)return pick("gate","경기당 실점 "+m.ga.toFixed(2));
 if(m.shN>=10&&m.shN>=m.n*.8&&m.shots>=60&&m.finish!=null&&m.finish<=.11)return pick("finish","슈팅 "+m.shots+"회 · 득점 전환 "+pct(m.finish));
 const v=m.valueChange;
 if(v&&[v.ratio,v.beforeWin,v.afterWin].every(finite)&&m.n>=20){
  const proof="동일 시세 환산 "+(v.ratio>=1?"+":"")+Math.round((v.ratio-1)*100)+"% · 승률 "+pct(v.beforeWin)+"→"+pct(v.afterWin);
  if(v.ratio>=1.4&&v.beforeWin-v.afterWin>=.2-1e-9)return pick("bp",proof);
  if(v.ratio<=.65&&v.afterWin-v.beforeWin>=.2-1e-9)return pick("value",proof);
 }
 if(m.changes>=2&&m.n>=15)return pick("swap","안정된 스쿼드 변경 "+m.changes+"회");
 if(timed&&m.decisiveLate>=4&&m.decisiveLate/m.timingN>=.18)return pick("drama","75분 이후 역전·동점골 "+m.decisiveLate+"경기");
 if(m.crossN>=10&&m.crossN>=m.n*.8&&m.passes>=100&&m.cross/m.passes>=.16&&m.cross/m.crossN>=5)return pick("cross","경기당 크로스 "+(m.cross/m.crossN).toFixed(1)+"회");
 if(d.enriched&&m.midN>=10&&finite(mid)&&finite(atk)&&finite(def)&&mid<65&&Math.min(atk,def)-mid>=12)return pick("midfield","미드필더 평가 "+mid+"점 · 다른 라인보다 낮음");
 if(style==="역습 성향"&&m.posN>=10&&m.pos<=45)return pick("counter","평균 점유율 "+Math.round(m.pos)+"% · "+d.style.short);
 if(style==="점유형"&&m.posN>=10&&m.pos>=58)return pick("possess","평균 점유율 "+Math.round(m.pos)+"%");
 return pick("balanced","유효 경기 "+m.n+"개 · 진단 기준을 충족하는 유형 없음");
}
// Original approved artwork, extracted without redrawing the character.
// Fixed 300×210 tiles in a 4-column atlas. Use an expression or an approved full scene.
const TILE_W=300,TILE_H=210,COLS=4,ART="/assets/mascot/gosunyang-art.webp?v=original-1";
const tiles={pending:9,balanced:14,late:0,gate:2,attack:11,finish:12,bp:4,swap:1,cross:15,midfield:10,counter:16,possess:7,first:8,drama:13,wall:6,value:3,master:5,loading:9,error:10,success:13,failure:12,rise:13,fall:4,game:14,notice:6};
let atlas=null,loaded=false;
const ready=typeof Image==="undefined"?Promise.resolve(false):new Promise(resolve=>{atlas=new Image();atlas.onload=()=>{loaded=atlas.naturalWidth===1200&&atlas.naturalHeight===1050;resolve(loaded)};atlas.onerror=()=>resolve(false);atlas.src=ART});
const isReady=()=>loaded;
function scene(c,id,x=0,y=0,w=300,h=210){
 if(!loaded||!atlas)return false;
 const tile=tiles[id]??tiles.balanced,sw=TILE_W,sh=TILE_H,sx=(tile%COLS)*sw,sy=Math.floor(tile/COLS)*sh;
 const scale=Math.min(w/sw,h/sh),dw=sw*scale,dh=sh*scale;
 c.save();c.imageSmoothingEnabled=true;c.imageSmoothingQuality="high";c.fillStyle="#f4efe6";c.fillRect(x,y,w,h);c.drawImage(atlas,sx,sy,sw,sh,x+(w-dw)/2,y+(h-dh)/2,dw,dh);c.restore();return true;
}
const cache=new Map();
function image(id){if(!loaded||typeof document==="undefined")return "";if(!cache.has(id)){const c=document.createElement("canvas");c.width=TILE_W;c.height=TILE_H;const ctx=c.getContext("2d");if(!ctx||!scene(ctx,id))return "";cache.set(id,c.toDataURL("image/png"))}return cache.get(id)}
function attach(el,id,cls="fg-mascot-small"){
 if(!el)return;let img=el.querySelector(":scope > img.fg-mascot-art");
 if(!img){img=document.createElement("img");img.className="fg-mascot-art "+cls;img.alt="";img.decoding="async";img.hidden=true;el.prepend(img)}
 if(img.dataset.scene===id)return;
 img.dataset.scene=id;img.hidden=true;
 ready.then(ok=>{if(!ok||img.dataset.scene!==id)return;const src=image(id);if(src){img.src=src;img.hidden=false}});
}
function draw(canvas,d){
 const c=canvas.getContext("2d");if(!c)throw Error("이미지 생성 미지원");
 canvas.width=1080;canvas.height=1440;
 const t=classify(d),fg="#213c32",muted="#62766a",base="#f5f1e6";
 function rect(x,y,w,h,color,r=18){c.fillStyle=color;c.beginPath();if(c.roundRect)c.roundRect(x,y,w,h,r);else c.rect(x,y,w,h);c.fill()}
 function text(v,x,y,size,color=fg,weight=600,align="left",max=980){c.font=weight+" "+size+"px system-ui, -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";c.fillStyle=color;c.textAlign=align;c.textBaseline="middle";let s=String(v??"—"),o=s;while(s.length>1&&c.measureText(s).width>max)s=s.slice(0,-1);c.fillText(s===o?s:s.slice(0,-1)+"…",x,y)}
 c.fillStyle=base;c.fillRect(0,0,1080,1440);rect(0,0,1080,120,"#153b30",0);
 if(d.logo?.complete&&d.logo.naturalWidth){const h=53;const w=Math.min(300,h*d.logo.naturalWidth/d.logo.naturalHeight);c.drawImage(d.logo,42,29,w,h)}else text("FIFAGOSU",42,55,35,"#e0d5a2",800);
 text("고수냥의 스쿼드 건강검진",1038,57,32,"#fff6df",800,"right");
 text(d.nickname||"구단주명 비공개",45,158,30,fg,800);text(d.mode+" · 최근 "+d.n+"경기",1035,158,25,muted,600,"right");
 // Typography stays separate from the illustration, so no face is hidden by labels.
 rect(44,195,992,445,"#fffdf7",20);rect(44,195,992,10,t.color,5);
 rect(557,225,452,385,"#f4efe6",18);
 c.save();c.beginPath();if(c.roundRect)c.roundRect(557,225,452,385,18);else c.rect(557,225,452,385);c.clip();scene(c,t.id,557,225,452,385);c.restore();
 text("나의 FC온라인 유형",76,258,25,t.color,800);
 text(t.name,76,329,48,fg,900,"left",459);
 c.fillStyle=t.color;c.fillRect(76,378,66,5);
 const words=("“"+t.quip+"”").split(" ");const wrapped=[];let part="";c.font="700 32px system-ui, 'Malgun Gothic', sans-serif";for(const word of words){const q=part?part+" "+word:word;if(part&&c.measureText(q).width>440){wrapped.push(part);part=word}else part=q}if(part)wrapped.push(part);
 wrapped.slice(0,4).forEach((v,i)=>text(v,76,417+i*46,32,fg,700,"left",450));
 text("FIFAGOSU · 경기 기록 기반",76,585,19,muted,650,"left",450);
 const line=n=>d.lines?.find(x=>x.name===n)?.value;
 const grade=v=>!finite(v)?"—":v>=90?"S":v>=80?"A":v>=70?"B":v>=60?"C":v>=45?"D":"F";
 const grades=[["공격 평가",line("공격")],["중원 평가",line("미드")],["수비 평가",line("수비")],["종합 평가",d.score]];
 grades.forEach(([n,v],i)=>{const x=44+i*252;rect(x,663,236,142,"#fffdf5",15);text(n,x+118,695,23,muted,700,"center");text(grade(v),x+118,752,55,!finite(v)?muted:v>=70?"#24754e":"#a55b38",900,"center");text(finite(v)?v+"점":"평가 보류",x+118,790,19,muted,500,"center")});
 text("검진 결과 · 특이사항",45,848,32,fg,850);
 rect(44,875,992,245,"#fffdf6",18);
 const facts=[["최근 승률",d.win+"% · "+d.record],["경기당 득점 / 실점",d.gf+" / "+d.ga+"골"],["진단 근거",t.evidence],["보강 우선 점검",d.review?.label||"판단 보류"]];
 facts.forEach(([n,v],i)=>{const y=910+i*57;text(n,67,y,24,muted,650);text(v,1012,y,25,fg,750,"right",650);if(i<3){c.fillStyle="#e2dfd3";c.fillRect(66,y+28,948,1)}});
 rect(44,1144,992,166,"#dce7d6",18);text("고수냥의 소견",70,1183,28,"#2b6246",850);text(t.tip,70,1234,30,fg,700,"left",940);text(t.id==="bp"||t.id==="value"?"변경 전후 각 10경기 · 같은 날 수집 시세 환산 · 실제 지출 아님":"예능형 별명 · 실제 기록 기반 · 선수 교체 확정 아님",70,1283,20,muted,550,"left",940);
 text("FIFAGOSU.COM",45,1371,39,"#235347",900);text("내 스쿼드도 검진받기",1034,1371,25,muted,700,"right");
 text(d.coverage||"",45,1331,19,muted,500,"left",970);
}
function boot(){
 const run=()=>{document.querySelectorAll(".mk-up > h2,.mk-up > h3").forEach(el=>attach(el,"rise"));document.querySelectorAll(".mk-down > h2,.mk-down > h3").forEach(el=>attach(el,"fall"));document.querySelectorAll(".fc-detail-prefix").forEach(el=>{if(el.textContent.trim()==="공지")attach(el,"notice")});document.querySelectorAll(".fc-mobile-notice,.fc-notice .fc-type").forEach(el=>attach(el,"notice"));const fun=document.querySelector(".arc-game-tab");if(fun)attach(fun,"game")};
 let queued=false;const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;run()})};run();if(typeof MutationObserver!=="undefined")new MutationObserver(records=>{if(records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&!n.classList?.contains("fg-mascot-art"))||[...r.removedNodes].some(n=>n.nodeType===1&&n.classList?.contains("fg-mascot-art"))))schedule()}).observe(document.body,{subtree:true,childList:true});document.addEventListener("fg:view",schedule);
}
const api={types,metrics,priceComparison,classify,scene,image,attach,draw,tiles,ready,isReady};if(typeof module!=="undefined"&&module.exports)module.exports=api;else{root.FGMascot=api;if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot()}
})(typeof window!=="undefined"?window:globalThis);
