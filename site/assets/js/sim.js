/* 피파고수 시뮬 — 강화 효율(인생강화 TOP·회수율 TOP) · 강화 시뮬(게이지 칸·손익) · 팩 오픈(패키지 구성품 포함) · 현질 효율
   app.js 다음에 실행돼서 CARDS·cardData·bigImg·bigBadge·sch·fcCls·STAT_LABELS·GRADE_BONUS·GRADE_SUCCESS·loadIdx·IDX 등을 같이 써요. */
(function(){
const $=id=>document.getElementById(id);
if(!$('v-sim'))return;
const fgLoading=(title,detail="")=>`<div class="fg-result-loading" role="status"><span class="fg-load-spinner" aria-hidden="true"></span><strong>${title}</strong><span class="fg-load-detail">${detail}</span></div>`;
const H=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const won=v=>{v=Math.round(+v||0);if(!v)return '0';const neg=v<0;v=Math.abs(v);const jo=Math.floor(v/1e12),eok=Math.floor(v%1e12/1e8),man=Math.floor(v%1e8/1e4);const p=[];if(jo)p.push(jo.toLocaleString()+'조');if(eok)p.push(eok.toLocaleString()+'억');if(man&&!jo)p.push(man.toLocaleString()+'만');return (neg?'−':'')+(p.join(' ')||v.toLocaleString())};
const sgn=v=>(v>0?'+':v<0?'':'')+won(v);
const SUCC=GRADE_SUCCESS, MAX=13, ADAPT=4;
const tier=g=>g>=11?'백금카':g>=8?'금카':g>=5?'은카':g>=2?'동카':'1카', gcls=g=>g>=11?'plat':g>=8?'gold':g>=5?'silver':g>=2?'bronze':'black';
const gchip=g=>`<span class="gchip g-${gcls(g)}">${g}</span>`;

/* ================= 판매 조건 (모든 탭 공통) ================= */
const feeRate=()=>40*Math.max(0,1-(($('smfTop').checked?20:0)+($('smfPc').checked?30:0)+(+$('smfCoupon').value||0))/100)/100;
const onFee=[];
function feeChanged(){$('smfRate').textContent=(feeRate()*100).toFixed(feeRate()*100%1?1:0)+'%';onFee.forEach(f=>{try{f()}catch(e){}})}
const simStateKey='fg-sim-prefs-v1';
function readSimState(){try{return JSON.parse(sessionStorage.getItem(simStateKey)||'{}')||{}}catch{return {}}}
const simPrefs=readSimState();
$('smfTop').checked=simPrefs.top===true;$('smfPc').checked=simPrefs.pc===true;
if(['0','10','20','30','40','50'].includes(simPrefs.coupon))$('smfCoupon').value=simPrefs.coupon;
['smfTop','smfPc','smfCoupon'].forEach(id=>$(id).addEventListener('change',feeChanged));

/* ================= 공용 데이터: 시세 풀 · 공식 재료비 ================= */
let effPlanRevision=0;
let POOL=null,poolP=null;
function timedFetch(url,ms=12000,options={}){const c=new AbortController(),timer=setTimeout(()=>c.abort(),ms);return fetch(url,{...options,signal:c.signal}).then(async r=>({ok:r.ok,status:r.status,body:await r.json().catch(()=>null)})).finally(()=>clearTimeout(timer))}
function loadPool(){if(!poolP)poolP=timedFetch(DATA_BASE+'/market/pool.json',20000).then(r=>r.ok?r.body:null).then(j=>{POOL=j&&j.items&&j.items.length?j.items:null;return POOL}).catch(()=>null);return poolP}
/* ================= 탭 ================= */
const tabs=document.querySelector('.sim-tabs');
const PANELS={eff:'simEff',enh:'simEnh',pack:'simPack',cash:'simCash'};
function setTab(t){
  tabs.querySelectorAll('[data-sim]').forEach(x=>x.setAttribute('aria-selected',x.dataset.sim===t));
  Object.entries(PANELS).forEach(([k,id])=>$(id).hidden=k!==t);
  document.dispatchEvent(new CustomEvent("fg:ad-layout"));
  if(t==='eff')effInit();if(t==='enh'){void loadCachedPlans();void loadPool().then(()=>{if(SEL){matShow();drawEv()}})}if(t==='pack')void loadShelf().catch(()=>{});if(t==='cash')cashRun();
  if(!window.FG_LIVE)try{history.replaceState(history.state,'',location.pathname+location.search+(t==='eff'?'':'#'+t))}catch(e){}
}
const liveSim=()=>window.FG_LIVE&&/^\/sim(?:\/|$)/.test(location.pathname);
function simNav(e,b,preview){if(!b||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;if(liveSim()){if(new URL(b.href).pathname===location.pathname)e.preventDefault();return}if(window.FG_LIVE)return;e.preventDefault();preview()}
tabs.addEventListener('click',e=>{const b=e.target.closest('[data-sim]');simNav(e,b,()=>setTab(b.dataset.sim))});

/* ================= 강화 효율 ================= */
let effMode=window.FG_SIM_PAGE==='top'?'top':'win', effStep=0, effReady=false,effInitP=null,effBudget=Infinity,effSort='score';
$('effSteps').innerHTML=`<button type="button" data-s="0" aria-pressed="true">전체</button>`+Array.from({length:12},(_,i)=>`<button type="button" data-s="${i+1}" aria-pressed="false">${i+1}→${i+2}</button>`).join('');
$('effSteps').addEventListener('click',e=>{const b=e.target.closest('[data-s]');if(!b)return;effStep=+b.dataset.s;$('effSteps').querySelectorAll('[data-s]').forEach(x=>x.setAttribute('aria-pressed',x===b));effRender()});
document.querySelector('.eff-mode').addEventListener('click',e=>{const b=e.target.closest('[data-em]');simNav(e,b,()=>{effMode=b.dataset.em;document.querySelectorAll('.eff-mode [data-em]').forEach(x=>x.setAttribute('aria-selected',x===b));effRender()})});
$('effSort').addEventListener('click',e=>{const b=e.target.closest('[data-order]');if(!b||b.dataset.order===effSort)return;effSort=b.dataset.order;$('effSort').querySelectorAll('[data-order]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));effRender()});
['effMat','effFail'].forEach(id=>$(id).addEventListener('change',effRender));
function applyEffBudget(){
  const input=$('effMoney'),budget=parseEffBudget(input.value);
  if(budget===null){input.setAttribute('aria-invalid','true');$('effBudgetHint').textContent='0보다 큰 정수 BP 금액을 입력해 주세요.';return}
  input.removeAttribute('aria-invalid');effBudget=budget;
  formatEffInput();updateEffBudgetHint();effRender();
}
function updateEffBudgetHint(){$('effBudgetHint').textContent=Number.isFinite(effBudget)?formatEffBP(effBudget)+' BP 이하 · '+($('effMat').checked?'선수 구매비 + 재료비':'선수 구매비')+' 기준':'예산 제한 없음'}
function formatEffInput(){const el=$('effMoney'),raw=el.value.replace(/,/g,'');if(!/^\d*$/.test(raw)){el.setAttribute('aria-invalid','true');$('effBudgetHint').textContent='정수 BP 금액을 입력해 주세요.';return}const before=el.value.slice(0,el.selectionStart??el.value.length).replace(/,/g,'').length;el.value=raw.replace(/\B(?=(\d{3})+(?!\d))/g,',');if(document.activeElement===el){let i=0,n=0;while(i<el.value.length&&n<before){if(el.value[i]!==',')n++;i++}el.setSelectionRange(i,i)}const p=parseEffBudget(el.value);if(p===null)el.setAttribute('aria-invalid','true');else el.removeAttribute('aria-invalid');$('effBudgetHint').textContent=p===null?'금액을 확인해 주세요.':Number.isFinite(p)?formatEffBP(p)+' BP · '+($('effMat').checked?'구매비 + 재료비':'구매비')+' 기준':'예산 제한 없음'}
$('effMoney').addEventListener('input',formatEffInput);
$('effBudgetForm').addEventListener('submit',e=>{e.preventDefault();applyEffBudget()});
$('effMat').addEventListener('change',updateEffBudgetHint);
onFee.push(()=>{if(!effInitialMatches())clearEffInitial();if(effReady)effRender()});
function effInitialMatches(){return $('effOut').dataset.initialMode===effMode&&effStep===0&&effSort==='score'&&effBudget===Infinity&&$('effMat').checked&&$('effFail').value==='keep'&&feeRate()===.4&&Number($('effOut').dataset.initialExpires)>Date.now()/1000}
function clearEffInitial(){if(!$('effOut').dataset.initialMode)return;delete $('effOut').dataset.initialMode;$('effOut').innerHTML='';$('effProgress').textContent='';$('effActions').hidden=true}
function effInit(){
  if(!effInitialMatches())clearEffInitial();
  if(effReady){effRender();if(Date.now()-cachedPlansAt>120000)void loadCachedPlans();return}
  if(effInitP)return effInitP;
  if(!effInitialMatches())$('effInfo').textContent='시세를 불러오는 중…';$('effLoading').hidden=false;$('effLoadingText').textContent='전체 강화 시세를 불러오는 중…';$('effLoadingProgress').removeAttribute('value');
  effInitP=Promise.all([loadPool(),loadCachedPlans()]).then(()=>{effReady=true;effRender()}).finally(()=>{effInitP=null});
  return effInitP;
}
let effRawMemo=null;
function calculateEffRows(pool,fee,down){
  const rows=[];
  for(const [id,name,ovr,pr,quiet=0] of pool){
    for(let g=1;g<MAX;g++){
      const buy=pr[g-1],up=pr[g];if(!buy||!up||buy<1e6)continue;
      const p=SUCC[g]/100,fg=down&&g>=5?g-1:g,failV=pr[fg-1];
      if(!Number.isFinite(p)||!failV)continue;
      const ret=(p*up+(1-p)*failV)*(1-fee),netUp=up*(1-fee);
      rows.push({id:Number(id),name,ovr,g,p,buy,up,mat:0,plan:null,inv:buy,ret,netUp,rr:ret/buy,ev:ret-buy,win:netUp-buy,failV,quiet:!!(quiet>>g&1)});
    }
  }
  return rows;
}
function effRows(){
  const fee=feeRate(),down=$('effFail').value==='down',key=fee+':'+down;
  if(effRawMemo?.pool!==POOL||effRawMemo.key!==key)effRawMemo={pool:POOL,key,rows:calculateEffRows(POOL,fee,down)};
  return effRawMemo.rows.filter(r=>(!effStep||r.g===effStep)&&r.buy<=effBudget);
}
// Adding a cost must lower return and profit, and cannot enlarge a budget.
function effWithMaterial(row,plan){
  if(!plan?.official||plan.gauge!==100||!Number.isSafeInteger(plan.cost)||plan.cost<=0)return null;
  const inv=row.buy+plan.cost;if(!Number.isFinite(inv)||inv<=0)return null;
  return {...row,mat:plan.cost,plan,inv,rr:row.ret/inv,ev:row.ret-inv,win:row.netUp-inv};
}
function parseEffBudget(raw){
  const s=String(raw??"").trim().replace(/,/g,"");
  if(!s)return Infinity;
  if(!/^\d+$/.test(s))return null;
  const v=Number(s);
  return Number.isSafeInteger(v)&&v>0?v:null;
}
function formatEffBP(n){if(!Number.isSafeInteger(n)||n<0)return '—';const parts=[];for(const [unit,label] of [[1e12,'조'],[1e8,'억'],[1e4,'만'],[1,'']]){const q=Math.floor(n/unit);if(q)parts.push(q.toLocaleString('ko-KR')+label);n%=unit}return parts.join(' ')||'0'}
function effWithinBudget(rows,budget){return rows.filter(r=>r.inv<=budget)}
// Fixed scales keep a score comparable across budgets and newly verified quotes.
function effLifeScore(r){
  if(!Number.isFinite(r.inv)||r.inv<=0||!Number.isFinite(r.win)||r.win<=0||!Number.isFinite(r.p))return 0;
  const roi=Math.min(1,Math.log1p(r.win/r.inv)/Math.log(11));
  const probability=Math.max(0,Math.min(1,r.p));
  const profit=Math.min(1,Math.log1p(r.win/1e8)/Math.log1p(1000));
  return 50*roi+30*probability+20*profit;
}
// 팔 가격이 '거래 드묾'이면 그 값에 팔린다고 보기 어려워 뒤로 보내요. 회수율·지수 계산은 그대로예요.
function effCandidateOrder(rows,mode,order='score'){
  const last=(a,b)=>(a.quiet?1:0)-(b.quiet?1:0);
  if(mode!=='win')return [...rows].sort((a,b)=>last(a,b)||b.rr-a.rr);
  return rows.filter(r=>r.win>0).map(r=>({...r,lifeScore:effLifeScore(r)})).sort((a,b)=>last(a,b)||(order==='profit'?b.win-a.win||b.lifeScore-a.lifeScore:b.lifeScore-a.lifeScore||b.win-a.win)||a.id-b.id||a.g-b.g);
}
function initialEffRanking(pool,cache,now,mode){
  const plans=new Map();
  for(const item of cache.items||[]){
    if(!Number.isSafeInteger(item.targetOvr)||!Number.isInteger(item.grade)||item.grade<1||item.grade>=MAX||!validRankPlan(item.plan)||!Number.isSafeInteger(item.generated)||item.generated>now||item.generated+86400<=now)continue;
    plans.set(planKey(item.targetOvr,item.grade),{...item.plan,checkedAt:item.generated});
  }
  const unavailable=new Set((cache.unavailable||[]).filter(x=>effMissingQuote(x.reason)&&Number.isSafeInteger(x.generated)&&x.generated<=now&&x.generated+3600>now).map(x=>planKey(x.targetOvr,x.grade)));
  const candidates=effCandidateOrder(calculateEffRows(pool,.4,false),mode,'score');
  const rows=[];let partial=false;
  for(const r of candidates){
    const key=rowPlanKey(r),plan=plans.get(key);
    if(!plan){if(!unavailable.has(key))partial=true;continue}
    const value=effWithMaterial(r,plan);if(value)rows.push(value);
  }
  const top=effCandidateOrder(rows,mode,'score').slice(0,30);
  return {top,partial,total:rows.length,candidates:candidates.length};
}
let effCtx=null,effTimer=null,effLastHTML='';
const EFF_TARGET=30;
const effMissingQuote=code=>["no_quotes","no_full_combo","not_verified"].includes(code);
function effActive(ctx){return effCtx===ctx&&$('effMat').checked&&!$('simEff').hidden&&!$('v-sim').hidden}
// Rankings only use plans calculated and confirmed at 100% by the official helper.
function effRankPlan(r){
 const p=rankPlans.get(rowPlanKey(r));
 if(p&&(!p.checkedAt||p.checkedAt+86400>Date.now()/1000))return p;
 return null;
}
function effMaterialRows(ctx){
  if(ctx.memo?.revision===effPlanRevision&&Date.now()<ctx.memo.until)return ctx.memo.rows;
  const rows=[];let until=Date.now()+30000;
  for(const r of ctx.candidates){const plan=effRankPlan(r);if(plan){const v=effWithMaterial(r,plan);if(v&&v.inv<=ctx.budget)rows.push(v);if(plan.checkedAt)until=Math.min(until,(plan.checkedAt+86400)*1000)}}
  ctx.memo={revision:effPlanRevision,until,rows};return rows;
}
function effStart(ctx,retry=false){
  if(!effActive(ctx)||ctx.running)return;
  const metricStart=Date.now();ctx.running=true;ctx.loading=true;ctx.issue='';effPaint(ctx);
  loadCachedPlans(retry).catch(()=>{ctx.issue='저장된 재료비를 불러오지 못했습니다.'}).finally(()=>{ctx.running=false;ctx.loading=false;if(effActive(ctx)){effPaint(ctx);window.FGMetric?.('boost_lookup',ctx.issue?'error':effMaterialRows(ctx).length?'ok':'empty',Date.now()-metricStart)}});
}
function effRow(r,i,kind){
  const win=kind==="win",score=win?effLifeScore(r):0,w=win?score:Math.max(4,Math.min(100,r.rr/2*100));
  const money=v=>{const n=Math.round(v),abs=Math.abs(n),jo=Math.floor(abs/1e12),eok=Math.floor(abs%1e12/1e8),man=Math.floor(abs%1e8/1e4),parts=[];if(jo)parts.push(jo.toLocaleString("ko-KR")+"조");if(eok)parts.push(eok.toLocaleString("ko-KR")+"억");if(man)parts.push(man.toLocaleString("ko-KR")+"만");return (n<0?"−":"")+(parts.join(" ")||abs.toLocaleString("ko-KR"))};
  const signed=v=>(v>0?"+":"")+money(v);
  const exact=v=>Math.round(v).toLocaleString("ko-KR")+" BP";
  const metric=(label,value,cls="",raw=null,attrs="")=>'<span class="er-metric" '+attrs+'><small>'+label+'</small><b class="'+cls+'"'+(raw===null?"":' title="'+exact(raw)+'"')+'>'+value+'</b></span>';
  const main=win?'<b class="er-score">'+score.toFixed(1)+'<em>/100</em></b>':'<b class="'+(r.rr>=1?"up":"dn")+'">'+r.rr.toFixed(2)+'</b>';
  return '<button type="button" class="eff-row" data-pick="'+r.id+'" data-g="'+r.g+'">'+
    '<span class="er-rank">'+(i+1)+'</span>'+
    '<span class="er-img">'+bigImg(r.id)+'</span>'+
    '<span class="er-who"><span class="er-name">'+bigBadge(Math.floor(r.id/1e6))+'<b>'+H(r.name)+'</b></span>'+
    '<span class="er-step">'+gchip(r.g)+'<i>→</i>'+gchip(r.g+1)+'<em>현재 OVR '+currentOvr(r.ovr,r.g)+' · 성공 확률 '+(r.p*100).toFixed(1).replace(/\.0$/,"")+'%</em></span></span>'+
    '<span class="er-main"><small>'+(win?"종합지수":"회수율")+'</small>'+main+'</span>'+
    '<span class="er-money'+(win?' er-money-life':' er-money-return')+'">'+metric("총 투자금",money(r.inv),"",r.inv)+metric("재료비",r.mat?money(r.mat):"미포함","",r.mat||null,'data-material="'+currentOvr(r.ovr,r.g)+'" data-material-grade="'+r.g+'" role="button" tabindex="0" title="최저가 재료 조합 보기"')+metric("성공 시 시세"+(r.quiet?'<i class="quiet-tag" data-quiet="sell" role="button" tabindex="0">거래 드묾</i>':""),money(r.up),"",r.up)+metric("성공 시 순이익",signed(r.win),r.win>=0?"up":"dn",r.win)+metric(win?"회수율":"성공 수익률",win?r.rr.toFixed(2):(r.win/r.inv*100).toFixed(1)+"%",win?(r.rr>=1?"up":"dn"):(r.win>=0?"up":"dn"))+(win?metric("성공 수익률",(r.win/r.inv*100).toFixed(1)+"%","up"):"")+'</span>'+
    '<span class="er-meter'+(win?' er-score-meter':'')+'" aria-hidden="true"><i style="width:'+w+'%"></i><u></u></span></button>';
}
function effRender(){
  if(!effInitialMatches())clearEffInitial();
  if(!effReady)return;
  clearTimeout(effTimer);
  if(!POOL&&effInitialMatches()){$('effInfo').textContent='실시간 시세 조회 실패 · 기존 수집 시세와 검증된 재료비 기준 결과';$('effLoading').hidden=true;return}
  if(!POOL){$('effInfo').textContent='강화별 시세 풀이 아직 없어요.';$('effOut').innerHTML='';effLastHTML='';$('effActions').hidden=true;$('effLoading').hidden=true;$('effOut').innerHTML='<p class="sim-note">강화별 시세 풀이 아직 없어요.</p>';return}
  const mat=$('effMat').checked;
  if(!mat){effCtx=null;effPaint(null,effRows());return}
  const key=[effMode,effStep,$('effFail').value,feeRate(),effBudget,effMode==='win'?effSort:'return'].join(':');
  if(!effCtx||effCtx.key!==key){
    const candidates=effCandidateOrder(effRows(),effMode,effSort);
    effCtx={key,budget:effBudget,candidates,byKey:new Map(candidates.map(r=>[rowPlanKey(r),r])),running:false,loading:false,issue:'',started:false};
  }
  const ctx=effCtx;effPaint(ctx);
  if(!ctx.started){ctx.started=true;window.FGMetric?.('boost_rank',effMaterialRows(ctx).length?'ok':'empty',0);effStart(ctx)}
}
function effPaint(ctx,baseRows){
  $('effSort').hidden=effMode!=='win';
  const rows=ctx?effMaterialRows(ctx):effWithinBudget(baseRows,effBudget);
  const fee=(feeRate()*100).toFixed(1).replace(/\.0$/,'');
  const empty=ctx?(ctx.candidates.length===0?'예산과 강화 단계에 맞는 후보가 없어요.':ctx.running?'저장된 재료비를 불러오고 있어요…':ctx.issue?'재료비 조회 오류 · 기존 결과는 유지됩니다.':ctx.candidates.every(r=>knownUnavailable(rowPlanKey(r)))?'최근 거래 조건을 충족하는 재료 조합이 없습니다.':'해당 조건의 재료 시세를 준비 중입니다.'):'조건에 맞는 카드가 없어요.';
  const win=effMode==='win',top=effCandidateOrder(rows,effMode,effSort).slice(0,30),title=win?'인생강화 TOP':'회수율 TOP 30';
  const pending=[];if(ctx&&top.length<EFF_TARGET)for(const r of ctx.candidates){const k=rowPlanKey(r);if(!effRankPlan(r)&&!knownUnavailable(k))pending.push(r);if(pending.length>=EFF_TARGET-top.length)break}
  const html='<div class="eff-col"><h3>'+title+' <small>'+(win?(effSort==='profit'?'순이익 높은 순':'종합지수 높은 순'):'투자금 대비 회수 비율 순')+(ctx?' · 계산 완료 '+top.length+'건'+(ctx.candidates.some(r=>!effRankPlan(r)&&!knownUnavailable(rowPlanKey(r)))?' · 부분 결과':''):'')+'</small></h3>'+(top.map((r,i)=>effRow(r,i,win?'win':undefined)).join('')||'<p class="sim-note">'+empty+'</p>')+'</div>'+
  (pending.length?'<p class="sim-note">일부 선수는 재료 시세 준비 중 · 순위 제외</p>':'');
  if(ctx&&!rows.length&&!rankPlans.size&&effInitialMatches()){$('effLoading').hidden=!(ctx.running||ctx.loading);return}
  delete $('effOut').dataset.initialMode;
  if(html!==effLastHTML){$('effOut').className='eff-cols';$('effOut').innerHTML=html;effLastHTML=html}
  $('effActions').hidden=!ctx;$('effLoading').hidden=!(ctx&&(ctx.running||ctx.loading));
  if(ctx){
    const remaining=ctx.candidates.some(r=>{const k=rowPlanKey(r);return !effRankPlan(r)&&!knownUnavailable(k)});
    $('effInfo').textContent='재료비 포함 · 사전 계산된 FC 온라인 공식 OVR 정상 단가와 100% 부스트 조합 · 표시 '+rows.length.toLocaleString()+' / 후보 '+ctx.candidates.length.toLocaleString()+'건 · 수수료 '+fee+'%'+(Number.isFinite(effBudget)?' · 예산 '+won(effBudget)+' 이하':'');
    const message=ctx.loading||ctx.running?'저장된 재료비 확인 중…':ctx.issue?ctx.issue:rows.length?'계산 완료 '+top.length+'건'+(remaining?' · 일부 조건 준비 중':''):remaining?'재료 시세 준비 중':'거래 조건 충족 재료 없음';
    const newest=Math.max(0,...top.map(r=>r.plan?.checkedAt||0));$('effProgress').textContent=ctx.running||ctx.loading?'':message+(newest?' · 공식 확인 '+new Date(newest*1000).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})+' (최신)':'');
    $('effLoadingText').textContent=message;$('effLoadingCount').textContent='계산 완료 '+top.length+' / 최대 '+EFF_TARGET+'개';
    $('effLoadingProgress').removeAttribute('value');
    $('effMore').textContent='저장 데이터 새로고침';
    $('effMore').disabled=ctx.running||!remaining;
    $('effRetry').hidden=true;$('effRetry').disabled=ctx.running;
  }else $('effInfo').textContent='시세 풀 '+POOL.length.toLocaleString()+'장 · 판매 수수료 '+fee+'% · 재료비 제외 · 줄을 누르면 강화 시뮬로 이어서 해 볼 수 있어요.';
}
$('effMore').addEventListener('click',()=>{if(effCtx){effCtx.started=true;effStart(effCtx,true)}});
$('effRetry').addEventListener('click',()=>{if(effCtx){effCtx.started=true;effStart(effCtx,true)}});
$('effOut').addEventListener('click',e=>{const m=e.target.closest('[data-material]');if(m){e.preventDefault();e.stopPropagation();const row=m.closest('[data-pick]');void openMaterialFor(+m.dataset.material,+m.dataset.materialGrade,+row?.dataset.pick);return}const b=e.target.closest('[data-pick]');if(!b)return;if(liveSim()){const q=new URLSearchParams({player:b.dataset.pick,grade:b.dataset.g});location.assign('/sim/enhance/?'+q);return}setTab('enh');pickPlayer(+b.dataset.pick,+b.dataset.g)});
$('effOut').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-material]')){e.preventDefault();const row=e.target.closest('[data-pick]');void openMaterialFor(+e.target.dataset.material,+e.target.dataset.materialGrade,+row?.dataset.pick)}});

/* ================= 강화 시뮬 ================= */
const fill=(el,from,to,sel)=>{el.innerHTML='';for(let i=from;i<=to;i++)el.add(new Option(i+'강',i,false,i===sel))};
fill($('smEFrom'),1,12,1);fill($('smETo'),2,13,8);
let SEL=null,cur=1,tries=0,ok=0,ng=0,timer=null,KAN=5,spent=0,playerLoading=null;
const autoMat=()=>$('smEMatAuto').checked;
const gauge=()=>autoMat()?1:KAN/5, pOf=g=>g>=MAX?0:SUCC[g]/100*gauge();
const baseOvr=()=>{if(!SEL)return 0;const x=typeof ix==='function'&&ix(SEL.c.id);return (SEL.l&&SEL.l.ovr)||(x&&x[0])||0};
/* 자동은 공식 도우미가 확인한 100% 조합만 사용. */
const korBP=v=>{v=Math.round(+v||0);if(!v)return '0';const eok=Math.floor(v/1e8),man=Math.floor(v%1e8/1e4),rest=v%1e4,p=[];
  if(eok)p.push(eok.toLocaleString()+'억');if(man)p.push(man.toLocaleString()+'만');if(rest)p.push(rest%1000===0?(rest/1000)+'천':rest.toLocaleString());return p.join(' ')};
const matPer=()=>Math.max(0,+String($('smEMat').value).replace(/[^\d]/g,'')||0);
const rankPlans=new Map(),officialPlans=new Map(),officialPending=new Map(),officialLive=new Set(),officialErrors=new Map(),officialUnavailable=new Map();
const knownUnavailable=k=>(officialUnavailable.get(k)||0)>Date.now();
const currentOvr=(base,g)=>Number(base)+(GRADE_BONUS[g]||0);
const planKey=(ovr,g)=>ovr+":"+g;
const rowPlanKey=r=>planKey(currentOvr(r.ovr,r.g),r.g);
const validOfficialPlan=plan=>plan?.official&&plan.gauge===100&&Number.isSafeInteger(plan.cost)&&plan.cost>0&&Array.isArray(plan.cards)&&plan.cards.length>0&&plan.cards.length<=5&&plan.cards.every(c=>Number.isSafeInteger(c.ovr)&&Number.isSafeInteger(c.price)&&c.price>0)&&plan.cards.reduce((sum,c)=>sum+c.price,0)===plan.cost;
const validRankPlan=plan=>plan?.official&&plan.gauge===100&&Number.isSafeInteger(plan.cost)&&plan.cost>0;
function openMaterialPlan(plan){
 if(!validOfficialPlan(plan))return;
 const dialog=$('materialDialog'),body=$('materialDialogBody'),groups=new Map();
 for(const c of plan.cards){const key=[c.spid||0,c.grade||0,c.ovr,c.price].join(':'),old=groups.get(key);if(old)old.count++;else groups.set(key,{...c,count:1})}
 const at=plan.checkedAt?new Date(plan.checkedAt*1000).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'방금 전';
 body.innerHTML='<dl class="material-summary"><div><dt>총 재료비</dt><dd>'+korBP(plan.cost)+' BP</dd></div><div><dt>부스트 게이지</dt><dd>'+plan.gauge.toFixed(2)+'%</dd></div><div><dt>시세 기준 시간</dt><dd>'+H(at)+'</dd></div></dl><div class="material-cards">'+[...groups.values()].map(c=>'<button type="button" class="material-card"'+(c.spid?' data-material-spid="'+c.spid+'" data-material-card-grade="'+c.grade+'"':'')+'><span><b>'+(c.name?H(c.name):'OVR '+c.ovr)+'</b><small>'+(c.season?H(c.season)+' · ':'')+(c.grade?c.grade+'강 · ':'')+'OVR '+c.ovr+' · '+c.count+'장</small></span><em>'+korBP(c.price)+' BP'+(c.count>1?' × '+c.count:'')+'</em></button>').join('')+'</div><p class="sim-note">실제 매물 가격은 다를 수 있어요.</p>';
 if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
}
async function openMaterialFor(targetOvr,g,id){
 const key=planKey(targetOvr,g),cached=officialPlans.get(key);if(validOfficialPlan(cached)){openMaterialPlan(cached);return}
 const plan=await loadOfficial(g,id,targetOvr-(GRADE_BONUS[g]||0));if(validOfficialPlan(plan))openMaterialPlan(plan);
}
$('materialDialogBody').addEventListener('click',e=>{const b=e.target.closest('[data-material-spid]');if(!b)return;$('materialDialog').close?.();window.FGOpenCard?.(+b.dataset.materialSpid,+b.dataset.materialCardGrade)});
let cachedPlansP=null,cachedPlansAt=0;
function loadCachedPlans(force=false){
 if(force){cachedPlansP=null;cachedPlansAt=0}
 if(Date.now()-cachedPlansAt>120000)cachedPlansP=null;
 if(!cachedPlansP){cachedPlansAt=Date.now();cachedPlansP=(async()=>{try{
  const r=await fetch("/api/boost?cached=1&summary=1&v=5&policy=3",{signal:typeof AbortSignal.timeout==="function"?AbortSignal.timeout(5000):undefined});if(!r.ok){cachedPlansP=null;return;}
  const d=await r.json();for(const item of d.unavailable||[]){if(Number.isSafeInteger(item.targetOvr)&&Number.isInteger(item.grade)&&effMissingQuote(item.reason)){const k=planKey(item.targetOvr,item.grade);officialUnavailable.set(k,(item.generated+3600)*1000);rankPlans.delete(k);effPlanRevision++}}for(const item of d.items||[]){if(Number.isSafeInteger(item.targetOvr)&&Number.isInteger(item.grade)&&item.grade>=1&&item.grade<MAX&&validRankPlan(item.plan)){const k=planKey(item.targetOvr,item.grade);officialUnavailable.delete(k);rankPlans.set(k,{...item.plan,checkedAt:item.generated||null});effPlanRevision++}}
  if(effCtx&&effActive(effCtx))effPaint(effCtx);
 }catch{cachedPlansP=null}})();}return cachedPlansP;
}
let preparing=false;
const selectedPlan=g=>{if(!SEL)return null;const official=officialPlans.get(planKey(currentOvr(baseOvr(),g),g));return official&&(!official.checkedAt||official.checkedAt+86400>Date.now()/1000)?official:null};
async function loadOfficial(g,id=SEL?.c.id,base=SEL?.c.id===id?baseOvr():0){
 const targetOvr=currentOvr(base,g);if(!id||g<1||g>=MAX||!Number.isInteger(targetOvr)||targetOvr<1)return null;
 if(SEL?.c.id===id){const cached=selectedPlan(g);if(cached)return cached}
 const key=planKey(targetOvr,g);
 if(officialPlans.has(key)){const p=officialPlans.get(key);if(!p.checkedAt||p.checkedAt+86400>Date.now()/1000)return p;officialPlans.delete(key);effPlanRevision++}
 if(officialPending.has(key))return officialPending.get(key);
 officialErrors.delete(key);
 const task=(async()=>{try{
   const q=encodeURIComponent(id)+'&grade='+g+'&ovr='+targetOvr+'&v=5&policy=3';
   let r=await timedFetch('/api/boost?cacheOnly=1&spid='+q,5000,{credentials:'same-origin'});
   // Simulator only: a condition the background warmer has not reached yet is
   // computed once on demand (the server rate-limits and stores it for others).
   if(r.status===404&&r.body?.code==='cache_miss'){
    officialLive.add(key);if(SEL?.c.id===id&&cur===g)matShow();
    r=await timedFetch('/api/boost?spid='+q,25000,{credentials:'same-origin'});
    const wait=Number(r.body?.retryAfter)||0;
    if(r.status===429&&wait>0&&wait<=20){await new Promise(res=>setTimeout(res,wait*1000));r=await timedFetch('/api/boost?spid='+q,25000,{credentials:'same-origin'})}
   }
   const d=r.body;
   if(!r.ok||!d){const e=Error(d?.message||"저장된 재료비 조회 오류 ("+r.status+")");e.code=d?.code||"http_"+r.status;throw e}
   const plan=d.plan?{...d.plan,checkedAt:d.generated||null}:null;
   if(!plan&&effMissingQuote(d.reason)){officialUnavailable.set(key,Date.now()+30*60*1000);const e=Error(d.reason==="no_quotes"?"최근 거래 조건을 충족하는 재료 시세가 없습니다.":"거래 조건을 충족하는 100% 재료 조합이 없습니다.");e.code=d.reason;throw e}
   if(d.grade!==g||d.targetOvr!==targetOvr||!validOfficialPlan(plan)){const e=Error("현재 OVR과 공식 재료비 응답이 일치하지 않습니다.");e.code="invalid_plan";throw e}
   officialPlans.set(key,plan);rankPlans.set(key,plan);effPlanRevision++;return plan;
 }catch(e){officialErrors.set(key,e.name==='AbortError'?'저장된 재료비 조회 시간 초과 · 다시 확인해 주세요.':e.message||'저장된 재료비 조회 실패');return null}finally{
   officialPending.delete(key);officialLive.delete(key);
   if(SEL?.c.id===id&&cur===g){matShow();drawEv();$('smEP').textContent=autoMat()&&!selectedPlan(cur)?"미확인":(pOf(cur)*100).toFixed(pOf(cur)<.1?1:0)+"%"}
 }})();
 officialPending.set(key,task);
 if(SEL?.c.id===id&&cur===g)matShow();
 return task;
}
function ensureCurrent(){if(SEL&&autoMat()&&cur<MAX&&!officialErrors.has(planKey(currentOvr(baseOvr(),cur),cur)))void loadOfficial(cur)}
function lockEnh(on){preparing=on;for(const id of ["smEOne","smEAuto","smEMany","smEReset","smEFrom","smETo","smEFail","smEMatAuto","smEQ","smECardSearch"])$(id).disabled=on;$('smEMat').disabled=on||autoMat();$('smEGaugeBox').querySelectorAll('[data-k]').forEach(b=>b.disabled=on)}
async function prepareStages(from,to,down){
 if(!autoMat())return true;if(!SEL)return false;
 const id=SEL.c.id;
 for(let g=down?Math.min(from,4):from;g<to;g++){
   if(SEL?.c.id!==id||!autoMat())return false;
   if(!selectedPlan(g)){$('smEMsg').textContent=g+"→"+(g+1)+"강 저장 재료비 확인 중…";if(!await loadOfficial(g,id,baseOvr()))return false}
 }
 return true;
}
const attemptCost=g=>autoMat()?selectedPlan(g)?.cost??null:matPer()>0?matPer()*KAN:null;
function matShow(){
 const v=matPer(),plan=autoMat()?selectedPlan(cur):null,key=SEL?planKey(currentOvr(baseOvr(),cur),cur):"";
 $('smEMat').disabled=autoMat()||preparing;
 $('smEMatV').textContent=autoMat()?'OVR별 정상 최저 시세':v?korBP(v)+' BP / 장':'재료비 입력 필요';
 $('smEMatCombo').innerHTML=!autoMat()?"수동 재료비 사용 중":plan?'<button type="button" class="material-combo-button" data-material-current><b>'+korBP(plan.cost)+' BP · '+plan.cards.length+'장 · 100%</b><span>최저가 재료 조합 보기</span></button>':cur>=MAX?"최대 강화":!SEL?"선수를 선택하세요":officialPending.has(key)?(officialLive.has(key)?fgLoading("공식 도우미로 재료비 계산 중","처음 보는 조건이라 최대 20초 정도 걸려요"):fgLoading("저장 재료비 확인 중","D1 캐시 조회")):officialErrors.has(key)?'<span>'+H(officialErrors.get(key))+'</span><button type="button" id="smEBoostRetry" style="font-size:12px;padding:5px 10px;border-radius:8px;cursor:pointer" title="'+H(officialErrors.get(key))+'">다시 확인</button>':"재료 시세 준비 중";
 if($('smEBoostRetry'))$('smEBoostRetry').onclick=()=>{void loadOfficial(cur)};
 $('smEGaugeV').textContent=autoMat()?(plan?"풀게이지 · 100%":"게이지 미확인"):`${KAN}칸 · ${KAN*20}%`;
 $('smEGaugeBox').querySelectorAll('[data-k]').forEach(x=>x.classList.toggle('on',autoMat()?!!plan:+x.dataset.k<=KAN));
}
const priceAt=g=>SEL&&SEL.l&&SEL.l.price?(SEL.l.price[g-1]||0):0;

$('smEGaugeBox').addEventListener('click',e=>{const b=e.target.closest('[data-k]');if(!b||autoMat())return;KAN=+b.dataset.k;$('smEGaugeBox').querySelectorAll('[data-k]').forEach(x=>x.classList.toggle('on',+x.dataset.k<=KAN));$('smEGaugeV').textContent=`${KAN}칸 · ${KAN*20}%`;draw()});
$('smEMat').addEventListener('input',()=>{const d=$('smEMat').value.replace(/[^\d]/g,'');if(d!==$('smEMat').value)$('smEMat').value=d;matShow();drawEv()});
$('smEMatCombo').addEventListener('click',e=>{if(e.target.closest('[data-material-current]'))openMaterialPlan(selectedPlan(cur))});
$('smEMatAuto').addEventListener('change',reset);
$('smELocalGauge')?.addEventListener('change',matShow);
queueMicrotask(()=>{matShow();drawEv()});
onFee.push(()=>{matShow();drawEv()});

/* 선수 검색 */
function updateEnhPlayerSuggestions(){
  const q=$('smEQ').value.trim().toLowerCase().split(/\s+/).filter(Boolean).map(norm);const box=$('smESug');
  if(!q.length||typeof CARDS==='undefined'||!CARDS.length){box.hidden=true;return}
  const hit=[];for(const c of CARDS){const sn=norm(sname(c.sid));if(q.every(w=>c.key.includes(w)||sn.includes(w))){hit.push(c);if(hit.length>400)break}}
  hit.sort((a,b)=>((ix(b.id)||[])[0]||0)-((ix(a.id)||[])[0]||0));
  box.innerHTML=hit.slice(0,8).map(c=>{const x=ix(c.id);return `<button type="button" data-pick="${c.id}">${bigBadge(c.sid)}<b>${H(c.name)}</b><small>${H(sname(c.sid))}</small>${x&&x[0]?`<em class="${fcCls(x[0])}">${x[1]||''} ${x[0]}</em>`:''}</button>`}).join('')||'<p class="sim-note">검색 결과가 없어요.</p>';
  box.hidden=false;
}
$('smEQ').addEventListener('input',updateEnhPlayerSuggestions);
$('smESug').addEventListener('click',e=>{const b=e.target.closest('[data-pick]');if(!b||preparing)return;$('smESug').hidden=true;pickPlayer(+b.dataset.pick)});
document.addEventListener('click',e=>{if(!e.target.closest('#simEnh .sim-pick, #smECardSearch'))$('smESug').hidden=true});
async function pickPlayer(id,g){
  if(preparing)return;
  const c=(typeof CARDS!=='undefined'&&CARDS.find(x=>x.id===id))||{id,sid:Math.floor(id/1e6),name:((POOL||[]).find(x=>x[0]===id)||[])[1]||''};
  $('smEQ').value=c.name||'';SEL={c,l:null,d:null};
  if(g){$('smEFrom').value=String(g);if(+$('smETo').value<=g)$('smETo').value=String(Math.min(13,g+1))}
  reset();
  const selection=SEL;playerLoading=selection;try{const d=await cardData(id);if(SEL===selection){SEL.l=d.l;SEL.d=d.d;if(!SEL.c.name&&d.l)SEL.c.name=d.l.name;reset()}}finally{if(playerLoading===selection)playerLoading=null}
  $('simEnh').scrollIntoView({behavior:'smooth',block:'start'});
}

function drawPlayer(kind){
  const P=$('smEPlayer');if(!SEL){return}
  const {c,l,d}=SEL,b=GRADE_BONUS[cur]||0,pos=(d&&d.pos&&d.pos.length?d.pos:l&&l.pos)||[],main=pos[0];
  const price=priceAt(cur);
  P.style.display='none';
  const S=$('smEStatsBox');
  if(!d||!d.stats){S.innerHTML=`<p class="sim-note">${SEL.d===null&&!SEL.l?'능력치를 불러오는 중이에요…':'이 카드는 아직 세부 능력치를 수집하지 않았어요. 매일 채우는 중이에요.'}</p>`;return}
  const sum=(d.summary||[]).map(([k,v])=>`<div><small>${H(k)}</small><b class="${fcCls(v+b+ADAPT)}">${v+b+ADAPT}</b></div>`).join('');
  const rows=STAT_LABELS.filter(([k])=>d.stats[k]!=null).map(([k,lb])=>{const v=d.stats[k]+b+ADAPT;return `<div class="ss"><span>${lb}</span><b class="${fcCls(v)}">${v}</b>${b?`<em>+${b}</em>`:''}</div>`}).join('');
  S.innerHTML=`<div class="pm2-sum">${sum}</div><div class="sim-statgrid${kind?' fx-'+kind:''}">${rows}</div>`;
}
/* 이번 강화 손익(누적): 시작 단계 카드를 산 값 + 지금까지 쓴 재료비를 모두 더해서,
   이번 시도가 성공/실패했을 때 바로 판다면 전체로 얼마가 남는지 보여줘요. 강화할 때마다 바뀌어요. */
let START=0;
function drawEv(){
  const E=$('smEEv');
  if(!SEL||!SEL.l||!SEL.l.price){E.innerHTML=`<p class="sim-note">${SEL?'시세를 불러오는 중이에요…':'선수를 고르면 성공·실패 시 시세와 누적 손익을 계산해 드려요.'}</p>`;return}
  const fee=feeRate(),from=+$('smEFrom').value,start=START||priceAt(from),unit=matPer(),mat=attemptCost(cur),paid=start+spent;
  const nowSell=priceAt(cur)*(1-fee);
  const head=`<dl class="ev-dl ev-sum">
      <div><dt>지금까지 쓴 돈</dt><dd>${won(paid)}</dd><small>시작 ${from}강 카드 ${won(start)}${spent?` + 재료비 ${won(spent)} (${tries}회)`:''}</small></div>
      <div><dt>지금 팔면</dt><dd class="${nowSell-paid>=0?'up':'dn'}">${sgn(nowSell-paid)}</dd><small>${cur}강 ${won(priceAt(cur))} · 수수료 뒤 ${won(nowSell)}</small></div>
    </dl>`;
  if(cur>=MAX){E.innerHTML='<p class="sim-note">13강은 마지막 단계예요.</p>'+head;return}
  if(mat===null){E.innerHTML='<p class="sim-note">사전 계산된 재료 시세가 준비되지 않아 손익을 계산할 수 없습니다. 잠시 후 다시 확인하거나 수동 재료비를 입력하세요.</p>'+head;return}
  const p=pOf(cur),up=priceAt(cur+1),fg=$('smEFail').value==='down'&&cur>=5?cur-1:cur,fv=priceAt(fg);
  if(!start||!up){E.innerHTML='<p class="sim-note">이 단계 시세가 없어 계산할 수 없어요.</p>';return}
  const cost=paid+mat,sUp=up*(1-fee),sFail=fv*(1-fee),winT=sUp-cost,loseT=sFail-cost,evT=p*winT+(1-p)*loseT;
  const firstCost=attemptCost(from),once=firstCost===null?null:priceAt(from+1)*(1-fee)-start-firstCost;
  E.innerHTML=`<div class="ev-top"><div class="ev-step">${gchip(cur)}<i>→</i>${gchip(cur+1)}</div><div class="ev-p"><small>성공 확률</small><b>${(p*100).toFixed(p<.1?1:0)}%</b></div></div>
    <div class="ev-big ${winT>=0?'up':'dn'}"><small>이번에 성공하면 (누적)</small><b>${sgn(winT)}</b><span>${tries&&cur===from&&once!==null?`처음 1번에 성공했다면 ${sgn(once)}였어요`:`${won(cost)} 들여서 ${cur+1}강 ${won(up)} · 수수료 뒤 ${won(sUp)}`}</span></div>
    <dl class="ev-dl">
      <div><dt>이번에 실패하면 (누적)</dt><dd class="${loseT>=0?'up':'dn'}">${sgn(loseT)}</dd><small>${fg<cur?`${fg}강으로 하락 · `:''}${fg}강 ${won(fv)} · 수수료 뒤 ${won(sFail)}</small></div>
      <div><dt>이번 시도 기댓값 (누적)</dt><dd class="${evT>=0?'up':'dn'}">${sgn(evT)}</dd><small>재료비 ${won(mat)}${autoMat()?` (공식 조합 ${selectedPlan(cur).cards.length}장)` :unit?` (${won(unit)} × ${KAN}칸)`:' · 재료비 제외'}</small></div>
    </dl>${head}`;
}
function draw(msg,kind){
  const card=$('smECard');
  card.className='sim-card g-'+gcls(cur)+(SEL?' fg-game-card':'')+(kind?' fx-'+kind:'');
  card.style.cssText='position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px';
  if(SEL){
    const {c,l,d}=SEL, main=((d&&d.pos&&d.pos.length?d.pos:l&&l.pos)||[])[0];
    const ovr=main?(main[1]||0)+(GRADE_BONUS[cur]||0)+ADAPT:(baseOvr()?currentOvr(baseOvr(),cur)+ADAPT:null);
    card.dataset.family=(typeof SEASONS!=='undefined'&&SEASONS[c.sid]?.[1])||'special';
    const pay=d?.pay??l?.pay;
    card.innerHTML='<div class="fg-card-inner"><div class="fg-card-portrait">'+bigImg(c.id)+'</div><div class="fg-card-rating">'+(ovr!==null?'<b>'+ovr+'</b>':'')+'<span>'+H(main?.[0]||'')+'</span>'+(Number.isFinite(+pay)&&+pay>0?'<small>'+(+pay)+'</small>':'')+'</div><div class="fg-card-grade g-'+gcls(cur)+'" id="smEGrade">'+cur+'</div><div class="fg-card-bottom">'+bigBadge(c.sid)+'<span class="fg-card-name">'+H(c.name||(d&&d.name)||'')+'</span><span id="smETier" hidden>'+cur+'강</span></div></div>';
  }else{
    card.style.background='transparent';card.style.color='inherit';card.style.border='1px dashed currentColor';card.style.boxShadow='none';
    card.innerHTML='<span style="font-size:30px;opacity:.55">＋</span><b style="font-size:14px">선수를 선택하세요</b><span id="smEGrade" hidden></span><small id="smETier" hidden></small>';
  }
  $('smETry').textContent=tries;$('smEOk').textContent=ok;$('smENg').textContent=ng;
  $('smEP').textContent=cur>=MAX?'최대':autoMat()&&!selectedPlan(cur)?'미확인':(pOf(cur)*100).toFixed(pOf(cur)<.1?1:0)+'%';
  if(msg){$('smEMsg').textContent=msg;}
  if(SEL){drawPlayer(kind);let priceLabel=$('smECardPrice');if(!priceLabel){priceLabel=document.createElement('div');priceLabel.id='smECardPrice';priceLabel.style.cssText='text-align:center;font-size:13px;margin:8px 0;color:inherit';($('fgEnhStage')||card).after(priceLabel)}priceLabel.textContent=cur+'강 시세 '+(priceAt(cur)>0?fmtBP(priceAt(cur)):'-');}
  matShow();drawEv();ensureCurrent();
}
function reset(){enhResetStage();clearInterval(timer);timer=null;$('smEAuto').textContent='목표까지 자동';cur=+$('smEFrom').value;tries=ok=ng=spent=0;START=priceAt(cur);matShow();$('smELog').innerHTML='';draw(SEL?'강화 버튼을 눌러 보세요.':'먼저 선수를 고르면 능력치까지 함께 바뀌어요.')}
function log(t,k,p){const li=document.createElement('li');li.className=k;const net=SEL&&START?priceAt(cur)*(1-feeRate())-(START+spent):null;li.innerHTML=`<b>#${tries}</b> ${t}${net!=null?` <em class="${net>=0?'up':'dn'}">누적 ${sgn(net)}</em>`:''} <small>${(p*100).toFixed(p<.1?1:0)}%</small>`;$('smELog').prepend(li);while($('smELog').children.length>60)$('smELog').lastChild.remove()}
function step(){
  const to=+$('smETo').value;if(cur>=MAX||cur>=to){draw(`목표 ${to}강 달성! 총 ${tries}회 시도했어요.`,'win');return false}
  const cost=attemptCost(cur);if(cost===null){draw('재료비를 확인할 수 없어 강화를 진행할 수 없습니다.');return false}
  const p=pOf(cur),from=cur;tries++;spent+=cost;
  if(Math.random()<p){cur++;ok++;log(`${from}강 → ${cur}강 성공`,'ok',p);draw(`성공! ${cur}강 ${tier(cur)}가 됐어요.`,'ok')}
  else{ng++;if($('smEFail').value==='down'&&cur>=5)cur--;log(`${from}강 → ${from+1}강 실패${cur<from?' (하락 '+cur+'강)':''}`,'ng',p);draw(cur<from?`실패… ${cur}강으로 내려갔어요.`:'실패… 단계는 그대로예요.','ng')}
  if(cur>=to){draw(`목표 ${to}강 달성! 총 ${tries}회 시도했어요.${spent?' 재료비 약 '+won(spent)+' BP':''}`,'win');return false}
  return true;
}

/* Single-attempt cinematic. The existing step() remains the only RNG/accounting path. */
let enhAudio=null,enhSound=false,enhSkipActive=null;
try{enhSound=localStorage.getItem('fg-enh-sound')==='1'}catch{}
function enhAudioReady(){
 if(!enhSound)return;
 try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;enhAudio??=new Audio();void enhAudio.resume().catch(()=>{})}catch{}
}
function enhTone(kind){
 if(!enhSound||!enhAudio||enhAudio.state!=='running')return;
 try{
  const ctx=enhAudio,now=ctx.currentTime;
  const notes=kind==='charge'?[110,165,220]:kind==='ok'?[392,523,659,784]:[180,125,75];
  notes.forEach((hz,i)=>{const o=ctx.createOscillator(),g=ctx.createGain(),t=now+i*(kind==='charge'?.18:.10);
   o.type=kind==='ng'?'triangle':'sine';o.frequency.setValueAtTime(hz,t);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.065,t+.035);g.gain.exponentialRampToValueAtTime(.0001,t+.28);o.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+.3)});
 }catch{}
}

