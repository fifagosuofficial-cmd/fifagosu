/* "거래 드묾" 표시([data-quiet])를 누르거나 올리면 한 줄로 알려 줘요. */
(function(){
"use strict";
const WHY="최근 한 달 가격이 거의 안 변해서 이 값에 ";
let tip=null,owner=null;
const find=e=>e.target.closest?.("[data-quiet]");
function hide(){if(tip)tip.hidden=true;owner=null}
function show(el){
 if(!tip){tip=document.createElement("div");tip.id="quietTip";tip.className="quiet-tip";tip.setAttribute("role","tooltip")}
 (el.closest("dialog")||document.body).append(tip);
 owner=el;tip.textContent=WHY+(el.dataset.quiet==="sell"?"못 팔":"못 살")+" 수 있어요";tip.hidden=false;el.setAttribute("aria-describedby","quietTip");
 const r=el.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight,room=document.documentElement.clientWidth;
 tip.style.left=Math.max(8,Math.min(room-w-8,r.left+r.width/2-w/2))+"px";
 tip.style.top=(r.top-h-6>8?r.top-h-6:r.bottom+6)+"px";
}
document.addEventListener("pointerover",e=>{if(e.pointerType!=="mouse")return;const el=find(e);if(el)show(el);else if(owner)hide()});
// 강화 순위는 줄 전체가 버튼이라, 표시를 누른 클릭은 줄까지 보내지 않아요.
document.addEventListener("click",e=>{const el=find(e);if(!el){hide();return}e.preventDefault();e.stopPropagation();if(owner===el&&e.pointerType!=="mouse")hide();else show(el)},true);
document.addEventListener("keydown",e=>{if(e.key==="Escape"){hide();return}const el=find(e);if(el&&(e.key==="Enter"||e.key===" ")){e.preventDefault();e.stopPropagation();show(el)}},true);
document.addEventListener("scroll",hide,true);
})();
