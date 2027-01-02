/* 감독모드 선발 11명([넥슨 포지션 번호, 선수, 강화])을 경기장 줄과 AI 스쿼드 자리로 바꿔요. */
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
return {NAMES,rows,formation};
});
