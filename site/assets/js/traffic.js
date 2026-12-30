(()=>{"use strict";
if(location.protocol!=="https:")return;
if(!["fifagosu.com","www.fifagosu.com"].includes(location.hostname))return;
function testVisit(){try{if(new URLSearchParams(location.search||"").get("fg-test")==="1")window.sessionStorage?.setItem("fg-test","1");return new URLSearchParams(location.search||"").get("fg-test")==="1"||window.sessionStorage?.getItem("fg-test")==="1"}catch{return false}}
if(testVisit())return;
const blocked=()=>navigator.globalPrivacyControl||navigator.doNotTrack==="1"||window.doNotTrack==="1"||navigator.webdriver||/bot|crawl|spider|headless|preview|curl|wget|ChatGPT-User|Claude-User|Claude-Web|Perplexity-User|OAI-Search|GoogleOther|Bytespider|CCBot|python-requests|aiohttp|playwright|puppeteer|selenium|github-actions|node-fetch|undici|Go-http-client/i.test(navigator.userAgent||"");
const keys={choice:"fg-traffic-off",daily:"fg-traffic-day"},pages={diag:"diag",market:"market",trade:"trade",squad:"squad",cards:"cards",sim:"sim_win",calc:"sim_win",news:"news",press:"press",patch:"patch",events:"events","meta-lab":"meta_lab",board:"board",fun:"fun",guide:"guide"};
let storage;try{storage=localStorage;storage.getItem(keys.choice)}catch{return}
const toggle=document.querySelector("[data-fg-traffic-toggle]");
function update(){if(toggle){toggle.disabled=!!blocked();toggle.textContent=blocked()?"브라우저 추적 거부 적용 중":storage.getItem(keys.choice)==="1"?"방문 통계 수집 허용":"방문 통계 수집 거부";toggle.setAttribute("aria-pressed",String(!!blocked()||storage.getItem(keys.choice)==="1"))}}
if(toggle){update();toggle.addEventListener("click",()=>{try{if(storage.getItem(keys.choice)==="1"){storage.removeItem(keys.choice);storage.removeItem(keys.daily)}else{storage.setItem(keys.choice,"1");storage.removeItem(keys.daily)}try{window.sessionStorage?.removeItem("fg-traffic-session-v2");if(page)clearSession()}catch{}update()}catch{}})}
if(blocked()){try{storage.removeItem(keys.daily)}catch{}return}
function currentPage(){const parts=location.pathname.split("/").filter(Boolean),segment=parts[0]?.replace(/\.html$/,"")||"";
 if(segment==="sim"){const sub=parts[1]?.replace(/\.html$/,"");return ({return:"sim_top",enhance:"sim_enh",pack:"sim_pack",cash:"sim_cash"})[sub]||"sim_win"}
 return segment?(segment==="index"?"home":pages[segment]||null):"home"}
let page=currentPage();
if(!page)return;
function source(){try{const h=new URL(document.referrer).hostname.toLowerCase(),is=d=>h===d||h.endsWith("."+d);
if(h===location.hostname)return null;
for(const [domain,label] of [["fmkorea.com","fmkorea"],["inven.co.kr","inven"],["naver.com","naver"],["google.com","google"],["google.co.kr","google"],["dcinside.com","dcinside"],["youtube.com","youtube"],["youtu.be","youtube"],["daum.net","daum"],["instagram.com","instagram"]])if(is(domain))return label;
return "other"}catch{return null}}
const device=()=>{const ua=navigator.userAgent||"";return /iPad|Tablet|Android(?!.*Mobile)/i.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)?"tablet":/Mobile|iPhone|Android/i.test(ua)?"mobile":"desktop"};
const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,"0")).join("");
const dayNow=()=>Math.floor((Date.now()+32400000)/86400000);
const validId=x=>typeof x==="string"&&/^[a-f0-9]{32}$/.test(x);
function state(){const day=dayNow();let v;try{v=JSON.parse(storage.getItem(keys.daily)||"null")}catch{}if(!v||v.day!==day||!validId(v.token)){v={day,token:randomId()};storage.setItem(keys.daily,JSON.stringify(v))}return v}
const sessionKey="fg-traffic-session-v2",allowed=new Set(["diag_official","diag_manager","diag_pstats","diag_ranker","diag_stats","diag_growth","diag_changes","diag_time","diag_shot","diag_form","diag_line","diag_image","diag_download","diag_share","card_search","card_detail","card_price","card_feat","card_club","card_stat","card_pos","card_grade","card_favorite","card_review","new_card","market_card","mycard_view","mycard_team","squad_generate","squad_mode","squad_save","squad_image","squad_share","squad_picker","boost_budget","boost_lookup","boost_mode","boost_step","enhance_sim","enhance_auto","pack_open","cash_calc","board_read","board_search","board_write","board_comment","news_click","mini_penalty","mini_lifting","mini_player","mini_price"]);
let session=null,last=0,lastDay=-1,lastPage=null,lastInput=Date.now(),activeAt=Date.now(),visible=document.visibilityState==="visible",entryPending=true;
let tabStorage;try{tabStorage=window.sessionStorage||null}catch{}
function sessionState(v){const now=Date.now();if(session&&session.day===v.day&&now-session.at<1800000)return session;let old;try{old=JSON.parse(tabStorage?.getItem(sessionKey)||"null")}catch{}
 const external=source();
 if(!session&&old?.day===v.day&&validId(old.id)&&now-old.at<1800000){session=old;entryPending=false}
 else{session={day:v.day,id:randomId(),source:external||"direct",at:now};entryPending=true}return session}
