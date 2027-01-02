(function(){
"use strict";
const $=id=>document.getElementById(id), esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ver=new URL(document.currentScript.src).searchParams.get("v")||"";
const E=window.FGSquad,B=window.FGSquadBonus,FORM=E.FORMATIONS,LINES=E.LINES;
const gameMode=()=>document.querySelector('#sqForm input[name="sqGame"]:checked')?.value==="manager"?"manager":"official";
/* 감독모드는 랭커가 쓰는 제로톱 전술만, 포지션별 기준은 고정이라 스타일·신특 설정을 숨겨요. */
function setGame(game,formation){
 const on=game==="manager",keys=Object.keys(E.LABELS).filter(k=>E.MANAGER_FORMATIONS.includes(k)===on);
 document.querySelector('#sqForm input[name="sqGame"][value="'+(on?"manager":"official")+'"]').checked=true;
 $("sqFormation").innerHTML=keys.map(k=>'<option value="'+k+'">'+E.LABELS[k]+(k==="4231"?" · LM/RM":k==="4231-2"?" · CAM 3명":k==="41230"?" · 공미 3명":k==="41410"?" · 측면 미드필더":"")+'</option>').join("");
 $("sqFormation").value=keys.includes(formation)?formation:on?"41230":"4231";
 $("sqFormationCount").textContent=on?"감독모드 상위 120명 경기의 86%가 4-1-2-3-0":keys.length+"가지 포메이션";
 $("sqStyleField").hidden=$("sqRoleSettings").hidden=on;
}
setGame("official");
const MODES={performance:"성능 최우선",balanced:"밸런스형",value:"가성비형"};
const HINT={balanced:"포지션별 필수 능력치와 BP·급여 균형.",speed:"윙어·ST는 속력·가속력·침투, 풀백은 속력·스태미너.",pass:"중원은 패스·시야·볼 컨트롤·침착성, 공격진은 연계와 약발.",longshot:"ST·CAM·CM·윙어의 중거리 슛·슛 파워·커브·관련 특성.",cross:"윙어·풀백의 크로스·커브, ST의 키·헤더·점프·위치 선정.",press:"전방·중원의 스태미너·적극성·가속력과 수비 전환.",counter:"전방의 속력·침투, 중원의 긴 패스, 수비진의 가로채기.",defense:"CB·CDM의 수비 능력·피지컬, 풀백의 기동력, GK 반응 속도."};
const STATS={sprintspeed:"속력",acceleration:"가속력",finishing:"골 결정력",shotpower:"슛 파워",longshots:"중거리 슛",positioning:"위치 선정",shortpassing:"짧은 패스",vision:"시야",crossing:"크로스",longpassing:"긴 패스",dribbling:"드리블",ballcontrol:"볼 컨트롤",agility:"민첩성",balance:"밸런스",reactions:"반응 속도",marking:"대인 수비",standingtackle:"태클",interceptions:"가로채기",heading:"헤더",strength:"몸싸움",stamina:"스태미너",gkdiving:"GK 다이빙",gkhandling:"GK 핸들링",gkreflexes:"GK 반응속도",gkpositioning:"GK 위치 선정",jumping:"점프",curve:"커브",aggression:"적극성",composure:"침착성",slidingtackle:"슬라이딩 태클",gkkicking:"GK 킥",volleys:"발리슛",penalties:"페널티 킥",freekick:"프리킥"};
const img="https://fco.dn.nexoncdn.co.kr/live/externalAssets/common/";
const STORE="fg-squad-v1", RECENT="fg-squad-recent-v1";
let worker=null,requestId=0,task=null,manifest=null,results={},active="balanced",locks={},currentOpts=null,pickerSlot=null,pickerCandidates=[],recoCandidates=[],pickerSeq=0,slotBusy=false;
const catalogCache=new Map();
let bonusRules=null,bonusState="loading",relationBusy=false;
const compactDetails=()=>document.querySelectorAll(".sq-mobile-details").forEach(node=>{node.open=!matchMedia("(max-width:600px)").matches});
compactDetails();
const relationCache=Object.create(null),relationFailed=new Set();
const flags=()=>({adapt:$("sqAdapt").checked,team:$("sqTC").checked});
function refreshBonusView(){if(!task&&!slotBusy&&!$("sqOutput").hidden&&results[active]?.ok)render()}
async function loadRelations(){
 if(relationBusy||!flags().team||!bonusRules)return;
 const r=results[active];if(!r?.ok)return;
 const ids=[...new Set(r.players.filter(Boolean).map(p=>p.id))].filter(id=>!Object.hasOwn(relationCache,id)&&!relationFailed.has(id));
 if(!ids.length)return;
 relationBusy=true;
 $("sqBonusNote").textContent+=" · 공식 자격 조회 중";
 const work=async()=>{while(ids.length){if(!flags().team)return;const id=ids.shift();try{
   const response=await fetch("/api/player-teamcolors?spid="+encodeURIComponent(id),{signal:AbortSignal.timeout(20000)});
   if(!response.ok)throw Error("조회 실패");
   const j=await response.json();if(+j.spid!==id||!Array.isArray(j.items))throw Error("응답 형식 오류");
   relationCache[id]=j.items.filter(x=>Number.isInteger(+x.id)&&+x.id>0);
 }catch(e){relationFailed.add(id)}}};
 try{await Promise.all(Array.from({length:Math.min(3,ids.length)},work))}finally{relationBusy=false;refreshBonusView()}
}
const bonusLabel=k=>k==="all"?"전체 능력치":STATS[k]||k;
const effectsText=stats=>Object.entries(stats||{}).map(([k,v])=>bonusLabel(k)+" +"+v).join(" · ");
function showBonuses(r,projection){
 const f=flags(),names={club:"소속",feature:"관계·특성",grade:"강화"};
 $("sqColorList").innerHTML=(f.adapt&&projection.adapt?'<div class="sq-color"><b>적응도 5단계</b><span>전체 능력치 +'+projection.adapt+'</span></div>':"")+
 (f.team?projection.applied.map(t=>'<div class="sq-color"><small>'+names[t.kind]+'</small><b>'+esc(t.name)+' · '+t.level+'단계</b><span>'+t.count+'명 충족 / '+t.need+'명 필요 · '+t.applied+'명 적용</span><span>'+esc(effectsText(t.stats))+'</span></div>').join(""):"")||'<span class="sq-note">표시할 보너스 없음</span>';
 const notes=[];
 if(bonusState!=="ready")notes.push(bonusState==="loading"?"보너스 규칙 조회 중":"보너스 규칙 데이터 조회 실패");
 if(f.adapt&&!projection.adapt)notes.push("적응도 공식 규칙 미확인");
 if(f.team){
   notes.push("공식 수집 단계만 계산 · 소속 후보 및 선발 인원 기준 · 게임 내 해금 여부 별도");
   notes.push("관계·특성 자격 확인 "+projection.checked+"/"+projection.total+"명"+(relationBusy?" · 조회 중":""));
   if(projection.checked<projection.total)notes.push("미확인 선수의 관계·특성 효과는 제외");
 }
 notes.push("OVR은 전체 능력치 증가분만 합산; 개별 보너스는 상세 스탯에 반영");
 $("sqBonusNote").textContent=notes.join(" / ");
 $("sqBonusRetry").hidden=!f.team||!r.players.some(p=>p&&relationFailed.has(p.id));
}
function showStatMatrix(r,projection){
 const ps=r.players,keys=manifest.stats||[];
 $("sqStatMatrix").innerHTML="<thead><tr><th>능력치</th>"+ps.map(p=>"<th>"+(p?esc(p.pos+" "+p.name)+"<small>"+esc(p.season)+" "+p.grade+"강</small>":"—")+"</th>").join("")+"</tr></thead><tbody>"+keys.map((k,j)=>"<tr><th>"+esc(STATS[k]||k)+"</th>"+ps.map((p,i)=>{
   if(!p)return "<td>—</td>";
   const v=B.statValue(p.stats?.[j],k,E.BONUS[p.grade],projection.per[i]),base=B.statValue(p.stats?.[j],k,E.BONUS[p.grade],null);
   return v==null?"<td>—</td>":"<td>"+v+(v>base?'<small class="sq-stat-plus">+'+(v-base)+'</small>':"")+"</td>";
 }).join("")+"</tr>").join("")+"</tbody>";
}
$("sqAdapt").addEventListener("change",refreshBonusView);
$("sqTC").addEventListener("change",refreshBonusView);
$("sqBonusRetry").addEventListener("click",()=>{for(const p of results[active]?.players||[])if(p)relationFailed.delete(p.id);refreshBonusView()});
fetch("/assets/squad-data/bonuses.json?v="+encodeURIComponent(ver)).then(r=>{if(!r.ok)throw Error("규칙 조회 실패");return r.json()}).then(j=>{if(!Array.isArray(j.teams))throw Error("규칙 형식 오류");bonusRules=j;bonusState="ready";refreshBonusView()}).catch(()=>{bonusState="failed";refreshBonusView()});

const status=(s,bad=false)=>{$("sqStatus").textContent=s;$("sqStatus").classList.toggle("sq-error",bad)};
const money=n=>{const p=[];for(const [u,k] of [[1e12,"조"],[1e8,"억"],[1e4,"만"]]){const v=Math.floor(n/u);if(v)p.push(v.toLocaleString("ko-KR")+k);n%=u}if(n||!p.length)p.push(n.toLocaleString("ko-KR"));return p.slice(0,2).join(" ")+" BP"};
function fields(){
 const preset=$("sqGrades").value;
 const grades=preset==="custom"?E.gradeRange(Number($("sqGradeMin").value),Number($("sqGradeMax").value)):E.gradeRange(({silver:5,gold:8,platinum:11})[preset],13);
 const teamName=$("sqTeam").value.trim(),team=!teamName||teamName==="소속 제한 없음"?0:selectedTeam?.name===teamName?selectedTeam.id:manifest?.teams.find(t=>t.name===teamName)?.id;
 return {...(gameMode()==="manager"?{game:"manager"}:{}),budget:Math.round(Number($("sqBudget").value.replace(/,/g,""))),salary:Number($("sqSalary").value),team:team??-1,formation:$("sqFormation").value,style:gameMode()==="manager"?"balanced":$("sqStyle").value,roles:Object.fromEntries(["ST","W","CAM","CM","CDM","CB","FB"].map(k=>[k,$("sqRole"+k).value])),traitMode:$("sqTraitMode").value,grades}
}
function busy(on){document.querySelectorAll("#squad button,#squad input,#squad select").forEach(el=>el.disabled=on);if(!on&&!manifest)$("sqRun").disabled=true}
function clearOutput(){results={};currentOpts=null;closePicker();$("sqOutput").hidden=true}
function lockView(){
 const pos=FORM[$("sqFormation").value]||[];
 $("sqLocks").innerHTML=Object.entries(locks).map(([i,p])=>'<button type="button" data-unlock="'+esc(i)+'">'+esc(pos[i])+" · "+esc(p.name||p.id)+" "+esc(p.grade)+"강 ×</button>").join("");
}
function validOpts(o){return o&&Number.isSafeInteger(o.budget)&&o.budget>0&&o.budget<=9e15&&Number.isInteger(o.salary)&&o.salary>=11&&o.salary<=315&&FORM[o.formation]&&E.MANAGER_FORMATIONS.includes(o.formation)===(o.game==="manager")&&Object.hasOwn(HINT,o.style)&&Array.isArray(o.grades)&&o.grades.length&&o.grades.every(g=>Number.isInteger(g)&&g>=1&&g<=13)&&(!o.team||manifest.teams.some(t=>t.id===o.team))}
function applyOpts(o){
 if(!validOpts(o))throw Error("저장된 설정이 현재 데이터와 맞지 않습니다.");
 $("sqBudget").value=String(o.budget);budgetHint();$("sqSalary").value=String(o.salary);selectedTeam=o.team?manifest.teams.find(t=>t.id===o.team)||null:null;$("sqTeam").value=selectedTeam?.name||"";setGame(o.game,o.formation);$("sqStyle").value=o.style;for(const k of ["ST","W","CAM","CM","CDM","CB","FB"])$("sqRole"+k).value=o.roles?.[k]||"balanced";$("sqTraitMode").value=o.traitMode||"prefer";
 const min=Math.min(...o.grades),max=Math.max(...o.grades);$("sqGrades").value=max===13&&[5,8,11].includes(min)&&o.grades.length===14-min?({5:"silver",8:"gold",11:"platinum"})[min]:"custom";$("sqGradeMin").value=String(min);$("sqGradeMax").value=String(max);gradeHint();
}
function loading(show,t=null,detail=""){
 const el=$("sqLoading");el.hidden=!show;if(!show)return;
 $("sqLoadingTitle").textContent=t?.replace?"대체 선수를 찾고 있습니다":"스쿼드를 추천하고 있습니다";
 $("sqLoadingText").textContent=detail||"선수 후보 데이터를 불러오는 중…";
 $("sqLoadingProgress").max=t?.modes.length||3;$("sqLoadingProgress").value=0;
}
function request(opts,modes,ls,bs={},replace=false){
 closeTeamList();
 if(!manifest||!validOpts(opts)){status("입력 조건을 확인해 주세요.",true);return}
 if(task||slotBusy)return;closePicker();
 if(!worker){try{worker=new Worker("/assets/js/squad-worker.js?v="+encodeURIComponent(ver));worker.onmessage=receive;worker.onerror=()=>{if(task)window.FGMetric?.('squad_generate','error',Date.now()-task.started);task=null;loading(false);worker.terminate();worker=null;busy(false);status("추천 작업이 중단됐습니다. 다시 시도해 주세요.",true)}}catch(e){status("브라우저가 추천 작업을 지원하지 않습니다.",true);return}}
 const id=++requestId;task={id,opts,modes,replace,started:Date.now()};busy(true);loading(true,task);if(!replace)$("sqOutput").hidden=true;status("추천 작업 진행 중…");if(!replace)requestAnimationFrame(()=>{$("sqLoading").scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"})});
 worker.postMessage({id,opts,modes,locks:ls,bans:bs});
}
function receive(e){
 const t=task;if(!t||e.data.id!==t.id)return;
 if(e.data.progress){const p=e.data.progress;$("sqLoadingText").textContent=(p.retry?"후보 확대 재탐색 · ":"추천 중 · ")+(MODES[p.mode]||"선수 데이터")+" ("+p.index+"/"+p.total+")";$("sqLoadingProgress").value=p.done??0;return}
 task=null;loading(false);busy(false);
 if(e.data.error){window.FGMetric?.('squad_generate','error',Date.now()-t.started);status(e.data.error,true);return}
 const next=e.data.results;window.FGMetric?.('squad_generate',Object.values(next||{}).some(r=>r.ok)?'ok':'empty',Date.now()-t.started);
 if(t.replace){
   const r=next[t.modes[0]];if(!r.ok){status(r.reason,true);return}
   results={...results,[t.modes[0]]:r};
 }else{results=next;currentOpts=t.opts;active=results.balanced?.ok?"balanced":Object.keys(results).find(k=>results[k].ok)||Object.keys(results)[0]}
 const failures=Object.entries(next).filter(([k,r])=>!r.ok).map(([k,r])=>MODES[k]+": "+r.reason);
 const shared=Object.values(next).some(r=>r.sharedFallback);status(failures.length?failures.join(" / "):shared?"추천 완료 · 조건 내 동일 조합이 포함되어 있습니다.":"추천 완료 · 예산 및 급여 조건 검증 통과",!!failures.length);render();if(!t.replace)$("sqOutput").scrollIntoView({block:"start",behavior:"instant"});
}
const quietTag=p=>p.quiet?'<i class="quiet-tag" data-quiet="buy" role="button" tabindex="0">거래 드묾</i>':"";
const lockIcon='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/></svg>';
const isLocked=(i,p)=>locks[i]?.id===p.id&&locks[i]?.grade===p.grade;
const photo=p=>'<img alt="" loading="lazy" src="'+img+'playersAction/p'+p.id+'.png" data-fallback="'+img+'players/p'+p.pid+'.png">';
const gradeChip=g=>'<i class="sq-chip sq-chip-'+(g>10?"platinum":g>7?"gold":g>4?"silver":g>1?"bronze":"base")+'">'+g+'</i>';
const shortMoney=n=>n>=1e12?(n/1e12).toFixed(1).replace(/\.0$/,"")+"조":n>=1e8?(n>=1e10?Math.round(n/1e8).toLocaleString("ko-KR"):(n/1e8).toFixed(1).replace(/\.0$/,""))+"억":n>=1e4?Math.round(n/1e4).toLocaleString("ko-KR")+"만":n.toLocaleString("ko-KR");
/* 공식 시즌 이미지. 없거나 못 불러오면 시즌 이름을 글자로 보여 줘요. */
const seasonText=s=>'<i class="sq-season-text">'+esc(s)+'</i>';
const seasonBadge=p=>{const u=manifest?.seasons?.[Math.floor(p.id/1000000)];return u?'<img class="sq-season" src="'+esc(u)+'" alt="'+esc(p.season)+'" title="'+esc(p.season)+'" data-season="'+esc(p.season)+'">':seasonText(p.season)};
function bindPhotos(root){root.querySelectorAll("img").forEach(el=>el.addEventListener("error",()=>{if(el.dataset.season){el.outerHTML=seasonText(el.dataset.season);return}if(el.dataset.fallback){el.src=el.dataset.fallback;delete el.dataset.fallback}else el.style.visibility="hidden"}))}
/* 선수 이름 아래 신특: 원래 가진 것, 그리고 감독모드에서 8강에 새로 달면 좋은 것(추천) */
const traitLine=(p,pos)=>{
 const own=E.NEW_TRAITS.filter(t=>p.traits?.includes(t)).map(t=>t.replace("GK ","")),add=currentOpts.game==="manager"?E.managerBuild(pos,p.traits).grade8.replace("GK ",""):"";
 return '<span class="sq-token-traits">'+own.map(t=>"<i>"+esc(t)+"</i>").join("")+(add?'<i class="sq-trait-add">추천 '+esc(add)+"</i>":own.length?"":'<i class="sq-trait-none">신특 없음</i>')+"</span>";
};
let sheetSlot=null;
function fillSheet(projection){
 const i=sheetSlot,p=results[active]?.players?.[i];if(!p){closeSheet();return}
 const pos=FORM[currentOpts.formation][i],locked=isLocked(i,p),foot=p.foot?.l&&p.foot?.r?(p.foot.l===p.foot.r?"양발":p.foot.l>p.foot.r?"왼발":"오른발")+" "+p.foot.l+"/"+p.foot.r:"";
 const facts=[["OVR",projection.per[i].ovr],["급여",p.pay],["키",p.height?p.height+"cm":"—"],["주발",foot||"—"]];
 $("sqSheetBody").innerHTML='<div class="sq-sheet-head">'+photo(p)+'<div><small>'+esc(pos)+(p.natural&&p.natural!==pos?" · "+esc(p.natural)+" 카드":"")+'</small><h2 id="sqSheetName">'+esc(p.name)+'</h2><span>'+seasonBadge(p)+'</span></div><button type="button" class="sq-sheet-close" data-sheet-close aria-label="닫기">×</button></div><dl class="sq-sheet-facts">'+facts.map(([k,v])=>"<div><dt>"+k+"</dt><dd>"+esc(v)+"</dd></div>").join("")+'</dl>'+(p.matched?.length?'<div class="sq-sheet-traits">'+p.matched.map(x=>"<span>"+esc(x)+"</span>").join("")+"</div>":"")+(currentOpts.game==="manager"?'<dl class="sq-build-list"><div><dt>보유 신특</dt><dd>'+(esc(E.NEW_TRAITS.filter(t=>p.traits?.includes(t)).join(" · "))||"없음")+"</dd></div>"+(p.used?'<div><dt>랭커 사용</dt><dd>상위 120명 중 '+p.used+'명</dd></div>':"")+buildRows(E.managerBuild(pos,p.traits))+"</dl>":"")+'<div class="sq-sheet-price"><label>강화<select data-grade-slot="'+i+'">'+Array.from({length:13},(_,j)=>{const g=j+1,ok=Number.isSafeInteger(p.prices?.[j])&&p.prices[j]>0;return '<option value="'+g+'"'+(g===p.grade?" selected":"")+(ok?"":" disabled")+">"+g+"강"+(ok?" · "+shortMoney(p.prices[j]):" (시세 없음)")+"</option>"}).join("")+'</select></label><b>'+money(p.price)+'</b>'+quietTag(p)+'</div><p class="sq-sheet-note" id="sqSheetNote" role="status"></p><div class="sq-sheet-tools"><button type="button" data-swap="'+i+'"'+(locked?" disabled":"")+'>교체</button><button type="button" data-lock="'+i+'" aria-pressed="'+locked+'">'+(locked?"고정 해제":"고정")+'</button><button type="button" data-remove="'+i+'">빼기</button></div>';
 bindPhotos($("sqSheetBody"));
}
/* 감독모드에서만: 상위 120명이 실제로 장착한 특성·훈련코치와 팀 전술 */
const buildRows=b=>[["5강 특성 추천",b.grade5],["8강 신특 추천",b.grade8],["11강 신특 추천",b.grade11],["훈련코치 추천",b.coach.join(" · ")]].map(([k,v])=>"<div><dt>"+k+"</dt><dd>"+esc(v)+"</dd></div>").join("");
function showBuild(r){
 const on=currentOpts.game==="manager"&&r?.ok;$("sqBuild").hidden=!on;if(!on)return;
 $("sqTactics").innerHTML=E.MANAGER_TACTICS.map(([k,v])=>"<div><dt>"+k+"</dt><dd>"+v+"</dd></div>").join("");
 // 세팅이 같은 자리는 한 줄로 묶어요. 선수별 세팅은 선수를 누르면 나와요.
 const groups=new Map();
 r.players.forEach((p,i)=>{if(!p)return;const pos=FORM[currentOpts.formation][i],b=E.managerBuild(pos,p.traits),k=JSON.stringify(b),g=groups.get(k)||{b,pos:[]};if(!g.pos.includes(pos))g.pos.push(pos);groups.set(k,g)});
 $("sqBuildRows").innerHTML=[...groups.values()].map(({b,pos})=>'<li><b>'+pos.join(" ")+'</b><span>'+esc([b.grade5,b.grade8,b.grade11].join(" · "))+'</span><span>'+esc(b.coach.join(" · "))+"</span></li>").join("");
}
function openSheet(i){sheetSlot=i;const r=results[active];fillSheet(B.project(r.players,bonusRules,relationCache,currentOpts.team,flags()));if(!$("sqSheet").open)$("sqSheet").showModal()}
function closeSheet(){const i=sheetSlot;sheetSlot=null;if($("sqSheet").open)$("sqSheet").close();if(i!==null)$("sqPitch").querySelector('[data-open="'+i+'"],[data-add="'+i+'"]')?.focus({preventScroll:true})}
function render(){
 $("sqOutput").hidden=false;
 $("sqModes").innerHTML=Object.entries(results).map(([k,r])=>'<button type="button" data-mode="'+k+'" aria-pressed="'+(active===k)+'">'+MODES[k]+(r.ok?(r.sharedFallback?" · 공통 조합":""):" · 조합 없음")+"</button>").join("");
 const r=results[active];
 if(!r?.ok){$("sqBuild").hidden=true;$("sqSummary").textContent=r?.reason||"추천 결과 없음";$("sqPitch").innerHTML="";$("sqStatMatrix").innerHTML="";$("sqColorList").innerHTML="";$("sqBonusNote").textContent="";$("sqSave").disabled=$("sqShare").disabled=$("sqCloudSave").disabled=true;if($("sqBoardShare"))$("sqBoardShare").disabled=true;return}
 $("sqSave").disabled=$("sqShare").disabled=false;
 const o=currentOpts, filled=r.players.filter(Boolean),complete=filled.length===11;
 const projection=B.project(r.players,bonusRules,relationCache,o.team,flags());
 const avg=filled.length?projection.per.filter(Boolean).reduce((s,p)=>s+p.ovr,0)/filled.length:0;
 showBonuses(r,projection);showStatMatrix(r,projection);
 $("sqSave").disabled=$("sqShare").disabled=$("sqCloudSave").disabled=!complete;if($("sqBoardShare"))$("sqBoardShare").disabled=!complete;
 $("sqSummary").innerHTML="<div><span>선수 구매가 합계</span><b>"+money(r.price)+"</b><small>잔여 "+money(o.budget-r.price)+"</small></div><div><span>급여 합계</span><b>"+r.pay+" / "+o.salary+"</b><small>"+(r.pay===o.salary?"급여 상한 달성":"잔여 "+(o.salary-r.pay))+"</small></div><div><span>평균 포지션 OVR</span><b>"+(filled.length?avg.toFixed(1):"—")+"</b><small>"+filled.length+" / 11명 · 선택 보너스 반영</small></div>";
 // 경기장에는 사진·OVR·강화·이름·가격만. 나머지는 선수를 누르면 열리는 창(openSheet)에 있어요.
 $("sqPitch").innerHTML=LINES[o.formation].map(line=>'<div class="sq-row">'+line.map(i=>{
   const p=r.players[i],pos=FORM[o.formation][i];
   if(!p)return '<button type="button" class="sq-token sq-token-empty" data-add="'+i+'" aria-label="'+pos+' 선수 검색"><span class="sq-photo">＋</span><span class="sq-token-name">'+pos+'</span></button>';
   const ovr=projection.per[i].ovr,locked=isLocked(i,p);
   return '<button type="button" class="sq-token" data-open="'+i+'" aria-haspopup="dialog" aria-label="'+esc(pos+" "+p.name+" "+p.season+" "+p.grade+"강 OVR "+ovr+" "+money(p.price)+(locked?" 고정됨":"")+(p.quiet?" 거래 드묾":""))+'"><span class="sq-photo">'+photo(p)+'<span class="sq-ovr"><b>'+ovr+'</b><small>'+pos+'</small></span>'+gradeChip(p.grade)+(locked?'<span class="sq-locked">'+lockIcon+'</span>':'')+'</span><span class="sq-token-name">'+seasonBadge(p)+'<span>'+esc(p.name)+'</span></span><span class="sq-token-price'+(p.quiet?' sq-token-quiet':'')+'">'+shortMoney(p.price)+'</span>'+traitLine(p,pos)+'</button>';
 }).join("")+"</div>").join("");
 bindPhotos($("sqPitch"));showBuild(r);
 if($("sqSheet").open)fillSheet(projection);

 lockView();
 if(flags().team)void loadRelations();
}
function saved(){
 const r=results[active];if(!r?.ok||r.players.some(p=>!p))return null;
 return {schema:1,opts:currentOpts,mode:active,players:r.players.map(p=>({id:p.id,grade:p.grade,name:p.name,pos:p.pos}))};
}
function restore(s){
 if(s?.schema!==1||!Array.isArray(s.players)||s.players.length!==11)throw Error("스쿼드 저장 형식이 올바르지 않습니다.");
 applyOpts(s.opts);
 if(!s.players.every((p,i)=>Number.isSafeInteger(p.id)&&p.id>0&&Number.isInteger(p.grade)&&p.grade>=1&&p.grade<=13&&p.pos===FORM[s.opts.formation][i]))throw Error("선수 정보가 올바르지 않습니다.");
 locks=Object.fromEntries(s.players.map((p,i)=>[i,{id:p.id,grade:p.grade,name:String(p.name||p.id).slice(0,80),manual:true}]));lockView();clearOutput();request(fields(),Object.keys(MODES),locks);
}
$("sqForm").addEventListener("submit",e=>{e.preventDefault();request(fields(),Object.keys(MODES),locks)});
$("sqGame").addEventListener("change",()=>{setGame(gameMode());locks={};lockView();clearOutput();status((gameMode()==="manager"?"감독모드":"공식경기")+" 기준으로 추천합니다.")});
$("sqFormation").addEventListener("change",()=>{locks={};lockView();clearOutput();status("포메이션 변경 · 고정 선수를 초기화했습니다.")});
["sqBudget","sqSalary","sqStyle","sqGrades","sqGradeMin","sqGradeMax","sqTraitMode","sqRoleST","sqRoleW","sqRoleCAM","sqRoleCM","sqRoleCDM","sqRoleCB","sqRoleFB"].forEach(id=>$(id).addEventListener("change",()=>{gradeHint();clearOutput();status("조건이 변경되었습니다. 다시 추천해 주세요.")}));
$("sqModes").addEventListener("click",e=>{const b=e.target.closest("[data-mode]");if(b&&!slotBusy){closePicker();active=b.dataset.mode;render()}});
$("sqLocks").addEventListener("click",e=>{const b=e.target.closest("[data-unlock]");if(b){delete locks[b.dataset.unlock];lockView();if(!$("sqOutput").hidden)render()}});
const teamInput=$("sqTeam"),teamList=$("sqTeamList"),teamToggle=$("sqTeamToggle");
let selectedTeam=null,teamOptions=[],teamCursor=-1;
const teamNorm=s=>String(s||"").toLowerCase().replace(/\s+/g,"");
function closeTeamList(){teamList.hidden=true;teamInput.setAttribute("aria-expanded","false");teamInput.removeAttribute("aria-activedescendant");teamCursor=-1}
function showTeamList(all=false){
 if(!manifest||teamInput.disabled)return;
 const q=all?"":teamNorm(teamInput.value);
 const ts=manifest.teams.filter(t=>t.cards>=11);
 teamOptions=[{id:0,name:"소속 제한 없음",kind:"all"},...ts].filter(t=>!q||teamNorm(t.name).includes(q)).slice(0,120);
 teamCursor=-1;teamInput.removeAttribute("aria-activedescendant");
 teamList.innerHTML=teamOptions.length?teamOptions.map((t,i)=>'<button type="button" role="option" id="sqTeamOpt'+i+'" data-team-index="'+i+'" aria-selected="'+(t.id===(selectedTeam?.id||0))+'"><span>'+esc(t.name)+'</span><small>'+(t.kind==="nation"?"국가":t.kind==="club"?"클럽":t.kind==="season"?"시즌":"전체")+'</small></button>').join(""):'<p class="sq-note">검색 결과가 없습니다.</p>';
 teamList.hidden=false;teamInput.setAttribute("aria-expanded","true");
}
function chooseTeam(t){
 if(!t)return;
 const old=selectedTeam?.id||0;selectedTeam=t.id?t:null;teamInput.value=t.id?t.name:"";closeTeamList();
 if(old!==t.id||currentOpts&&currentOpts.team!==t.id){locks={};lockView();clearOutput();status("팀컬러가 변경되었습니다. 다시 추천해 주세요.")}
}
teamInput.addEventListener("focus",()=>{teamInput.select();showTeamList(true)});
teamInput.addEventListener("click",()=>{if(teamList.hidden)showTeamList(true)});
teamInput.addEventListener("input",()=>showTeamList());
teamInput.addEventListener("keydown",e=>{
 if(e.key==="Escape"){closeTeamList();return}
 if(e.key==="ArrowDown"||e.key==="ArrowUp"){
   e.preventDefault();if(teamList.hidden)showTeamList(true);
   if(!teamOptions.length)return;
   teamCursor=teamCursor<0?(e.key==="ArrowDown"?0:teamOptions.length-1):(teamCursor+(e.key==="ArrowDown"?1:-1)+teamOptions.length)%teamOptions.length;
   teamList.querySelectorAll("[role=option]").forEach((x,i)=>x.classList.toggle("sq-team-active",i===teamCursor));
   const el=$("sqTeamOpt"+teamCursor);teamInput.setAttribute("aria-activedescendant",el.id);el.scrollIntoView({block:"nearest"});return;
 }
 if(e.key==="Enter"&&!teamList.hidden){e.preventDefault();if(teamCursor>=0)chooseTeam(teamOptions[teamCursor]);else if(teamOptions.length===1)chooseTeam(teamOptions[0])}
});
teamList.addEventListener("pointerdown",e=>{if(e.target.closest("[data-team-index]"))e.preventDefault()});
teamList.addEventListener("click",e=>{const b=e.target.closest("[data-team-index]");if(b)chooseTeam(teamOptions[Number(b.dataset.teamIndex)])});
teamToggle.addEventListener("click",()=>{if(!teamList.hidden){closeTeamList();return}teamInput.focus();showTeamList(true)});
document.addEventListener("pointerdown",e=>{if(!e.target.closest(".sq-team-wrap"))closeTeamList()});
teamInput.addEventListener("blur",e=>{if(!e.relatedTarget?.closest(".sq-team-wrap"))closeTeamList()});
function gradeHint(){
 $("sqGradeRange").hidden=$("sqGrades").value!=="custom";
}
let pickerSession=0,pickerReturn=null,typing=null;
function resetPicker(){pickerSlot=null;pickerCandidates=[];recoCandidates=[];pickerSeq++;pickerSession++;clearTimeout(typing)}
function closePicker(){
 const dialog=$("sqPicker"),back=pickerReturn;pickerReturn=null;resetPicker();
 if(dialog.open){dialog.close();if(back&&document.contains(back))back.focus({preventScroll:true})}
}
async function loadPosition(pos){
 const names=E.sources(pos,currentOpts);return E.mergeRows(await Promise.all(names.map(loadCatalog)),names);
}
function loadCatalog(pos){
 if(!catalogCache.has(pos))catalogCache.set(pos,fetch("/assets/squad-data/"+encodeURIComponent(pos)+".json?v="+encodeURIComponent(ver)).then(r=>{if(!r.ok)throw Error("포지션 선수 데이터를 불러오지 못했습니다.");return r.json()}).catch(e=>{catalogCache.delete(pos);throw e}));
 return catalogCache.get(pos);
}
function applyPlayer(i,c,lock=false){
 const r=results[active];if(!r?.ok)return false;
 const players=r.players.slice();players[i]=c;
 const filled=players.filter(Boolean),price=filled.reduce((n,p)=>n+p.price,0),pay=filled.reduce((n,p)=>n+p.pay,0);
 if(!Number.isSafeInteger(price)||price>currentOpts.budget||pay>currentOpts.salary||new Set(filled.map(p=>p.pid)).size!==filled.length||filled.some(p=>!Number.isInteger(p.grade)||p.grade<1||p.grade>13||!Number.isSafeInteger(p.price)||p.price<=0||!Number.isSafeInteger(p.pay)||p.pay<=0||(currentOpts.team&&!p.teams.includes(currentOpts.team))))return false;
 if(c&&lock)locks[i]={id:c.id,grade:c.grade,name:c.name,manual:true};else delete locks[i];
 results[active]={...r,players,price,pay};
 closePicker();render();return true;
}
function pickerRows(list,attr){
 return list.map((p,j)=>'<tr><td><div class="sq-search-player"><img loading="lazy" alt="" src="'+img+'playersAction/p'+p.id+'.png"><div><b>'+esc(p.name)+'</b><small>'+seasonBadge(p)+'</small>'+(p.weakAlternative?'<small class="sq-weaker">상대적으로 낮은 OVR</small>':'')+quietTag(p)+'</div></div></td><td>'+p.grade+'강</td><td>'+p.ovr+'</td><td>'+p.pay+'</td><td>'+money(p.price)+'</td><td><button type="button" '+attr+'="'+j+'">선택</button></td></tr>').join("");
}
async function showPicker(i,trigger){
 window.FGUsage?.("squad_picker");
 closePicker();const r=results[active],opts=currentOpts;if(!r?.ok||!opts)return;
 pickerSlot=i;pickerReturn=trigger||null;const old=r.players[i],session=++pickerSession;
 $("sqPickerTitle").textContent=FORM[opts.formation][i]+(old?" · "+old.name+" 교체":" · 선수 추가");
 $("sqPickerBudget").textContent="사용 가능 "+money(opts.budget-r.price+(old?.price||0))+" · 급여 "+(opts.salary-r.pay+(old?.pay||0))+" · 다른 선수 유지";
 $("sqPlayerQuery").value="";$("sqPlayerResults").innerHTML="";$("sqPickerNote").textContent="선수명 또는 시즌을 입력해 검색하세요.";
 $("sqRecoResults").innerHTML="";$("sqRecoNote").textContent="AI 추천 후보를 찾는 중입니다…";
 $("sqPicker").showModal();$("sqPickerClose").focus();
 try{
   const rows=await loadPosition(FORM[opts.formation][i]);if(session!==pickerSession)return;
   recoCandidates=E.alternatives(rows,manifest,opts,active,r.players,i,"",true);
   $("sqRecoResults").innerHTML=pickerRows(recoCandidates,"data-reco");bindPhotos($("sqRecoResults"));
   $("sqRecoNote").textContent=recoCandidates.length>=5?"조건에 맞는 추천 선수 "+recoCandidates.length+"명 · 강화 적용 OVR 기준":recoCandidates.length?"조건에 맞는 서로 다른 선수 "+recoCandidates.length+"명만 확인됩니다. 나머지 선수는 유지됩니다.":"현재 조건을 만족하는 대체 선수가 없습니다. 직접 검색하거나 조건을 조정해 주세요.";
 }catch(e){if(session===pickerSession)$("sqRecoNote").textContent=e.message}
}
async function searchPicker(){
 const i=pickerSlot,r=results[active],opts=currentOpts;if(i===null||!r?.ok)return;
 const seq=++pickerSeq,query=$("sqPlayerQuery").value.trim();
 $("sqPlayerResults").innerHTML="";pickerCandidates=[];
 if(!query){$("sqPickerNote").textContent="선수명 또는 시즌을 입력해 검색하세요.";return}
 $("sqPickerNote").textContent="조건에 맞는 선수를 검색 중입니다…";
 try{
   const rows=await loadPosition(FORM[opts.formation][i]);if(seq!==pickerSeq)return;
   pickerCandidates=E.manualSearch(rows,manifest,opts,active,r.players,i,query);
   $("sqPlayerResults").innerHTML=pickerCandidates.map((p,j)=>'<button type="button" class="sq-manual-card" data-pick="'+j+'"><img loading="lazy" alt="" src="'+img+'playersAction/p'+p.id+'.png"><span><b>'+esc(p.name)+'</b><small>'+seasonBadge(p)+'</small></span><span class="sq-manual-pay">급여 '+p.pay+'</span></button>').join("");bindPhotos($("sqPlayerResults"));
   $("sqPickerNote").textContent=pickerCandidates.length?"시즌별 카드 "+pickerCandidates.length+"개 · 선택하면 1강으로 추가됩니다.":"1강 시세와 남은 예산·급여·팀컬러·포지션 조건을 충족하는 카드가 없습니다.";
 }catch(e){if(seq===pickerSeq)$("sqPickerNote").textContent=e.message}
}
function onRosterClick(e){
 const b=e.target.closest("[data-open],[data-lock],[data-swap],[data-remove],[data-add]"),r=results[active];if(!b||!r?.ok||task||slotBusy)return;
 const i=Number(b.dataset.lock??b.dataset.swap??b.dataset.remove??b.dataset.add??b.dataset.open),p=r.players[i];if(!Number.isInteger(i)||i<0||i>10)return;
 if(b.hasAttribute("data-add")){showPicker(i,b);return}
 if(!p)return;
 if(b.hasAttribute("data-open")){openSheet(i);return}
 if(b.hasAttribute("data-lock")){if(locks[i]?.id===p.id&&locks[i]?.grade===p.grade)delete locks[i];else locks[i]={id:p.id,grade:p.grade,name:p.name,manual:true};render();return}
 closeSheet();
 if(b.hasAttribute("data-remove")){if(applyPlayer(i,null)){status(p.name+" 삭제 · 빈 포지션에 직접 선수를 넣어 주세요.");showPicker(i,$("sqPitch").querySelector('[data-add="'+i+'"]'))}return}
 if(locks[i]?.id===p.id&&locks[i]?.grade===p.grade)return;
 showPicker(i,$("sqPitch").querySelector('[data-open="'+i+'"]'));
}
$("sqPitch").addEventListener("click",onRosterClick);
$("sqSheet").addEventListener("click",e=>{if(e.target===$("sqSheet")||e.target.closest("[data-sheet-close]"))closeSheet();else onRosterClick(e)});
$("sqSheet").addEventListener("cancel",e=>{e.preventDefault();closeSheet()});
$("sqSheet").addEventListener("change",e=>{
 const fail=text=>{status(text,true);$("sqSheetNote").textContent=text};
 const el=e.target.closest("[data-grade-slot]"),r=results[active];if(!el||!r?.ok||task||slotBusy)return;
 const i=Number(el.dataset.gradeSlot),p=r.players[i],grade=Number(el.value);if(!p)return;
 const c=E.changeGrade(p,grade),locked=locks[i]?.id===p.id&&locks[i]?.grade===p.grade;
 if(!c){el.value=String(p.grade);fail("해당 강화 단계의 실제 시세를 확인할 수 없습니다.");return}
 if(!applyPlayer(i,c,locked)){el.value=String(p.grade);fail("예산을 넘어서 바꿀 수 없습니다.");return}
 status(p.name+" "+p.grade+"강 → "+grade+"강 변경 완료");
 $("sqSheet").querySelector("[data-grade-slot]")?.focus({preventScroll:true});
});
$("sqPickerClose").addEventListener("click",closePicker);
$("sqPicker").addEventListener("cancel",e=>{e.preventDefault();closePicker()});
$("sqPicker").addEventListener("click",e=>{if(e.target===$("sqPicker"))closePicker()});
$("sqPlayerQuery").addEventListener("input",()=>{pickerSeq++;pickerCandidates=[];$("sqPlayerResults").innerHTML="";clearTimeout(typing);typing=setTimeout(searchPicker,180)});
function pickPlayer(e,attr,list){
 const b=e.target.closest("["+attr+"]");if(!b||pickerSlot===null)return;
 const i=pickerSlot,c=list[Number(b.getAttribute(attr))],old=results[active]?.players[i];
 if(c&&applyPlayer(i,c,false)){
   status((old?old.name+" → ":"")+c.name+" "+c.grade+"강 선택 완료 · 선수를 누르면 강화를 바꿀 수 있습니다.");
   $("sqPitch").querySelector('[data-open="'+i+'"]')?.focus({preventScroll:true});
 }else $("sqPickerNote").textContent="선수 추가 조건을 확인해 주세요.";
}
$("sqPlayerResults").addEventListener("click",e=>pickPlayer(e,"data-pick",pickerCandidates));
$("sqRecoResults").addEventListener("click",e=>pickPlayer(e,"data-reco",recoCandidates));
$("sqBoardShare")?.addEventListener("click",()=>{const s=saved();if(!s)return;try{localStorage.setItem("fg-squad-v1",JSON.stringify(s));location.assign("/board/?category=squad&compose=1")}catch(e){status(e.message,true)}});
$("sqCloudSave").addEventListener("click",async()=>{const s=saved();if(!s)return;try{const name=prompt("스쿼드 이름");if(!name)return;const r=await fetch("/api/community/squad",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,squad:s})});const j=await r.json();if(!r.ok)throw Error(j.message);status("내 스쿼드에 저장했습니다.")}catch(e){status("온라인 저장 실패: "+e.message,true)}});
$("sqSave").addEventListener("click",()=>{try{const s=saved();if(!s)return;localStorage.setItem(STORE,JSON.stringify(s));status("이 브라우저에 스쿼드를 저장했습니다.")}catch(e){status("저장 실패: "+e.message,true)}});
$("sqLoad").addEventListener("click",()=>{try{const s=JSON.parse(localStorage.getItem(STORE)||"null");if(!s)throw Error("저장된 스쿼드가 없습니다.");restore(s)}catch(e){status(e.message,true)}});
$("sqShare").addEventListener("click",async()=>{try{const s=saved();if(!s)return;const u=new URL("/squad/",window.FG_SITE_URL||location.origin);u.searchParams.set("s",JSON.stringify(s));if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(u.href);status("공유 주소를 복사했습니다.")}else{window.prompt("공유 주소를 복사하세요.",u.href)}}catch(e){status("공유 실패: "+e.message,true)}});
$("sqImport").addEventListener("click",()=>{try{
 const r=JSON.parse(sessionStorage.getItem(RECENT)||"null");if(!r?.players?.length)throw Error("같은 탭에서 전적 진단을 완료한 뒤 이용해 주세요.");
 const used=new Set(),pos=FORM[$("sqFormation").value],next={};
 for(let i=0;i<pos.length;i++){const p=r.players.find(x=>(x.pos===pos[i]||gameMode()==="manager"&&/^[LR]AM$/.test(pos[i])&&/^[LR]?AM$|^CAM$/.test(x.pos))&&!used.has(x.id%1000000)&&!x.review&&Number.isSafeInteger(x.id)&&Number.isInteger(x.grade)&&x.grade>=1&&x.grade<=13);if(p){used.add(p.id%1000000);next[i]={id:p.id,grade:p.grade,name:p.name}}}
 if(!Object.keys(next).length)throw Error("선택한 포메이션과 일치하는 유지 후보가 없습니다.");
 locks=next;lockView();clearOutput();status("최근 출전 선수 "+Object.keys(next).length+"명 고정 · 교체 검토 선수는 제외했습니다. 총 구단 예산 및 급여를 입력하고 추천하세요.")
 }catch(e){status(e.message,true)}});
