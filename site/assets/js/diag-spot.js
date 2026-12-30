/* 전적 진단 맨 위의 "바꿀 자리 1곳".
   - 새로 계산하지 않아요. app.js의 '우선 보강'(worst)·'보강 우선 점검'·대체 추천(recoFor) 결과를 그대로 옮겨 보여 줘요.
   - 후보를 누르면 카드 창이 열리고, ★은 내 카드(mycards.js)에 담아요. */
(()=>{"use strict";
if(window.FGDiagSpot)return;
const SHOW=3,REF_MIN=100;   // 평점 차이는 비교 표본이 100명 이상일 때만 숫자로 말해요.
const RATES=new Set(["finish","pass","dribble","duel","aerial","tackle"]);
const num=v=>Number.isFinite(v);
const el=()=>document.getElementById("dSpot");
const day=s=>{const m=/^\d{4}-(\d\d)-(\d\d)/.exec(s||"");return m?`${+m[1]}월 ${+m[2]}일 시세`:""};

/* 무엇을 말할지: 바꿀 자리(replace) / 급한 곳 없음(ok) / 아직 이름(early). low는 '보강 우선 점검'의 첫 선수예요. */
function verdict(worst,low,enough){
 if(worst)return {state:"replace",x:worst};
 return {state:enough?"ok":"early",x:low||null};
}
/* 이유 한 줄: 랭커 평점과의 차이가 먼저, 아니면 가장 낮은 역할 지표, 그것도 없으면 종합 점수 */
function reason(x,name,label){
 const r=x.rtRef,gap=r?r.avg-x.avg:0;
 if(r&&r.n>=REF_MIN&&gap>=.1-1e-9)return {what:"평점",mine:x.avg.toFixed(2),than:`${label(r.basis)} ${name} 평균(${r.avg.toFixed(2)})`,gap:`${gap.toFixed(2)} 낮아요`,n:x.apps};
 // 경기당 횟수는 평균이 0.3회는 되어야 비교해요(랭커 비교와 같은 기준).
 const item=(x.why?.items||[]).filter(i=>i.score<75&&num(i.mine)&&num(i.ref)&&(RATES.has(i.k)||i.ref>=.3)).sort((a,b)=>a.score-b.score)[0];
 if(item){
  const rate=RATES.has(item.k),show=v=>rate?Math.round(v*100)+"%":v.toFixed(2);
  if(show(item.mine)!==show(item.ref))return {what:(rate?"":"평균 ")+item.label,mine:show(item.mine),than:`${x.evalBasis?.startsWith("최근 상대")?"만난 상대":"챔피언스"} ${name} 평균 ${show(item.ref)}`,gap:"",n:x.roleApps};
 }
 return {what:"종합",mine:x.eval+"점",than:"비교 평균 75점",gap:"",n:x.roleApps};
}
/* 후보: 추천 순서에서 앞 3장, 내 카드와의 가격 차이. 강화까지 넣은 OVR이 지금보다 낮은 카드는 다른 후보가 있으면 빼요. */
function picks(x){
 const all=x.recos?.list||[],up=all.filter(c=>!(c.gain<0));
 return (up.length?up:all).slice(0,SHOW).map(c=>({...c,diff:x.price>0&&c.price>0?c.price-x.price:null,why:(c.why||[]).filter(w=>!/강 추천$|^시세 |^몸무게 /.test(w)).slice(0,2).map(w=>w.replace(/^강화 포함 /,""))}));
}
const diffText=v=>v===null?"":Math.abs(v)<1?"같은 가격":(v>0?"+":"-")+fmtBP(Math.abs(v));

function who(x){return `${sch(x.seasonId??Math.floor(x.spId/1e6))}<b>${esc(x.name)}</b>${gch(x.grade||1)}`}
function pickHTML(c){
 return `<li><button type="button" class="spot-pick" data-spot-card="${c.id}" data-spot-grade="${c.grade}"><span class="spot-face"><img src="https://fco.dn.nexoncdn.co.kr/live/externalAssets/common/playersAction/p${c.id}.png" alt="" loading="lazy" onerror="this.remove()"></span>
 <span class="spot-nm">${sch(Math.floor(c.id/1e6))}<b>${esc(c.name)}</b>${gch(c.grade)}</span>
 <span class="spot-pr"><b>${fmtBP(c.price)}</b>${c.diff===null?"":`<em class="${c.diff>0?"more":"less"}">${diffText(c.diff)}</em>`}</span>
 ${c.why.length?`<span class="spot-plus">${c.why.map(esc).join(" · ")}</span>`:""}</button>${c.quiet?QUIET_TAG:""}<button type="button" class="spot-star" data-mc="${c.id}:${c.grade}" data-mc-name="${esc(c.name)}" data-mc-label="1" aria-pressed="false" aria-label="${esc(c.name)} ${c.grade}강 내 카드에 담기">★</button></li>`;
}
const more=(x,text)=>`<button type="button" class="spot-more" data-reco="${x.spId}" aria-haspopup="dialog">${text}</button>`;
function html(a,v){
 const x=v.x,g=x&&RT_GROUP[x.pos],why=x&&reason(x,RT_GNAME[g]||x.pos,rtLabel);
 const line=x?`<p class="spot-why"><span>${why.n}경기 ${esc(why.what)} <b>${esc(why.mine)}</b></span><span>${esc(why.than)}${why.gap?`보다 <b class="low">${why.gap}</b>`:""}</span></p>`:"";
 if(v.state!=="replace")return `<div class="spot-h"><h2>${v.state==="ok"?"급하게 바꿀 자리는 없어요":"아직 판단하기 일러요"}</h2></div>`+
  (x?`<div class="spot-me"><small>가장 낮은 자리</small><span class="pos">${esc(x.pos)}</span>${who(x)}</div>${line}<div class="spot-f">${more(x,"후보 보기")}</div>`
   :v.state==="ok"?"":`<p class="spot-why"><span>${dEnoughGames(a,false)?"비교할 기록이 아직 부족해요.":"한 자리에서 10경기 넘게 뛴 선수가 더 필요해요."}</span></p>`);
 const list=picks(x),keep=x.recos?.need?.name;
 return `<div class="spot-h"><h2>바꿀 자리 1곳</h2><small>${day(x.market?.date)}</small></div>
 <div class="spot-me"><span class="pos">${esc(x.pos)}</span>${who(x)}${x.price>0?`<span class="spot-mine">지금 ${fmtBP(x.price)}</span>`:""}</div>${line}
 ${list.length?`<ul class="spot-list">${list.map(pickHTML).join("")}</ul>`:`<p class="spot-none">${esc(x.recos?x.recos.err||(keep?`${keep} 팀컬러를 유지하면서 더 나은 후보를 찾지 못했어요.`:"비슷한 가격대에서 더 나은 후보를 찾지 못했어요."):"후보를 불러오지 못했어요.")}</p>`}
 <div class="spot-f">${list.length&&keep?`<small>${esc(keep)} 팀컬러 유지</small>`:""}${more(x,list.length?"후보 더 보기":x.recos&&!x.recos.err?"예산 바꿔 찾기":"다시 찾기")}</div>`;
}
function clear(){const box=el();if(box){box.hidden=true;box.innerHTML="";delete box.dataset.state}}
function render(d,a,worst){
 const box=el();if(!box)return;
 if(d.sample||a.sample){clear();return}
 box.hidden=false;
 if(!a.enriched){box.dataset.state="wait";box.innerHTML='<div class="spot-h"><h2>바꿀 자리 1곳</h2></div><p class="spot-why" role="status"><span>기록과 시세를 비교하고 있어요…</span></p><ul class="spot-list spot-wait" aria-hidden="true"><li></li><li></li><li></li></ul>';return}
 try{
  const v=verdict(worst,dReviewPriority(a)[0],dEnoughGames(a));
  box.dataset.state=v.state;box.innerHTML=html(a,v);
  if(box.querySelector("[data-mc]"))myCards().then(m=>m.paint(box)).catch(()=>box.querySelectorAll(".spot-star").forEach(b=>b.remove()));
 }catch{clear()}   // 이 카드가 잘못돼도 아래 진단은 그대로 보여요.
}
document.addEventListener("click",e=>{
 const box=el();if(!box?.contains(e.target))return;
 const card=e.target.closest("[data-spot-card]");if(card){window.FGOpenCard?.(+card.dataset.spotCard,+card.dataset.spotGrade);return}
 const reco=e.target.closest("[data-reco]");if(reco)recoOpen(+reco.dataset.reco,reco);
});
window.FGDiagSpot={render,clear,verdict,reason,picks,diffText};
})();
