/* 구단주 랭킹(감독모드·공식경기): 매일 모은 1만 명 목록에서 찾고, 선발 11명은 모아 둔 기록이나 최근 경기에서 가져와요. */
(function(){
"use strict";
const $=id=>document.getElementById(id),esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ver=new URL(document.currentScript.src).searchParams.get("v")||"",IMG="https://fco.dn.nexoncdn.co.kr/live/externalAssets/common/";
/* 배포 순간에 열려 새 파일과 예전 파일이 섞이면, 이 화면의 스크립트를 새로 받아 한 번만 다시 열어요. */
if(!(window.FGLineup?.feet&&window.FGSquad?.place)){
 const key="fg-refresh-"+ver;let done=true;try{done=sessionStorage.getItem(key)==="1";sessionStorage.setItem(key,"1")}catch(e){}
 if(!done)Promise.all([...document.scripts].map(s=>s.src).filter(s=>s.startsWith(location.origin+"/")).map(s=>fetch(s,{cache:"reload"}).catch(()=>null))).then(()=>location.reload());
 return;
}
const norm=s=>String(s||"").toLowerCase().replace(/\s+/g,"");
const json=(url,opt)=>fetch(url,opt).then(async r=>{const j=await r.json().catch(()=>null);if(!r.ok)throw Object.assign(Error(j?.message||"불러오지 못했어요."),{status:r.status});return j});
/* 만 BP → 1,553억 · 1.2조 */
const money=m=>m==null?"—":m>=1e8?(m/1e8).toFixed(m>=1e9?1:2).replace(/\.?0+$/,"")+"조":m>=1e4?(m>=1e6?Math.round(m/1e4).toLocaleString("ko-KR"):(m/1e4).toFixed(1).replace(/\.0$/,""))+"억":Math.round(m).toLocaleString("ko-KR")+"만";
const STEP=50;
let mode="manager";
const base=()=>"/assets/managers/"+(mode==="manager"?"":"official/"),matchtype=()=>mode==="manager"?52:50,modeName=()=>mode==="manager"?"감독모드":"공식경기";
let data=null,rows=[],shown=STEP,picked=null,seq=0,seasons={};
const shards=new Map(),cards=new Map(),live=new Map();
const shard=n=>{const u=base()+"squads/"+n+".json";if(!shards.has(u))shards.set(u,json(u+"?v="+encodeURIComponent(ver)).catch(e=>{shards.delete(u);throw e}));return shards.get(u)};
const cardShard=n=>{if(!cards.has(n))cards.set(n,json((window.FG_DATA||"/data")+"/list/"+n+".json").catch(()=>{cards.delete(n);return {}}));return cards.get(n)};

function filter(){
 const name=norm($("mgName").value),team=norm($("mgTeam").value),sort=$("mgSort").value;
 const exact=data.teams.findIndex(t=>norm(t)===team);
 rows=data.rows.filter(r=>(!name||norm(r[1]).includes(name))&&(!team||(exact>=0?r[7]===exact:norm(data.teams[r[7]]).includes(team))));
 if(sort!=="rank")rows.sort((a,b)=>sort==="value"?b[2]-a[2]:a[2]-b[2]);
 shown=STEP;draw();
}
function draw(){
 const name=$("mgName").value.trim();
 $("mgCount").textContent=rows.length?rows.length.toLocaleString("ko-KR")+"명":name?"1만 위 안에는 없어요. 찾기를 누르면 최근 경기에서 바로 찾아봐요.":"조건에 맞는 구단주가 없어요.";
 $("mgRows").innerHTML=rows.slice(0,shown).map(r=>{const games=r[4]+r[5]+r[6];return '<li><button type="button" class="mg-row" data-name="'+esc(r[1])+'" aria-pressed="'+(picked===r[1])+'"><em>'+r[0].toLocaleString("ko-KR")+"</em><b>"+esc(r[1])+'</b><span class="mg-team">'+(esc(data.teams[r[7]])||"—")+(r[8]?" <small>"+r[8]+"명</small>":"")+"</span><strong>"+money(r[2])+'</strong><span class="mg-rate">'+(games?Math.round(r[4]/games*100)+"%":"—")+"</span></button></li>"}).join("");
 $("mgMore").hidden=rows.length<=shown;
}
/* 선발이 모여 있지 않은 구단주: 최근 감독모드 경기에서 가져와요. */
function lookup(name){
 const key=mode+":"+name,label=modeName();
 if(!live.has(key))live.set(key,(async()=>{
   const s=await json("/api/summary?nickname="+encodeURIComponent(name)+"&matchtype="+matchtype()+"&limit=2&lite=1",{signal:AbortSignal.timeout(20000)}).catch(e=>{throw e.status===404?Error("구단주명 '"+name+"'을 찾지 못했어요. 띄어쓰기와 대소문자를 확인해 주세요."):e});
   const ids=(s.matches||[]).slice(0,2);if(!ids.length)throw Error("최근 "+label+" 기록이 없어요.");
   for(const m of await json("/api/matches?ids="+ids.join(","),{signal:AbortSignal.timeout(20000)})){
     const side=m?.matchInfo?.find(x=>x.ouid===s.ouid),p=(side?.player||[]).filter(x=>x.spPosition>=0&&x.spPosition<28).map(x=>[x.spPosition,x.spId,x.spGrade]);
     if(p.length!==11)continue;
     const info={};await Promise.all(p.map(async([,id])=>{const c=(await cardShard(id%200))[id];if(c)info[id]={name:c.name,season:c.season,price:c.price,pay:c.pay,foot:c.foot?.l&&c.foot?.r?[c.foot.l,c.foot.r]:null,pos:Object.fromEntries((c.pos||[]).slice().reverse())}}));
     const price=p.map(([,id,g])=>info[id]?.price?.[g-1]);p.forEach((x,i)=>x.push(price[i]>0?price[i]/1e4:null,info[x[1]]?.pos?.[window.FGLineup.PLAIN[x[0]]]||null));
     return {at:m.matchDate,p,cards:info,total:price.every(v=>v>0)?price.reduce((a,b)=>a+b,0)/1e4:null};
   }
   throw Error("최근 경기에서 선발 11명을 확인하지 못했어요.");
 })().catch(e=>{live.delete(key);throw e}));
 return live.get(key);
}
async function squadOf(row,name){
 if(!row?.[10])return lookup(name);
 const s=await shard(row[10]),q=s.items[name];if(!q)return lookup(name);
 const info={};for(const [,id] of q.p)if(s.cards[id])info[id]={name:s.cards[id][0],season:s.cards[id][1],pay:s.cards[id][2],traits:s.cards[id][3],foot:s.cards[id][4]};
 return {at:q.at,p:q.p,total:q.total,cards:info};
}
const chip=g=>'<i class="sq-chip sq-chip-'+(g>10?"platinum":g>7?"gold":g>4?"silver":g>1?"bronze":"base")+'">'+g+"</i>";
const badge=(id,season)=>{const u=seasons[Math.floor(id/1e6)];return u?'<img class="sq-season" src="'+esc(u)+'" alt="'+esc(season)+'" data-season="'+esc(season)+'">':season?'<i class="sq-season-text">'+esc(season)+"</i>":""};
function pitch(q){
 return '<div class="sq-field mg-field">'+window.FGLineup.rows(q.p).map(line=>'<div class="sq-row">'+line.map(([pos,id,g,price,base])=>{
   const c=q.cards[id]||{},t=(c.traits||[]).map(window.FGLineup.trait).join("");
   const ovr=base?base+window.FGSquad.BONUS[g]:null;return '<a class="sq-token" href="/cards?card='+id+'" title="'+esc(c.name||"")+' 상세 능력치"><span class="sq-photo"><img alt="" loading="lazy" src="'+IMG+"playersAction/p"+id+'.png" data-fallback="'+IMG+"players/p"+id%1000000+'.png"><span class="sq-ovr">'+(ovr?"<b>"+ovr+"</b>":"")+'<small>'+window.FGLineup.NAMES[pos]+"</small></span>"+chip(g)+(c.foot?window.FGLineup.feet(c.foot[0],c.foot[1]):"")+'</span><span class="sq-token-name">'+badge(id,c.season)+"<span>"+esc(c.name||"이름 확인 중")+"</span></span><span class=\"sq-token-price\">"+[price?money(price):"",c.pay?"급여 "+c.pay:""].filter(Boolean).join(" · ")+"</span>"+'<span class="sq-token-traits" data-owner-trait="'+id+'">'+t+"</span></a>";
 }).join("")+"</div>").join("")+"</div>";
}
function bind(root){root.querySelectorAll("img").forEach(el=>el.addEventListener("error",()=>{if(el.dataset.trait){el.outerHTML='<i class="fg-trait-text">'+esc(el.dataset.trait)+"</i>";return}if(el.dataset.season){el.outerHTML='<i class="sq-season-text">'+esc(el.dataset.season)+"</i>";return}if(el.dataset.fallback){el.src=el.dataset.fallback;delete el.dataset.fallback}else el.style.visibility="hidden"}))}
/* 구단주가 직접 단 신규 특성(8강). 카드가 원래 가진 특성 뒤에 ＋로 붙여요. */
const GOLD=Object.fromEntries(window.FGSquad.NEW_TRAITS.map(t=>[window.FGLineup.ICONS[t],t]));
async function ownerTraits(name,q,mine){
 const note=$("mgTraitNote");if(!note)return;
 try{
   const r=await json("/api/owner-traits?nickname="+encodeURIComponent(name)+"&mode="+matchtype()+"&cards="+q.p.map(x=>x[1]+"-"+x[2]).join(","),{signal:AbortSignal.timeout(20000)});if(mine!==seq)return;
   let n=0;
   for(const el of $("mgDetail").querySelectorAll("[data-owner-trait]")){
     const added=(r.traits[el.dataset.ownerTrait]||[]).map(i=>GOLD[i]).filter(Boolean);if(!added.length)continue;n++;
     el.insertAdjacentHTML("beforeend",'<i class="sq-trait-add" aria-label="구단주가 단 신규 특성"><b>＋</b>'+added.map(window.FGLineup.trait).join("")+"</i>");
   }
   note.textContent=n?"＋ 뒤의 그림은 이 구단주가 직접 단 신규 특성이에요.":"이 구단주가 단 신규 특성은 확인되지 않아요.";bind($("mgDetail"));
 }catch(e){if(mine===seq)note.textContent="구단주가 단 신규 특성을 지금은 가져오지 못했어요."}
}
async function open(name,scroll=true){
 const mine=++seq,row=data?.rows.find(r=>r[1]===name)||data?.rows.find(r=>norm(r[1])===norm(name));if(row)name=row[1];
 picked=name;document.querySelectorAll(".mg-row").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.name===name)));
 const team=row?data.teams[row[7]]:"",crest=row&&data.crests[row[7]],games=row?row[4]+row[5]+row[6]:0;
 const head='<div class="mg-detail-head">'+(crest?'<img alt="" src="'+esc(crest)+'">':"")+"<div><h2>"+esc(name)+"</h2><p>"+(row?row[0].toLocaleString("ko-KR")+"위"+(team?" · "+esc(team)+" "+row[8]+"명":"")+(row[9]?" · "+esc(row[9]):""):modeName()+" 1만 위 밖")+"</p></div></div>";
 const facts=q=>'<dl class="mg-facts"><div><dt>구단가치</dt><dd>'+(row?money(row[2]):"—")+"</dd></div><div><dt>선발 11명 가격</dt><dd>"+(q?money(q.total):"…")+"</dd></div><div><dt>승·무·패</dt><dd>"+(games?row[4]+"·"+row[5]+"·"+row[6]:"—")+"</dd></div></dl>";
 const diag='<a href="/diag?nick='+encodeURIComponent(name)+'&mode='+matchtype()+'">전적 진단 보기</a>',box=$("mgDetail");
 box.innerHTML=head+facts()+'<p class="sq-empty-note">선발 11명을 불러오는 중…</p>';bind(box);
 if(scroll&&matchMedia("(max-width:900px)").matches)box.scrollIntoView({block:"start"});
 try{
   const q=await squadOf(row,name);if(mine!==seq)return;
   const game=mode,can=mode==="manager"?window.FGLineup.formation(q.p):window.FGLineup.official(q.p),at=String(q.at||"").slice(0,10).replace(/-/g,".");
   box.innerHTML=head+facts(q)+pitch(q)+'<div class="mg-actions">'+(can?'<button type="button" data-load>AI 스쿼드로 불러오기</button>':"")+diag+"</div>"+(at?'<p class="sq-note">'+at+" 경기의 선발이에요. OVR은 강화만 더한 값이고, 선수를 누르면 상세 능력치가 나와요.</p>":"")+'<p class="sq-note" id="mgTraitNote" role="status">구단주가 단 신규 특성을 확인하는 중…</p>';bind(box);void ownerTraits(name,q,mine);
   box.querySelector("[data-load]")?.addEventListener("click",()=>{try{sessionStorage.setItem("fg-lineup",JSON.stringify({name,team,game,p:q.p}))}catch(e){}location.assign("/squad/?"+(game==="manager"?"game=manager&":"")+"lineup=1")});
 }catch(e){if(mine===seq){box.innerHTML=head+(row?facts({total:null}):"")+'<p class="sq-empty-note">'+esc(e.name==="TimeoutError"?"응답이 늦어요. 잠시 뒤에 다시 눌러 주세요.":e.message)+'</p><div class="mg-actions">'+diag+"</div>";bind(box)}}
}
$("mgRows").addEventListener("click",e=>{const b=e.target.closest("[data-name]");if(b)void open(b.dataset.name)});
$("mgMore").addEventListener("click",()=>{shown+=STEP;draw()});
for(const id of ["mgName","mgTeam"])$(id).addEventListener("input",()=>{if(data)filter()});
$("mgSort").addEventListener("change",()=>{if(data)filter()});
$("mgForm").addEventListener("submit",e=>{
 e.preventDefault();if(!data)return;filter();const name=$("mgName").value.trim();
 const hit=rows.find(r=>norm(r[1])===norm(name));if(name&&(hit||!rows.length&&!$("mgTeam").value.trim()))void open(hit?hit[1]:name);
});
async function load(name=""){
 const now=mode,box=$("mgDetail");seq++;picked=null;data=null;$("mgCount").textContent="랭킹을 불러오는 중…";
 const j=await json(base()+"ranks.json?v="+encodeURIComponent(ver)).catch(e=>e.status===404?{rows:[],teams:[],crests:[]}:null);if(now!==mode)return;
 box.innerHTML='<p class="sq-empty-note">구단주를 누르면<br>선발 11명과 구단가치가 나와요.</p>';
 if(!j){$("mgRows").innerHTML="";$("mgCount").textContent="랭킹을 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.";return}
 data=j;$("mgNote").textContent=modeName()+" 상위 1만 명의 구단가치와 팀컬러, 랭커가 쓰는 선발 11명"+(j.at?" · "+j.at.slice(0,16).replace(/-/g,".")+" 기준":"");
 const n=new Map();for(const r of j.rows)if(j.teams[r[7]])n.set(r[7],(n.get(r[7])||0)+1);
 $("mgTeams").innerHTML=[...n].sort((a,b)=>b[1]-a[1]).map(([i,c])=>'<option value="'+esc(j.teams[i])+'">'+c.toLocaleString("ko-KR")+"명</option>").join("");
 filter();if(!j.rows.length)$("mgCount").textContent="아직 모은 "+modeName()+" 랭킹이 없어요. 구단주명을 넣고 찾기를 누르면 최근 경기에서 바로 찾아봐요.";
 if(name)void open(name,false);else if(rows[0]&&!matchMedia("(max-width:900px)").matches)void open(rows[0][1],false);
}
$("mgMode").addEventListener("change",e=>{mode=e.target.value;const u=new URL(location.href);if(mode==="official")u.searchParams.set("mode",mode);else u.searchParams.delete("mode");history.replaceState(null,"",u);void load()});
json("/assets/squad-data/manifest.json?v="+encodeURIComponent(ver)).then(m=>{seasons=m.seasons||{}}).catch(()=>{}).then(()=>{
 const q=new URLSearchParams(location.search),name=(q.get("name")||"").slice(0,24);
 if(q.get("mode")==="official"){mode="official";document.querySelector('[name="mgMode"][value="official"]').checked=true}
 $("mgName").value=name;$("mgTeam").value=(q.get("team")||"").slice(0,40);return load(name);
});
})();
