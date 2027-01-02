/* 랭커 선발 11명([넥슨 포지션 번호, 선수, 강화])을 경기장 줄과 AI 스쿼드 자리로 바꿔요. */
(function(root,make){const api=make();if(typeof module==="object"&&module.exports)module.exports=api;else root.FGLineup=api})(typeof self==="undefined"?this:self,function(){
"use strict";
const NAMES=["GK","SW","RWB","RB","RCB","CB","LCB","LB","LWB","RDM","CDM","LDM","RM","RCM","CM","LCM","LM","RAM","CAM","LAM","RF","CF","LF","RW","RS","ST","LS","LW"];
// 위(공격)부터 아래로, 각 줄은 왼쪽부터
const ROWS=[[27,26,25,24,23],[22,21,20],[19,18,17],[16,15,14,13,12],[11,10,9],[8,7,6,5,1,4,3,2],[0]];
const pick=(p,ids)=>ids.map(n=>p.find(x=>x[0]===n)).filter(Boolean);
const rows=p=>ROWS.map(ids=>pick(p,ids)).filter(r=>r.length);
const SLOTS={"41230":["GK","LB","CB","CB","RB","CDM","CM","CM","LAM","CAM","RAM"],"41410":["GK","LB","CB","CB","RB","CDM","LM","CM","CM","RM","CAM"]};
/* AI 스쿼드에 있는 두 전술(4-1-2-3-0, 4-1-4-1-0)이면 자리 순서대로, 아니면 null */
function formation(p,engine){
 const E=engine||(typeof self!=="undefined"?self.FGSquad:null);
 if(!E||!Array.isArray(p)||p.length!==11)return null;
 const gk=pick(p,[0]),back=pick(p,ROWS[5]),low=pick(p,ROWS[4]),mid=pick(p,ROWS[3]),am=pick(p,ROWS[2]);
 if(gk.length!==1||back.length!==4||low.length!==1)return null;
 const id=mid.length===2&&am.length===3?"41230":mid.length===4&&am.length===1?"41410":null;if(!id)return null;
 const named=SLOTS[id].map((name,i)=>[name,[...gk,...back,...low,...mid,...am][i]]);
 return {id,slots:E.FORMATIONS[id].map(name=>named.splice(named.findIndex(x=>x[0]===name),1)[0][1])};
}
/* 공식경기: 포지션 구성이 같은 전술을 찾아요. 딱 맞는 게 없으면 윙과 측면 미드필더처럼 가까운 자리를 같은 것으로 봐요. */
const PLAIN=["GK","CB","RWB","RB","CB","CB","CB","LB","LWB","CDM","CDM","CDM","RM","CM","CM","CM","LM","CAM","CAM","CAM","CF","CF","CF","RW","ST","ST","ST","LW"];
const NEAR={LWB:"LB",RWB:"RB",LW:"LM",RW:"RM",CF:"ST"},NEARER={...NEAR,CDM:"CM",CAM:"CM"};
function official(p,engine){
 const E=engine||(typeof self!=="undefined"?self.FGSquad:null);if(!E||!Array.isArray(p)||p.length!==11)return null;
 const line=rows(p).reverse().flat();
 for(const map of [{},NEAR,NEARER]){
   const key=names=>names.map(n=>map[n]||n),mine=key(line.map(x=>PLAIN[x[0]])),want=[...mine].sort().join();
   const id=Object.keys(E.FORMATIONS).filter(k=>!E.MANAGER_FORMATIONS.includes(k)).find(k=>key(E.FORMATIONS[k]).sort().join()===want);
   if(!id)continue;
   const left=line.map((x,i)=>[mine[i],PLAIN[x[0]],x]);
   return {id,slots:E.FORMATIONS[id].map(n=>{let i=left.findIndex(x=>x[1]===n);if(i<0)i=left.findIndex(x=>x[0]===(map[n]||n));return left.splice(i,1)[0][2]})};
 }
 return null;
}
/* 넥슨 데이터센터와 같은 특성 그림 */
const ICONS={"크로스 포쳐":51,"아크로바틱 피니셔":50,"타이탄":64,"트릭스터":65,"레이저 슈터":66,"프레데터":67,"GK 데드아이":68,"커맨더":59,"스피드스터":63,"파이터":56,"라인 브레이커":52,"블로커":62,"와일드 태클러":53,"2개의 심장":55,"체이서":54,"GK 빠른 반응":57,"GK 공중볼 장악":60,"예리한 감아차기":13,"아웃사이드 슈팅/크로스":25,"파워 헤더":22,"중거리 슛 선호":16,"칩슛 선호":41,"초 장거리 스로인":24,"장거리 스로잉":1,"패스 마스터":27,"긴 패스 선호":15,"얼리 크로스 선호":12,"화려한 개인기":14,"스피드 드리블러":17,"테크니컬 드리블러":42,"개인 플레이 선호":9,"화려한 걷어내기":29,"슬라이딩 태클 선호":7,"파울 유도 선호":3,"강철몸":5,"유리몸":4,"승부욕":28,"트러블 메이커":11,"플레이 메이커":18,"선호 포지션 고집":0,"주발 선호":6,"GK 능숙한 펀칭":20,"GK 멀리 던지기":21,"GK 침착한 1:1 수비":23,"스위퍼 키퍼":43,"GK 소극적 크로스 수비":48,"GK 적극적 크로스 수비":49,"GK 공격 가담":19};
const trait=name=>ICONS[name]==null?'<i class="fg-trait-text">'+name+"</i>":'<img class="fg-trait" src="https://fco.dn.nexoncdn.co.kr/live/externalAssets/common/traits/trait_icon_'+String(ICONS[name]).padStart(2,"0")+'.png" alt="'+name+'" title="'+name+'" data-trait="'+name+'" draggable="false">';
/* 홈 신규카드와 같은 깔창 모양 발 배지. 5는 초록, 나머지는 회색 */
const SOLE='<path d="M8 1C12.6 1 15.6 3.6 15.8 8.2 16 11.6 15 13.8 13.7 15.7 12.7 17.2 12.5 18.8 13.1 20.6 13.8 22.8 13.5 25.7 10.7 26.9 8.3 27.9 5.3 27.1 4.1 24.7 2.7 21.9 1.9 18.1 1.7 14.5 1.5 10.1 1.5 6.1 3.5 3.5 4.7 1.9 6.2 1 8 1Z"/>';
const sole=(n,right)=>'<svg class="sq-sole'+(n===5?" max":"")+'" viewBox="0 0 17.4 28.4" aria-hidden="true"><g'+(right?' transform="translate(17.4 0) scale(-1 1)"':"")+">"+SOLE+'</g><text x="'+(right?9:8.4)+'" y="19.2" text-anchor="middle">'+n+"</text></svg>";
const feet=(l,r)=>'<span class="sq-feet" role="img" aria-label="왼발 '+l+", 오른발 "+r+'">'+sole(l)+sole(r,true)+"</span>";
return {NAMES,PLAIN,rows,formation,official,ICONS,trait,feet};
});