function initEnhCinema(){
 const card=$('smECard'),stage=document.createElement('div');
 stage.id='fgEnhStage';stage.className='fg-enh-inline';stage.dataset.phase='idle';
 stage.innerHTML='<div class="fg-enh-lights"></div><div class="fg-enh-wall left"></div><div class="fg-enh-wall right"></div><div class="fg-enh-platform"></div><div class="fg-enh-beam"></div><div class="fg-enh-effects" aria-hidden="true"></div><div class="fg-enh-holder"></div><div class="fg-enh-verdict" role="status" aria-live="polite"></div><button type="button" class="fg-enh-skip" hidden>건너뛰기</button>';
 const search=document.createElement('button');
 search.type='button';search.id='smECardSearch';search.setAttribute('aria-label','선수 검색');
 search.addEventListener('click',()=>{
  const input=$('smEQ');
  if(input.disabled)return;
  input.focus();
  input.select();
  updateEnhPlayerSuggestions();
 });
 card.before(stage);stage.querySelector('.fg-enh-holder').append(card,search);
 const toggle=document.createElement('label');toggle.style.cssText='display:inline-flex;align-items:center;gap:6px;font-size:12px;margin:8px 0';
 const check=document.createElement('input');check.type='checkbox';check.checked=enhSound;check.style.cssText='width:auto;margin:0;accent-color:#00bf70';
 toggle.append(check,'강화 효과음');$('smEOne').parentElement.after(toggle);
 check.addEventListener('change',()=>{enhSound=check.checked;try{localStorage.setItem('fg-enh-sound',enhSound?'1':'0')}catch{}enhAudioReady()});
 const style=document.createElement('style');style.textContent=`
.fg-enh-inline{--light:#c4edff;position:relative;isolation:isolate;display:grid;place-items:center;width:100%;height:308px;min-width:0;overflow:hidden;border-radius:9px;background:radial-gradient(ellipse at 50% 72%,#334b58,#152532 39%,#0b111b 72%);color:white;box-shadow:inset 0 0 30px #0007}
.fg-enh-inline *{box-sizing:border-box}
.fg-enh-lights{position:absolute;top:8%;left:0;right:0;height:18px;background:repeating-linear-gradient(90deg,transparent 0 6%,#d9faff 7%,#fff 7.5%,transparent 9% 12%);filter:drop-shadow(0 0 8px #bdeaff);opacity:.8;z-index:1}
.fg-enh-wall{position:absolute;top:24%;bottom:18%;width:36%;background:repeating-linear-gradient(130deg,#798a9d33 0 2px,transparent 2px 29px),linear-gradient(135deg,#95a9bf80,#26323d 60%,#14212c);border-top:5px solid #b7cbdc}
.fg-enh-wall.left{left:0;clip-path:polygon(0 0,100% 30%,73% 62%,100% 100%,0 89%)}.fg-enh-wall.right{right:0;transform:scaleX(-1);clip-path:polygon(0 0,100% 30%,73% 62%,100% 100%,0 89%)}
.fg-enh-platform{position:absolute;bottom:11%;width:60%;height:20%;background:linear-gradient(180deg,#bddefc88 0 5%,#263d4b 6% 20%,#121b26 21% 46%,#d3ebff90 47% 51%,#172631 52%);clip-path:polygon(17% 0,83% 0,100% 50%,50% 100%,0 50%);z-index:1}
.fg-enh-holder{width:158px;height:218px;position:relative;display:grid;place-items:center;z-index:3;margin-top:-20px;filter:drop-shadow(0 5px 7px #000b)}
#smECardSearch{position:absolute;inset:0;z-index:1;margin:0;padding:0;border:0;border-radius:14px;background:transparent;box-shadow:none;cursor:pointer}
#smECardSearch:focus-visible{outline:2px solid #c4edff;outline-offset:2px}
#smECardSearch:disabled{pointer-events:none}
#smECard.fg-game-card,.fg-game-card.fg-enh-fragment{--frame:#c4ab72;--card-dark:#18364d;--card-light:#496b89;position:relative!important;display:block!important;flex:none;width:158px!important;height:218px!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;background:linear-gradient(145deg,#fff,var(--frame) 18%,#293948 42%,var(--frame) 65%,#fff 83%,var(--frame))!important;clip-path:polygon(50% 0,94% 8%,98% 11%,98% 85%,94% 90%,50% 100%,6% 90%,2% 85%,2% 11%,6% 8%);color:white!important;box-shadow:none!important;overflow:hidden!important;text-align:left;animation:none!important;transition:none!important}
.fg-game-card .fg-card-inner{position:absolute;inset:3px;clip-path:polygon(50% 0,94% 8%,98% 11%,98% 85%,94% 90%,50% 100%,6% 90%,2% 85%,2% 11%,6% 8%);background:linear-gradient(130deg,transparent 30%,#ffffff30 31%,transparent 45%),repeating-linear-gradient(150deg,transparent 0 26px,#ffffff0d 27px 29px),linear-gradient(145deg,var(--card-light),var(--card-dark) 60%,#101927)}
.fg-game-card[data-family="icon"]{--frame:#b29a5f!important;--card-dark:#c7b58b!important;--card-light:#f7f2df!important}
.fg-game-card[data-family="icon"] .fg-card-rating{color:#2e2416;text-shadow:0 1px #fff9}
.fg-game-card[data-family="toty"]{--frame:#f7d889!important;--card-dark:#061b52!important;--card-light:#1e55aa!important}
.fg-game-card[data-family="tots"]{--frame:#e9c666!important;--card-dark:#092653!important;--card-light:#15b9db!important}
.fg-game-card[data-family="ucl"]{--frame:#93b6ed!important;--card-dark:#101539!important;--card-light:#3849b0!important}
.fg-game-card[data-family="live"],.fg-game-card[data-family="pl"]{--frame:#cbd5dd!important;--card-dark:#1e2837!important;--card-light:#536b78!important}
.fg-card-rating{position:absolute;left:9%;top:12%;z-index:2;display:flex;flex-direction:column;align-items:flex-start;gap:3px;line-height:1;text-shadow:0 1px 3px #0008}
.fg-card-rating b{font-size:27px;font-weight:900;letter-spacing:-.055em;font-variant-numeric:tabular-nums}.fg-card-rating span{font-size:11px;font-weight:800;letter-spacing:.035em;line-height:1.15;margin:0;padding:2px 0 3px;border-bottom:1px solid currentColor}
.fg-card-rating small{margin-top:2px;font-size:11px;text-align:center;width:24px;padding:4px 0;background:#07142299;color:white;clip-path:polygon(50% 0,100% 24%,100% 74%,50% 100%,0 74%,0 24%)}
.fg-card-portrait{position:absolute;inset:18% -2% 18% 16%;display:flex;align-items:flex-end;justify-content:center;overflow:hidden}
.fg-card-portrait img{display:block;width:100%;height:100%;object-fit:contain;object-position:center bottom}
.fg-card-bottom{position:absolute;bottom:0;left:0;right:0;height:23%;display:flex;align-items:flex-start;justify-content:center;padding:10px 7px 0;background:linear-gradient(180deg,#fff,#dfe5ec 82%,#acb7c2);color:#17202a;font-size:12px;font-weight:900;gap:3px;white-space:nowrap}
.fg-card-bottom .sbig,.fg-card-bottom .ssnimg{height:14px;width:auto;object-fit:contain;max-width:35px}.fg-card-bottom .fg-card-name{overflow:hidden;text-overflow:ellipsis}
.fg-card-grade{position:absolute;z-index:3;bottom:22%;left:5%;min-width:36px;height:23px;text-align:center;display:grid;place-items:center;background:#bd8962;color:#1d1b18;font-size:17px;font-weight:900;box-shadow:0 2px 3px #0008;transform:skewX(-4deg)}
.fg-card-grade.g-black{background:#68727e;color:white}.fg-card-grade.g-silver{background:linear-gradient(#f9fcff,#a6b3c0)}.fg-card-grade.g-gold{background:linear-gradient(#ffe77a,#d5a319)}.fg-card-grade.g-plat{background:linear-gradient(120deg,#aeefff,#fff,#dca9f9);color:#223248}
.fg-enh-inline[data-phase="idle"] #smECard:not(.fg-game-card){background:#162532!important;color:#c1d6e2!important;border:1px dashed #6e8598!important;box-shadow:none!important}
.fg-enh-beam{position:absolute;inset:0;background:radial-gradient(ellipse at center,#fff 0,#d5f6ffb0 19%,#6ebfff44 38%,transparent 70%);opacity:0;pointer-events:none;z-index:5}
.fg-enh-effects{position:absolute;inset:0;pointer-events:none;z-index:4}
.fg-enh-verdict{position:absolute;bottom:4%;left:0;right:0;text-align:center;color:white;font-weight:800;font-size:15px;z-index:6;text-shadow:0 1px 4px #000}
.fg-enh-skip{position:absolute;z-index:7;right:8px;top:8px;border:1px solid #7b93a6;background:#0b1526cc;color:white;border-radius:5px;padding:5px 8px;font-size:11px;cursor:pointer}.fg-enh-skip[hidden]{display:none!important}
.fg-enh-inline[data-phase="charge"] .fg-enh-holder{animation:fgInlineCharge 2.6s ease-in-out both}.fg-enh-inline[data-phase="charge"] .fg-enh-beam{animation:fgInlineGlow 2.6s ease-in both}
.fg-enh-inline[data-phase="ok"].gold{--light:#ffe08a;background:radial-gradient(ellipse at 50% 72%,#716039,#3d3622 40%,#151819 76%)}
.fg-enh-inline[data-phase="ok"].plat{--light:#d7baff;background:radial-gradient(ellipse at 50% 72%,#5b4680,#2a294e 40%,#151625 76%)}
.fg-enh-inline[data-phase="ok"] .fg-enh-wall{border-color:var(--light);background:linear-gradient(135deg,var(--light),#40515a 70%)}
.fg-enh-inline[data-phase="ok"] .fg-enh-holder{animation:fgInlineReveal .65s ease-out both;filter:drop-shadow(0 0 8px var(--light))}

.fg-enh-inline[data-phase="ng"] .fg-enh-holder{animation:fgInlineRestore 1s ease-out both;filter:grayscale(.35) drop-shadow(0 4px 6px #000)}
.fg-enh-inline[data-phase="ng"] .fg-enh-wall,.fg-enh-inline[data-phase="ng"] .fg-enh-lights{opacity:.4}
.fg-enh-pyro{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block}
.fg-enh-inline[data-phase="charge"]{cursor:pointer}
.fg-enh-inline[data-phase="charge"] .fg-enh-skip{font-size:10px}
.fg-enh-fragment-wrap{position:absolute;left:50%;top:50%;width:158px;height:218px;margin:-119px 0 0 -79px;clip-path:var(--piece);animation:fgInlineShatter .7s ease-in both}
@keyframes fgInlineCharge{0%{transform:scale(1)}35%{transform:scale(1.02)}60%{filter:brightness(1.35) drop-shadow(0 0 10px #fff)}86%{transform:translateX(-2px) scale(1.05);filter:brightness(1.8)}91%{transform:translateX(2px) scale(1.05)}100%{transform:scale(1.06);filter:brightness(2.3)}}
@keyframes fgInlineGlow{0%,35%{opacity:0}65%{opacity:.14}85%{opacity:.36}100%{opacity:.88}}
@keyframes fgInlineReveal{0%{transform:scale(.97)}45%{transform:scale(1.035)}100%{transform:scale(1)}}
@keyframes fgInlineRestore{0%,52%{opacity:0;transform:scale(.96)}100%{opacity:1;transform:scale(1)}}
@keyframes fgInlineShatter{0%{opacity:1;transform:none}100%{opacity:0;transform:translate(var(--dx),var(--dy)) rotate(var(--rot)) scale(.8)}}
.fg-enh-inline.no-motion *{animation:none!important}
@media(max-width:480px){.fg-enh-inline{height:285px}.fg-enh-wall{width:30%}}
@media(prefers-reduced-motion:reduce){.fg-enh-inline *{animation:none!important;transition:none!important}.fg-enh-effects,.fg-enh-beam{display:none}}
`;
 document.head.append(style);
}
function enhCardCopy(){
 const copy=$('smECard').cloneNode(true);copy.removeAttribute('id');copy.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));return copy;
}
function enhWait(stage,ms){
 return new Promise(resolve=>{let timeout;const done=()=>{clearTimeout(timeout);stage.removeEventListener('fg-enh-skip',done);resolve()};stage.addEventListener('fg-enh-skip',done,{once:true});timeout=setTimeout(done,ms)});
}
/* Continuous stadium floor fountains, with independently seeded visual particles. */
function enhFireworks(effects,width,grade){
 const canvas=document.createElement('canvas');canvas.className='fg-enh-pyro';canvas.setAttribute('aria-hidden','true');
 const w=Math.max(1,effects.clientWidth||width),h=Math.max(1,effects.clientHeight||308);
 const dpr=Math.min(2,window.devicePixelRatio||1);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
 const ctx=canvas.getContext('2d');if(!ctx)return ()=>{};
 effects.append(canvas);ctx.setTransform(dpr,0,0,dpr,0,0);
 let seed=0x6f9b4321+grade;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const sprite=(stops)=>{
  const c=document.createElement('canvas');c.width=c.height=96;const g=c.getContext('2d');
  const fade=g.createRadialGradient(48,48,0,48,48,48);stops.forEach(([at,color])=>fade.addColorStop(at,color));
  g.fillStyle=fade;g.fillRect(0,0,96,96);return c;
 };
 const fire=sprite([[0,'rgba(255,255,255,.95)'],[.18,'rgba(215,250,255,.92)'],[.4,'rgba(70,203,255,.7)'],[.67,'rgba(0,115,255,.3)'],[1,'rgba(0,80,255,0)']]);
 const smoke=sprite([[0,'rgba(110,196,245,.25)'],[.4,'rgba(66,151,219,.2)'],[1,'rgba(40,115,170,0)']]);
 const scale=h/308,base=h*.86,outer=Math.max(12,w*.105),inner=Math.min(w*.24,Math.max(outer+13,w/2-94));
 const jets=[{x:outer,kind:'flame'},{x:w-outer,kind:'flame'},{x:inner,kind:'spark'},{x:w-inner,kind:'spark'}];
 const particles=[];let raf=0,stopped=false,start=null,last=null,carry=0;
 const emit=(jet)=>{
  const flame=jet.kind==='flame',life=flame?.40+rand()*.40:.48+rand()*.47;
  particles.push({kind:jet.kind,x:jet.x+(rand()-.5)*5*scale,y:base,
   vx:(rand()-.5)*(flame?24:40)*scale,vy:-(flame?300+rand()*150:385+rand()*155)*scale,
   life,age:0,size:(flame?10+rand()*14:.6+rand()*1.15)*scale,phase:rand()*6.28,white:rand()>.18});
 };
 function frame(now){
  if(stopped)return;if(start===null){start=last=now}
  const elapsed=(now-start)/1000,dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;
  ctx.clearRect(0,0,w,h);
  // The floor jets run continuously throughout the success animation.
  carry+=dt*60;const ticks=Math.floor(carry);carry-=ticks;
  for(let t=0;t<ticks;t++)for(const jet of jets){
   const count=jet.kind==='spark'?10:4;
   for(let i=0;i<count;i++)emit(jet);
  }
  ctx.globalCompositeOperation='lighter';
  for(const jet of jets){
   const glow=jet.kind==='flame'?14:8;
   ctx.globalAlpha=.65*(.85+.15*Math.sin(elapsed*31));
   ctx.drawImage(fire,jet.x-glow*scale,base-glow*scale,glow*2*scale,glow*2*scale);
  }
  for(let i=particles.length-1;i>=0;i--){
   const p=particles[i];p.age+=dt;if(p.age>=p.life){particles.splice(i,1);continue}
   const t=p.age/p.life,px=p.x,py=p.y;
   p.x+=p.vx*dt;p.y+=p.vy*dt;
   if(p.kind==='spark'){
    p.vy+=390*scale*dt;p.vx*=1+.22*dt;
    ctx.globalCompositeOperation='lighter';ctx.globalAlpha=(1-t*.8)*(.7+.3*Math.sin(p.phase+p.age*35)**2);
    ctx.strokeStyle=p.white?'#f7ffff':'#b8dfff';ctx.lineWidth=p.size;
    const trail=.025+.018*(1-t);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(px-p.vx*trail,py-p.vy*trail);ctx.stroke();
   }else{
    p.vy+=65*scale*dt;p.x+=Math.sin(p.phase+p.age*18)*dt*13*scale;
    const size=p.size*(.65+t*1.4);
    ctx.globalCompositeOperation='source-over';ctx.globalAlpha=(1-t)*.6;ctx.drawImage(smoke,p.x-size*1.5,p.y-size*1.5,size*3,size*3);
    ctx.globalCompositeOperation='lighter';ctx.globalAlpha=(1-t)*(.43+.24*Math.sin(p.phase+p.age*20)**2);
    ctx.drawImage(fire,p.x-size,p.y-size,size*2,size*2);
   }
  }
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  raf=requestAnimationFrame(frame);
 }
 raf=requestAnimationFrame(frame);
 return ()=>{stopped=true;cancelAnimationFrame(raf);canvas.remove()};
}
function enhResetStage(){
 const stage=$('fgEnhStage');if(!stage||stage.dataset.phase==='charge')return;
 stage.dataset.phase='idle';stage.classList.remove('gold','plat','no-motion');stage.querySelector('.fg-enh-verdict').textContent='';stage.querySelector('.fg-enh-effects').replaceChildren();
}
async function singleEnhCinema(){
 const from=cur,to=+$('smETo').value,selection=SEL,attempts=tries;
 if(!SEL||from>=MAX||from>=to||attemptCost(from)===null){step();return}
 const stage=$('fgEnhStage'),effects=stage.querySelector('.fg-enh-effects'),verdict=stage.querySelector('.fg-enh-verdict'),skip=stage.querySelector('.fg-enh-skip');
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches,old=enhCardCopy();
 let skipped=false,stopPyro=()=>{};const skipNow=()=>{if(skipped)return;skipped=true;stage.classList.add('no-motion');stage.dispatchEvent(new Event('fg-enh-skip'))};
 const skipKey=e=>{if(e.code!=='Space'&&e.key!==' ')return;e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)skipNow()};
 const one=$('smEOne'),oneLabel=one.textContent;
 lockEnh(true);enhSkipActive=skipNow;one.disabled=false;one.textContent='건너뛰기';stage.dataset.phase='idle';stage.classList.remove('gold','plat','no-motion');effects.replaceChildren();verdict.textContent='강화 진행 중';skip.textContent='건너뛰기 · SPACE';skip.hidden=false;stage.addEventListener('click',skipNow);document.addEventListener('keydown',skipKey,true);
 try{
  void stage.offsetWidth;stage.dataset.phase='charge';enhTone('charge');if(!reduced)await enhWait(stage,2600);
  if(cur!==from||SEL!==selection||tries!==attempts){stage.dataset.phase='idle';verdict.textContent='';return}
  const prevOk=ok;step();effects.replaceChildren();if(tries===attempts){stage.dataset.phase='idle';verdict.textContent='';return}
  const success=ok>prevOk;
  if(success){
   stage.classList.toggle('gold',cur>=8&&cur<11);stage.classList.toggle('plat',cur>=11);
   if(!skipped&&!reduced)stopPyro=enhFireworks(effects,stage.clientWidth,cur);
  }else if(!skipped&&!reduced){
   const pieces=['polygon(0 0,55% 0,42% 36%,0 49%)','polygon(55% 0,100% 0,100% 43%,42% 36%)','polygon(0 49%,42% 36%,60% 70%,0 100%)','polygon(42% 36%,100% 43%,100% 100%,60% 70%)','polygon(0 100%,60% 70%,100% 100%)'];
   pieces.forEach((piece,i)=>{const w=document.createElement('div');w.className='fg-enh-fragment-wrap';w.style.setProperty('--piece',piece);w.style.setProperty('--dx',[-64,76,-95,96,0][i]+'px');w.style.setProperty('--dy',[-55,-65,62,75,95][i]+'px');w.style.setProperty('--rot',[-30,35,-45,38,12][i]+'deg');const clone=old.cloneNode(true);clone.classList.add('fg-enh-fragment');w.append(clone);effects.append(w)});
  }
  stage.classList.toggle('no-motion',skipped||reduced);stage.dataset.phase=success?'ok':'ng';verdict.textContent=(success?'강화 성공':'강화 실패')+' · '+from+'강 → '+cur+'강';enhTone(success?'ok':'ng');skip.hidden=true;
  if(!skipped&&!reduced)await enhWait(stage,success?3500:1750);
 }finally{stopPyro();effects.replaceChildren();skip.hidden=true;stage.removeEventListener('click',skipNow);document.removeEventListener('keydown',skipKey,true);enhSkipActive=null;one.textContent=oneLabel;if(stage.dataset.phase==='charge')stage.dataset.phase='idle';lockEnh(false);matShow()}
}
initEnhCinema();

