/* 내 카드(★)와 시세판.
   - 담은 카드는 이 브라우저(localStorage)에 저장해요. 로그인한 사람은 기존 관심 선수(서버)에도 함께 저장해요.
   - 등락은 매일 만들어 두는 data/diag/market-{카드 번호 % 200}.json 가운데 담은 카드가 든 묶음만 받아요.
   - 필요할 때만 받는 파일이에요: 카드 창·시세 페이지·진단은 app.js의 myCards()가, 마이페이지는 템플릿이 불러와요. */
(()=>{"use strict";
if(window.FGMyCards)return;
const KEY="fifagosu.my-cards.v1",MAX=50,FIRST=11,SHARDS=200,GRADES=13,DATA=window.FG_DATA||"/data";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
{ // 화면 모양은 처음 쓸 때 한 번만 받아요.
 const src=document.currentScript?.src||"";
 if(!document.querySelector('link[href*="mycards.css"]')){const l=document.createElement("link");l.rel="stylesheet";l.href=src?src.replace("/js/mycards.js","/css/mycards.css"):"/assets/css/mycards.css";document.head.append(l)}
}

/* ---------- 저장 ---------- */
const key=c=>c.id+":"+c.g;
const clean=x=>{const id=Number(x?.id),g=Number(x?.g);return Number.isSafeInteger(id)&&id>0&&Number.isInteger(g)&&g>=1&&g<=GRADES?{id,g,n:String(x.n??"").slice(0,40)}:null};
const uniq=list=>{const seen=new Set();return list.filter(c=>c&&!seen.has(key(c))&&seen.add(key(c)))};
function read(){
 let d=null;try{d=JSON.parse(localStorage.getItem(KEY)||"null")}catch{}
 return {items:uniq((Array.isArray(d?.items)?d.items:[]).map(clean)).slice(0,MAX),seen:d?.seen&&typeof d.seen==="object"&&!Array.isArray(d.seen)?d.seen:{},
  col:[0,1,2,3].includes(d?.col)?d.col:0,sort:["add","up","down"].includes(d?.sort)?d.sort:"add"};
}
function write(s){try{localStorage.setItem(KEY,JSON.stringify(s));return true}catch{return false}}
function add(list){
 const s=read(),have=new Set(s.items.map(key)),fresh=uniq(list.map(clean)).filter(c=>!have.has(key(c))),took=fresh.slice(0,MAX-s.items.length);
 if(took.length){s.items=[...took,...s.items];if(!write(s))return {ok:false,added:0,left:fresh.length}}
 return {ok:true,added:took.length,left:fresh.length-took.length};
}
function drop(list){const s=read(),out=new Set(list.map(key));s.items=s.items.filter(c=>!out.has(key(c)));return write(s)}
const changed=()=>document.dispatchEvent(new CustomEvent("fg:mycards"));

/* ---------- 로그인한 사람의 관심 선수(기존 서버 저장) ---------- */
let account=null,accountP=null;   // {member, set: "카드:강화" → 카드}
function loadAccount(){
 return accountP??=(async()=>{
  if(window.FGMember===undefined)await Promise.race([new Promise(ok=>document.addEventListener("fg:member",ok,{once:true})),new Promise(ok=>setTimeout(ok,3000))]);
  let a={member:window.FGMember===true,set:new Map()};
  if(window.FGMember!==false)try{
   const r=await fetch("/api/community/favorites",{credentials:"same-origin",cache:"no-store"});if(!r.ok)throw Error();
   const d=await r.json();a={member:!!d.member,set:new Map(uniq((d.favorites||[]).map(x=>clean({id:x.card_id,g:x.grade,n:x.name}))).map(c=>[key(c),c]))};
  }catch{a.failed=true}
  account=a;if(a.set.size)changed();return a;
 })();
}
const mark=(a,c,on)=>{if(on)a.set.set(key(c),c);else a.set.delete(key(c))};
async function sync(list,on){
 const a=account||await loadAccount();if(!a.member)return;
 for(const c of list)mark(a,c,on);   // 화면에 먼저 반영하고, 실패하면 되돌려요.
 for(const [i,c] of list.entries()){
  try{
   const r=await fetch("/api/community/favorite",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({card_id:c.id,grade:c.g,name:c.n||String(c.id),remove:!on})});
   if(!r.ok)throw Error((await r.json().catch(()=>({}))).message||"요청 실패");
  }catch(e){for(const x of list.slice(i))mark(a,x,!on);throw e}
 }
}
const has=c=>read().items.some(x=>key(x)===key(c))||!!account?.set.has(key(c));
/* 시세판 목록: 이 브라우저에 담은 카드 → 계정에만 있는 카드 */
const all=()=>uniq([...read().items,...(account?.set.values()||[])]).slice(0,MAX);

/* ---------- 시세 ---------- */
const packs={};
function pack(id){const n=id%SHARDS;return packs[n]??=fetch(`${DATA}/diag/market-${n}.json`).then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).catch(()=>{delete packs[n];return null})}
/* 강화별 행: [현재가, 1일%, 7일%, 30일%, 실제 비교일 셋]. 파일을 못 받으면 null, 카드가 없으면 빈 rows */
async function quote(id){
 const d=await pack(id);if(!d)return null;
 const rows={};(d.grades||[]).forEach((g,i)=>{const r=d.cards?.[id]?.[i];if(Array.isArray(r)&&r[0]>0)rows[g]=r});
 return {date:String(d.date||""),rows};
}
/* 마지막으로 본 날의 가격(d·p)과 그 전에 본 날의 가격(d0·p0)만 남겨요. 같은 날 다시 와도 비교 기준은 그대로예요. */
function visit(old,q){
 if(!q?.date||!Object.keys(q.rows).length)return old;
 const p=Array.from({length:GRADES},(_,i)=>q.rows[i+1]?.[0]||0);
 if(typeof old?.d!=="string"||!Array.isArray(old.p))return {d:q.date,p};
 if(q.date<old.d)return old;
 if(q.date===old.d)return {...old,p};
 return {d:q.date,p,d0:old.d,p0:old.p};
}
function since(v,g){const a=Number(v?.p0?.[g-1]),b=Number(v?.p?.[g-1]);return a>0&&b>0?{pct:(b-a)/a*100,date:String(v.d0)}:null}
function bp(n){if(!(n>0))return "-";const jo=Math.floor(n/1e12),eok=Math.floor(n%1e12/1e8),man=Math.floor(n%1e8/1e4),rest=n%1e4,p=[];if(jo)p.push(jo.toLocaleString()+"조");if(eok)p.push(eok.toLocaleString()+"억");if(man)p.push(man.toLocaleString()+"만");if(rest&&!jo&&!eok)p.push(rest.toLocaleString());return p.slice(0,2).join(" ")||"-"}
const pctText=v=>{const r=Math.round(v*10)/10;return (r>0?"+":"")+(Math.abs(r)>=1000?Math.round(r).toLocaleString():(r||0).toFixed(1))+"%"};
const dir=v=>{const r=Math.round(v*10);return r>0?"up":r<0?"down":""};
const dayText=s=>{const m=/^\d{4}-(\d\d)-(\d\d)$/.exec(s||"");return m?`${+m[1]}월 ${+m[2]}일`:""};
const dayShort=s=>{const m=/^\d{4}-(\d\d)-(\d\d)$/.exec(s||"");return m?`${+m[1]}/${+m[2]}`:""};

