/* Public manual ads. Never initialize ads inside hidden views or in narrow side gutters. */
(()=>{
"use strict";
const cfg=window.FG_AD_CONFIG||{},layout=document.querySelector('body>.wrap[data-ad-layout="public"]');
if(!layout)return;
const slots=[...layout.querySelectorAll("[data-ad-slot]")],ids=cfg.slots&&typeof cfg.slots==="object"?cfg.slots:{};
const client=String(cfg.adsense_client||"").trim(),valid=v=>/^\d+$/.test(String(v||""));
const testVisit=()=>{try{const marked=new URLSearchParams(location.search||"").get("fg-test")==="1";if(marked)window.sessionStorage?.setItem("fg-test","1");return marked||window.sessionStorage?.getItem("fg-test")==="1"||window.navigator?.webdriver===true||/bot|crawl|spider|headless|preview|curl|wget|ChatGPT-User|Claude-User|Claude-Web|Perplexity-User|OAI-Search|GoogleOther|Bytespider|CCBot/i.test(window.navigator?.userAgent||"")}catch{return false}};
const enabled=["fifagosu.com","www.fifagosu.com"].includes(location.hostname)&&!testVisit()&&cfg.enabled===true&&cfg.provider==="adsense"&&/^ca-pub-\d{6,}$/.test(client);
const auto=layout.dataset.adAuto==="1";
let adsAllowed=false;
const preview=(!cfg.enabled||!Object.values(ids).some(valid))&&new URLSearchParams(location.search).get("ad-preview")==="1";
const activeView=()=>document.body.dataset.view||"";
const fun=activeView()==="fun";
const rail=el=>el.classList.contains("fg-ad-rail");
const slotID=el=>String(ids[el.dataset.adSlot]||(el.dataset.adSlot.startsWith("sim-")?ids["sim-1"]:"")||(el.dataset.adSlot==="fun-left"?ids["side-left"]:el.dataset.adSlot==="fun-right"?ids["side-right"]:"")||(rail(el)?"":ids.center)||"");
const allowed=()=>{const path=location.pathname,view=activeView();
 if(layout.dataset.adScreen==="error")return false;
 if(view==="sim"){
  const panel=document.querySelector("[data-sim][aria-selected='true']")?.dataset.sim;
  if(panel==="cash"&&!document.querySelector("#cashOut .cash-row:not(.off):not(:disabled)"))return false;
  if(panel==="pack"&&!document.querySelector("#smPShelf .sim-pack:not(:disabled)"))return false;
 }
 if(view==="board"&&(cfg.allow_community!==true||new URLSearchParams(location.search).has("write")||new URLSearchParams(location.search).has("edit")||new URLSearchParams(location.search).has("compose")))return false;
 if((path.startsWith("/press")||path.startsWith("/news/")&&path!=="/news/")&&cfg.allow_syndicated_news!==true)return false;
 return true};
// The outer wrapper may be much wider than its actual visible content.
function fits(){const main=[...layout.querySelectorAll(":scope > main")].find(el=>!el.hidden&&el.getClientRects().length);const outer=layout.getBoundingClientRect(),r=(main||layout).getBoundingClientRect(),w=document.documentElement.clientWidth;
 const gap=fun?24:12,left=r.left-outer.left-160-gap,right=r.right-outer.left+gap;
 layout.style.setProperty("--ad-left",left+"px");layout.style.setProperty("--ad-right",right+"px");
 return fun?w>=960&&r.left>=192&&w-r.right>=192:w>=1200&&r.left>=180&&w-r.right>=180}
function visible(el){return !el.parentElement.closest("[hidden]")&&(!rail(el)||fits())&&!(activeView()==="board"&&new URLSearchParams(location.search).has("write"))&&!(activeView()==="board"&&new URLSearchParams(location.search).has("edit"))}
let scriptPromise;
function load(){if(!scriptPromise)scriptPromise=new Promise((resolve,reject)=>{const script=document.createElement("script");script.async=true;script.crossOrigin="anonymous";script.src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client="+encodeURIComponent(client);script.onload=resolve;script.onerror=reject;document.head.appendChild(script)});return scriptPromise}
const mounted=new WeakSet(),pending=new WeakSet();
async function mount(el){if(mounted.has(el)||pending.has(el))return;pending.add(el);try{await load();if(!adsAllowed||!visible(el)||!allowed())return;const ad=document.createElement("ins");ad.className="adsbygoogle";ad.dataset.adClient=client;ad.dataset.adSlot=slotID(el);if(rail(el)){ad.style.cssText="display:inline-block;width:160px;height:600px"}else{ad.style.display="block";ad.dataset.adFormat="auto";ad.dataset.fullWidthResponsive="true"}el.replaceChildren(ad);el.hidden=false;el.classList.add("is-live");mounted.add(el);(window.adsbygoogle=window.adsbygoogle||[]).push({});new MutationObserver(()=>{if(ad.dataset.adStatus==="unfilled"){el.classList.remove("is-live");el.hidden=true}}).observe(ad,{attributes:true,attributeFilter:["data-ad-status"]});if(ad.dataset.adStatus==="unfilled"){el.classList.remove("is-live");el.hidden=true}}catch{el.hidden=true;el.classList.remove("is-live")}finally{pending.delete(el)}}
function update(){
 if(enabled&&adsAllowed&&auto&&allowed()&&!scriptPromise)void load().catch(()=>{});
 for(const el of slots){const show=visible(el);if(preview){el.hidden=!show;el.classList.toggle("is-preview",show);continue}if(!enabled||!adsAllowed||!allowed()||!show||!valid(slotID(el))){el.hidden=true;continue}if(mounted.has(el)){el.hidden=!el.classList.contains("is-live");continue}void mount(el)}}
document.addEventListener("fg:member",event=>{adsAllowed=event.detail?.admin!==true;update()});
update();window.addEventListener("resize",update,{passive:true});document.addEventListener("fg:view",update);document.addEventListener("fg:ad-layout",update);
if(activeView()==="sim"){
 const simUpdates=new MutationObserver(update);
 for(const id of ["cashOut","smPShelf"]){
  const panel=document.getElementById(id);
  if(panel)simUpdates.observe(panel,{childList:true,subtree:true});
 }
}
if(typeof ResizeObserver!=="undefined")new ResizeObserver(update).observe(layout);
})();