$('smEOne').onclick=async()=>{if(enhSkipActive){enhSkipActive();return}if(preparing)return;if(SEL&&playerLoading===SEL){$('smEMsg').textContent='선수 정보를 불러오는 중입니다.';return}enhAudioReady();const metricStart=Date.now();clearInterval(timer);timer=null;$('smEAuto').textContent='목표까지 자동';if(autoMat()&&SEL&&!selectedPlan(cur)){lockEnh(true);try{if(!await loadOfficial(cur)){window.FGMetric?.('enhance_sim','error',Date.now()-metricStart);draw('사전 계산된 재료 시세가 아직 준비되지 않았습니다. 잠시 후 다시 확인하거나 수동 입력하세요.');return}}finally{lockEnh(false);matShow()}}const prev=tries;await singleEnhCinema();window.FGMetric?.('enhance_sim',tries>prev?'ok':'empty',Date.now()-metricStart)};
$('smEAuto').onclick=async()=>{if(preparing)return;if(timer){clearInterval(timer);timer=null;$('smEAuto').textContent='목표까지 자동';return}
  if(autoMat()){lockEnh(true);try{if(!await prepareStages(cur,+$('smETo').value,$('smEFail').value==='down')){draw('일부 단계의 사전 계산 재료 시세가 아직 준비되지 않았습니다. 잠시 후 다시 확인하거나 수동 입력하세요.');return}}finally{lockEnh(false);matShow()}}
  enhResetStage();$('smEAuto').textContent='멈추기';let n=0;timer=setInterval(()=>{if(!step()||++n>5000){clearInterval(timer);timer=null;$('smEAuto').textContent='목표까지 자동'}},90)};