$("sqBudget").addEventListener("input",budgetHint);budgetHint();gradeHint();busy(true);
fetch("/assets/squad-data/manifest.json?v="+encodeURIComponent(ver)).then(r=>{if(!r.ok)throw Error("선수 목록을 불러오지 못했습니다.");return r.json()}).then(m=>{
 if(m.schema!==2||!Object.values(m.positions||{}).some(n=>n>0))throw Error("실제 선수 수집 데이터가 아직 없습니다.");
 manifest=m;
 closeTeamList();
 busy(false);status("시세 수집 기준 "+(m.dateFrom||"미상")+" ~ "+(m.dateTo||"미상")+" · 조건을 선택해 주세요.");
 const params=new URLSearchParams(location.search);if(params.get("game")==="manager")setGame("manager");if(params.get("import")==="1")$("sqImport").click();const shared=params.get("s");if(shared&&shared.length<20000){try{restore(JSON.parse(shared))}catch(e){status(e.message,true)}}
}).catch(e=>{busy(false);status(e.message,true)});

function budgetHint(){const el=$("sqBudget"),raw=el.value.replace(/[^0-9]/g,"");el.value=raw.replace(/\B(?=(\d{3})+(?!\d))/g,",");let n=Number(raw);const parts=[];if(Number.isSafeInteger(n)){for(const [u,k] of [[1e12,"조"],[1e8,"억"],[1e4,"만"],[1000,"천"],[100,"백"],[10,"십"],[1,""]]){const q=Math.floor(n/u);if(q)parts.push(q.toLocaleString("ko-KR")+k);n%=u}}$("sqBudgetText").textContent=raw?(parts.join(" ")||"0")+" BP":""}
$("sqImage").addEventListener("click",async()=>{try{const r=results[active];if(!r?.ok||r.players.some(p=>!p))return;const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");const rows=LINES[currentOpts.formation];canvas.width=1200;canvas.height=220+rows.length*190;ctx.fillStyle="#175b46";ctx.fillRect(0,0,canvas.width,canvas.height);const txt=(s,x,y,size=24,color="#fff",weight=600)=>{ctx.font=weight+" "+size+"px sans-serif";ctx.fillStyle=color;ctx.fillText(String(s),x,y)};const logo=new Image();logo.src="/site/brand/logo-v2-dark.svg";try{await logo.decode();ctx.drawImage(logo,40,18,240,240*119/364)}catch{txt("피파고수",40,65,40)}txt("AI 스쿼드 · "+(E.isManager(currentOpts)?"감독모드 ":"")+E.LABELS[currentOpts.formation],40,125,34);txt(money(r.price)+"  |  급여 "+r.pay+"/"+currentOpts.salary,40,165,26);for(let ri=0;ri<rows.length;ri++){const count=rows[ri].length,w=Math.min(270,Math.floor(1120/count)-10);for(let i=0;i<count;i++){const p=r.players[rows[ri][i]],x=600+(i-(count-1)/2)*(w+10)-w/2,y=190+ri*190;ctx.fillStyle="#f1faf5";ctx.fillRect(x,y,w,174);txt(p.pos+" · "+p.ovr+"  |  "+p.pay,x+10,y+24,18,"#12674f");ctx.font="700 20px sans-serif";let line="",yy=y+50;for(const ch of p.name){if(ctx.measureText(line+ch).width>w-20&&line){txt(line,x+10,yy,20,"#16372e",700);yy+=22;line=""}line+=ch}txt(line,x+10,yy,20,"#16372e",700);txt(p.season+" · "+p.grade+"강",x+10,y+98,17,"#16372e");txt(p.foot?.l&&p.foot?.r?"왼 "+p.foot.l+" / 오 "+p.foot.r:"주발 미확인",x+10,y+120,16,"#16372e");ctx.save();ctx.beginPath();ctx.rect(x+8,y+125,w-16,23);ctx.clip();txt([...E.NEW_TRAITS.filter(t=>p.traits?.includes(t)),...(E.isManager(currentOpts)?["추천 "+E.managerBuild(p.pos,p.traits).grade8]:[])].join(" · ")||"신특 없음",x+10,y+143,16,"#12674f");ctx.restore();txt(money(p.price),x+10,y+165,16,"#16372e")}}txt("FIFAGOSU.COM",40,canvas.height-12,20);canvas.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="fifagosu-squad.png";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)},"image/png")}catch(e){status("이미지 저장 실패: "+e.message,true)}});

})();
