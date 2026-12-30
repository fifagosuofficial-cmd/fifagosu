/* 카드 창 "시세" 탭의 30일 가격 그래프.
   - 매일 만들어 두는 data/price-graph/{카드 번호 % 400}.json 가운데 보고 있는 카드가 든 묶음 하나만 받아요(만드는 곳: site/price_graph.py).
   - 거래가 드물거나 기록이 적은 카드, 파일이 없는 경우에는 아무것도 그리지 않아서 기존 시세 표만 보여요.
   - 시세 탭을 열 때만 받는 파일이에요: app.js의 priceGraph()가 불러와요. 강화 칩은 기존 표의 줄과 같은 data-g 버튼이에요. */
(()=>{"use strict";
if(window.FGPriceGraph)return;
const FILES=400,GRADES=13,DAY=864e5,DATA=window.FG_DATA||"/data";
let styled=false;
const style=new Promise(ok=>{ // 모양 파일이 온 뒤에 그려서 깨진 모습이 잠깐 보이지 않게 해요.
 const src=document.currentScript?.src||"",l=document.createElement("link");
 l.rel="stylesheet";l.href=src?src.replace("/js/price-graph.js","/css/price-graph.css"):"/assets/css/price-graph.css";l.onload=()=>{styled=true;ok(true)};l.onerror=()=>ok(false);document.head.append(l);   // 못 받으면 그래프 없이 표만
});
const got=new Map(),asked=new Map();
function load(id){
 const n=id%FILES;
 if(!asked.has(n))asked.set(n,fetch(`${DATA}/price-graph/${n}.json`).then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).then(d=>{got.set(n,d);return d}).catch(()=>{asked.delete(n);return null}));
 return asked.get(n);
}

/* ---------- 계산 ---------- */
const price=code=>code%1000*10**Math.floor(code/1000);
/* 시세가 있는 날만 {day,t,price}로 풀어요. 수집이 빠진 날은 0이 아니라 아예 없는 점이에요. */
function points(days,codes){
 let last=-1;
 return days.map((day,i)=>{const code=codes[i]||0;if(code)last=code;return last>0?{day,t:Date.parse(day),price:price(last)}:null}).filter(p=>p&&Number.isFinite(p.t));
}
/* 하루라도 비면 다른 토막이에요. */
function runs(list){const out=[];for(const p of list){const cur=out.at(-1);cur&&p.t-cur.at(-1).t<=DAY?cur.push(p):out.push([p])}return out}
function summary(list){
 let low=list[0],high=list[0];
 for(const p of list){if(p.price<=low.price)low=p;if(p.price>=high.price)high=p}   // 같은 값이면 가장 최근 날짜
 const now=list.at(-1);
 return {low,high,now,at:high.price>low.price?(now.price-low.price)/(high.price-low.price):.5};
}
/* 카드 창에 보일 내용. 그래프가 하나도 없는 카드는 null이에요. */
function view(data,id,grade){
 const row=data?.c?.[id];if(!Array.isArray(row)||!Array.isArray(data.d))return null;
 const lists=Array.from({length:GRADES},(_,i)=>Array.isArray(row[i])?points(data.d,row[i]):[]),has=lists.map(l=>l.length>1);
 if(!has.some(Boolean))return null;
 return {has,list:has[grade-1]?lists[grade-1]:null,still:row[grade-1]===1};
}
const nice=x=>{const p=10**Math.floor(Math.log10(x)),n=x/p;return (n<=1?1:n<=2?2:n<=5?5:10)*p};
/* 세로 범위: 변동이 아주 작을 때 크게 출렁이는 것처럼 보이지 않게 최소 폭을 둬요. */
function scale(low,high){
 const pad=Math.max(0,high*.06-(high-low))/2,lo=Math.max(0,low-pad),hi=high+pad;let ticks=[];
 for(let parts=3;ticks.length<2&&parts<7;parts++){const step=Math.max(1,nice((hi-lo)/parts));ticks=[];for(let v=Math.ceil(lo/step)*step;v<=hi;v+=step)ticks.push(v)}
 return {lo,hi,ticks};
}
function short(n){for(const [u,s] of [[1e12,"조"],[1e8,"억"],[1e4,"만"]])if(n>=u)return (+(n/u).toFixed(2)).toLocaleString()+s;return n.toLocaleString()}
const md=day=>{const [,m,d]=day.split("-");return +m+"/"+ +d};
const korean=day=>{const [,m,d]=day.split("-");return `${+m}월 ${+d}일`};

/* ---------- 화면 ---------- */
const tier=g=>g>=11?"plat":g>=8?"gold":g>=5?"silver":g>=2?"bronze":"black";
const chips=(has,grade)=>`<div class="pgr-chips" role="group" aria-label="그래프 강화 단계">${has.map((on,i)=>`<button type="button" data-g="${i+1}" class="gchip g-${tier(i+1)}${on?"":" off"}" aria-pressed="${i+1===grade}" aria-label="${i+1}강${on?"":" (그래프 없음)"}">${i+1}</button>`).join("")}</div>`;
function chart(list,W,H){
 const s=summary(list),{lo,hi,ticks}=scale(s.low.price,s.high.price),labels=ticks.map(short),L=6,R=W-Math.max(30,...labels.map(t=>t.length*7+10)),T=20,B=H-38;
 const from=list[0].t,span=Math.max(DAY,s.now.t-from),X=p=>L+(p.t-from)/span*(R-L),Y=v=>T+(hi-v)/(hi-lo)*(B-T),n=v=>v.toFixed(1);
 const parts=runs(list),path=run=>run.map((p,i)=>(i?"L":"M")+n(X(p))+" "+n(Y(p.price))).join("")+(run.length===1?"h.01":"");
 const mid=list.find(p=>p.t>=from+span/2),day=(p,at)=>`<text x="${n(X(p))}" y="${H-4}" text-anchor="${at}">${md(p.day)}</text>`;
 const mark=(p,text,dy)=>`<text class="pgr-ext" x="${n(Math.min(R-12,Math.max(L+12,X(p))))}" y="${n(Y(p.price)+dy)}" text-anchor="middle">${text}</text>`+(p===s.now?"":`<circle class="pgr-dot" cx="${n(X(p))}" cy="${n(Y(p.price))}" r="3"/>`);
 return {s,X,Y,L,R,T,B,html:`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
 ${ticks.map((v,i)=>`<line class="pgr-grid" x1="${L}" x2="${R}" y1="${n(Y(v))}" y2="${n(Y(v))}"/><text x="${R+8}" y="${n(Y(v)+4)}">${labels[i]}</text>`).join("")}
 ${day(list[0],"start")}${span>=10*DAY&&mid?day(mid,"middle"):""}${day(s.now,"end")}
 <path class="pgr-gap" d="${parts.slice(1).map((run,i)=>path([parts[i].at(-1),run[0]])).join("")}"/>
 <path class="pgr-line" d="${parts.map(path).join("")}"/>
 ${s.high.price>s.low.price?mark(s.high,"최고",-9)+mark(s.low,"최저",17):""}
 <circle class="pgr-end" cx="${n(X(s.now))}" cy="${n(Y(s.now.price))}" r="4"/>
 <g class="pgr-pick" hidden><line y1="${T-8}" y2="${B+8}"/><circle r="4.5"/></g></svg>`};
}
/* 현재가를 받은 날(at)과 마지막 점의 날짜가 같을 때만 "지금"이에요. 다르면 그 점의 날짜를 적어요. */
const range=(s,at,format)=>`<div class="pgr-range"><div><small>30일 최저</small><b>${format(s.low.price)}</b><small>${md(s.low.day)}</small></div>
 <div class="pgr-track"><i style="left:${(s.at*100).toFixed(1)}%"><em>${s.now.day===String(at||"").slice(0,10)?"지금":md(s.now.day)}</em></i></div>
 <div><small>30일 최고</small><b>${format(s.high.price)}</b><small>${md(s.high.day)}</small></div></div>`;
let watcher=null;
function draw(box,list,format){
 const W=Math.max(240,Math.round(box.clientWidth)),H=W<420?170:190,c=chart(list,W,H);
 box.innerHTML=c.html+'<div class="pgr-tip" role="status" hidden></div>';
 const pick=box.querySelector(".pgr-pick"),tip=box.querySelector(".pgr-tip");let at=-1;
 const hide=()=>{at=-1;pick.setAttribute("hidden","");tip.hidden=true};
 const show=i=>{
  if(i===at)return;at=i;const p=list[i],x=c.X(p),y=c.Y(p.price);
  pick.removeAttribute("hidden");pick.querySelector("line").setAttribute("x1",x);pick.querySelector("line").setAttribute("x2",x);
  const dot=pick.querySelector("circle");dot.setAttribute("cx",x);dot.setAttribute("cy",y);
  tip.innerHTML=`<b>${format(p.price)}</b><span>${korean(p.day)}</span>`;tip.hidden=false;
  const w=tip.offsetWidth,side=x+12+w>W?x-12-w:x+12;
  tip.style.left=Math.max(0,side)+"px";tip.style.top=Math.max(0,Math.min(H-40-tip.offsetHeight,y-tip.offsetHeight/2))+"px";
 };
 const near=e=>{const r=box.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*W;let best=0;list.forEach((p,i)=>{if(Math.abs(c.X(p)-x)<Math.abs(c.X(list[best])-x))best=i});show(best)};
 box.onpointerdown=box.onpointermove=near;
 box.onpointerleave=e=>{if(e.pointerType==="mouse")hide()};   // 손가락을 떼도 읽을 수 있게 남겨 둬요.
 box.onblur=hide;
 box.onkeydown=e=>{const to={ArrowLeft:(at<0?list.length:at)-1,ArrowRight:at<0?0:at+1,Home:0,End:list.length-1}[e.key];if(to===undefined)return;e.preventDefault();show(Math.max(0,Math.min(list.length-1,to)))};
}
function paint(el,o,data){
 watcher?.disconnect();watcher=null;
 try{
  const v=view(data,o.id,o.grade);if(!v){el.hidden=true;return}
  const s=v.list&&summary(v.list);
  el.innerHTML=chips(v.has,o.grade)+(s?`<div class="pgr-chart" tabindex="0" role="group" aria-label="${o.grade}강 30일 가격 그래프. 최저 ${o.format(s.low.price)} ${korean(s.low.day)}, 최고 ${o.format(s.high.price)} ${korean(s.high.day)}. 화살표 키로 날짜별 값을 볼 수 있어요."></div>${range(s,o.at,o.format)}`
   :`<p class="pgr-none">${v.still?"거래가 드물어 그래프가 없어요.":"아직 시세 기록이 적어요."}</p>`);
  el.hidden=false;
  if(!s)return;
  const box=el.querySelector(".pgr-chart");let width=box.clientWidth;draw(box,v.list,o.format);
  if(typeof ResizeObserver!=="undefined"){watcher=new ResizeObserver(()=>{const w=box.clientWidth;if(w&&Math.abs(w-width)>1){width=w;draw(box,v.list,o.format)}});watcher.observe(box)}
 }catch(e){el.hidden=true;el.textContent=""}
}
/* el: 숨겨 둔 빈 칸, o: {id, grade, at: 현재가를 받은 때, format}. 받아 둔 묶음이면 바로, 아니면 받은 뒤 아직 화면에 있을 때만 그려요. */
function mount(el,o){
 const d=got.get(o.id%FILES);
 if(d&&styled)return paint(el,o,d);
 Promise.all([load(o.id),style]).then(([data,ready])=>{if(data&&ready&&el.isConnected)paint(el,o,data)});
}
window.FGPriceGraph={mount,price,points,runs,summary,view,scale,short,chart,range};
})();