$('smEReset').onclick=reset;['smEFrom','smEFail'].forEach(id=>$(id).onchange=reset);
$('smETo').onchange=()=>{if(+$('smETo').value<=+$('smEFrom').value)$('smETo').value=Math.min(13,+$('smEFrom').value+1);draw()};
$('smEMany').onclick=async()=>{if(preparing)return;
  const from=+$('smEFrom').value,to=+$('smETo').value,down=$('smEFail').value==='down',N=2000,cap=200000,res=[],costs=new Map();
  if(autoMat()){lockEnh(true);try{if(!await prepareStages(from,to,down)){$('smEStats').textContent='일부 단계 공식 조합을 확인하지 못했습니다. 다시 시도하거나 수동 입력하세요.';return}}finally{lockEnh(false);matShow()}}
  for(let g=down?Math.min(from,4):from;g<to;g++){const cost=attemptCost(g);if(cost===null){$('smEStats').textContent='일부 단계 재료비를 확인할 수 없어 평균 비용을 계산할 수 없습니다.';return}costs.set(g,cost)}
  let totalCost=0,capped=0;for(let r=0;r<N;r++){let g=from,t=0,cost=0;while(g<to&&t<cap){t++;cost+=costs.get(g);if(Math.random()<pOf(g))g++;else if(down&&g>=5)g--}res.push(t);totalCost+=cost;if(g<to)capped++}if(capped){$('smEStats').textContent='일부 시뮬레이션이 반복 한도에 도달하여 평균 비용을 표시하지 않습니다.';return}
  res.sort((a,b)=>a-b);const q=x=>res[Math.min(N-1,Math.floor(x*N))],avg=res.reduce((a,b)=>a+b,0)/N;
  let exp=0;if(!down)for(let k=from;k<to;k++)exp+=1/pOf(k);
  const lucky=res.filter(t=>t<=to-from).length/N*100,averageMaterial=SEL?totalCost/N:0,start=priceAt(from),goal=priceAt(to),fee=feeRate();
  const cost=start+averageMaterial,net=goal*(1-fee)-cost;
  $('smEStats').innerHTML=`<div><span>평균</span><b>${avg.toFixed(1)}회</b></div><div><span>중앙값</span><b>${q(.5)}회</b></div><div><span>운 좋은 10%</span><b>${q(.1)}회 이하</b></div><div><span>운 나쁜 10%</span><b>${q(.9)}회 이상</b></div><div><span>한 번에 성공</span><b>${lucky.toFixed(lucky<1?2:1)}%</b></div>${down?'':`<div><span>이론 기대값</span><b>${exp.toFixed(1)}회</b></div>`}
   ${SEL&&averageMaterial?`<div><span>평균 재료비${autoMat()?' (공식 월평균 기준)':''}</span><b>${won(averageMaterial)}</b></div>`:''}
   ${SEL&&start&&goal?`<div class="wide"><span>${from}강 사서 ${to}강 만들어 팔면 (평균)</span><b class="${net>=0?'up':'dn'}">${sgn(net)} BP</b></div>`:''}`;
};
reset();