function remember(){if(session){session.at=Date.now();try{tabStorage?.setItem(sessionKey,JSON.stringify(session))}catch{}}}
function clearSession(){session=null;entryPending=true;lastDay=-1;lastPage=null;try{tabStorage?.removeItem(sessionKey)}catch{}}
function transmit(type,feature="",seconds=0){try{if(blocked()||storage.getItem(keys.choice)==="1")return;const v=state(),ss=sessionState(v),entry=type==="page"&&entryPending;const body={v:2,token:v.token,event:randomId(),session:ss.id,page,source:ss.source,device:device(),kind:type==="page"?1:0,type,entry,feature,seconds};if(type==="page"){entryPending=false;lastDay=v.day;lastPage=page;last=Date.now()}remember();fetch("/api/community/traffic",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),keepalive:true}).catch(()=>{})}catch{}}
function sendPage(){if(document.visibilityState==="visible")transmit("page")}
function flushActive(){const now=Date.now(),end=Math.min(now,lastInput+300000),seconds=Math.min(60,Math.max(0,Math.floor((end-activeAt)/1000)));activeAt=now;if(visible&&seconds>0&&session&&session.day===dayNow()&&now-session.at<1800000)transmit("active","",seconds)}
window.FGPageView=()=>{flushActive();sendPage()};
window.FGUsage=feature=>{if(allowed.has(feature)&&document.visibilityState==="visible"){lastInput=Date.now();if(lastDay!==dayNow()||lastPage!==page||!session||Date.now()-session.at>=1800000)sendPage();transmit("action",feature)}};
const metricLast=new Map();
window.FGMetric=(feature,outcome,ms=0)=>{try{
 if(blocked()||storage.getItem(keys.choice)==="1")return;
 const t=Date.now(),k=feature+":"+outcome;if(t-(metricLast.get(k)||0)<700)return;metricLast.set(k,t);
 fetch("/api/community/ops-event",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({feature,outcome,ms:Math.min(300000,Math.max(0,Math.round(ms)||0))}),keepalive:true}).catch(()=>{});
}catch{}};
document.addEventListener("fg:view",e=>{const next=e.detail==="home"?"home":e.detail==="sim"?(location.pathname.startsWith("/sim")?currentPage():"sim_win"):Object.hasOwn(pages,e.detail)?pages[e.detail]:null;if(!next||next===page)return;flushActive();page=next;sendPage()});
if(visible)sendPage();
document.addEventListener("visibilitychange",()=>{flushActive();visible=document.visibilityState==="visible";activeAt=Date.now();if(visible){lastInput=Date.now();if(lastDay!==dayNow()||lastPage!==page||!session||Date.now()-session.at>=1800000)sendPage()}});
for(const name of ["pointerdown","keydown","scroll"]){document.addEventListener(name,()=>{const now=Date.now();if(now-lastInput>300000)activeAt=now;lastInput=now;if(!session||now-session.at>=1800000||lastDay!==dayNow())sendPage()},{passive:true})}
window.addEventListener?.("pagehide",flushActive);
window.addEventListener?.("pageshow",e=>{if(e.persisted&&document.visibilityState==="visible"){visible=true;activeAt=Date.now();lastInput=Date.now();sendPage()}});
setInterval(()=>{if(document.visibilityState==="visible"){if(lastDay!==dayNow()){activeAt=Date.now();sendPage()}else flushActive()}},60000);
const clickFeatures=[["#dImageDownload","diag_download"],["#dImageShare,#dShare","diag_share"],["#fgFavoriteMember,.mc-star","card_favorite"],["#pmodal a[aria-label='선수 후기']","card_review"],["#pmodal [data-g]","card_grade"],["[data-new-cards] button[data-card]","new_card"],["[data-market-dashboard] [data-card]","market_card"],["#sqModes [data-mode]","squad_mode"],["#sqSave,#sqCloudSave","squad_save"],["#sqImage","squad_image"],["#sqShare,#sqBoardShare","squad_share"],["#effMore,#effRetry","boost_lookup"],[".eff-mode [data-em]","boost_mode"],["#effSteps [data-s]","boost_step"],["#smEOne","enhance_sim"],["#smEAuto","enhance_auto"],["[data-open]","pack_open"]];
document.addEventListener("click",e=>{const el=e.target;if(!el?.closest)return;for(const [selector,key] of clickFeatures)if(el.closest(selector)){window.FGUsage(key);break}
 const game=el.closest(".arc-tile[data-game]");if(game)window.FGUsage("mini_"+game.dataset.game);
 const tab=el.closest("#dTabs [data-tab]");if(tab)window.FGUsage("diag_"+tab.dataset.tab);
 const card=el.closest("#pmodal .pm2-tabs [data-t]");if(card)window.FGUsage("card_"+card.dataset.t);
 const link=el.closest("#v-home .portal-news a[target='_blank'],#bdBody a[target='_blank'],.nw-link");if(link)window.FGUsage("news_click");
},true);
document.addEventListener("submit",e=>{const map={sqForm:"squad_generate",effBudgetForm:"boost_budget",fcSearchForm:"board_search",fcPostForm:"board_write",fcComment:"board_comment"};const key=map[e.target?.id];if(key)window.FGUsage(key)},true);
})();