/* ---------- 알림 한 줄 ---------- */
let toastTimer=0;
function toast(text,label,action){
 let el=document.getElementById("mcToast");
 if(!el){el=document.createElement("div");el.id="mcToast";el.className="mc-toast";el.setAttribute("role","status");document.body.append(el)}
 el.textContent=text;
 if(label){const a=document.createElement(typeof action==="string"?"a":"button");a.textContent=label;if(typeof action==="string")a.href=action;else{a.type="button";a.onclick=()=>{el.hidden=true;action()}}el.append(a)}
 el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.hidden=true},4000);
}
const board=document.getElementById("myCards"),BOARD_URL="/market/#myCards";

/* ---------- ★ : data-mc="카드:강화"를 단 버튼은 어디에 있든 같은 별이에요 ---------- */
const starCard=b=>{const [id,g]=String(b.dataset.mc).split(":");return clean({id,g,n:b.dataset.mcName})};
function paint(scope){
 for(const b of (scope||document).querySelectorAll("[data-mc]")){
  const c=starCard(b);if(!c)continue;const on=has(c),label=(b.dataset.mcLabel?b.dataset.mcName+" "+c.g+"강 ":"")+(on?"내 카드에서 빼기":"내 카드에 담기");
  b.disabled=false;b.setAttribute("aria-pressed",String(on));b.title=label;b.setAttribute("aria-label",label);
 }
}
function put(list,on,quiet){
 let r={ok:true,added:0,left:0};
 if(on)r=add(list);else r.ok=drop(list);
 sync(list,on).catch(e=>{changed();toast("계정에는 반영하지 못했어요. "+e.message)});
 changed();
 if(quiet)return r;
 if(!r.ok)toast("이 브라우저에는 저장할 수 없어요.");
 else if(on&&r.left)toast(`내 카드는 ${MAX}장까지 담을 수 있어요.`);
 else if(on)board?toast("내 카드에 담았어요."):toast("내 카드에 담았어요.","시세판 보기",BOARD_URL);
 return r;
}
document.addEventListener("click",e=>{
 const b=e.target.closest?.("[data-mc]");if(!b||b.disabled)return;
 const c=starCard(b);if(!c)return;
 e.preventDefault();e.stopPropagation();   // 줄을 누른 것으로 보아 카드 창이 열리지 않게
 const on=b.getAttribute("aria-pressed")!=="true",inBoard=!!board?.contains(b);
 put([c],on,!on);
 if(!on)inBoard?toast("내 카드에서 뺐어요.","되돌리기",()=>put([c],true,true)):toast("내 카드에서 뺐어요.");
},true);
document.addEventListener("fg:mycards",()=>{paint();if(board)void render()});
window.addEventListener("storage",e=>{if(e.key===KEY){paint();if(board)void render()}});