/* ================= 팩 오픈 ================= */
const PAPI=(window.FG_API||'/api');
let LIST=null, SHOP=null, PACK=null, CACHE={}, PARTS={}, LEDGER=null, packToken=0;
const nn=s=>String(s||'').replace(/^★/,'').replace(/\s+/g,'').toLowerCase();
async function getJSON(u){const r=await timedFetch(u,15000);const j=r.body;if(!r.ok||!j)throw new Error(j?.message||('오류 '+r.status));return j}
const getItem=sn=>CACHE[sn]||(CACHE[sn]=getJSON(PAPI+'/prob?sn='+sn).catch(e=>{delete CACHE[sn];throw e}));
const findItem=name=>LIST&&LIST.find(x=>nn(x.name)===nn(name));
/* 패키지 구성품: 웹 상점 상세 페이지 → [{name,count,img}] (+ 넥슨 확률표 매칭) */
const getParts=pid=>PARTS[pid]||(PARTS[pid]=getJSON(PAPI+'/shop?pid='+pid).then(j=>(j.parts||[]).map(p=>({...p,it:findItem(p.name)||null}))).catch(e=>{delete PARTS[pid];throw e}));
const fcOf=pr=>{const c=cashCost(pr);return c.unit==='FC'?c.amount:0};
let shelfP=null;
function loadShelf(){
  if($('smPShelf').dataset.initialLabel&&!$('smPShelf').dataset.initialReference&&Number($('smPShelf').dataset.initialExpires)<=Date.now()/1000){delete $('smPShelf').dataset.initialLabel;$('smPShelf').innerHTML='';$('smPShelf2').innerHTML='';}
  if(!$('smPShelf').children.length)$('smPShelf').innerHTML=fgLoading('상점 상품 조회 중','상품 목록과 확률표를 불러오는 중…');
  if(shelfP)return shelfP;
  loadPool();
  shelfP=(async()=>{
    try{const [p,s]=await Promise.all([getJSON(PAPI+'/prob'),getJSON(PAPI+'/shop')]);if(!Array.isArray(p.items)||!p.items.length||!Array.isArray(s.items)||!s.items.length)throw Error('상점·확률 목록을 확인하지 못했습니다.');LIST=p.items;SHOP=s.items;
      const shopHtml=SHOP.map(x=>{const it=findItem(x.name);return `<button type="button" class="sim-pack${it?'':' pkg'}" data-pid="${x.pid}"${it?` data-sn="${it.sn}"`:''}><img src="${H(x.img)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><b>${H(x.name)}</b><span class="pr">${H(x.price)}</span><small>${it?H(x.date):x.place?H(x.place)+(x.date?'<br>'+H(x.date):''):'패키지 · 구성품을 이어서 열어요'}</small></button>`}).join('');
      delete $('smPShelf').dataset.initialLabel;delete $('smPShelf').dataset.initialReference;if($('smPHeading'))$('smPHeading').textContent='지금 웹 상점에서 파는 팩';$('smPShelf').innerHTML=shopHtml||`<p class="sim-note">${H(s.err||'상점 목록을 불러오지 못했어요.')}</p>`;
      const boxes=LIST.filter(x=>/크리스탈\s*\d+개\s*상자/.test(x.name)&&!/^\[/.test(x.name.replace(/^\[TM[^\]]*\]\s*/,'')));
      $('smPShelf2').innerHTML=boxes.map(x=>{const n=(x.name.match(/크리스탈\s*(\d+)개/)||[])[1]||'';return `<button type="button" class="sim-pack crystal" data-sn="${x.sn}"><span class="cr-ico">◆<i>${n}</i></span><b>${H(x.name)}</b></button>`}).join('');
      $('smPSrc').textContent=`웹 상점 ${SHOP.length}개 상품 · 넥슨 확률 공개 아이템 ${LIST.length}개`;
    }catch(e){const label=$('smPShelf').dataset.initialLabel;$('smPSrc').textContent=label?label+' · 실시간 갱신 실패':'불러오지 못했어요: '+e.message;shelfP=null;throw e}
  })();
  return shelfP;
}
function partsHtml(parts){
  return `<b>구성품</b><ul>${parts.map(p=>`<li class="${p.it?'':'off'}"><span>${H(p.name)}</span><em>× ${p.count}</em>${p.it?'':fixedCashBp(p.name)?'<small>확정 BP</small>':cashPackLike(p.name)?'<small>확률 정보 없음 · 제외</small>':'<small>확정 지급 · BP 환산 기준 없음</small>'}</li>`).join('')}</ul>`;
}
document.getElementById('simPack').addEventListener('click',async e=>{
  const b=e.target.closest('.sim-pack[data-sn],.sim-pack[data-pid]');if(!b||b.classList.contains('off'))return;
  document.querySelectorAll('.sim-pack').forEach(x=>x.classList.toggle('on',x===b));
  const sn=b.dataset.sn?+b.dataset.sn:0,shopItem=SHOP&&b.dataset.pid?SHOP.find(x=>String(x.pid)===b.dataset.pid):null,token=++packToken;
  // 이전 상품의 팩·개봉 기록이 새 상품에 남지 않게 먼저 비워요.
  PACK=null;LEDGER=null;$('smPReveal').innerHTML='';renderLedger();$('smPTable').innerHTML='';
  $('smPOpen').hidden=false;$('smPName').textContent='불러오는 중…';$('smPParts').hidden=true;$('smPMeta').textContent='';
  let next;
  try{
    if(sn){const it=await getItem(sn);next={it,parts:null,shop:shopItem||null,fc:shopItem?fcOf(shopItem.price):0,name:it.name};}
    else{const parts=await getParts(shopItem.pid),use=parts.filter(p=>p.it);
      if(!use.length&&!parts.some(p=>fixedCashBp(p.name)))throw new Error('구성품의 확률 정보를 찾지 못했어요');
      await Promise.all(use.map(async p=>{p.data=await getItem(p.it.sn)}));
      next={it:null,parts:parts.map(p=>({...p})),shop:shopItem,fc:fcOf(shopItem.price),name:shopItem.name};}
  }catch(err){if(token===packToken)$('smPName').textContent='불러오지 못했어요: '+err.message;return}
  // 선수 시세와 시즌 이름이 있어야 뽑은 카드를 보여 줄 수 있어요.
  await Promise.all([loadPool(),Promise.resolve().then(()=>loadSeasons()).catch(()=>null)]);
  if(token!==packToken)return;
  PACK=next;
  $('smPImg').src=shopItem?shopItem.img:'';$('smPImg').hidden=!shopItem;
  $('smPName').textContent=PACK.name;$('smPMeta').textContent=[shopItem?shopItem.price:'',shopItem?.place||'',shopItem?shopItem.date:(PACK.it&&PACK.it.period?'기간 '+PACK.it.period:'')].filter(Boolean).join(' · ');
  if(PACK.parts){$('smPParts').innerHTML=partsHtml(PACK.parts);$('smPParts').hidden=false}
  LEDGER={n:0,fc:0,bp:0,pv:0,best:null,hist:[]};$('smPReveal').innerHTML='';renderLedger();renderTable(PACK.it||(PACK.parts.find(p=>p.data)||{}).data);
  $('smPOpen').scrollIntoView({behavior:'smooth',block:'start'});
});

