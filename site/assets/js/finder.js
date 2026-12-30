/* 카드 검색의 조건 찾기: 포지션·강화 단계·목표 OVR·급여·예산.
   - app.js의 카드 검색 화면(#v-cards)이 열릴 때만 받아요. 조건이 없으면 기존 검색이 그대로 돌아가요.
   - 카드 정보는 매일 만들어 두는 /assets/finder-data/ 에서 조건을 처음 고를 때 받아요(base + 고른 강화 단계).
   - 강화 반영 OVR은 app.js의 GRADE_BONUS를 그대로 써요(1강 OVR + 단계별 보너스, 적응도 1단계 기준).
   app.js의 CARDS·cardMatcher·renderCards·gch·sch·pimg·esc·fmtBP·statCls·staticCardIds를 같이 써요. */
(()=>{"use strict";
if(window.FGFinder)return;
const GRADES=13,PAGE=60,DATA="/assets/finder-data",$$=id=>document.getElementById(id);
const POS=["GK","CB","LB","RB","LWB","RWB","CDM","CM","CAM","LM","RM","LW","RW","CF","ST"];
const UNITS=[["만",1e4],["억",1e8],["조",1e12]],SORTS=["rel","ovr","pdesc","pasc"];
const src=document.currentScript?.src||"";

/* ---------- 계산(화면과 무관) ---------- */
function decode(b){
 const n=Array.isArray(b?.ids)?b.ids.length:0;
 if(!n||!b.key||![b.pay,b.set,b.ovr,...b.diff].every(x=>x.length===n))throw Error("finder base");
 const ids=new Int32Array(n);let at=0;for(let i=0;i<n;i++)ids[i]=at+=b.ids[i];
 return {key:b.key,n,ids,sets:b.sets,pay:Uint8Array.from(b.pay),set:Uint16Array.from(b.set),ovr:Int16Array.from(b.ovr),diff:b.diff.map(x=>Int16Array.from(x))};
}
/* 강화를 안 고르면 카드마다 조건에 맞는 단계 중 가장 싼 단계를, "OVR 높은 순"이면 OVR이 가장 높은 단계를 찾아요. */
const gradesFor=c=>c.grade?[c.grade]:c.ovr||c.sort==="ovr"?Array.from({length:GRADES},(_,i)=>i+1):[1];
const tier=p=>p>0?0:p<0?1:2;   // 0 거래됨 · 1 거래 드묾(음수) · 2 시세 없음
function search(base,prices,c,bonus,pass){
 const grades=gradesFor(c),slot=base.sets.map(s=>c.pos?s.indexOf(c.pos):0),max=c.budget||Infinity,priced=!!(c.budget||c.trade),high=c.sort==="ovr";
 const card=[],grade=[],ovr=[],price=[];let quiet=0;
 for(let i=0;i<base.n;i++){
  const k=slot[base.set[i]];if(k<0||c.pay&&!(base.pay[i]>0&&base.pay[i]<=c.pay))continue;
  const own=base.ovr[i]+(k?base.diff[k-1][i]:0);
  let g=0,p=0;
  for(const x of grades){
   if(c.ovr&&own+bonus[x]<c.ovr)continue;
   const v=prices[x][i],bp=Math.abs(v);
   if(priced&&!v||bp>max)continue;
   // 단계는 낮은 순서로 봐요. 높은 순이면 시세가 있는 가장 높은 단계가 남아요.
   if(!g||(high?v||!p:tier(v)<tier(p)||tier(v)===tier(p)&&bp<Math.abs(p))){g=x;p=v}
  }
  if(!g||pass&&!pass(i))continue;
  if(p<0)quiet++;
  card.push(i);grade.push(g);ovr.push(own+bonus[g]);price.push(p);
 }
 return {card,grade,ovr,price,quiet,slot};
}
/* 가격 낮은 순은 거래 드묾과 시세 없는 카드를 뒤로 보내요. 멈춘 가격이 최저가로 올라오지 않게요.
   9만 장을 다 줄 세우면 휴대폰에서 느려서, 지금 보여 줄 앞쪽 need장만 골라요. */
function order(r,sort,first,need=Infinity){
 const {card,ovr,price}=r,n=card.length,low=(a,b)=>tier(price[a])-tier(price[b])||Math.abs(price[a])-Math.abs(price[b]);
 const by={
  pasc:(a,b)=>low(a,b)||ovr[b]-ovr[a]||card[b]-card[a],
  pdesc:(a,b)=>Math.abs(price[b])-Math.abs(price[a])||ovr[b]-ovr[a]||card[b]-card[a],
  ovr:(a,b)=>ovr[b]-ovr[a]||low(a,b)||card[b]-card[a],
 };
 by.rel=first?(a,b)=>first(card[b])-first(card[a])||by.ovr(a,b):by.ovr;
 const cmp=by[sort]||by.pasc;let top=[],last=-1;
 for(let j=0;j<n;j++){
  if(last>=0&&cmp(j,last)>0)continue;
  top.push(j);if(top.length>=need*4){top.sort(cmp).length=need;last=top[need-1]}
 }
 top.sort(cmp);if(top.length>need)top.length=need;return top;
}
/* 파일의 줄 번호로 카드를 찾아요. 카드 목록이나 받은 파일이 바뀌면 줄 순서도 바뀌니 표를 다시 만들어요. */
function namer(){
 let names=null,ofCards=null,ofBase=null;
 return (base,cards,i)=>{
  if(ofCards!==cards||ofBase!==base){ofCards=cards;ofBase=base;const at=new Map(cards.map(c=>[c.id,c]));names=Array.from(base.ids,id=>at.get(id))}
  return names[i];
 };
}
/* "1억 5000만", "1억 5000", "1.5억", "100,000,000"처럼 적어도 읽어요. 단위가 없으면 고른 단위로, 100만이 넘는 숫자는 BP 그대로 봐요. */
function parseBudget(text,unit){
 const t=String(text??"").normalize("NFKC").replace(/[\s,]|BP/gi,"");let n=0;
 if(/[만억조]/.test(t)){
  if(!/^(?:\d+(?:\.\d+)?[만억조])+\d*$/.test(t))return 0;
  let step=1;for(const [,v,u] of t.matchAll(/(\d+(?:\.\d+)?)([만억조]?)/g)){const size=UNITS.find(x=>x[0]===u)?.[1]||step;n+=v*size;step=size/1e4}
 }else if(/^\d+(?:\.\d+)?$/.test(t))n=t>=1e6?+t:t*(UNITS.find(x=>x[0]===unit)?.[1]||1e8);
 n=Math.round(n);return Number.isSafeInteger(n)&&n>0?n:0;
}
/* 예산을 입력칸에 넣을 [숫자, 단위]로 바꿔요. 소수 둘째 자리까지 딱 떨어지는 큰 단위를 써요. */
function splitBudget(n){const u=[...UNITS].reverse().find(([,v])=>n>=v&&n%(v/100)===0)||UNITS[0];return [String(n/u[1]),u[0]]}
const inRange=(v,max)=>{const n=Number(v);return /^\d{1,15}$/.test(String(v??""))&&n>0&&n<=max?n:0};
function fromURL(q){
 const s=q.get("sort"),pos=String(q.get("pos")||"").toUpperCase();
 return {q:(q.get("q")||"").slice(0,60),season:inRange(q.get("season"),9999),trade:q.get("trade")==="1",sort:SORTS.includes(s)?s:"",
  pos:POS.includes(pos)?pos:"",grade:inRange(q.get("grade"),GRADES),ovr:inRange(q.get("ovr"),300),pay:inRange(q.get("pay"),100),budget:inRange(q.get("budget"),1e15)};
}
const active=c=>!!(c.pos||c.grade||c.ovr||c.pay||c.budget);
/* 조건이 있으면 싼 순서, 없으면 관련도가 기본이에요. 기본값은 주소에 적지 않아요. */
const baseSort=c=>active(c)?"pasc":"rel";
function toURL(q,c){
 const put=(k,v)=>v?q.set(k,v):q.delete(k);
 put("q",c.q);put("season",c.season);put("sort",c.sort===baseSort(c)?"":c.sort);put("trade",c.trade?1:"");
 for(const k of ["pos","grade","ovr","pay","budget"])put(k,c[k]);
 q.delete("card");return q;
}

/* ---------- 받기 ---------- */
let base=null,prices={},pending=null;const jobs={};
async function getJSON(name,fresh){const r=await fetch(DATA+"/"+name+".json",fresh?{cache:"reload"}:{});if(!r.ok)throw Error(name);return r.json()}
async function fetchAll(grades,fresh){
 const get=name=>fresh?getJSON(name,true):jobs[name]??=getJSON(name).finally(()=>delete jobs[name]);
 const need=grades.filter(g=>fresh||!prices[g]),[b,...list]=await Promise.all([base&&!fresh?base:get("base").then(decode),...need.map(g=>get("g"+g))]);
 // 사이트가 새로 올라가는 중에 받은 파일은 카드 줄이 서로 다를 수 있어요.
 if(list.some(x=>x.key!==b.key||x.price?.length!==b.n))return false;
 if(fresh)prices={};
 base=b;need.forEach((g,i)=>prices[g]=Float64Array.from(list[i].price));return true;
}
const loaded=grades=>!!base&&grades.every(g=>prices[g]);
async function load(grades){if(!await fetchAll(grades)&&!await fetchAll(grades,true))throw Error("finder key")}

window.FGFinder={decode,search,order,namer,gradesFor,parseBudget,splitBudget,fromURL,toURL,active,draw:()=>false};
const root=$$("cFinder");if(!root||typeof GRADE_BONUS==="undefined")return;

/* ---------- 화면 ---------- */
if(!document.querySelector('link[href*="finder.css"]')){const l=document.createElement("link");l.rel="stylesheet";l.href=src?src.replace("/js/finder.js","/css/finder.css"):"/assets/css/finder.css";document.head.append(l)}
const opt=(v,t)=>'<option value="'+v+'">'+t+'</option>';
root.innerHTML='<button type="button" class="cf-toggle" id="cfToggle" aria-expanded="false" aria-controls="cfBody"><span>포지션·강화·OVR·급여·예산</span><b id="cfCount" hidden></b></button>'
 +'<div class="cf-body" id="cfBody">'
 +'<label class="f">포지션<select id="cfPos">'+opt("","전체")+POS.map(p=>opt(p,p)).join("")+'</select></label>'
 +'<label class="f">강화<select id="cfGrade">'+opt("","상관없음")+Array.from({length:GRADES},(_,i)=>opt(i+1,(i+1)+"강")).join("")+'</select></label>'
 +'<label class="f">OVR<span class="cf-in"><input id="cfOvr" inputmode="numeric" maxlength="3" placeholder="130" autocomplete="off" title="강화 반영, 적응도 1단계 기준"><i>이상</i></span></label>'
 +'<label class="f">급여<span class="cf-in"><input id="cfPay" inputmode="numeric" maxlength="2" placeholder="25" autocomplete="off"><i>이하</i></span></label>'
 +'<div class="f cf-money"><label for="cfBudget">예산</label><span class="cf-in"><input id="cfBudget" inputmode="decimal" maxlength="24" placeholder="1" autocomplete="off"><select id="cfUnit" aria-label="예산 단위">'+UNITS.map(u=>opt(u[0],u[0])).join("")+'</select><i>이하</i></span></div>'
 +'</div>';
const el=Object.fromEntries(["cfToggle","cfCount","cfPos","cfGrade","cfOvr","cfPay","cfBudget","cfUnit","cChips","cq","cSeason","cSort","cTrade","cCount","cRes","cMore"].map(k=>[k,$$(k)]));
el.cfUnit.value="억";
let season=0,ownSort=false,last=null,drawn=0,used=false;
const mine=()=>/^\/cards(?:\.html)?\/?$/.test(location.pathname);
const read=()=>({q:el.cq.value.trim(),season:season||+el.cSeason.value||0,trade:el.cTrade.checked,sort:el.cSort.value,pos:el.cfPos.value,grade:+el.cfGrade.value||0,
 ovr:inRange(el.cfOvr.value,300),pay:inRange(el.cfPay.value,100),budget:parseBudget(el.cfBudget.value,el.cfUnit.value)});
function setBudget(n){const [v,u]=n?splitBudget(n):["",el.cfUnit.value];el.cfBudget.value=v;el.cfUnit.value=u}
function chips(c){
 const list=[["pos",c.pos],["grade",c.grade&&c.grade+"강"],["ovr",c.ovr&&"OVR "+c.ovr+" 이상"],["pay",c.pay&&"급여 "+c.pay+" 이하"],["budget",c.budget&&"예산 "+fmtBP(c.budget)+" 이하"]].filter(x=>x[1]);
 el.cfCount.textContent=list.length;el.cfCount.hidden=!list.length;
 if(c.season)list.push(["season",sname(c.season)]);
 if(c.trade)list.push(["trade","거래 가능만"]);
 const focused=el.cChips.contains(document.activeElement);
 el.cChips.hidden=!list.length;
 el.cChips.innerHTML=list.map(([k,t])=>'<button type="button" class="cf-chip" data-cf-drop="'+k+'" aria-label="'+esc(t)+' 조건 지우기">'+esc(t)+'<i aria-hidden="true">×</i></button>').join("")+(list.length?'<button type="button" class="cf-clear" data-cf-drop="all">조건 지우기</button>':"");
 if(focused)(el.cChips.querySelector("button")||el.cq).focus();
}
function save(c){if(!mine())return;const u=new URL(location.href);toURL(u.searchParams,c);if(u.href!==location.href)try{history.replaceState(history.state,"",u)}catch{}}
/* 조건이 바뀔 때마다: 기본 정렬 → 주소 → 다시 그리기 */
function changed(){
 let c=read();
 if(!ownSort&&c.sort!==baseSort(c)){el.cSort.value=baseSort(c);c=read()}
 if(active(c)&&!used){used=true;window.FGUsage?.("card_search")}
 save(c);cLimit=PAGE;
 if(cardsReady)renderCards();else{chips(c);if(active(c)&&!loaded(gradesFor(c)))load(gradesFor(c)).catch(()=>{})}
}
function drop(k){
 const all=k==="all",is=x=>all||k===x;
 if(is("pos"))el.cfPos.value="";if(is("grade"))el.cfGrade.value="";if(is("ovr"))el.cfOvr.value="";if(is("pay"))el.cfPay.value="";if(is("budget"))setBudget(0);
 if(is("season")){season=0;el.cSeason.value=""}if(is("trade"))el.cTrade.checked=false;if(all)ownSort=false;
 changed();
}
const nameAt=namer(),cardAt=i=>nameAt(base,CARDS,i);
function cardHTML(r,j){
 const i=r.card[j],c=cardAt(i),g=r.grade[j],p=r.price[j],set=base.sets[base.set[i]],pos=set[r.slot[base.set[i]]];
 const body=pimg(c.id)+'<div class="nm">'+sch(c.sid)+esc(c.name)+'</div><div class="cm"><b class="'+statCls(r.ovr[j])+'">'+r.ovr[j]+'</b> '+esc(pos)+' · 급여 '+(base.pay[i]||"-")+'</div>'
  +'<div class="cp">'+gch(g)+' '+(p?fmtBP(Math.abs(p)):"거래 불가")+'</div>'+(p<0?'<i class="quiet-tag" data-quiet="buy" role="button" tabindex="0">거래 드묾</i>':"");
 const at='class="ccard" data-sp="'+c.id+'" data-grade="'+g+'"';
 return staticCardIds.has(c.id)?'<a '+at+' href="/cards/'+c.id+'/">'+body+'</a>':'<button type="button" '+at+'>'+body+'</button>';
}
const busy=on=>el.cRes.classList.toggle("cf-busy",on);
/* app.js의 renderCards()가 부르면 그려요. 조건이 없으면 false를 돌려줘 기존 목록이 나오게 해요. */
function draw(limit){
 if(season){el.cSeason.value=season;season=0}
 const c=read();chips(c);
 if(!active(c)){last=null;busy(false);return false}
 const grades=gradesFor(c);
 if(!loaded(grades)){
  busy(true);el.cCount.textContent="조건에 맞는 카드를 찾는 중이에요…";
  const run=pending=load(grades).then(()=>{if(pending===run)renderCards()},()=>{
   if(pending!==run)return;busy(false);last=null;drawn=0;el.cRes.innerHTML="";el.cMore.hidden=true;
   el.cCount.innerHTML='카드 정보를 불러오지 못했어요. <button type="button" class="cf-retry" data-cf-retry>다시 시도</button>';
  });
  return true;
 }
 pending=null;
 const key=JSON.stringify(c);
 if(last?.key!==key||last.base!==base||last.cards!==CARDS){
  const hit=cardMatcher(),first=norm(c.q.split(/\s+/)[0]||"");
  const r=search(base,prices,c,GRADE_BONUS,i=>{const x=cardAt(i);return !!x&&(!hit||hit(x))});
  last={key,base,cards:CARDS,r,sort:c.sort,first:first&&(i=>+cardAt(i).key.startsWith(first)),order:[]};drawn=0;
 }
 const {r}=last,n=r.card.length,to=Math.min(n,limit);if(drawn>to)drawn=0;
 if(last.order.length<to)last.order=order(r,last.sort,last.first,to*4);
 const html=last.order.slice(drawn,to).map(j=>cardHTML(r,j)).join("");
 busy(false);
 if(drawn)el.cRes.insertAdjacentHTML("beforeend",html);else el.cRes.innerHTML=html;
 drawn=to;el.cMore.hidden=n<=to;
 el.cCount.textContent=n?n.toLocaleString()+"장 찾았어요"+(c.sort==="pasc"&&r.quiet&&r.quiet<n?" · 거래 드묾 "+r.quiet.toLocaleString()+"장은 뒤에 있어요":"")+(c.ovr?" · OVR은 적응도 1 기준이에요":""):"조건에 맞는 카드가 없어요. 조건을 하나 줄여 보세요.";
 if(r.quiet&&!document.querySelector('script[src*="quiet-tip.js"]')){const s=document.createElement("script");s.src=src?src.replace("/finder.js","/quiet-tip.js"):"/assets/js/quiet-tip.js";document.head.append(s)}
 return true;
}
FGFinder.draw=draw;

let wait=0,typed=0;const soon=()=>{clearTimeout(wait);wait=setTimeout(changed,350)};
el.cfToggle.addEventListener("click",()=>{const on=el.cfToggle.getAttribute("aria-expanded")!=="true";el.cfToggle.setAttribute("aria-expanded",on)});
for(const k of ["cfPos","cfGrade","cfUnit"])el[k].addEventListener("change",changed);
for(const k of ["cfOvr","cfPay"])el[k].addEventListener("input",()=>{const v=el[k].value.replace(/\D/g,"");if(v!==el[k].value)el[k].value=v;soon()});
el.cfBudget.addEventListener("input",soon);
el.cfBudget.addEventListener("change",()=>{const n=parseBudget(el.cfBudget.value,el.cfUnit.value);if(n&&(/[^\d.]/.test(el.cfBudget.value)||+el.cfBudget.value>=1e6))setBudget(n)});
el.cq.addEventListener("input",()=>{clearTimeout(typed);typed=setTimeout(()=>save(read()),500)});
el.cSort.addEventListener("change",()=>{ownSort=true;save(read())});
for(const k of ["cSeason","cTrade"])el[k].addEventListener("change",()=>save(read()));
el.cChips.addEventListener("click",e=>{const b=e.target.closest("[data-cf-drop]");if(b)drop(b.dataset.cfDrop)});
el.cCount.addEventListener("click",e=>{if(e.target.closest("[data-cf-retry]"))renderCards()});

/* 주소로 들어온 조건을 되살려요. 다른 화면에서 넘어온 주소의 값은 쓰지 않아요. */
if(mine()&&document.body.dataset.view==="cards"){
 const c=fromURL(new URLSearchParams(location.search));
 if(c.q)el.cq.value=c.q;
 if(c.season)season=c.season;
 el.cTrade.checked=c.trade;el.cfPos.value=c.pos;el.cfGrade.value=c.grade||"";el.cfOvr.value=c.ovr||"";el.cfPay.value=c.pay||"";setBudget(c.budget);
 ownSort=!!c.sort;el.cSort.value=c.sort||baseSort(c);
 if(active(c)){load(gradesFor(c)).catch(()=>{});used=true;window.FGUsage?.("card_search")}
 if(cardsReady)renderCards();else chips(read());
}
})();