/* ---------- 시세 페이지: 내 카드 시세판 ---------- */
const COLS=["1일","7일","30일","지난 방문"];
const gradeCls=g=>g>=11?"plat":g>=8?"gold":g>=5?"silver":g>=2?"bronze":"black";
const badge=sid=>typeof sch==="function"?sch(sid):"";
const hint=board?.innerHTML||"";
let seq=0,open=false,counted=false,focusKey="";
function rowOf(c,q,seen){
 const r=q?.rows[c.g],s=since(seen[c.id],c.g);
 return {c,price:r?r[0]:null,v:[1,2,3].map(i=>Number.isFinite(r?.[i])?r[i]:null).concat(r&&s?s.pct:null),days:[r?.[4],r?.[5],r?.[6]],from:s?.date||"",wait:!!r&&!s,q};
}
function sorted(rows,col,sort){
 if(sort==="add")return rows;
 const m=sort==="up"?-1:1;
 return rows.map((r,i)=>[r,i]).sort(([a,i],[b,j])=>(a.v[col]===null)-(b.v[col]===null)||(a.v[col]===null?0:(a.v[col]-b.v[col])*m)||i-j).map(x=>x[0]);
}
/* 전날 수집이 빠지면 비교일이 달라져요(예: 7일 대신 8일). 모두 같으면 머리글에, 섞이면 칸에 실제 날수를 적어요. */
function labels(rows){return COLS.map((l,i)=>{if(i===3)return l;const d=new Set(rows.filter(r=>r.v[i]!==null).map(r=>r.days[i]));return d.size===1?[...d][0]+"일":l})}
function cell(r,i,col,heads,ready){
 const v=r.v[i],cls=`mk-num mc-v${i===col?" on":""}`;
 if(v===null)return `<td class="${cls}">${ready?i===3&&r.wait?'<small>다음 날부터</small>':"-":"…"}</td>`;
 const note=i===3?dayShort(r.from)+"부터":heads[i]!==r.days[i]+"일"?r.days[i]+"일 전":"";
 return `<td class="${cls} ${dir(v)}"${i<3?` title="${r.days[i]}일 전 시세와 비교"`:""}>${pctText(v)}${note?`<small>${note}</small>`:""}</td>`;
}
function rowHTML(r,col,heads,ready){
 const {id,g,n}=r.c,sid=Math.floor(id/1e6),name=esc(n||"선수 "+id);
 return `<tr class="mk-stock-row" data-card="${id}" data-grade="${g}"><td class="mk-rank"><button type="button" class="mc-star" data-mc="${id}:${g}" data-mc-name="${esc(n)}" data-mc-label="1" aria-pressed="true">★</button></td>
 <td class="mk-player"><button type="button"><span class="mk-face"><img src="https://fco.dn.nexoncdn.co.kr/live/externalAssets/common/playersAction/p${id}.png" alt="" loading="lazy" onerror="this.remove()"></span><span class="mk-ssn" data-sid="${sid}">${badge(sid)}</span><span class="mk-nm"><b>${name}</b></span></button></td>
 <td class="mc-gr"><label class="g-${gradeCls(g)}"><select data-regrade aria-label="${name} 강화 단계">${Array.from({length:GRADES},(_,i)=>`<option value="${i+1}"${i+1===g?" selected":""}>${i+1}강</option>`).join("")}</select></label></td>
 <td class="mk-num mk-pr">${ready?bp(r.price):"…"}</td>${COLS.map((_,i)=>cell(r,i,col,heads,ready)).join("")}</tr>`;
}
function paintBoard(cards,quotes,ready){
 const s=read(),rows=sorted(cards.map(c=>rowOf(c,quotes.get(c.id),s.seen)),s.col,s.sort),show=open?rows:rows.slice(0,FIRST),heads=labels(rows),more=rows.length-show.length;
 const date=[...quotes.values()].map(q=>q?.date||"").sort().at(-1),failed=ready&&show.some(r=>r.q===null);
 board.classList.add("mk-box");
 board.innerHTML=`<div class="mc-head"><h2>내 카드 시세판</h2><small>${failed?'시세를 못 불러왔어요. <button type="button" data-retry>다시 받기</button>':date?dayText(date)+" 시세 기준":""}</small></div>
 <div class="mc-ctl"><div class="mk-sort" role="group" aria-label="변동 기간">${heads.map((l,i)=>`<button type="button" data-col="${i}" aria-pressed="${i===s.col}">${l}</button>`).join("")}</div>
 <select data-sort aria-label="정렬">${[["add","담은 순"],["up","오른 순"],["down","내린 순"]].map(([k,l])=>`<option value="${k}"${k===s.sort?" selected":""}>${l}</option>`).join("")}</select></div>
 <table class="mk-stock-table mc-table"><thead><tr><th class="mk-rank"><span class="mc-sr">빼기</span></th><th>선수</th><th class="mc-gr">강화</th><th class="mk-num mk-pr">현재가</th>${heads.map((l,i)=>`<th class="mk-num mc-v${i===s.col?" on":""}">${l}${i===3?"<i> 뒤</i>":""}</th>`).join("")}</tr></thead>
 <tbody>${show.map(r=>rowHTML(r,s.col,heads,ready)).join("")}</tbody></table>${more>0?`<button type="button" class="mc-more" data-more>${more}장 더 보기</button>`:""}`;
 paint(board);
 if(focusKey){const el=board.querySelector(`[data-mc="${focusKey}"]`)?.closest("tr")?.querySelector("select");focusKey="";el?.focus()}
}
async function render(){
 const my=++seq,cards=all(),s=read();
 if(!cards.length){board.classList.remove("mk-box");board.innerHTML=hint;return}
 // 담은 순으로 볼 때는 화면에 보이는 카드의 묶음만 받아요.
 const need=s.sort==="add"&&!open?cards.slice(0,FIRST):cards,quotes=new Map();
 if(!board.querySelector("table"))paintBoard(cards,quotes,false);
 await Promise.all([...new Set(need.map(c=>c.id))].map(async id=>quotes.set(id,await quote(id))));
 if(my!==seq)return;
 const now=read(),keep=new Set(cards.map(c=>String(c.id)));
 for(const [id,q] of quotes){const v=visit(now.seen[id],q);if(v)now.seen[id]=v}
 // 뺀 카드의 지난 가격은 되돌리기를 위해 잠시 두고, 너무 쌓이면 정리해요.
 if(account&&!account.failed&&Object.keys(now.seen).length>MAX*2)for(const id of Object.keys(now.seen))if(!keep.has(id))delete now.seen[id];
 write(now);paintBoard(cards,quotes,true);
 if(!counted){counted=true;const count=()=>window.FGUsage?.("mycard_view");document.readyState==="complete"?count():window.addEventListener("load",count,{once:true})}
}
function regrade(c,g){
 const s=read(),to={...c,g},i=s.items.findIndex(x=>key(x)===key(c));
 if(i>=0){if(s.items.some(x=>key(x)===key(to)))s.items.splice(i,1);else s.items[i]=to;write(s)}
 focusKey=key(to);
 if(account?.set.has(key(c)))sync([to],true).then(()=>sync([c],false)).catch(e=>toast("계정에는 반영하지 못했어요. "+e.message)).finally(changed);
 else changed();
}
/* 급등락 표의 순위 칸에도 ★을 달아요. 표는 조건을 바꿀 때마다 새로 그려져요. */
function starRows(body){
 for(const tr of body.querySelectorAll("tr[data-card]")){
  const td=tr.querySelector(".mk-rank");if(!td||td.querySelector("[data-mc]"))continue;
  const b=document.createElement("button");b.type="button";b.className="mc-star";b.dataset.mc=tr.dataset.card+":"+(tr.dataset.grade||1);b.dataset.mcName=tr.querySelector(".mk-nm b")?.textContent||"";b.dataset.mcLabel="1";b.textContent="★";td.append(b);
 }
 paint(body);
}
if(board){
 board.addEventListener("click",e=>{
  if(e.target.closest("[data-more]")){open=true;void render();return}
  if(e.target.closest("[data-retry]")){void render();return}
  const col=e.target.closest("[data-col]");if(col){const s=read();s.col=+col.dataset.col;write(s);void render();return}
  if(e.target.closest("select,label"))return;
  const tr=e.target.closest("tr[data-card]");if(tr)window.FGOpenCard?.(+tr.dataset.card,+tr.dataset.grade);
 });
 board.addEventListener("change",e=>{
  if(e.target.matches("[data-sort]")){const s=read();s.sort=e.target.value;write(s);void render();return}
  const tr=e.target.closest("tr[data-card]");if(tr&&e.target.matches("[data-regrade]")){const c=starCard(tr.querySelector("[data-mc]"));if(c)regrade(c,+e.target.value)}
 });
 for(const body of document.querySelectorAll("#v-market [data-market-list]")){starRows(body);new MutationObserver(()=>starRows(body)).observe(body,{childList:true})}
 void render();void loadAccount();
}