/* 확률 뽑기 + 상자 속 팩 이어 열기. 하위 확률표를 못 읽으면 팩 이름을 결과로 보여 주지 않고 오류로 멈춰요. */
function pick(rows){const tot=rows.reduce((a,r)=>a+r.p,0);let x=Math.random()*tot;for(const r of rows){x-=r.p;if(x<=0)return r}return rows[rows.length-1]}
/* 선수 이름이 그대로 적힌 확률표('ICON TM · 펠레 (11강)' 다음 줄은 '토레스 (11강)'): 시즌은 첫 줄에만 있어 아래로 이어서 읽어요. */
const NAMED_ROWS=new WeakMap();
function namedRows(rows){
  const size=Object.keys(SEASONS).length,old=NAMED_ROWS.get(rows);if(old&&old.pool===POOL&&old.size===size)return old.list;
  let season=null;const list=rows.map(r=>{const x=namedCashRow(r.n,season);season=x.season;return x});
  NAMED_ROWS.set(rows,{pool:POOL,size,list});return list;
}
async function openChains(item,depth=1,trail=[],seen=[]){
  const mode=cashTableMode(item.rows);if(mode==='bad')throw new Error('확률표 합계를 확인할 수 없어요');
  const out=[];
  for(const r of mode==='all'?item.rows:[pick(item.rows)]){
    const chain=trail.concat({n:r.n,p:mode==='all'?100:r.p,amt:r.amt,from:item.name,named:namedRows(item.rows)[item.rows.indexOf(r)]}),sub=findItem(r.n);
    if(sub&&sub.sn!==item.sn&&!seen.includes(sub.sn)){
      if(depth>=cashDepth())throw new Error('상자 단계가 너무 깊어요');
      out.push(...await openChains(await getItem(sub.sn),depth+1,chain,seen.concat(item.sn)));
    }else out.push(chain);
  }
  return out;
}
/* '기준가 TOP N'을 피파고수 시세 풀에서 실제 선수로
   - 클래스: 확률표 행 이름 앞부분('UC, SPT, 25UCL … · 기준가 TOP 1')에 넥슨이 적어 둔 목록을 그대로 써요.
   - 순위: (선수 × 강화) 조합을 가격순으로 줄 세운 순위예요. '(1~7강)' 팩이면 1~7강 조합 전체에서 순위를 매겨요.
   - OVR 조건(예: 115+)은 1강 OVR 기준. FC INFO 계산과 비교해 몇 % 안으로 맞는 것을 확인했어요. */
