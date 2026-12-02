/* 고수냥 — approved straw-hat white cat concept, reusable original vector illustration.
   Every classification uses measured match data; absent evidence never becomes a diagnosis. */
(function(root){"use strict";
const finite=Number.isFinite,ratio=(n,d)=>finite(n)&&finite(d)&&d>0?n/d:null;
const pct=v=>v==null?"—":Math.round(v*100)+"%";
const types={
 pending:["검진 대기형","아직 비급을 펼치기엔 기록이 부족하군.","유효한 경기 기록을 더 쌓은 뒤 다시 검진하세요.","#50665d"],
 balanced:["무림 수련형","한쪽으로 치우치지 않는 것도 내공이지.","강점을 유지하고 낮은 평가 포지션을 점검하세요.","#28775a"],
 late:["후반 와르르형","75분까지만 축구하는 계약이라도 하셨나?","후반 수비 간격과 교체 타이밍을 점검하세요.","#a54b3c"],
 gate:["수비 자동문형","상대 공격수에게 무료 입장권을 주고 있군.","센터백 전환과 수비 간격을 먼저 점검하세요.","#a34f3a"],
 attack:["공격 몰빵형","한 골 더 넣으면 된다는 무공을 익혔군.","공격 강점을 유지하고 수비 전환을 보완하세요.","#bc6232"],
 finish:["골 결정력 실종형","공은 골대보다 관중석이 좋은가 보군.","박스 안 슈팅 기회와 마무리 선택을 복기하세요.","#a96e36"],
 bp:["BP 탕진형","선수 카드에 금칠한다고 승점이 붙진 않지.","비용과 경기력 변화의 관계를 다시 점검하세요.","#93733e"],
 swap:["팀갈 중독형","전술판보다 이적시장이 먼저 열리는구나.","스쿼드 변경 전후의 같은 수의 경기를 비교하세요.","#7d569d"],
 cross:["무한 크로스형","공이 지상에 머물 시간이 없구나.","크로스 외에 중앙 전개와 낮은 패스도 시도하세요.","#477e9b"],
 midfield:["중원 실종형","중원 제자들이 산으로 수련을 갔나?","미드필더의 평가와 패스 연결을 점검하세요.","#80734e"],
 counter:["역습 원툴형","공을 빼앗는 순간 축지법을 쓰는구나.","역습 강점을 살리되 지공 상황도 준비하세요.","#377e83"],
 possess:["점유율 집착형","공에 소유권 등기라도 하셨나?","점유를 슈팅 기회로 연결하는 패스를 점검하세요.","#4b8d65"],
 first:["선제골 헌납형","시작하자마자 승점을 선물할 셈인가?","경기 초반 수비와 선제 실점 이후 운영을 점검하세요.","#a45b6c"],
 drama:["극장골 장인형","마지막 장면까지 관객을 못 떠나게 하는군.","후반 득점 패턴은 유지하고 리드를 안정적으로 지키세요.","#7d62ad"],
 wall:["철벽 수비형","골문에 만리장성을 쌓아 놓았군.","낮은 실점의 강점을 유지하며 공격 효율을 높이세요.","#526d86"],
 value:["가성비 장인형","BP보다 내공이 앞서는 진짜 실속파로군.","현재 효율적인 스쿼드 운영을 유지하세요.","#55805d"],
 master:["진짜 피파고수형","허허, 이 정도면 내가 배워야겠군.","좋은 경기 패턴을 유지하고 꾸준히 복기하세요.","#987431"],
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
 const against=sum(timing,x=>x.a.length),forGoals=sum(timing,x=>x.f.length),lateAgainst=sum(timing,x=>x.a.filter(t=>t>=4500).length),lateFor=sum(timing,x=>x.f.filter(t=>t>=4500).length),earlyFirst=timing.filter(x=>Math.min(...x.a)<900&&Math.min(...x.a)<Math.min(...x.f)).length;
 const cr=rows.filter(m=>{const p=m.matchInfo[0].pass;return finite(p?.crossTry)&&p.crossTry>=0&&finite(p.passTry)&&p.passTry>=p.crossTry&&p.passTry>0});
 const cross=sum(cr,m=>m.matchInfo[0].pass.crossTry),passes=sum(cr,m=>m.matchInfo[0].pass.passTry);
 const pos=rows.filter(m=>{const [s,o]=m.matchInfo;return [s,o].every(x=>finite(x.matchDetail?.possession)&&x.matchDetail.possession>=0&&x.matchDetail.possession<=100)&&Math.abs(s.matchDetail.possession+o.matchDetail.possession-100)<=2});
 const mids=rows.filter(m=>{const a=m.matchInfo[0].player;return Array.isArray(a)&&a.filter(p=>/DM$|CM$|^LM$|^RM$/.test(p.pos)&&finite(p.status?.spRating)&&p.status.spRating>0).length>=2});
 return {n,win:n?sum(rows,m=>+(m.matchInfo[0].matchDetail.matchResult==="승"))/n:null,gf:n?sum(rows,m=>m.matchInfo[0].shoot.goalTotal)/n:null,ga:n?sum(rows,m=>m.matchInfo[1].shoot.goalTotal)/n:null,shN:sh.length,shots,finish:ratio(goals,shots),timingN:timing.length,against,forGoals,lateAgainst,lateFor,earlyFirst,crossN:cr.length,cross,passes,posN:pos.length,pos:pos.length?sum(pos,m=>m.matchInfo[0].matchDetail.possession)/pos.length:null,changes:(changes||[]).filter(e=>e.changes?.filter(v=>v.type==="선수 변경"||v.type==="시즌 변경").length>=2).length,midN:mids.length,valueChange:priceComparison(changes,prices)};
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
 if(timed&&m.forGoals>=10&&m.lateFor>=6&&m.lateFor/m.forGoals>=.4&&m.win>=.5)return pick("drama","75분 이후 득점 "+pct(m.lateFor/m.forGoals));
 if(m.crossN>=10&&m.crossN>=m.n*.8&&m.passes>=100&&m.cross/m.passes>=.16&&m.cross/m.crossN>=5)return pick("cross","경기당 크로스 "+(m.cross/m.crossN).toFixed(1)+"회");
 if(d.enriched&&m.midN>=10&&finite(mid)&&finite(atk)&&finite(def)&&mid<65&&Math.min(atk,def)-mid>=12)return pick("midfield","미드필더 평가 "+mid+"점 · 다른 라인보다 낮음");
 if(style==="역습 성향"&&m.posN>=10&&m.pos<=45)return pick("counter","평균 점유율 "+Math.round(m.pos)+"% · "+d.style.short);
 if(style==="점유형"&&m.posN>=10&&m.pos>=58)return pick("possess","평균 점유율 "+Math.round(m.pos)+"%");
 return pick("balanced","유효 경기 "+m.n+"개 · 승률 "+pct(m.win));
}
function scene(c,id,x=0,y=0,w=720,h=400){
 const type=types[id]||types.balanced,ink="#20332e",gold="#d5ab61",white="#fff4ed",cloak="#235347",color=type[3];
 c.save();c.translate(x,y);c.scale(w/720,h/400);
 const path=(pts,fill,stroke=ink,l=4)=>{c.beginPath();c.moveTo(...pts[0]);for(const p of pts.slice(1))c.lineTo(...p);c.closePath();if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=l;c.lineJoin="round";c.stroke()}};
 const oval=(x,y,rx,ry,fill,stroke=ink,l=4)=>{c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=fill;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=l;c.stroke()}};
 const line=(pts,col=ink,l=4)=>{c.beginPath();c.moveTo(...pts[0]);for(const p of pts.slice(1))c.lineTo(...p);c.lineCap="round";c.lineJoin="round";c.strokeStyle=col;c.lineWidth=l;c.stroke()};
 const box=(x,y,w,h,fill,stroke=null,r=12)=>{c.beginPath();if(c.roundRect)c.roundRect(x,y,w,h,r);else c.rect(x,y,w,h);c.fillStyle=fill;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=4;c.stroke()}};
 const txt=(v,x,y,s=34,col=ink)=>{c.font="800 "+s+"px system-ui, 'Malgun Gothic', sans-serif";c.textAlign="center";c.textBaseline="middle";c.fillStyle=col;c.fillText(v,x,y)};
 const ball=(x,y,r)=>{oval(x,y,r,r,"#fff8e9",ink,3);path(Array.from({length:5},(_,i)=>[x+Math.cos(i*1.257-1.57)*r*.43,y+Math.sin(i*1.257-1.57)*r*.43]),ink,null);for(let i=0;i<5;i++)line([[x+Math.cos(i*1.257-1.57)*r*.43,y+Math.sin(i*1.257-1.57)*r*.43],[x+Math.cos(i*1.257-1.57)*r*.92,y+Math.sin(i*1.257-1.57)*r*.92]],ink,2)};
 const coin=(x,y)=>{oval(x,y,22,22,"#edbf61","#805c2a",3);txt("BP",x,y,14,"#72501c")};
 const card=(x,y,a)=>{c.save();c.translate(x,y);c.rotate(a);box(-24,-38,48,76,"#d6b263",ink,7);oval(0,-13,11,12,"#655039",null);oval(0,15,16,17,"#655039",null);c.restore()};
 const arrow=(x,y,dir)=>{const k=dir==="up"?1:-1;path([[x-18,y+30*k],[x+18,y+30*k],[x+18,y-4*k],[x+33,y-4*k],[x,y-40*k],[x-33,y-4*k],[x-18,y-4*k]],dir==="up"?"#e5cd6f":"#a8caea",ink,3)};
 // Layered illustrated pitch, stadium and paper-like texture.
 const grad=c.createLinearGradient(0,0,720,400);grad.addColorStop(0,color);grad.addColorStop(1,"#152f29");c.fillStyle=grad;c.fillRect(0,0,720,400);
 oval(565,78,68,68,"#f1dca5",null);oval(565,78,56,56,"#f9e8bc",null);
 for(let i=0;i<11;i++){const a=16+i*70;box(a,148+((i*19)%32),54,100,"#203c36",null,3);for(let j=0;j<3;j++)box(a+8+j*14,166+((i*19)%32),7,5,"#8ba98e",null,1)}
 path([[0,247],[720,247],[720,400],[0,400]],"#507b5e",null);line([[0,284],[720,284]],"#a4c49d",3);line([[80,400],[267,247]],"#a4c49d",3);line([[640,400],[453,247]],"#a4c49d",3);oval(360,330,87,28,"#4b7456","#a4c49d",3);
 for(let i=0;i<40;i++){const px=(i*137+23)%720,py=(i*73+31)%400;oval(px,py,1.4,1.4,"#ffffff25",null)}
 // Scene props behind the mascot.
 if(id==="late"||id==="first"||id==="drama"){box(42,40,155,71,"#172b28","#d0b66c",8);txt(id==="late"?"75:00":id==="first"?"00:01":"90:00",120,75,31,"#ffb8a2");line([[67,120],[88,153],[72,177],[114,201]],"#efd6a5",7);line([[630,103],[604,143],[625,168],[590,210]],"#efd6a5",6)}
 if(id==="gate"||id==="wall"||id==="finish"){line([[65,280],[65,117],[205,117],[205,280]],"#ece6cf",9);for(let k=0;k<6;k++)line([[65+k*28,120],[65+k*28,275]],"#b6c7b1",1.6);for(let k=0;k<6;k++)line([[65,120+k*31],[205,120+k*31]],"#b6c7b1",1.6);if(id==="wall")for(let row=0;row<4;row++)for(let k=0;k<4;k++)box(63+k*35+(row%2)*8,166+row*29,34,28,"#87918b",ink,2);if(id==="gate")for(let i=0;i<4;i++)ball(72+i*45,296+i%2*25,18);if(id==="finish"){line([[159,281],[116,230],[105,178]],"#f1cc86",6);ball(111,157,21)}}
 if(id==="bp"||id==="value"||id==="swap"){for(let i=0;i<5;i++)coin(70+i*23,72+(i%3)*42);if(id==="swap"){box(52,211,177,85,"#6d8592",ink);for(let i=0;i<3;i++)card(92+i*48,205,(i-1)*.22);line([[39,189],[54,284],[230,284]],ink,6);oval(81,306,13,13,ink,null);oval(205,306,13,13,ink,null)}}
 if(id==="attack"||id==="counter"||id==="rise"||id==="fall"){arrow(110,155,id==="fall"?"down":"up");arrow(610,185,id==="fall"?"down":"up");if(id==="rise"||id==="counter"){path([[104,300],[122,226],[140,300]],"#f7ad59",ink);box(103,150,40,92,"#dfd8c3",ink);path([[103,150],[123,112],[143,150]],"#a54b3c",ink);oval(123,176,10,10,"#74a5bb",ink,2)}}
 if(id==="cross"){for(let i=0;i<3;i++){line([[68,253],[115,153-i*26],[194,118-i*20],[250,153-i*8]],"#e5ca7e",4);ball(194,118-i*20,13)}}
 if(id==="midfield"){box(57,92,154,145,"#e9d7ac",ink,4);txt("중원",134,119,24);txt("?",134,179,70,"#85664b");}
 if(id==="possess"){for(let i=0;i<3;i++)ball(90+i*44,265-i*20,22);line([[75,90],[147,90],[147,142],[199,142]],"#e7ce93",5)}
 if(id==="master"||id==="success"){for(let i=0;i<12;i++){const a=i*Math.PI/6;line([[360+145*Math.cos(a),188+115*Math.sin(a)],[360+220*Math.cos(a),188+170*Math.sin(a)]],"#eac970",5)}box(224,238,274,126,"#a77a34","#563e22",23)}
 if(id==="failure"||id==="error"){for(let i=0;i<4;i++)line([[560+i*19,56],[547+i*19,93]],"#b8d7e4",5)}
 if(id==="notice"||id==="loading"){box(65,115,156,95,"#eee0bb",ink,8);for(let i=0;i<4;i++)line([[82,135+i*17],[196,135+i*17]],"#a18b62",3)}
 // The same white cat, scar, straw hat, dark-green cloak, football clasp and red tassel.
 oval(362,359,164,27,"#183a2b99",null);
 path([[303,224],[414,216],[493,344],[453,365],[271,365],[226,340]],cloak,ink,5);
 path([[281,239],[238,248],[182,221],[202,275],[247,301],[281,283]],"#183b34",ink,5);
 path([[414,241],[475,284],[514,335],[462,354],[420,328]],"#38665a",ink,4);
 path([[283,282],[308,350],[409,350],[432,283]],"#eee6d7",ink,4);
 for(let i=0;i<3;i++){line([[239+i*8,336-i*10],[267+i*9,331-i*10],[279+i*9,344-i*10]],"#b9a673",5);line([[449+i*9,333-i*12],[473+i*8,320-i*12],[485+i*7,334-i*12]],"#b9a673",5)}
 oval(307,350,36,17,white,ink,4);oval(412,350,36,17,white,ink,4);
 path([[260,115],[251,45],[320,90]],white,ink,5);path([[399,86],[464,42],[466,125]],white,ink,5);
 path([[265,64],[307,94],[269,101]],"#dfafae",null);path([[451,63],[416,92],[451,101]],"#dfafae",null);
 oval(360,169,125,92,white,ink,5);oval(300,210,22,9,"#e5b8b3",null);oval(423,210,22,9,"#e5b8b3",null);
 // Hat brim and woven bamboo.
 oval(360,129,174,36,"#79562f",ink,5);
 path([[190,127],[250,85],[350,42],[372,41],[476,86],[530,127],[473,143],[247,143]],gold,ink,5);
 path([[350,42],[372,41],[398,55],[323,57]],"#b48048",ink,3);
 for(let i=0;i<12;i++){let bx=196+i*29;line([[361,50],[bx,128]],"#986f3c",2.5)}
 line([[239,98],[300,76],[362,67],[422,78],[484,98]],"#f3d591",3);
 line([[204,122],[274,111],[362,102],[449,111],[516,123]],"#e9c67e",3);
 line([[197,130],[272,143],[451,143],[523,130]],"#4d3b28",4);
 const happy=["master","success","value","wall","game","drama"].includes(id),sad=["late","failure","bp","fall","finish"].includes(id),shocked=["gate","first","error","midfield"].includes(id);
 if(happy){line([[298,168],[312,158],[326,168]],ink,6);line([[395,168],[409,158],[423,168]],ink,6)}
 else if(shocked){oval(312,171,12,17,ink,null);oval(409,171,12,17,ink,null);oval(309,165,3,5,white,null);oval(406,165,3,5,white,null)}
 else{line([[292,160],[330,170]],ink,6);line([[391,170],[430,160]],ink,6);oval(314,174,12,7,ink,null);oval(408,174,12,7,ink,null)}
 path([[352,186],[368,186],[360,194]],"#b87876",ink,2);
 if(sad||shocked){oval(360,213,17,20,"#633c3a",ink,3);oval(360,222,11,7,"#dc9892",null)}
 else{line([[360,194],[350,204],[340,200]],ink,3);line([[360,194],[370,204],[380,200]],ink,3)}
 line([[279,183],[245,175]],ink,3);line([[279,197],[242,202]],ink,3);line([[442,183],[476,175]],ink,3);line([[442,197],[479,202]],ink,3);
 line([[436,182],[424,208]],"#a66d5f",4);line([[425,185],[439,200]],"#a66d5f",3);
 if(sad){for(const px of [312,409]){path([[px,184],[px-6,213],[px-1,228],[px+7,218]],"#8ac9ed",null)}}
 oval(360,258,28,28,"#c9a252",ink,5);ball(360,258,19);line([[360,286],[360,311]],"#a54339",6);path([[352,304],[368,304],[373,335],[346,335]],"#bd5144",ink,2);
 if(id==="late"||id==="error"||id==="failure"){oval(265,164,26,30,white,ink,4);oval(455,164,26,30,white,ink,4)}
 else{oval(285,285,29,21,white,ink,4);oval(434,285,29,21,white,ink,4)}
 // Foreground action objects change with each diagnosis.
 if(id==="loading"){oval(460,217,39,39,"#a4cbbe99",ink,8);line([[485,246],[519,282]],ink,12)}
 if(id==="notice"){path([[430,252],[487,224],[487,288],[430,274]],"#edcf85",ink,4);line([[487,235],[530,211]],"#f1d394",5);line([[493,255],[548,255]],"#f1d394",5)}
 if(id==="bp"){box(422,272,112,62,"#7d553d",ink,7);line([[430,282],[527,282]],"#b38a61",4);coin(584,302)}
 if(id==="value"){box(419,250,95,89,"#e6dabb",ink,9);box(431,260,69,26,"#596c58",null,3);for(let i=0;i<3;i++)for(let j=0;j<3;j++)box(433+i*23,294+j*12,16,7,"#826f51",null,2);coin(546,301)}
 if(id==="swap"){card(440,273,.12);card(475,273,.27)}
 if(id==="master"){path([[309,46],[298,9],[337,25],[360,0],[383,25],[422,9],[411,46]],"#edc65b",ink,4);oval(360,22,7,7,"#a94f45",null)}
 if(id==="game"||id==="attack"||id==="possess"||id==="counter"||id==="cross")ball(496,329,35);
 if(id==="first"){box(428,266,85,70,"#d3aa63",ink);line([[470,267],[470,336]],"#a94f45",10);line([[428,286],[513,286]],"#a94f45",9)}
 if(id==="drama"){box(430,274,107,58,"#d9d0bd",ink,5);path([[430,269],[537,243],[537,264],[430,290]],"#25352d",ink);for(let i=0;i<4;i++)line([[440+i*25,264-i*6],[450+i*25,270-i*6]],"#d7d9d0",5)}
 if(id==="success"){for(let i=0;i<10;i++){const xx=30+i*67,yy=30+(i*37)%190;line([[xx,yy],[xx+12,yy+19]],i%2?"#f1d78f":"#fff2cb",5)}}
 c.restore();
}
const cache=new Map();
function image(id){if(typeof document==="undefined")return "";if(!cache.has(id)){const c=document.createElement("canvas");c.width=360;c.height=200;const ctx=c.getContext("2d");if(!ctx)return "";scene(ctx,id,0,0,360,200);cache.set(id,c.toDataURL("image/png"))}return cache.get(id)}
function attach(el,id,cls="fg-mascot-small"){if(!el)return;let img=el.querySelector(":scope > img.fg-mascot-art");if(!img){img=document.createElement("img");img.className="fg-mascot-art "+cls;img.alt="";img.decoding="async";el.prepend(img)}if(img.dataset.scene!==id){img.src=image(id);img.dataset.scene=id}}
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
 rect(44,195,992,445,t.color,20);c.save();c.beginPath();if(c.roundRect)c.roundRect(44,195,992,445,20);else c.rect(44,195,992,445);c.clip();scene(c,t.id,44,195,992,445);c.restore();
 rect(65,214,950,82,"#17392de8",14);text(t.name,540,255,49,"#fff4d8",900,"center",920);
 rect(65,554,950,64,"#17392ded",12);text("“"+t.quip+"”",540,586,32,"#fff9e7",700,"center",910);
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
const api={types,metrics,priceComparison,classify,scene,image,attach,draw};if(typeof module!=="undefined"&&module.exports)module.exports=api;else{root.FGMascot=api;if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot()}
})(typeof window!=="undefined"?window:globalThis);