/* ---------- 전적 진단: 최근 경기 선발을 한 번에 담기 ---------- */
function addTeam(lineup,button){
 const list=uniq((lineup||[]).map(p=>clean({id:p.spId,g:p.spGrade,n:p.name}))).slice(0,11);if(!list.length)return;
 window.FGUsage?.("mycard_team");
 const r=put(list,true,true);
 if(!r.ok){toast("이 브라우저에는 저장할 수 없어요.");return}
 toast(r.left?`${MAX}장이 차서 ${r.left}명은 못 담았어요.`:r.added?`${r.added}명을 내 카드에 담았어요.`:"이미 모두 담겨 있어요.","시세판 보기",BOARD_URL);
 const a=document.createElement("a");a.className=button.className;a.href=BOARD_URL;a.textContent="시세판 보기";button.replaceWith(a);
}

/* ---------- 마이페이지 관심 선수: 보이는 줄만 시즌·현재가·7일 변동을 채워요 ---------- */
let seasonsP=null;
const seasons=()=>seasonsP??=fetch(DATA+"/meta/seasonid.json").then(r=>r.ok?r.json():[]).then(l=>new Map(l.map(s=>[+s.seasonId,String(s.className||"").split(" (")[0]]))).catch(()=>new Map());
async function fillQuote(el){
 const [id,g]=el.dataset.mcQuote.split(":").map(Number),[q,names]=await Promise.all([quote(id),seasons()]),r=q?.rows[g],v=Number.isFinite(r?.[2])?r[2]:null;
 const season=el.closest(".fc-entry")?.querySelector("[data-mc-season]"),name=names.get(Math.floor(id/1e6));if(season&&name)season.textContent=name+" · ";
 el.innerHTML=`<b>${r?bp(r[0]):"-"}</b><small>${v===null?"-":`${r[5]}일 <span class="${dir(v)}">${pctText(v)}</span>`}</small>`;
 if(q?.date)el.title=dayText(q.date)+" 시세 기준";
}
function fillQuotes(root){
 const els=[...root.querySelectorAll("[data-mc-quote]")];
 if(typeof IntersectionObserver!=="function"){els.forEach(el=>void fillQuote(el));return}
 const io=new IntersectionObserver(list=>{for(const x of list)if(x.isIntersecting){io.unobserve(x.target);void fillQuote(x.target)}},{rootMargin:"200px"});
 els.forEach(el=>io.observe(el));
}

window.FGMyCards={MAX,items:()=>read().items,add,drop:list=>{const ok=drop(uniq(list.map(clean)));changed();return ok},has,quote,visit,since,sorted,bp,paint(scope){paint(scope);void loadAccount()},addTeam,fillQuotes};
})();