const POOLC={};
const nkS=t=>String(t).toUpperCase().replace(/[\s.\-]/g,'').replace(/HEROES$/,'HR');
let SNAME=null,SNAME_KEY='';
function seasonIds(tok){
  // 새 시즌 목록이 늦게 도착하면 이름표를 다시 만들어요.
  const key=Object.entries(SEASONS).map(([id,v])=>id+v[0]).join();
  if(SNAME_KEY!==key){SNAME_KEY=key;SNAME={};Object.keys(SEASONS).forEach(id=>{const k=nkS(sname(+id));(SNAME[k]=SNAME[k]||[]).push(+id)})}
  const k=nkS(tok);if(SNAME[k])return SNAME[k];
  if(k==='LIVE')return Object.keys(SEASONS).filter(id=>/LIVE/i.test(sname(+id))).map(Number);
  return [];
}
/* '포함' 팩에서 클래스 목록을 못 읽었을 때만: 팩으로 나오지 않는 아이콘 계열을 빼요 */
const NOGEN=/ICON|^IM|IM -|LKI/;
function packRule(name,rowName){
  const s=String(name).replace(/^★/,'').replace(/^(\[[^\]]*\]\s*)+/,'');
  const m=s.match(/^(.*?)\s*Top Price\s*([\d,]+|ALL)\b/i);if(!m)return null;
  const gm=s.match(/\((\d+)(?:~(\d+))?강/),om=s.match(/(\d+)\+/);
  const sids=new Set();let exact=false;
  const pre=String(rowName||'').split(' · ');
  if(pre.length>1&&/TOP/i.test(pre[1])){pre[0].split(',').forEach(t=>seasonIds(t.trim()).forEach(i=>sids.add(i)));exact=sids.size>0}
  if(!exact){const inc=/포함/.test(m[1]);if(!inc)m[1].split(/[,·]/).map(t=>t.trim()).filter(Boolean).forEach(t=>seasonIds(t).forEach(i=>sids.add(i)))}
  const lo=gm?+gm[1]:1,hi=gm?+(gm[2]||gm[1]):1,min=om?+om[1]:0;
  return {lo,hi,min,only:sids.size?sids:null,key:(sids.size?[...sids].sort().join('.'):'all')+'|'+min+'|'+lo+'-'+hi};
}
/* 조합 목록: [[가격, 카드 id, 이름, 1강 OVR, 강화], …] 가격 높은 순 */
function poolPairs(R){
  if(POOLC[R.key])return POOLC[R.key];
  const out=[];
  for(const [id,name,ovr,pr] of POOL){
    const sid=Math.floor(id/1e6);
    if(R.only?!R.only.has(sid):NOGEN.test(sname(sid)))continue;
    if((ovr||0)<R.min)continue;
    for(let g=R.lo;g<=R.hi;g++){const v=pr[g-1];if(v>0)out.push([v,id,name,ovr,g])}
  }
  out.sort((a,b)=>b[0]-a[0]);
  return POOLC[R.key]=out;
}
function playerFor(rank,packName,rowName){
  if(!POOL)return null;const R=packRule(packName,rowName);if(!R)return null;
  const L=poolPairs(R);if(!(rank>=1&&rank<=L.length))return null;const it=L[rank-1];
  return {id:it[1],name:it[2],sid:Math.floor(it[1]/1e6),ovr:it[3]+(GRADE_BONUS[it[4]]||0),g:it[4],v:it[0]};
}
/* 개수: 확률표의 개수 칸 그대로 (예: 행운의 BP 카드 x80 — 웹 상점 구성품에도 x80으로 적혀 있어요) */
const amtOf=a=>parseInt(String(a).replace(/[^\d]/g,''))||1;
/* BP 금액: 'BP · 170000000' 줄과, BP 상자 안에서 금액만 적힌 이어지는 줄('20000000') */
const bpOf=(n,from)=>{
  n=String(n).trim();
  const m=n.match(/BP\s*·?\s*([\d,]{5,})/);
  if(m)return +m[1].replace(/,/g,'');
  if(/^[\d,]{5,}$/.test(n)&&/BP/i.test(from||''))return +n.replace(/,/g,'');
  const fixed=n.match(/^BP\s*카드\s+([\d,]+(?:\.\d+)?)\s*(억|만)\s*(?:BP)?$/i);
  if(!fixed)return 0;
  const amount=Number(fixed[1].replace(/,/g,''))*(fixed[2]==='억'?1e8:1e4);
  return Number.isSafeInteger(amount)&&amount>0?amount:0;
};
function resolve(chain){
  const f=chain[chain.length-1],mult=chain.slice(0,-1).reduce((a,s)=>a*amtOf(s.amt),1),amt=amtOf(f.amt)*mult,prob=chain.reduce((a,s)=>a*s.p/100,1);
  const bp=bpOf(f.n,f.from);if(bp)return {kind:'bp',bp:bp*amt,label:won(bp*amt)+' BP'+(amt>1?` (×${amt})`:''),prob,chain};
  const tm=f.n.match(/TOP\s*([\d,]+)/i);
  if(tm){const pl=playerFor(+tm[1].replace(/,/g,''),f.from,f.n);if(pl&&amt>1){pl.v*=amt;pl.name+=` ×${amt}`}return {kind:'pl',pl,rank:+tm[1].replace(/,/g,''),label:f.n.replace(/개봉일 0~1시 사이 /,''),prob,chain}}
  if(/\(\s*\d+\s*강\s*\)$/.test(f.n)){
    const c=f.named?.player,label=(f.named?.season&&!f.n.includes(' · ')?f.named.season+' · ':'')+f.n;
    const pl=c?{id:c.id,name:c.name+(amt>1?` ×${amt}`:''),sid:Math.floor(c.id/1e6),ovr:c.ovr+(GRADE_BONUS[c.grade]||0),g:c.grade,v:c.price*amt}:null;
    return {kind:'pl',pl,label,prob,chain};
  }
  return {kind:'etc',label:f.n,prob,chain};
}
async function openOnce(){
  if(PACK.it)return (await openChains(PACK.it)).map(resolve);
  const out=[];for(const p of PACK.parts){
    const fixed=fixedCashBp(p.name);
    if(!p.data&&fixed){out.push({kind:'bp',bp:fixed*p.count,label:won(fixed*p.count)+' BP',prob:1,chain:[]});continue}
    if(!p.data){out.push({kind:'etc',label:p.name+(p.count>1?` ×${p.count}`:''),prob:1,chain:[]});continue}
    for(let i=0;i<p.count;i++)out.push(...(await openChains(p.data)).map(resolve))}
  return out;
}
const valOf=r=>(r.pl&&r.pl.v)||r.bp||0;
function cardHtml(r,i){
  const rare=r.prob<0.01||(r.kind==='pl'&&r.pl&&r.pl.v>=1e11);
  let face='';
  if(r.kind==='bp')face=`<div class="rv-bp"><span>BP</span><b>${H(r.label)}</b></div>`;
  else if(r.kind==='pl'&&r.pl)face=`<div class="rv-img">${bigImg(r.pl.id)}</div><div class="rv-badge">${bigBadge(r.pl.sid)}<span class="gchip g-${GRADE_CLS(r.pl.g)}">${r.pl.g}</span></div><b class="rv-name">${H(r.pl.name)}</b><span class="rv-v">${fmtBP(r.pl.v)}</span>`;
  else if(r.kind==='pl')face=`<b class="rv-name">${H(r.label)}</b><span class="rv-v">시세 확인 불가</span>`;
  else face=`<b class="rv-name">${H(r.label)}</b>`;
  return `<div class="rv${rare?' rare':''}" style="--d:${Math.min(i,11)*0.15}s"><div class="rv-in"><div class="rv-back"></div><div class="rv-front">${face}<small class="rv-p">${(r.prob*100).toFixed(r.prob<0.0001?6:r.prob<0.01?4:2)}%</small></div></div></div>`;
}
document.querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',async()=>{
  if(!PACK)return;const n=+b.dataset.open;document.querySelectorAll('[data-open]').forEach(x=>x.disabled=true);
  $('smPReveal').innerHTML=n<=10?`<div class="rv-pack"><img src="${H(PACK.shop?PACK.shop.img:'')}" alt=""></div>`:'<p class="sim-note">여는 중…</p>';
  const out=[];
  try{for(let i=0;i<n;i++){const got=await openOnce();LEDGER.n++;LEDGER.fc+=PACK.fc;out.push(...got)}}catch(e){$('smPReveal').innerHTML=`<p class="sim-note">여는 중 오류: ${H(e.message)}</p>`}
  out.forEach(r=>{if(r.kind==='bp')LEDGER.bp+=r.bp;if(r.kind==='pl'&&r.pl){LEDGER.pv+=r.pl.v;if(!LEDGER.best||r.pl.v>LEDGER.best.pl.v)LEDGER.best=r}LEDGER.hist.unshift(r)});
  LEDGER.hist=LEDGER.hist.slice(0,40);
  setTimeout(()=>{
    if(out.length<=12){$('smPReveal').innerHTML=`<div class="rv-row">${out.map(cardHtml).join('')}</div>`;}
    else{const top=[...out].sort((a,b)=>valOf(b)-valOf(a)).slice(0,12);$('smPReveal').innerHTML=`<p class="sim-note">${n}개(카드 ${out.length}장)를 열었어요. 가장 비싼 결과 12장이에요.</p><div class="rv-row${n>10?' fast':''}">${top.map(cardHtml).join('')}</div>`}
    renderLedger();document.querySelectorAll('[data-open]').forEach(x=>x.disabled=false);
  },n<=10?900:50);
}));
function renderLedger(){
  if(!LEDGER){$('smPLedger').innerHTML='';return}
  const fr=feeRate(),net=LEDGER.pv*(1-fr)+LEDGER.bp;
  $('smPLedger').innerHTML=`<div><span>연 개수</span><b>${LEDGER.n}개</b></div><div><span>쓴 FC</span><b>${LEDGER.fc?LEDGER.fc.toLocaleString()+' FC':'-'}</b></div>
   <div><span>BP 카드</span><b>${won(LEDGER.bp)}</b></div><div><span>선수 시세 합계</span><b>${won(LEDGER.pv)}</b></div>
   <div><span>판매 수수료율</span><b>${(fr*100).toFixed(1)}%</b></div><div><span>선수 판매 실수령</span><b>${won(LEDGER.pv*(1-fr))}</b></div>
   <div class="big"><span>총 실수령 BP</span><b>${won(net)}</b></div>${LEDGER.fc?`<div class="big"><span>1,000 FC당</span><b>${won(net/LEDGER.fc*1000)}</b></div>`:''}
   ${LEDGER.best?`<div class="wide"><span>최고 대박</span><b>${H(LEDGER.best.pl.name)} ${LEDGER.best.pl.g}강 · ${fmtBP(LEDGER.best.pl.v)}</b></div>`:''}`;
  $('smPHist').innerHTML=LEDGER.hist.map(r=>`<li class="${r.prob<0.01?'rare':''}">${r.kind==='pl'&&r.pl?`${bigBadge(r.pl.sid)} <b>${H(r.pl.name)}</b> ${r.pl.g}강 <em>${fmtBP(r.pl.v)}</em>`:`<b>${H(r.label)}</b>`}</li>`).join('');
}
onFee.push(renderLedger);
$('smPClear').onclick=()=>{if(LEDGER){LEDGER={n:0,fc:0,bp:0,pv:0,best:null,hist:[]};$('smPReveal').innerHTML='';renderLedger()}};

/* 확률표 · 고급 검색 */
const fmtP=p=>p>=1?p.toFixed(2)+'%':p>=0.01?p.toFixed(3)+'%':p.toFixed(6).replace(/0+$/,'')+'%';
function renderTable(it){
  if(!it){$('smPTable').innerHTML='';return}
  const named=namedRows(it.rows);
  $('smPTable').innerHTML=`<p class="sim-note">${H(it.name)} · ${it.rows.length}개 항목</p><table><thead><tr><th>아이템</th><th class="n">개수</th><th class="n">확률</th></tr></thead><tbody>${it.rows.map((r,i)=>`<tr${r.p<1?' class="rare"':''}><td>${H((named[i].season&&!r.n.includes(' · ')&&/강\)$/.test(r.n)?named[i].season+' · ':'')+r.n.replace(/개봉일 0~1시 사이 /,''))}${findItem(r.n)?' <em>팩</em>':''}</td><td class="n">${H(r.amt)}</td><td class="n">${fmtP(r.p)}</td></tr>`).join('')}</tbody></table>`;
}
$('smPQ').addEventListener('input',()=>{if(!LIST)return;const q=$('smPQ').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  $('smPQres').innerHTML=q.length?LIST.filter(x=>q.every(w=>x.name.toLowerCase().includes(w))).slice(0,30).map(x=>`<button type="button" class="sim-pack mini" data-sn="${x.sn}"><b>${H(x.name)}</b></button>`).join(''):''});

/* ================= 현질 효율: 확률표 기댓값 ================= */
/* 기댓값은 {bp: BP 카드 합, pv: 선수 시세 합(수수료 전), miss: 값을 못 매긴 확률} 로 따로 모아 두고, 수수료는 그릴 때 적용해요. */
/* Named-player probability rows use the explicit class and exact enhancement price.
   The official table groups successive player rows under the same rowspan class. */
const namedCashKey=t=>String(t||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const namedCashSeasonKey=t=>namedCashKey(t).replace(/[.\-]/g,'').replace(/^(\d+)kleaguebest$/,'$1kb').replace(/heroes$/,'hr');
let namedCashPool=null,namedCashIndex=null;
function namedCashSeasonIds(label){
  const k=namedCashSeasonKey(label);if(!k)return [];
  return Object.entries(SEASONS).filter(([id,v])=>namedCashSeasonKey(v[0])===k).map(([id])=>+id);
}
function namedCashRow(name,previous){
  const pieces=String(name||'').split(/\s*·\s*/),last=pieces.pop();
  const match=last.match(/^(.+?)\s*\(\s*(\d+)\s*강\s*\)$/);
  if(!match)return {season:pieces.length?null:previous,player:null};
  const season=pieces.length===1?pieces[0].trim():pieces.length?null:previous;
  const grade=+match[2],ids=season?namedCashSeasonIds(season):[];
  if(!ids.length||grade<1||grade>13)return {season:null,player:null};
  if(!POOL)return {season,player:null};
  if(namedCashPool!==POOL){
    namedCashPool=POOL;namedCashIndex=new Map();
    for(const [id,n,ovr,prices] of POOL){
      if(!Array.isArray(prices))continue;
      const key=Math.floor(id/1e6)+'|'+namedCashKey(n);
      if(!namedCashIndex.has(key))namedCashIndex.set(key,[]);
      namedCashIndex.get(key).push({id,n,ovr,prices});
    }
  }
  const cards=ids.flatMap(id=>namedCashIndex.get(id+'|'+namedCashKey(match[1]))||[]);
  if(cards.length!==1)return {season,player:null};
  const card=cards[0],price=card.prices[grade-1];
  if(!Number.isFinite(price)||price<=0)return {season,player:null};
  return {season,player:{id:card.id,name:card.n,ovr:card.ovr||0,grade,price}};
}

/* 확률표 형식 — 'one': 한 번 뽑기(합계 100%, 반올림 오차 0.5%p 이내)
   'all': 모든 줄이 100%로 공개된 확정 지급 상자(예: '11강 + 3억 BP'). 두 보상을 모두 받아요.
   그 밖의 합계는 임의로 나누지 않고 확인 불가로 둬요. */
function cashTableMode(rows){
  if(!Array.isArray(rows)||!rows.length||rows.some(r=>!r||!Number.isFinite(r.p)||r.p<0||r.p>100))return 'bad';
  const tot=rows.reduce((a,r)=>a+r.p,0);
  if(Math.abs(tot-100)<=0.5)return 'one';
  if(rows.length>1&&rows.every(r=>Math.abs(r.p-100)<1e-9))return 'all';
  return 'bad';
}
function cashDepth(){return 6}
/* 확률표가 없는 구성품: 팩·BP처럼 보이면 수집 실패, 아니면 확정 지급되는 특수 보상(이벤트 재화 등)이에요. */
function cashPackLike(n){return /Top\s*Price|선수\s*팩|BP\s*카드|BP\s*상자|BP\s*패키지/i.test(String(n||''))}
/* 선수·BP 보상 줄('TOP N', '선수 (N강)', BP·팩 이름)은 값을 못 매기면 '값 모름'이에요. 그 밖의 줄(이벤트 재화·시뮬레이션권 등)은 BP 환산 기준이 없는 특수 보상으로 따로 보여 줘요. */
function cashPlayerRow(n){return /TOP\s*[\d,]+/i.test(n)||/\(\s*\d+\s*강\s*\)\s*$/.test(n)||/BP|Top\s*Price|선수\s*팩/i.test(n)}
function cashSpecialName(n){return String(n||'').replace(/개봉일 0~1시 사이 /,'').trim()}
function cashAddSpecial(to,from,mult){for(const [k,v] of Object.entries(from||{}))to[k]=(to[k]||0)+v*mult}

const EVC={};
function rowPlayerVal(rank,packName,rowName){
  const R=packRule(packName,rowName);if(!R||!POOL)return null;
  const L=poolPairs(R);
  // 공식 순위가 수집 시세 안에 실제로 있어야 해요. 마지막 순위 선수 가격으로 대신 채우지 않아요.
  return rank>=1&&rank<=L.length?L[rank-1][0]:null;
}
/* 결과: bp(BP 카드 합), pv(선수 시세 합, 수수료 전), miss(선수 시세를 못 매긴 확률),
   fail(확률표 수집·형식 오류 확률), special({보상 이름: 기대 개수}, BP 환산 기준 없음) */
function evItem(item,depth=1,ancestors=[]){
  if(ancestors.includes(item.sn))return Promise.resolve({bp:0,pv:0,miss:0,fail:1,special:{},why:'순환 참조'});
  const key=[item.sn,POOL?3:0,depth,ancestors.join(',')].join('|');if(EVC[key])return EVC[key];
  return EVC[key]=(async()=>{
    const mode=cashTableMode(item.rows);
    if(mode==='bad')return {bp:0,pv:0,miss:0,fail:1,special:{},why:'확률 합계 이상'};
    const tot=item.rows.reduce((a,r)=>a+r.p,0),acc={bp:0,pv:0,miss:0,fail:0,special:{}};let namedSeason=null;
    for(const r of item.rows){
      const w=mode==='all'?1:r.p/tot,amt=amtOf(r.amt);
      const named=namedCashRow(r.n,namedSeason);namedSeason=named.season;
      const sub=findItem(r.n);
      // 상자 속 상자도 개수만큼 곱해요 (예: 행운의 BP 카드 x55)
      if(sub&&sub.sn!==item.sn){
        if(depth>=cashDepth()){acc.fail+=w;continue}
        try{const e=await evItem(await getItem(sub.sn),depth+1,[...ancestors,item.sn]);acc.bp+=w*amt*e.bp;acc.pv+=w*amt*e.pv;acc.miss+=w*e.miss;acc.fail+=w*e.fail;cashAddSpecial(acc.special,e.special,w*amt);continue}
        catch(_){acc.fail+=w;continue}
      }
      const bp=bpOf(r.n,item.name);if(bp){acc.bp+=w*amt*bp;continue}
      const tm=r.n.match(/TOP\s*([\d,]+)/i);
      if(tm){const v=rowPlayerVal(+tm[1].replace(/,/g,''),item.name,r.n);if(v!=null){acc.pv+=w*amt*v;continue}}
      if(named.player){acc.pv+=w*amt*named.player.price;continue}
      if(cashPlayerRow(r.n)){acc.miss+=w;continue}
      cashAddSpecial(acc.special,{[cashSpecialName(r.n)]:1},w*amt);
    }
    acc.miss=Math.min(1,acc.miss);acc.fail=Math.min(1,acc.fail);
    return acc;
  })();
}
// A fixed BP card is not a random pack. Use only an exact official item name, never a range or a chance label.
function fixedCashBp(name){
  const m=String(name||'').normalize('NFKC').trim().match(/^(?:\[마일리지\]\s*)?BP\s*카드\s+([\d,]+(?:\.\d+)?)\s*(억|만)\s*(?:BP)?$/i);
  if(!m)return 0;
  const value=Number(m[1].replace(/,/g,''))*(m[2]==='억'?1e8:1e4);
  return Number.isSafeInteger(value)&&value>0?value:0;
}
/* 결제 수단: 가격 끝의 'N FC'·'N MP'·'N 캐시'. 캐시는 넥슨 상점의 FC 충전 비율(10캐시 = 1 FC)로 바꿔요. FC와 MP는 서로 환산하지 않아요. */
function cashCost(price){const m=String(price||'').match(/([\d,]+)\s*(FC|MP|캐시)\s*$/i);if(!m)return {unit:'',amount:0};const n=+m[1].replace(/,/g,'');return m[2]==='캐시'?{unit:'FC',amount:n/10}:{unit:m[2].toUpperCase(),amount:n}}
/* 모아서 바꾸는 교환권: 값을 모두 아는 교환 상품 가운데 1개당 기대 BP(수수료 40% 기준)가 가장 높은 것 */
async function bestExchange(list){
  let best=null;
  for(const x of list){
    const it=findItem(x.name);if(!it||!(x.need>0))continue;
    try{const e=await evItem(await getItem(it.sn));if(e.fail>1e-9||e.miss>1e-9)continue;const v=(e.bp+e.pv*.6)/x.need;if(v>0&&(!best||v>best.v))best={...x,e,v}}catch{}
  }
  return best;
}
async function calculateCashProduct(s){
  const cost=cashCost(s.price),row={s,fc:cost.unit==='FC'?cost.amount:0,unit:cost.unit,cost:cost.amount,bp:0,pv:0,miss:0,fail:0,special:{},skip:[],ok:false,valueKnown:false,status:'unavailable'};
  const add=(e,count)=>{row.bp+=count*e.bp;row.pv+=count*e.pv;row.miss=Math.max(row.miss,e.miss);row.fail=Math.max(row.fail,e.fail);cashAddSpecial(row.special,e.special,count)};
  try{
    const it=findItem(s.name);
    const fixed=fixedCashBp(s.name);
    if(fixed){row.bp=fixed}
    else if(it){add(await evItem(await getItem(it.sn)),1)}
    else{const parts=await getParts(s.pid);
      for(const p of parts){
        const guaranteed=fixedCashBp(p.name);
        if(guaranteed&&!p.it){row.bp+=p.count*guaranteed;continue}
        if(!p.it&&p.exchange?.length){const best=await bestExchange(p.exchange);if(best){add(best.e,p.count/best.need);row.note=`${best.need}개 모아 '${best.name.replace(/^(\[[^\]]*\]\s*)+/,'')}' 교환 기준 1개당`;continue}}
        if(!p.it){if(cashPackLike(p.name)){row.skip.push(p.name);row.fail=1}else cashAddSpecial(row.special,{[p.name]:1},p.count);continue}
        try{add(await evItem(await getItem(p.it.sn)),p.count)}catch{row.skip.push(p.name);row.fail=1}
      }}
  }catch(e){row.err=e.message;row.fail=1}
  row.valueKnown=Number.isFinite(row.bp)&&Number.isFinite(row.pv)&&row.bp+row.pv>0;
  const hasSpecial=Object.keys(row.special).length>0;
  row.status=row.fail>1e-9||row.err?(row.valueKnown?'partial':'unavailable'):row.miss>1e-9?(row.valueKnown?'partial':'unavailable'):row.valueKnown?'complete':hasSpecial?'special':'unavailable';
  row.ok=row.cost>0&&row.valueKnown;
  return row;
}
let cashRows=null,cashBusy=false;
async function cashRun(){
  if(cashRows){cashRender();return}
  if(!cashInitialMatches())clearCashInitial();
  if(cashBusy)return;cashBusy=true;window.FGUsage?.("cash_calc");const metricStart=Date.now();
  try{
    if(!cashInitialMatches()){$('cashSrc').textContent='상점·확률표 불러오는 중…';$('cashOut').innerHTML=fgLoading('현질 효율 계산 중','상점·확률표를 불러오는 중…');}
    await Promise.all([loadShelf(),loadPool(),Promise.race([loadSeasons().catch(()=>null),new Promise(resolve=>setTimeout(resolve,3500))])]);
    const rows=[];let i=0;
    for(const s of SHOP){
      i++;if(!cashInitialMatches())$('cashSrc').textContent=`계산 중… ${i}/${SHOP.length}`;const msg=$('cashOut').querySelector('.fg-load-detail');if(msg)msg.textContent=`상품 기대 BP 계산 중 (${i}/${SHOP.length})`;
      const row=await calculateCashProduct(s);
      rows.push(row);
    }
    if(!rows.some(r=>r.ok)&&cashInitialMatches())throw Error('확인 가능한 상품 계산 결과 없음');
    cashRows=rows;cashRender();window.FGMetric?.('cash_calc',rows.some(r=>r.ok)?'ok':'empty',Date.now()-metricStart);
  }catch(e){window.FGMetric?.('cash_calc','error',Date.now()-metricStart);$('cashSrc').textContent='불러오지 못했어요: '+e.message;if(!cashInitialMatches())$('cashOut').innerHTML='<p class="sim-note">현질 효율 조회 실패 · 다시 시도해 주세요.</p>';else $('cashSrc').textContent=$('cashOut').dataset.initialLabel+' · 실시간 갱신 실패'}
  cashBusy=false;
}
function cashInitialMatches(){const d=$('cashOut').dataset;return !!d.initialLabel&&(d.reference==='1'||feeRate()===.4&&Number(d.initialExpires)>Date.now()/1000)}
function clearCashInitial(){if(!$('cashOut').dataset.initialLabel)return;delete $('cashOut').dataset.initialLabel;$('cashOut').innerHTML='';$('cashSrc').textContent='계산 준비 중…'}
function cashSpecialText(special){
  return Object.entries(special||{}).map(([k,v])=>{const whole=Math.abs(v-Math.round(v))<1e-9;return `${k} ${whole?Math.round(v).toLocaleString():'기대 '+v.toFixed(v<10?2:1)}개`}).join(', ');
}
function cashRender(reference=false){
  if(!cashRows){if(!cashInitialMatches())clearCashInitial();return}
  delete $('cashOut').dataset.initialLabel;
  if(!reference)delete $('cashOut').dataset.reference;
  if($('cashReferenceSources'))$('cashReferenceSources').hidden=true;
  const fee=feeRate(),rs=cashRows.map(r=>({...r,unit:r.unit||(r.fc?'FC':''),cost:r.cost||r.fc,status:r.status||(r.ok&&r.miss<=1e-9&&!r.skip.length&&!r.err?'complete':r.ok?'partial':'unavailable'),special:r.special||{}})).map(r=>({...r,net:r.bp+r.pv*(1-fee)})).map(r=>({...r,per:r.cost?r.net/r.cost*1000:0}));
  // FC 순위는 공식 확률·시세로 BP 보상을 모두 계산한 FC 상품만 매겨요. MP 상품은 FC와 환산하지 않고 따로 보여 줘요.
  const complete=r=>!reference&&r.ok&&r.status==='complete';
  const group=r=>complete(r)?0:r.ok?1:r.status==='special'?2:3;
  const sort=list=>list.sort((a,b)=>(group(a)-group(b))||(b.per-a.per));
  const fc=sort(rs.filter(r=>r.unit!=='MP')),mp=sort(rs.filter(r=>r.unit==='MP'));
  const max=Math.max(1,...rs.map(r=>r.per));
  const row=(r,rank)=>{const extra=cashSpecialText(r.special),label=r.unit==='MP'?'1,000 MP당':'1,000 FC당';return `<button type="button" class="cash-row${r.ok?(complete(r)?'':' partial'):' off'}" data-pid="${r.s.pid}"${reference?' disabled':''}>
    <span class="cr-rank">${rank||'-'}</span><img src="${H(r.s.img)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
    <span class="cr-name"><b>${H(r.s.name)}</b><small>${H(r.s.price)}${r.s.place?` · ${H(r.s.place)}`:''}${r.skip.length?` · 제외: ${H(r.skip.join(', '))}`:''}${r.note?` · ${H(r.note)}`:''}${r.miss>0?` · 값 모름 ${(r.miss*100).toFixed(1)}%`:''}${r.ok&&!complete(r)&&!reference?' · 부분 추정':''}${r.status==='special'?' · BP 환산 기준 없음':''}${extra?` · 별도 보상: ${H(extra)}`:''}${r.err?' · '+H(r.err):''}</small></span>
    <span class="cr-val"><b>${r.ok?won(r.per):'-'}</b><small>${label}</small></span>
    <span class="cr-one"><b>${r.valueKnown?won(r.net):'-'}</b><small>1회 기대 BP</small></span>
    <span class="er-meter" aria-hidden="true"><i style="width:${r.ok?Math.max(3,r.per/max*100):0}%"></i></span>
  </button>`};
  let fcRank=0,mpRank=0;
  $('cashSrc').textContent=`웹 상점 ${rs.length}개 상품 · 수수료 ${(fee*100).toFixed(1).replace(/\.0$/,'')}% 적용${POOL?'':' · 선수 시세가 없어 일부 보상은 가치를 확인할 수 없어요'}`;
  $('cashOut').innerHTML=fc.map(r=>row(r,complete(r)?++fcRank:0)).join('')+(mp.length?`<p class="sim-note">마일리지(MP) 상품</p>`+mp.map(r=>row(r,complete(r)?++mpRank:0)).join(''):'');
}
onFee.push(cashRender);
$('cashOut').addEventListener('click',e=>{const b=e.target.closest('[data-pid]');if(!b||b.classList.contains('off'))return;if(liveSim()){const q=new URLSearchParams({product:b.dataset.pid});location.assign('/sim/pack/?'+q);return}setTab('pack');loadShelf().then(()=>{const t=[...document.querySelectorAll('#smPShelf .sim-pack[data-pid]')].find(x=>x.dataset.pid===b.dataset.pid);if(t)t.click()})});

/* 시작 탭: #enh·#pack·#cash (맨 끝에서 호출 — 위에서 부르면 아직 선언 전인 변수에 닿아 멈춰요) */
feeChanged();
const startTab=location.hash.replace('#','');
function restoreEffPrefs(){
  if(Number.isInteger(simPrefs.step)&&simPrefs.step>=0&&simPrefs.step<=12)effStep=simPrefs.step;
  if(['score','profit'].includes(simPrefs.sort))effSort=simPrefs.sort;
  if(simPrefs.material===false)$('effMat').checked=false;
  if(['keep','down'].includes(simPrefs.fail))$('effFail').value=simPrefs.fail;
  if(typeof simPrefs.budget==='string'&&/^\d{1,21}$/.test(simPrefs.budget)){const b=parseEffBudget(simPrefs.budget);if(b!==null){effBudget=b;$('effMoney').value=simPrefs.budget;formatEffInput()}}
  $('effSteps').querySelectorAll('[data-s]').forEach(x=>x.setAttribute('aria-pressed',String(+x.dataset.s===effStep)));
  $('effSort').querySelectorAll('[data-order]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.order===effSort)));
  updateEffBudgetHint();
}
function saveSimPrefs(){try{if($('v-sim').hidden)return;sessionStorage.setItem(simStateKey,JSON.stringify({top:$('smfTop').checked,pc:$('smfPc').checked,coupon:$('smfCoupon').value,step:effStep,sort:effSort,material:$('effMat').checked,fail:$('effFail').value,budget:Number.isFinite(effBudget)?String(effBudget):''}))}catch{}}
function boot(){
  if($('v-sim').hidden)return;
  restoreEffPrefs();
  const route=window.FG_SIM_PAGE;
  const tab=PANELS[startTab]&&(!liveSim()||route==='win')?startTab:(PANELS[route]?route:'eff');
  setTab(tab);
  if(liveSim()){
    const q=new URLSearchParams(location.search),player=q.get('player'),grade=Number(q.get('grade')),product=q.get('product');
    if(tab==='enh'&&/^\d{6,12}$/.test(player||'')&&Number.isInteger(grade)&&grade>=1&&grade<=13)void pickPlayer(Number(player),grade);
    if(tab==='pack'&&product&&product.length<=100)loadShelf().then(()=>{const t=[...document.querySelectorAll('#smPShelf .sim-pack[data-pid]')].find(x=>x.dataset.pid===product);if(t)t.click()});
  }
}
window.addEventListener('pagehide',saveSimPrefs);
boot();
document.addEventListener('fg:view',e=>{if(e.detail==='sim'&&!$('simEff').hidden)effInit()});
})();
