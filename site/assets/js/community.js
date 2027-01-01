(()=>{"use strict";
const $=id=>document.getElementById(id),root=document.querySelector(".fg-community");if(!root)return;
const screen=root.dataset.screen,api="/api/community/",policy="2026-11-v2",labels={all:"전체",popular:"인기글",free:"자유게시판",squad:"스쿼드 평가",review:"선수 후기",tips:"공략·팁",pack:"강화·득템"},prefixes={normal:"일반",question:"질문",answer:"답변",notice:"공지"};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const authorCheck=ok=>ok===true?'<span class="fc-verified" role="img" aria-label="인증된 운영 계정" title="인증된 운영 계정">✓</span>':"";
const catLevels=[[0,"0강냥",0],[30,"1강냥",1],[100,"3강냥",3],[500,"5강냥",5],[2000,"8강냥",8],[8000,"11강냥",11],[16000,"13강냥",13]];
const catIcon=r=>{if(!r||!Number.isInteger(r.level)||r.level<1||r.level>catLevels.length)return "";const grade=catLevels[r.level-1][2],label=grade+"강냥";return '<span class="fc-cat" title="'+esc(label+' · '+r.points+' 포인트')+'" role="img" aria-label="'+esc(label)+'"><img src="/assets/ranks/cat-'+grade+'.svg" alt="" width="28" height="28"></span>'};
const authorName=x=>catIcon(x.rank)+authorCheck(x.verified)+esc(x.nickname)+(x.automated?'<small class="fc-auto-label" title="자동 작성 콘텐츠">자동 작성</small>':"");
function rankPanel(r,nickname){if(!r)return;const el=$("fcRank");if(!el)return;el.hidden=false;const max=r.next===null,progress=max?100:Math.min(100,Math.max(0,(r.points-r.floor)/(r.next-r.floor)*100));el.innerHTML='<div class="fc-rank-summary">'+catIcon(r)+'<div class="fc-my-identity"><b>'+esc(nickname||"닉네임 미설정")+'</b><small>'+esc(r.name)+'</small></div><div class="fc-my-xp"><strong>'+r.points.toLocaleString()+'</strong><small>포인트</small></div></div><div class="fc-my-progress-label"><span>'+(max?'최고 등급 달성':'다음 등급까지 '+Math.max(0,r.next-r.points).toLocaleString()+' 포인트')+'</span><span>'+(max?'MAX':r.points.toLocaleString()+' / '+r.next.toLocaleString())+'</span></div><div class="fc-rank-track" role="progressbar" aria-label="다음 등급까지 진행률" aria-valuenow="'+Math.round(progress)+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+progress+'%"></i></div><details class="fc-rank-guide"><summary>등급 및 포인트 획득 방법</summary><p class="fc-my-xp-rules">게시글 +5 포인트 (하루 3개), 댓글 +1 포인트 (하루 8개), 받은 추천 글 +3 / 댓글 +2 포인트 (삭제·숨김·추천 취소 시 차감)<br>킥킥 미니게임: 첫 판 무료, 이후 참가 2 포인트 · 리프팅 최대 +100 포인트, 다른 게임 +12 포인트</p><div>'+catLevels.map(([points,name,grade],i)=>'<span>'+catIcon({level:i+1,name,points})+'<b>'+esc(name)+'</b><small>'+points.toLocaleString()+' 포인트</small></span>').join("")+'</div></details>'}
const date=n=>new Date(n*1000).toLocaleString("ko-KR"),status=(s,bad=false)=>{$("fcStatus").textContent=s;$("fcStatus").classList.toggle("fc-error",bad)};
async function get(path){const r=await fetch(api+path,{cache:"no-store"}),j=await r.json();if(!r.ok){const err=Error(j.message||"회원 서비스 준비 중입니다.");err.unavailable=j.enabled===false;throw err}return j}
async function post(path,b){const r=await fetch(api+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}),j=await r.json();if(!r.ok)throw Error(j.message||"요청 실패");return j}
const act=f=>async e=>{e?.preventDefault();try{await f(e)}catch(err){status(err.message,true)}};
const delegated=(selector,f)=>async e=>{if(!e.target.closest(selector))return;return act(f)(e)};
const form=f=>Object.fromEntries(new FormData(f)),btn=(label,attr,id)=>'<button type="button" '+attr+'="'+esc(id)+'">'+esc(label)+'</button>';
let member=null,category="all",page=1,selected=0,mine=null,adminData=null,mineTab="squads",adminTab="overview",reviewCard=0;
const query=new URLSearchParams(location.search);if(Object.hasOwn(labels,query.get("category")))category=query.get("category");reviewCard=Number(query.get("card")||0);page=Math.min(100,Math.max(1,Number(query.get("page"))||1));
let currentPost=null,currentComments=[],replyTo=null,commentSort="new",editId=0;
const listURL=()=>{const p=new URLSearchParams();if(category!=="all")p.set("category",category);if(page>1)p.set("page",page);if(reviewCard)p.set("card",reviewCard);const q=$("fcSearch")?.value;if(q)p.set("q",q);const mode=$("fcSearchMode")?.value;if(mode&&mode!=="all")p.set("search",mode);return "/board/"+(p.size?"?"+p:"")};
const postURL=id=>{const u=new URL(listURL(),location.origin);u.searchParams.set("id",id);return u.pathname+u.search};
const writeURL=(id=0)=>{const u=new URL(listURL(),location.origin);u.searchParams.set(id?"edit":"write",id||"1");return u.pathname+u.search};
function tabs(el,items,key){el.innerHTML=Object.entries(items).map(([k,v])=>'<button type="button" data-tab="'+k+'" aria-pressed="'+(key===k)+'">'+esc(v)+'</button>').join("")}
function recentSquad(){try{return JSON.parse(localStorage.getItem("fg-squad-v1")||"null")}catch{return null}}
function squadLink(s){try{return "/squad/?s="+encodeURIComponent(typeof s==="string"?s:JSON.stringify(s))}catch{return "/squad/"}}
function profile(){document.dispatchEvent(new CustomEvent("fg:member",{detail:member}));const active=member&&!member.suspended&&!member.needsPolicy;$("fcLogin").hidden=screen!=="mypage"||!!member&&(!member.needsPolicy||member.suspended);if(member?.needsPolicy&&!member.suspended){$("fcLoginTitle").textContent="가입 안내 갱신 · 재동의";$("fcSignIn").textContent="확인하고 다시 동의하기";} $("fcProfileForm").hidden=!!member?.needsPolicy;$("fcProfile").hidden=!member||screen!=="mypage";if($("fcAccountLink"))$("fcAccountLink").innerHTML=member?.nickname?authorName({...member,verified:member.admin})+" · 마이페이지":"로그인";if(member){rankPanel(member.rank,member.nickname);if(screen==="mypage"&&!member.nickname&&!member.needsPolicy)$("fcProfileSettings").open=true;$("fcProfileCheck").hidden=member.admin!==true;$("fcProfileForm").nickname.value=member.nickname||"";$("fcAdminLink").hidden=!member.admin||member.needsPolicy}
 if($("fcWrite"))$("fcWrite").disabled=!active||!member.nickname;
 if($("fcMine"))$("fcMine").hidden=!active||!member.nickname;
 if($("fcGiftOpen"))$("fcGiftOpen").hidden=$("fcPointHistory").hidden=!active||!member.nickname;
 if($("fcAdmin"))$("fcAdmin").hidden=!active||!member.admin||!member.nickname;
}
// Consent state is independent of the optional profile bootstrap.
let signInBusy=false;
function signInBody(){return {age:$("fcAge").checked,terms:$("fcTerms").checked,privacy:$("fcPrivacy").checked,policy}}
function syncSignIn(){const b=signInBody(),ready=b.age&&b.terms&&b.privacy;$("fcSignIn").disabled=signInBusy||!ready;const hint=$("fcSignInHint");if(hint)hint.textContent=signInBusy?"Google 인증 연결 중…":ready?"필수 동의가 완료되었습니다.":"필수 동의 항목 3개를 모두 체크해 주세요."}
for(const id of ["fcAge","fcTerms","fcPrivacy"])$(id).addEventListener("change",syncSignIn);
syncSignIn();
window.addEventListener("pageshow",()=>{signInBusy=false;syncSignIn()});
$("fcSignIn").onclick=act(async()=>{const body=signInBody();if(signInBusy||!body.age||!body.terms||!body.privacy){syncSignIn();return}signInBusy=true;syncSignIn();status("");try{
 if(member?.needsPolicy){await post("consent",body);location.reload();return}
 const j=await post("login",body);if(typeof j.url!=="string")throw Error("Google 인증 주소를 받지 못했습니다. 다시 시도해 주세요.");location.assign(j.url);
}catch(err){signInBusy=false;syncSignIn();throw err}});
$("fcProfileForm").onsubmit=act(async e=>{await post("profile",form(e.target));location.reload()});
$("fcLogout").onclick=act(async()=>{await post("logout",{});location.reload()});
$("fcWithdraw").onclick=act(async()=>{if(prompt("탈퇴하면 작성한 글·댓글 및 저장 정보가 삭제됩니다. 계속하려면 '탈퇴'를 입력하세요.")!=="탈퇴")return;await post("withdraw",{confirm:"탈퇴"});location.assign("/")});
const boardDateFormat=opts=>new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",...opts}),boardDay=boardDateFormat({year:"numeric",month:"2-digit",day:"2-digit"}),boardClock=boardDateFormat({hour:"2-digit",minute:"2-digit",hourCycle:"h23"}),boardMonth=boardDateFormat({month:"2-digit",day:"2-digit"});
const boardTime=n=>{const d=new Date(n*1000);return boardDay.format(d)===boardDay.format(new Date())?boardClock.format(d):boardMonth.format(d)};
const count=n=>Number.isSafeInteger(n)&&n>=0?n.toLocaleString("ko-KR"):"—";
const boardMobileTime=n=>{const delta=Math.floor(Date.now()/1000)-n;if(delta>=0&&delta<60)return "방금 전";if(delta>=60&&delta<3600)return Math.floor(delta/60)+"분 전";if(delta>=3600&&delta<86400)return Math.floor(delta/3600)+"시간 전";return boardTime(n)};
const boardMetaIcon=k=>'<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+({time:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',category:'<path d="M4 6h16M4 12h16M4 18h16"/>',views:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',likes:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/>'}[k]||'')+'</svg>';
function syncMobileWrite(){const a=$("fcMobileWrite"),b=$("fcWrite");if(a&&b){a.disabled=b.disabled;a.hidden=b.hidden||$("fcBoardList").hidden}}
function boardMobileMeta(x,type){return '<div class="fc-mobile-meta"><span title="작성 시간">'+boardMetaIcon("time")+esc(boardMobileTime(x.created))+'</span><span title="분류">'+boardMetaIcon("category")+esc(type)+'</span><span class="fc-mobile-author" title="'+esc(x.nickname)+'">'+authorName(x)+'</span><span title="조회수">'+boardMetaIcon("views")+'<span class="fc-mobile-views">'+count(x.views)+'</span></span><span title="추천">'+boardMetaIcon("likes")+esc(Number.isSafeInteger(x.likes)?x.likes.toLocaleString("ko-KR"):"—")+'</span></div>'}
function boardRows(posts,preview=false){
 $("fcPosts").innerHTML=posts.length?posts.map(x=>{
 const type=x.prefix!=="normal"?prefixes[x.prefix]:labels[x.category],notice=x.prefix==="notice",title=esc(x.title);
 const text=preview?'<span class="fc-post-title">'+title+'</span>':'<a class="fc-post-title" href="'+esc(postURL(x.id))+'" data-post="'+x.id+'" '+(selected===x.id?'aria-current="page"':"")+' >'+title+'</a>';
 return '<tr class="'+(notice?"fc-notice ":"")+(x.likes>=30?"fc-hot ":"")+(selected===x.id?"fc-current-post":"")+'"><td class="fc-type" data-kind="'+esc(x.prefix==="normal"?x.category:x.prefix)+'">'+esc(type)+'</td><td class="fc-title-cell">'+(notice?'<span class="fc-mobile-tag fc-mobile-notice">공지</span>':x.likes>=30?'<span class="fc-mobile-tag fc-mobile-hot">인기</span>':"")+text+(x.replies?'<span class="fc-replies" aria-label="댓글 '+x.replies+'">['+count(x.replies)+']</span>':"")+(x.squad?'<small class="fc-attach">스쿼드</small>':"")+boardMobileMeta(x,type)+'</td><td class="fc-author" title="'+esc(x.nickname)+'">'+authorName(x)+'</td><td class="fc-date">'+esc(boardTime(x.created))+'</td><td class="fc-count fc-views" title="'+count(x.views)+'">'+count(x.views)+'</td><td class="fc-count fc-likes">'+esc(Number.isSafeInteger(x.likes)?x.likes.toLocaleString("ko-KR"):"—")+'</td></tr>';
 }).join(""):'<tr><td colspan="6" class="fc-empty">'+(category==="popular"?"추천 30개 이상인 게시글이 아직 없습니다.":"등록된 게시글이 없습니다.")+'</td></tr>';
}
let listSeq=0,postSeq=0,listReady=$("fcPosts")?.dataset.initialBoard==="list";
async function loadPosts(){
 const seq=++listSeq;
 tabs($("fcTabs"),labels,category);$("fcPage").textContent=page;
 $("fcWrite").hidden=category==="popular";$("fcWrite").disabled=category==="popular"||!member?.nickname||!!member.suspended||!!member.needsPolicy;syncMobileWrite();
 $("fcPopularHint").hidden=category!=="popular";
 const p=new URLSearchParams({category,page,q:$("fcSearch").value,search:$("fcSearchMode").value});if(reviewCard&&category==="review")p.set("card",reviewCard);
 const j=await get("posts?"+p);if(seq!==listSeq)return;
 listReady=true;boardRows(j.posts);$("fcPrev").disabled=page===1;$("fcNext").disabled=j.posts.length<30;history.replaceState(null,"",selected?postURL(selected):listURL());
}
function localBoardPreview(){
 const t=Math.floor(Date.now()/1000),examples=[
 ["free","notice","피파고수 게시판 이용 안내",0,0,0],
 ["free","question","급여 315 스쿼드 구성 질문",4,68,3],
 ["squad","normal","대한민국 스쿼드 평가 부탁드립니다",8,210,12],
 ["review","normal","센터백 시즌별 사용 후기",12,820,36],
 ["tips","normal","초보 구단주를 위한 전술 설정 팁",6,610,31],
 ["pack","normal","오늘 강화 결과 공유합니다",2,95,5],
 ["free","normal","오늘 공식경기 어떠셨나요?",1,30,1],
 ["squad","normal","팀컬러 맞춘 스쿼드 구성 공유",3,160,8],
 ["review","normal","풀백 가성비 선수 사용 후기",5,125,9],
 ["tips","normal","선수 교체할 때 확인할 능력치",2,70,4],
 ["free","answer","스쿼드 저장 방법 안내",0,20,0],
 ["pack","normal","선수팩 결과 공유",1,35,2]
 ].map(([category,prefix,title,replies,views,likes],i)=>({category,prefix,title,replies,views,likes,nickname:prefix==="notice"?"예시 운영자":"예시 회원 "+i,created:t-i*180}));
 $("fcPreviewHint").hidden=false;
 boardRows(examples.filter(x=>category==="all"||category==="popular"&&x.likes>=30||x.category===category),true);
}
function previewBoard(){
 tabs($("fcTabs"),labels,category);$("fcWrite").hidden=category==="popular";$("fcPopularHint").hidden=category!=="popular";syncMobileWrite();
 if($("fcPreviewHint")&&["localhost","127.0.0.1","[::1]"].includes(location.hostname))localBoardPreview();
 else $("fcPosts").innerHTML='<tr><td colspan="6" class="fc-empty">게시글을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</td></tr>';
}
const recordView=async id=>{try{const test=new URLSearchParams(location.search).get("fg-test")==="1";if(test)sessionStorage.setItem("fg-test","1");if(test||sessionStorage.getItem("fg-test")==="1"||navigator.webdriver||navigator.globalPrivacyControl||navigator.doNotTrack==="1"||localStorage.getItem("fg-traffic-off")==="1")return null;return await post("view",{post_id:id})}catch{return null}};
const canAct=()=>!!member?.nickname&&!member.suspended;
const voteButtons=(x,kind)=>[1,-1].map(v=>'<button type="button" class="fc-vote '+(v===1?'fc-up':'fc-down')+'" data-vote-kind="'+kind+'" data-vote-id="'+x.id+'" data-vote-value="'+v+'" aria-label="'+(v===1?'추천':'비추천')+'" aria-pressed="'+(x.my_vote===v)+'" '+(!canAct()||x.own&&x.my_vote!==v?'disabled':'')+'><span aria-hidden="true">'+(v===1?'👍':'👎')+'</span> '+(kind==='post'?(v===1?'추천 ':'비추천 '):'')+count((v===1?x.likes:x.dislikes)||0)+'</button>').join("");
function setBoardMode(mode){$("fcBoardHeading").hidden=mode==="post";$("fcBoardList").hidden=mode==="write";$("fcPost").hidden=mode!=="post";$("fcComposer").hidden=mode!=="write";$("fcTabs").hidden=mode==="write";$("fcListTitle").hidden=mode!=="post";syncMobileWrite();root.classList.toggle("fc-reading",mode==="post");if(mode!=="post"){selected=0;const ad=$("fcBoardAd");if(ad)$("fcBoardList").prepend(ad)}document.dispatchEvent(new CustomEvent("fg:ad-layout"))}
const net=x=>(x.likes||0)-(x.dislikes||0);
function commentRow(c,best=false){return '<article class="fc-comment '+(c.parent_id?'fc-reply':'')+'"><div class="fc-comment-head">'+(best?'<b class="fc-best">BEST</b>':"")+'<b>'+authorName(c)+'</b><small>'+date(c.created)+'</small></div><p class="fc-text">'+esc(c.body)+'</p><div class="fc-comment-actions">'+voteButtons(c,"comment")+(canAct()?btn("답글","data-reply",c.id):"")+(c.own?btn("수정","data-edit-comment",c.id)+btn("삭제","data-delete-comment",c.id):"")+(member?.admin?btn("숨김","data-hide-comment",c.id):"")+'</div></article>'}
function renderComments(){const rows=[...currentComments],ids=new Set(rows.map(x=>x.id)),sort=(a,b)=>commentSort==="best"?net(b)-net(a)||a.created-b.created:a.created-b.created,parents=rows.filter(c=>!c.parent_id||!ids.has(c.parent_id)).sort(sort),best=new Set(rows.filter(c=>net(c)>=5).sort((a,b)=>net(b)-net(a)).slice(0,3).map(c=>c.id));$("fcCommentList").innerHTML=parents.map(c=>commentRow(c,best.has(c.id))+rows.filter(x=>x.parent_id===c.id&&x.id!==c.id).sort(sort).map(x=>commentRow(x,best.has(x.id))).join("")).join("")||'<p class="fc-note">첫 댓글을 남겨보세요.</p>'}
async function readPost(id,record=false,preloaded=null){
 const seq=++postSeq,draft=$("fcComment")?.elements.body?.value||"",parent=replyTo;
 if(record){replyTo=null;selected=id;const existingAd=$("fcBoardAd");if(existingAd)$("fcBoardList").prepend(existingAd);setBoardMode("post");if($("fcPost").dataset.initialBoard!==String(id))$("fcPost").innerHTML='<div class="fg-result-loading" role="status"><span class="fg-load-spinner" aria-hidden="true"></span><strong>게시글 불러오는 중</strong></div>';window.scrollTo(0,0)}
 const j=await (preloaded||get("post?id="+id));if(seq!==postSeq)return;if(j.error)throw j.error;
 if(record)window.FGUsage?.("board_read");const p=j.post;delete $("fcPost").dataset.initialBoard;currentPost=p;currentComments=j.comments;selected=id;setBoardMode("post");
 if(record)void recordView(id).then(result=>{if(!result||!Number.isSafeInteger(result.views)||seq!==postSeq||currentPost!==p)return;p.views=result.views;const el=$("fcDetailViews");if(el)el.textContent=count(p.views);const row=$("fcPosts").querySelector('[data-post="'+id+'"]')?.closest("tr");if(row?.cells[4]){row.cells[4].textContent=count(p.views);row.cells[4].title=count(p.views);const mobile=row.querySelector(".fc-mobile-views");if(mobile)mobile.textContent=count(p.views)}});
 const ad=$("fcBoardAd");if(ad)$("fcBoardList").prepend(ad);
 $("fcPost").innerHTML='<nav class="fc-detail-nav fc-detail-top"><strong>'+esc(labels[p.category]||"게시판")+'</strong><a href="'+esc(listURL())+'">목록 보기</a></nav><header class="fc-detail-head"><h1>'+(p.prefix!=="normal"&&prefixes[p.prefix]?'<span class="fc-detail-prefix">'+esc(prefixes[p.prefix])+'</span> ':"")+esc(p.title)+'</h1><div class="fc-post-meta"><b class="fc-detail-author">'+authorName(p)+'</b><span>조회 <strong id="fcDetailViews">'+count(p.views)+'</strong></span><span>추천 <strong>'+count(p.likes)+'</strong></span><span>댓글 <strong>'+count(j.comments.length)+'</strong></span><time class="fc-detail-date" datetime="'+new Date(p.created*1000).toISOString()+'">'+esc(boardDay.format(new Date(p.created*1000))+" "+boardClock.format(new Date(p.created*1000)))+'</time></div></header><div class="fc-detail-share"><span>'+esc(location.host+"/board/?id="+p.id)+'</span>'+btn("복사","data-action","share")+'</div><div class="fc-post-body fc-text">'+esc(p.body)+(p.squad?'<p><a href="'+esc(squadLink(p.squad))+'">첨부 스쿼드 불러오기</a></p>':"")+(p.card_id?'<p><a href="/cards?card='+p.card_id+'">선수 카드 검색</a></p>':"")+'</div><div class="fc-post-votes">'+voteButtons(p,"post")+'</div><div class="fc-post-tools">'+(canAct()?btn(p.bookmarked?"스크랩 취소":"스크랩","data-action","bookmark")+btn("신고","data-action","report"):"")+(p.own?'<a class="fc-tool-link" href="'+esc(writeURL(p.id))+'">수정</a>'+btn("삭제","data-action","delete-post"):"")+(member?.admin?btn("숨김","data-action","hide")+btn("이동","data-action","move")+(p.category==="free"?btn(p.prefix==="notice"?"공지 해제":"공지 고정","data-action","pin"):""):"")+'</div><section class="fc-comments"><div class="fc-comment-heading"><h2>댓글 '+j.comments.length+'개</h2><div class="fc-sort"><button type="button" data-sort-comment="new" aria-pressed="'+(commentSort==="new")+'">등록순</button><button type="button" data-sort-comment="best" aria-pressed="'+(commentSort==="best")+'">추천순</button></div></div><div id="fcCommentList"></div>'+(canAct()?'<form id="fcComment" class="fc-comment-form"><div id="fcReplyLabel" class="fc-note" hidden></div><label for="fcCommentBody">댓글 작성</label><textarea id="fcCommentBody" name="body" maxlength="2000" required placeholder="댓글을 입력해 주세요."></textarea><div class="fc-comment-footer"><span id="fcCommentCount" class="fc-note">0 / 2,000자</span><button class="fc-primary">댓글 등록</button></div></form>':'<p class="fc-login-note"><a href="/mypage/">로그인</a> 후 댓글을 작성할 수 있습니다.</p>')+'</section><nav class="fc-detail-nav"><a href="'+esc(listURL())+'">← 목록으로</a></nav>';
 if(j.related?.length){const section=document.createElement("section");section.className="fc-related";const heading=document.createElement("h2");heading.textContent="관련 게시글";section.append(heading);const list=document.createElement("ul");for(const r of j.related){const li=document.createElement("li"),a=document.createElement("a");a.href="/board/?id="+Number(r.id);a.textContent=r.title;li.append(a);if(r.automated){const label=document.createElement("small");label.className="fc-auto-label";label.textContent="자동 작성";li.append(label)}list.append(li)}section.append(list);$("fcPost").querySelector(".fc-comments").after(section);}
 if(ad)$("fcPost").querySelector(".fc-comments").before(ad);
 document.dispatchEvent(new CustomEvent("fg:ad-layout"));
 renderComments();
 if(!record||!listReady)void loadPosts().catch(()=>{if(!listReady)$("fcPosts").innerHTML='<tr><td colspan="6" class="fc-empty">게시글 목록을 불러오지 못했습니다.</td></tr>'});
 if($("fcComment")){const body=$("fcCommentBody");if(!record){body.value=draft;replyTo=parent}const update=()=>{$("fcCommentCount").textContent=body.value.length.toLocaleString()+" / 2,000자";body.style.height="auto";body.style.height=Math.max(window.matchMedia("(max-width:700px)").matches?88:132,body.scrollHeight+2)+"px"};body.addEventListener("input",update);update();showReply();
 $("fcComment").onsubmit=act(async e=>{const b=form(e.target);if(replyTo)b.parent_id=replyTo.id;await post("comment",{post_id:id,...b});body.value="";if(selected===id){replyTo=null;await readPost(id)}})}
}
function showReply(){const el=$("fcReplyLabel");if(!el)return;el.hidden=!replyTo;el.innerHTML=replyTo?esc(replyTo.nickname)+"님에게 답글 "+btn("취소","data-cancel-reply","1"):""}
function composer(){
 const c=$("fcCategory").value;$("fcPrefix").innerHTML=Object.entries(prefixes).filter(([k])=>k==="normal"||c==="free"&&(k!=="notice"||member?.admin)).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join("");
 $("fcSquadAttach").hidden=c!=="squad"||!recentSquad();$("fcReviewAttach").hidden=c!=="review";
}
function markSelectedPost(){for(const a of $("fcPosts").querySelectorAll("[data-post]")){const active=Number(a.dataset.post)===selected;a.closest("tr").classList.toggle("fc-current-post",active);if(active)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")}}
function boardError(err){status(err.message||"게시글을 불러오지 못했습니다.",true);if(!currentPost||currentPost.id!==selected)$("fcPost").innerHTML='<p class="fc-note">게시글을 불러오지 못했습니다. <a href="'+esc(listURL())+'">목록으로</a></p>'}
function openBoardPost(id,push=true){if(push)history.pushState(null,"",postURL(id));window.FGPageView?.();const seq=postSeq+1;void readPost(id,true).then(()=>{if(seq===postSeq)markSelectedPost()}).catch(e=>{if(seq===postSeq)boardError(e)})}
function returnBoard(push=true){++postSeq;setBoardMode("list");currentPost=null;replyTo=null;if(push)history.pushState(null,"",listURL());markSelectedPost();if(!listReady)void loadPosts().catch(e=>status(e.message,true))}
function plainClick(e){return e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey}
if(screen==="board"){
 $("fcPosts").addEventListener("click",e=>{const a=e.target.closest("a[data-post]");if(!a||!plainClick(e))return;e.preventDefault();openBoardPost(Number(a.dataset.post))});
 $("fcPost").addEventListener("click",e=>{const a=e.target.closest("a");if(!a||!plainClick(e)||a.getAttribute("href")!==listURL())return;e.preventDefault();returnBoard()});
 window.addEventListener("popstate",()=>{const p=new URLSearchParams(location.search);if(p.has("edit")||p.has("write")||p.get("compose")==="1"){location.reload();return}const id=Number(p.get("id"));if(id>0)openBoardPost(id,false);else returnBoard(false)});
 $("fcSearch").value=query.get("q")||"";$("fcSearchMode").value=["all","title","author"].includes(query.get("search"))?query.get("search"):"all";
 $("fcTabs").onclick=act(async e=>{const b=e.target.closest("[data-tab]");if(b){category=b.dataset.tab;page=1;reviewCard=0;await loadPosts()}});
 $("fcSearchForm").onsubmit=act(async()=>{page=1;await loadPosts()});$("fcPrev").onclick=act(async()=>{if(page>1)page--;await loadPosts()});$("fcNext").onclick=act(async()=>{page++;await loadPosts()});
 $("fcCategory").innerHTML=Object.entries(labels).filter(([k])=>!["all","popular"].includes(k)).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join("");
 $("fcCategory").onchange=composer;
 $("fcWrite").onclick=()=>{if(category!=="popular"&&canAct())location.assign(writeURL())};$("fcMobileWrite").onclick=()=>$("fcWrite").click();
 $("fcClose").onclick=()=>location.assign(listURL());
 $("fcDraft").onclick=()=>{try{localStorage.setItem("fg-board-draft-v2",JSON.stringify(form($("fcPostForm"))));status("이 브라우저에 임시저장했습니다.")}catch{status("임시저장하지 못했습니다.",true)}};
 $("fcRestore").onclick=()=>{try{const d=JSON.parse(localStorage.getItem("fg-board-draft-v2")||"null");if(!d)return status("임시저장한 글이 없습니다.");if(d.category&&Object.hasOwn(labels,d.category)&&!["all","popular"].includes(d.category))$("fcCategory").value=d.category;composer();for(const k of ["prefix","title","body","card_id"])if(d[k]!=null)$("fcPostForm").elements[k].value=d[k];status("임시저장 글을 불러왔습니다.")}catch{status("불러오지 못했습니다.",true)}};
 $("fcPostForm").onsubmit=act(async e=>{const b=form(e.target);if(editId){await post("edit-post",{id:editId,title:b.title,body:b.body});location.assign(postURL(editId));return}if(b.attach&&b.category==="squad")b.squad=recentSquad();b.card_id=b.card_id?Number(b.card_id):null;const r=await post("post",b);try{localStorage.removeItem("fg-board-draft-v2")}catch{}location.assign(postURL(r.id))});
 $("fcPost").onclick=delegated("[data-action],[data-delete-comment],[data-edit-comment],[data-vote-kind],[data-reply],[data-cancel-reply],[data-sort-comment],[data-hide-comment]",async e=>{
 const b=e.target.closest("button"),d=b.dataset;
 if(d.sortComment){commentSort=d.sortComment;$("fcPost").querySelectorAll("[data-sort-comment]").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));renderComments();return}
 if(d.reply){replyTo=currentComments.find(c=>c.id===Number(d.reply));showReply();$("fcCommentBody")?.focus();return}
 if(d.cancelReply){replyTo=null;showReply();return}
 if(d.voteKind){b.disabled=true;const x=d.voteKind==="post"?currentPost:currentComments.find(c=>c.id===Number(d.voteId));const v=Number(d.voteValue);try{await post(d.voteKind==="post"?"vote":"comment-vote",d.voteKind==="post"?{post_id:selected,value:x.my_vote===v?0:v}:{id:x.id,value:x.my_vote===v?0:v});await readPost(selected)}finally{b.disabled=false}return}
 if(d.editComment){const c=currentComments.find(x=>x.id===Number(d.editComment)),body=prompt("댓글 수정",c.body);if(body===null)return;await post("edit-comment",{id:c.id,body})}
 else if(d.deleteComment){if(!confirm("댓글을 삭제하시겠습니까?"))return;await post("delete-comment",{id:Number(d.deleteComment)})}
 else if(d.hideComment){const reason=prompt("숨김 사유");if(!reason)return;await post("admin/comment",{id:Number(d.hideComment),hidden:true,reason})}
 else{const k=d.action;if(k==="share"){const url=new URL("/board/?id="+selected,location.origin).href;try{await navigator.clipboard.writeText(url);status("게시글 주소를 복사했습니다.")}catch{prompt("게시글 주소 복사",url)}return}
 if(k==="report"){const reason=prompt("신고 사유");if(!reason)return;await post(k,{post_id:selected,reason});status("신고 접수 완료")}
 else if(k==="delete-post"){if(!confirm("게시글을 삭제하시겠습니까?"))return;await post(k,{id:selected});location.assign(listURL());return}
 else if(k==="bookmark"){await post(k,{post_id:selected,remove:!!currentPost.bookmarked})}
 else if(k==="hide"){const reason=prompt("숨김 사유");if(!reason)return;await post("admin/post",{id:selected,hidden:true,reason});location.assign(listURL());return}
 else if(k==="move"){const category=prompt("이동할 게시판: free(자유), squad(스쿼드), review(후기), tips(공략), pack(득템)",currentPost.category);if(!category)return;const reason=prompt("이동 사유");if(!reason)return;await post("admin/move",{id:selected,category,reason})}
 else if(k==="pin"){const reason=prompt("공지 설정 변경 사유");if(!reason)return;await post("admin/pin",{id:selected,pin:currentPost.prefix!=="notice",reason})}
 }await readPost(selected)});
}
async function openComposer(id=0){if(!canAct()){status("로그인 후 작성할 수 있습니다.",true);setBoardMode("list");await loadPosts();return}setBoardMode("write");const f=$("fcPostForm");editId=id;$("fcCategory").value=["all","popular"].includes(category)?"free":category;composer();if(id){const j=await get("post?id="+id),p=j.post;if(!p.own){status("작성자만 수정할 수 있습니다.",true);setBoardMode("list");await loadPosts();return}$("fcCategory").value=p.category;composer();f.elements.prefix.value=p.prefix;f.elements.title.value=p.title;f.elements.body.value=p.body;for(const k of ["category","prefix","attach","card_id"])f.elements[k].disabled=true;$("fcDraft").hidden=true;$("fcRestore").hidden=true;$("fcComposerTitle").textContent="게시글 수정"}else{if(category==="squad"&&query.get("compose")==="1"&&recentSquad())f.elements.attach.checked=true;if(reviewCard)f.elements.card_id.value=reviewCard}f.elements.title.focus()}
let giftRequest=null,giftBusy=false;
function pointRows(rows){return rows.length?rows.map(x=>'<div class="fc-point-row"><div><b>'+esc(x.nickname)+'</b><small>'+esc((x.kind==="adjust"?"운영자 조정":x.delta>0?"받은 선물":"보낸 선물")+" · "+date(x.created))+'</small></div><strong class="'+(x.delta>0?"fc-point-plus":"fc-point-minus")+'">'+(x.delta>0?"+":"")+x.delta.toLocaleString()+" 포인트"+'</strong></div>').join(""):'<p class="fc-note">포인트 내역이 없습니다.</p>'}
async function refreshPointHistory(){const d=await get("points/history");$("fcPointRows").innerHTML=pointRows(d.rows);if(member&&d.rank){member.rank=d.rank;rankPanel(d.rank,member.nickname);document.dispatchEvent(new CustomEvent("fg:member",{detail:member}))}return d}
if(screen==="mypage"){
 $("fcGiftOpen").onclick=act(async()=>{await refreshPointHistory();$("fcGiftBalance").textContent="보유 "+member.rank.points.toLocaleString()+" 포인트";$("fcGiftStatus").textContent="";$("fcGiftDialog").showModal()});
 $("fcGiftClose").onclick=()=>{if(!giftBusy)$("fcGiftDialog").close()};
 $("fcGiftDialog").addEventListener("cancel",e=>{if(giftBusy)e.preventDefault()});
 $("fcPointHistory").ontoggle=act(async()=>{if($("fcPointHistory").open)await refreshPointHistory()});
 $("fcGiftForm").onsubmit=async e=>{e.preventDefault();if(giftBusy)return;const f=e.target,body={nickname:f.nickname.value.trim(),amount:Number(f.amount.value)},key=JSON.stringify(body);if(!giftRequest||giftRequest.key!==key){if(!confirm(body.nickname+"님에게 "+body.amount+" 포인트를 선물하시겠습니까?"))return;giftRequest={key,id:crypto.randomUUID()}}giftBusy=true;f.querySelector('button[type="submit"]').disabled=true;try{const d=await post("points/gift",{...body,request_id:giftRequest.id});giftRequest=null;f.reset();member.rank=d.rank;rankPanel(d.rank,member.nickname);document.dispatchEvent(new CustomEvent("fg:member",{detail:member}));$("fcGiftBalance").textContent="보유 "+d.rank.points.toLocaleString()+" 포인트";$("fcGiftStatus").textContent="선물을 보냈습니다.";try{await refreshPointHistory()}catch{}}catch(err){$("fcGiftStatus").textContent=err.message}finally{giftBusy=false;f.querySelector('button[type="submit"]').disabled=false}};
}
const mineLabels={assets:"구단 자산 관리",squads:"내 스쿼드",favorites:"관심 선수",diagnoses:"전적 진단",posts:"내 게시글",bookmarks:"스크랩",feedback:"건의·오류 신고"};
function entries(arr,render){return arr?.length?arr.map(render).join(""):"<p>저장된 정보가 없습니다.</p>"}
function entry(title,sub,actions=""){return '<div class="fc-entry"><div><b>'+esc(title)+'</b><small class="fc-text">'+esc(sub)+'</small></div>'+actions+'</div>'}
async function loadMine(){mine=await get("mine");renderMine()}
function renderMine(){
 tabs($("fcMineTabs"),mineLabels,mineTab);for(const b of $("fcMineTabs").querySelectorAll("button")){const n=mine[b.dataset.tab];if(Array.isArray(n)){const count=document.createElement("small");count.className="fc-my-count";count.textContent=n.length;b.append(count)}}let h="<h2>"+mineLabels[mineTab]+"</h2>";
 if(mineTab==="assets")h+='<div id="fgAssets" aria-live="polite">구단 자산을 불러오는 중입니다.</div>';
 if(mineTab==="squads")h+='<form id="fcSaveSquad"><label>스쿼드 이름<input name="name" required maxlength="60" placeholder="스쿼드 이름"></label><button>최근 스쿼드 저장</button></form>'+entries(mine.squads,s=>entry(s.name,date(s.created)+(mine.history.filter(x=>x.squad_id===s.id).length?" · "+mine.history.filter(x=>x.squad_id===s.id).slice(0,5).map(x=>date(x.observed)+" "+x.bp.toLocaleString()+" BP").join(" / "):""),'<a href="'+esc(squadLink(s.payload))+'">불러오기</a> '+btn("현재 가치 기록","data-value",s.id)+btn("삭제","data-delete-squad",s.id)));
 if(mineTab==="favorites")h+=entries(mine.favorites,x=>'<div class="fc-entry"><div><b><a href="/cards?card='+x.card_id+'">'+esc(x.name)+'</a></b><small><span data-mc-season></span>'+x.grade+'강</small></div><span class="mc-quote" data-mc-quote="'+x.card_id+":"+x.grade+'">…</span>'+(document.documentElement.hasAttribute("data-show-board")?'<a href="/board/?category=review&card='+x.card_id+'">후기</a> ':"")+btn("삭제","data-delete-favorite",x.card_id+":"+x.grade)+'</div>');
 if(mineTab==="diagnoses")h+=entries(mine.diagnoses,x=>entry(x.nickname,date(x.created)+"\n"+x.body,btn("삭제","data-delete-diagnosis",x.id)));
 if(mineTab==="posts"||mineTab==="bookmarks")h+=entries(mine[mineTab],x=>entry(x.title,"",'<a href="/board/?id='+x.id+'">보기</a>'));
 if(mineTab==="feedback")h+='<form id="fcFeedback"><label>구분<select name="kind"><option value="suggestion">건의</option><option value="bug">오류 신고</option><option value="rights">권리침해</option><option value="privacy">개인정보 문의</option></select></label><label>내용<textarea name="body" required maxlength="5000"></textarea></label><button>접수</button></form>'+entries(mine.feedback,x=>entry(x.kind+" · "+(x.status==="closed"?"답변 완료":"접수"),x.body+(x.reply?"\n답변: "+x.reply:"")));
 $("fcMineBody").innerHTML=h;
 if(mineTab==="assets")document.dispatchEvent(new Event("fg:assets-open"));
 if(mineTab==="favorites")window.FGMyCards?.fillQuotes($("fcMineBody"));
 if($("fcSaveSquad"))$("fcSaveSquad").onsubmit=act(async e=>{const squad=recentSquad();if(!squad)throw Error("AI 스쿼드에서 먼저 저장해 주세요.");await post("squad",{...form(e.target),squad});await loadMine()});
 if($("fcFeedback"))$("fcFeedback").onsubmit=act(async e=>{await post("feedback",form(e.target));await loadMine()});
}
if(screen==="mypage"){
 $("fcMineTabs").onclick=e=>{const b=e.target.closest("[data-tab]");if(b){mineTab=b.dataset.tab;renderMine()}};
 $("fcMineBody").onclick=delegated("[data-value],[data-delete-squad],[data-delete-diagnosis],[data-delete-favorite]",async e=>{const b=e.target.closest("button");if(!b)return;const d=b.dataset;if(d.value){const r=await post("value",{id:Number(d.value)});status("현재 가치 "+r.bp.toLocaleString()+" BP 기록")}
 else if(d.deleteSquad)await post("delete-squad",{id:Number(d.deleteSquad)});else if(d.deleteDiagnosis)await post("delete-diagnosis",{id:Number(d.deleteDiagnosis)});else if(d.deleteFavorite){const [card_id,grade]=d.deleteFavorite.split(":").map(Number);await post("favorite",{card_id,grade,remove:true});window.FGMyCards?.drop([{id:card_id,g:grade}])}else return;await loadMine()});
}
const adminLabels={overview:"대시보드",traffic:"방문 통계",adsense:"광고 수익 분석",usage:"기능 이용",system:"시스템 상태",kakao:"카카오톡 알림",marketReport:"시세 리포트",reports:"신고 관리",feedback:"건의·오류",members:"회원 관리",posts:"게시글 관리",comments:"댓글 관리",audit:"처리 이력"};
const kakaoFields={daily:"방문 통계",members:"신규 회원",feedback:"건의·오류 접수",errors:"서비스 오류"};
let kakaoData=null,kakaoBusy=false;
function kakaoView(){
 if(!kakaoData)return '<p class="fc-note">카카오톡 설정을 불러오는 중입니다.</p>';
 const {configured,connected,settings,lastDay}=kakaoData;
 return '<section class="fc-dash-card"><p>'+(!configured?"Cloudflare의 카카오 연동 설정이 필요합니다.":connected?"카카오 계정 연결됨":"카카오 계정을 연결해 주세요.")+'</p>'+
  '<p>매일 오전 8시(KST)에 전일 보고서를 나와의 채팅으로 보냅니다.</p>'+
  (lastDay?'<p>마지막으로 보낸 보고서 기준일 '+esc(lastDay)+'</p>':'')+
  '<form id="fcKakaoSettings">'+Object.entries(kakaoFields).map(([key,label])=>'<div><label><input type="checkbox" name="'+key+'" '+(settings[key]?"checked":"")+' '+(!connected||!configured?"disabled":"")+'> '+esc(label)+'</label></div>').join("")+
  '<button type="submit" '+(!connected||!configured?"disabled":"")+'>저장</button></form>'+
  (configured?btn(connected?"카카오 계정 다시 연결":"카카오 계정 연결","data-kakao","connect"):"")+
  (configured&&connected?btn("전일 보고 테스트 발송","data-kakao","test"):"")+'</section>';
}
async function loadKakao(){
 kakaoData=null;
 renderAdmin();
 try{kakaoData=await get("admin/kakao")}catch(e){if(adminTab==="kakao")$("fcAdminBody").textContent=e.message;return}
 if(adminTab==="kakao")renderAdmin();
}
async function loadAdmin(){adminData=await get("admin");$("fcAdminUpdated").textContent="갱신 "+date(adminData.generated);if(adminTab==="traffic")await loadTraffic();else if(adminTab==="adsense")await loadAdsense();else if(["usage","system"].includes(adminTab))await loadOps();else if(adminTab==="marketReport")await loadMarketReport();else if(adminTab==="feedback")await loadAdminFeedback();else if(adminTab==="kakao")await loadKakao();else renderAdmin()}
const metric=(label,value,sub,tab)=>'<button type="button" class="fc-kpi" data-jump="'+tab+'"><span>'+esc(label)+'</span><strong>'+count(value)+'</strong><small>'+esc(sub)+'</small></button>';
function adminOverview(d){const st=d.stats||{},days=d.days||[],max=Math.max(1,...days.map(x=>Math.max(x.members,x.posts,x.comments)));
const recent=(rows,fn)=>rows.length?rows.slice(0,5).map(fn).join(""):'<p class="fc-note">아직 기록이 없습니다.</p>';
return '<div class="fc-admin-kpis">'+metric("전체 회원",st.members,"오늘 가입 "+count(st.new_members)+"명","members")+metric("공개 게시글",st.posts,"오늘 "+count(st.new_posts)+"개","posts")+metric("공개 댓글",st.comments,"오늘 "+count(st.new_comments)+"개","comments")+metric("미처리 신고",st.open_reports,"처리 대기","reports")+metric("미답변 건의",st.open_feedback,"답변 대기","feedback")+metric("게시글 누적 조회",st.views,"정지 회원 "+count(st.suspended)+"명","posts")+'</div><div class="fc-admin-charts"><section class="fc-dash-card"><h3>최근 7일 활동</h3><div class="fc-chart-legend"><span>● 가입</span><span>● 글</span><span>● 댓글</span></div><div class="fc-chart">'+days.map(d=>'<div class="fc-chart-day"><div class="fc-chart-bars">'+["members","posts","comments"].map(k=>'<i class="fc-chart-'+k+'" style="height:'+Math.max(0,d[k]/max*100)+'%" title="'+esc(d.day+" "+({members:"가입",posts:"글",comments:"댓글"}[k])+" "+d[k])+'"><small>'+d[k]+'</small></i>').join("")+'</div><span>'+esc(d.day.slice(5))+'</span></div>').join("")+'</div></section><section class="fc-dash-card"><h3>처리할 항목</h3>'+recent(d.reports.filter(x=>x.status==="open"),x=>entry("신고 #"+x.id,x.reason,'<a href="/board/?id='+x.post_id+'">게시글</a> '+btn("처리","data-admin","report:"+x.id)))+recent(d.feedback.filter(x=>x.status==="open"),x=>entry(x.nickname+" · 건의",x.body,btn("답변","data-admin","feedback:"+x.id)))+'</section></div><div class="fc-admin-charts"><section class="fc-dash-card"><h3>최근 가입 회원</h3>'+recent(d.members,x=>entry(x.nickname||"닉네임 미설정",date(x.created)))+'</section><section class="fc-dash-card"><h3>최근 게시글</h3>'+recent(d.posts,x=>entry(x.title,date(x.created),' <a href="/board/?id='+x.id+'">보기</a>'))+'</section></div><section class="fc-dash-card"><h3>최근 운영 기록</h3>'+recent(d.audit,x=>entry(x.action+" · "+x.target,date(x.created)+" · "+x.reason))+'</section>'}

let trafficData=null,trafficRange=7,trafficError="",trafficSeq=0;
const trafficNames={home:"홈",diag:"전적 진단",market:"이적시장",trade:"선수 거래소",squad:"AI 스쿼드",cards:"카드 검색",sim:"강화·현질 효율 (기존 집계)",sim_win:"강화 효율 · 인생강화 TOP",sim_top:"강화 효율 · 회수율 TOP",sim_enh:"강화 시뮬",sim_pack:"팩 오픈",sim_cash:"현질 효율",news:"공식 소식",press:"축구 뉴스",patch:"패치노트",events:"이벤트 캘린더",meta_lab:"메타 연구소",board:"게시판",fun:"킥킥",guide:"가이드",other:"기타",direct:"직접 접속 / 출처 없음",fmkorea:"에펨코리아",inven:"인벤",naver:"네이버",google:"구글",dcinside:"디시인사이드",youtube:"유튜브",daum:"다음",instagram:"인스타그램",desktop:"PC",mobile:"모바일",tablet:"태블릿"};
Object.assign(trafficNames,{"diag_official":"공식경기 전적진단 검색","diag_manager":"감독모드 전적진단 검색","diag_pstats":"선수별 기록","diag_ranker":"랭커 비교","diag_stats":"세부 지표","diag_growth":"성장 기록","diag_changes":"변경 전후","diag_time":"시간대별 득실","diag_shot":"슈팅 맵","diag_form":"포메이션 상성","diag_line":"라인별 평점","diag_image":"전적진단 이미지 열기","diag_download":"전적진단 이미지 저장 요청","diag_share":"전적진단 공유 요청","card_search":"선수 검색","card_detail":"선수 상세정보","card_price":"선수 시세 탭","card_feat":"선수 특징 탭","card_club":"클럽 경력 탭","card_stat":"선수 능력치 탭","card_pos":"포지션 OVR 탭","card_grade":"선수 강화 단계 변경","card_favorite":"관심 선수 버튼","card_review":"선수 후기 이동","new_card":"신규 카드 클릭","market_card":"급등락 선수 클릭","mycard_view":"내 카드 시세판 보기","mycard_team":"진단한 팀 시세 담기","squad_generate":"AI 스쿼드 추천 요청","squad_mode":"스쿼드 추천 유형 변경","squad_save":"스쿼드 저장 요청","squad_image":"스쿼드 이미지 저장 요청","squad_share":"스쿼드 공유 요청","squad_picker":"스쿼드 선수 선택창","boost_budget":"강화 예산 검색","boost_lookup":"강화 재료비 추가 조회","boost_mode":"강화 효율 순위 변경","boost_step":"강화 단계 필터","enhance_sim":"강화 시뮬 1회 요청","enhance_auto":"강화 자동 시뮬 요청","pack_open":"선수팩 개봉 요청","cash_calc":"현질 효율 계산","board_read":"게시글 읽기","board_search":"게시판 검색","board_write":"게시글 작성 요청","board_comment":"댓글 작성 요청","news_click":"뉴스 원문 클릭","mini_penalty":"승부차기 선택","mini_lifting":"리프팅 선택","mini_player":"선수 퀴즈 선택","mini_price":"시세 퀴즈 선택"});
async function loadTraffic(){const seq=++trafficSeq;trafficError="";trafficData=null;renderAdmin();try{const [d,adsense]=await Promise.all([get("admin/traffic?range="+trafficRange),get("admin/adsense?range="+trafficRange).catch(()=>({status:"unavailable"}))]);if(seq!==trafficSeq)return;trafficData={...d,adsense};$("fcAdminUpdated").textContent="갱신 "+date(d.generated)}catch(e){if(seq!==trafficSeq)return;trafficError="방문 통계를 불러오지 못했습니다. 새로고침해 주세요."}if(adminTab==="traffic")renderAdmin()}
function trafficMetric(label,value,sub){return '<div class="fc-kpi"><span>'+esc(label)+'</span><strong>'+count(value)+'</strong><small>'+esc(sub)+'</small></div>'}
function trafficBreakdown(title,rows){const total=rows.reduce((s,x)=>s+x.n,0);return '<section class="fc-dash-card"><h3>'+esc(title)+'</h3>'+(total?rows.map(x=>{const pct=x.n/total*100;return '<div class="fc-traffic-row"><div><b>'+esc(trafficNames[x.label]||x.label)+'</b><span>'+count(x.n)+' · '+pct.toFixed(1)+'%</span></div><div class="fc-traffic-track"><i style="width:'+pct+'%"></i></div></div>'}).join(""):'<p class="fc-note">집계된 기록이 없습니다.</p>')+'</section>'}
function trafficView(){
 const controls='<div class="fc-traffic-controls"><span>방문 · 광고 수익</span><div class="fc-tabs">'+[1,7,30].map(n=>'<button type="button" data-traffic-range="'+n+'" aria-pressed="'+(trafficRange===n)+'">'+(n===1?"오늘":"최근 "+n+"일")+'</button>').join("")+'</div></div>';
 if(!trafficData)return controls+'<p class="fc-note">'+esc(trafficError||"방문 통계를 불러오는 중입니다…")+'</p>';
 const d=trafficData,days=d.days.slice(-trafficRange),sum=k=>days.reduce((s,x)=>s+(x[k]||0),0),max=Math.max(1,...days.map(x=>Math.max(x.visitors,x.views)));
 const visitors=sum("visitors"),views=sum("views"),a=d.adsense||{},ok=a.status==="ok",money=v=>Math.round(v).toLocaleString("ko-KR")+"원",period=trafficRange===1?"오늘":"선택 기간",adPeriod=ok?(a.start||"")+" ~ "+(a.end||"")+" · 계정 시간대":"AdSense 공식 보고서";
 const metric=(label,value,sub)=>'<div class="fc-kpi"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(sub)+'</small></div>';
 const status=a.status==="not_configured"?"AdSense API 연동 필요":"AdSense 보고서를 불러오지 못했습니다.";
 return controls+'<div class="fc-admin-kpis fc-traffic-kpis">'+metric(period+" 방문자",count(visitors)+"명",trafficRange===1?"일별 브라우저 추정 · KST":"일별 방문자 합산 · KST")+metric("사이트 조회수",count(views)+"회","내부 페이지 조회 · KST")+metric("AdSense 조회수",ok?count(a.views)+"회":"—",ok?"공식 광고 페이지 조회":"연동 후 표시")+metric("예상 사이트 방문 수익",ok?money(a.earnings):"—",ok?"AdSense 예상 수입 · KRW":"연동 후 표시")+metric("페이지 RPM",ok&&a.rpm!==null?money(a.rpm):"—","AdSense 조회 1,000회당 수익")+metric("방문자당 사이트 조회",visitors?(views/visitors).toFixed(1)+"회":"—","내부 조회수 ÷ 방문자")+'</div><p class="fc-note">'+(ok?esc(adPeriod)+" · 광고 데이터는 지연 및 정산 조정될 수 있습니다.":esc(status))+' · <a href="https://adsense.google.com/adsense/" target="_blank" rel="noopener noreferrer">AdSense 보고서 열기</a></p><section class="fc-dash-card fc-traffic-trend"><h3>일별 방문 추이</h3><div class="fc-chart-legend"><span>● 방문자</span><span>● 사이트 조회</span></div><div class="fc-traffic-scroll"><div class="fc-traffic-chart" style="--days:'+days.length+'">'+days.map(x=>'<div class="fc-chart-day"><div class="fc-chart-bars"><i class="fc-chart-members" style="height:'+x.visitors/max*100+'%" title="방문 '+count(x.visitors)+'"><small>'+count(x.visitors)+'</small></i><i class="fc-chart-posts" style="height:'+x.views/max*100+'%" title="조회 '+count(x.views)+'"><small>'+count(x.views)+'</small></i></div><span>'+esc(x.day.slice(5))+'</span></div>').join("")+'</div></div></section><div class="fc-admin-charts">'+trafficBreakdown("인기 메뉴 · 사이트 조회수",d.pages)+trafficBreakdown("유입 경로 · 접속 횟수",d.entries||[])+'</div><p class="fc-note">사이트 통계는 한국 시간 기준입니다. 날짜를 넘긴 동일 브라우저는 중복 합산됩니다. AdSense 수치는 계정 시간대를 따르며 사이트 통계와 다를 수 있습니다. 로그인 관리자·일반 봇·추적 거부 이용자는 제외되며 이전 기록은 그대로 유지됩니다.</p>';
}

let adsenseData=null,adsenseSeq=0,adsenseRange="month";
async function loadAdsense(){
 const seq=++adsenseSeq;adsenseData=null;renderAdmin();
 let data;try{data=await get("admin/adsense?range=analysis")}catch{data={status:"unavailable"}}
 if(seq!==adsenseSeq)return;adsenseData=data;if(adminTab==="adsense")renderAdmin();
}
function adsenseView(){
 const d=adsenseData,controls='<div class="fc-traffic-controls"><span>AdSense 공식 보고서 · 계정 시간대 · KRW</span><button type="button" data-adsense-refresh>새로고침</button></div>';
 if(!d)return controls+'<p class="fc-note">광고 수익을 불러오는 중입니다…</p>';
 if(d.status!=="ok"||!Array.isArray(d.days)||!d.month)return controls+'<section class="fc-dash-card"><h3>'+ (d.status==="not_configured"?"AdSense 계정 연동 필요":"광고 보고서를 불러오지 못했습니다.")+'</h3><p class="fc-note">실제 보고서 연결 전에는 임의 수익이나 조회수를 표시하지 않습니다.</p><a href="https://adsense.google.com/adsense/" target="_blank" rel="noopener noreferrer">AdSense 열기</a></section>';
 const money=v=>v===null||!Number.isFinite(v)?"—":Math.round(v).toLocaleString("ko-KR")+"원",num=v=>v.toLocaleString("ko-KR"),month=d.end.slice(0,7);
 const selected=adsenseRange==="month"?d.days.filter(x=>x.day.startsWith(month)):d.days.slice(-Number(adsenseRange)),today=d.days.at(-1),yesterday=d.days.at(-2),earnings=selected.reduce((s,x)=>s+x.earnings,0),views=selected.reduce((s,x)=>s+x.views,0),rpm=views?earnings*1000/views:null;
 const metric=(label,value,sub)=>'<div class="fc-kpi"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(sub)+'</small></div>';
 const max=Math.max(1,...selected.map(x=>Math.abs(x.earnings)));
 const tabs='<div class="fc-tabs">'+[["7","최근 7일"],["30","최근 30일"],["month","이번 달"]].map(([v,l])=>'<button type="button" data-adsense-range="'+v+'" aria-pressed="'+(adsenseRange===v)+'">'+l+'</button>').join("")+'</div>';
 return controls+'<div class="fc-admin-kpis fc-traffic-kpis">'+metric("오늘 예상 수익",money(today.earnings),"진행 중인 날짜")+metric("어제 예상 수익",money(yesterday?.earnings),"전일 보고서")+metric("이번 달 누적 수익",money(d.month.total),month)+metric("월말 예상 수익",money(d.month.forecast),d.month.daysCompleted?d.month.daysCompleted+"일의 일평균 × "+d.month.daysInMonth+"일":"완료된 날짜 부족")+'</div><div class="fc-traffic-controls"><span>기간별 수익 분석</span>'+tabs+'</div><div class="fc-admin-kpis fc-traffic-kpis">'+metric("기간 수익",money(earnings),"AdSense 예상 수입")+metric("광고 페이지 조회수",num(views)+"회","AdSense 공식 조회")+metric("페이지 RPM",money(rpm),"조회 1,000회당 수익")+'</div><section class="fc-dash-card fc-traffic-trend"><h3>일별 예상 수익 추이</h3><div class="fc-traffic-scroll"><div class="fc-traffic-chart" style="--days:'+selected.length+'">'+selected.map(x=>'<div class="fc-chart-day"><div class="fc-chart-bars"><i class="fc-chart-members" style="height:'+Math.max(0,x.earnings)/max*100+'%" title="'+esc(money(x.earnings))+'"><small>'+esc(money(x.earnings))+'</small></i></div><span>'+esc(x.day.slice(5))+'</span></div>').join("")+'</div></div></section><section class="fc-dash-card"><h3>일별 수익 · 조회수 · RPM</h3><div class="fc-traffic-scroll"><table style="width:100%;text-align:right;font-size:.85rem"><thead><tr><th scope="col">날짜</th><th scope="col">조회수</th><th scope="col">예상 수익</th><th scope="col">RPM</th></tr></thead><tbody>'+selected.slice().reverse().map(x=>'<tr><td>'+esc(x.day.slice(5))+'</td><td>'+num(x.views)+'</td><td>'+esc(money(x.earnings))+'</td><td>'+esc(money(x.rpm))+'</td></tr>').join("")+'</tbody></table></div></section><p class="fc-note">보고 기간: '+esc(selected[0]?.day||"")+' ~ '+esc(d.end)+' · 월말 예상은 오늘을 제외한 이번 달 일평균 기준이며 확정 수익이 아닙니다. 데이터는 지연 및 정산 조정될 수 있습니다.</p>';
}

let ingameItems=null,ingameBusy=false;
function ingameView(){
 const rows=ingameItems===null?'<p class="fc-note">목록을 불러오지 못했습니다.</p>':ingameItems.length?ingameItems.map(x=>'<form class="fc-ops-row" data-ingame-name="'+esc(x.name)+'"><div class="fc-ops-line"><b>'+esc(x.name)+'</b><span class="fc-ops-state" data-state="'+(x.cash?"ok":"limited")+'">'+(x.cash?count(x.cash)+" 캐시":"가격 필요")+'</span></div><div class="fc-report-actions"><label>캐시 가격 <input name="cash" type="number" inputmode="numeric" min="100" max="1000000" required value="'+(x.cash||"")+'" placeholder="예: 99000"></label><button type="submit">저장</button></div></form>').join(""):'<p class="fc-note">새로 나온 게임 전용 상품이 없습니다.</p>';
 return '<section class="fc-dash-card"><h3>게임 전용 상품 가격</h3>'+rows+'<p class="fc-note">넥슨 판매 안내 공지에서 자동으로 찾습니다. 공지에 가격이 없어 가격만 넣으면 현질 효율 순위에 반영됩니다(최대 10분).</p></section>';
}
// 24시간 성공률로 판단해요. 잘못된 요청(4xx)은 서버 문제가 아니라서 성공률에서 빼요.
function apiState(k,list){
 if(k==="trade")return ["운영 안 함","","닫아 둔 기능이라 요청이 와도 안내만 보내요"];
 const n={ok:0,error:0,limited:0,invalid:0};let last=0;for(const r of list)if(r.feature===k){n[r.outcome]=(n[r.outcome]||0)+Number(r.n||0);last=Math.max(last,r.last_at)}
 const valid=n.ok+n.error+n.limited,all=valid+n.invalid;
 if(!all)return ["최근 24시간 이용 없음","",""];
 const detail="24시간 "+count(all)+"회 · 서버 오류 "+count(n.error)+" · 호출 제한 "+count(n.limited)+" · 잘못된 요청 "+count(n.invalid)+" · 마지막 "+date(last);
 if(!valid)return ["잘못된 요청만 있음","",detail];
 const rate=n.ok/valid*100,text="성공 "+(rate===100?"100":(Math.floor(rate*10)/10).toFixed(1))+"%";
 return rate>=95?["정상 · "+text,"ok",detail]:rate>=80?["일부 실패 · "+text,"limited",detail]:["확인 필요 · "+text,"error",detail];
}
let opsUsage=null,opsData=null,opsRange=7,opsError="",opsSeq=0;
const opsLabels={diag_official:"공식경기 전적진단",diag_manager:"감독모드 전적진단",card_search:"선수 카드 검색",boost_rank:"강화 효율 계산",boost_lookup:"공식 재료비 추가 조회",enhance_sim:"강화 시뮬 1회",cash_calc:"현질 효율 계산",squad_generate:"AI 스쿼드 추천",mini_game:"미니게임",nexon:"넥슨 전적 API",boost:"재료비 API",shop:"상점·확률 API",trade:"선수 거래소 API",teamcolor:"팀컬러 API",arcade:"미니게임 API"};
async function loadOps(){const seq=++opsSeq;opsData=null;opsError="";renderAdmin();try{const [d,usage,ingame]=await Promise.all([get("admin/ops?range="+opsRange),get("admin/traffic?range="+opsRange).catch(()=>null),get("admin/ingame").catch(()=>null)]);if(seq!==opsSeq)return;ingameItems=ingame?.items||null;opsData=d;opsUsage=usage;$( "fcAdminUpdated").textContent="갱신 "+date(d.generated)}catch{if(seq!==opsSeq)return;opsError="운영 통계를 불러오지 못했습니다."}if(["usage","system"].includes(adminTab))renderAdmin()}
function opsGroup(channel){const out={};for(const r of opsData?.rows||[]){if(r.channel!==channel)continue;const x=out[r.feature]||={n:0,ok:0,empty:0,error:0,limited:0,invalid:0,ms:0,max:0};x.n+=r.n;x[r.outcome]=(x[r.outcome]||0)+r.n;x.ms+=r.total_ms;x.max=Math.max(x.max,r.max_ms)}return out}
function opsView(system){const controls='<div class="fc-traffic-controls"><span>한국 시간 기준 · 최근 30일</span><div class="fc-tabs">'+[1,7,30].map(n=>'<button type="button" data-ops-range="'+n+'" aria-pressed="'+(opsRange===n)+'">'+(n===1?"오늘":"최근 "+n+"일")+'</button>').join("")+'</div></div>';
 if(!opsData)return controls+'<p class="fc-note">'+esc(opsError||"운영 통계를 불러오는 중…")+'</p>';
 const d=opsData,g=opsGroup(system?"api":"feature"),keys=system?["nexon","boost","shop","trade","teamcolor","arcade"]:["diag_official","diag_manager","card_search","boost_rank","boost_lookup","enhance_sim","cash_calc","squad_generate","mini_game"],sum=k=>Object.values(g).reduce((n,x)=>n+(x[k]||0),0),total=sum("n"),pct=(a,b)=>b?(a/b*100).toFixed(1)+"%":"—";
 const row=(title,body,detail="",state="")=>'<div class="fc-ops-row"><div class="fc-ops-line"><b>'+esc(title)+'</b><span class="fc-ops-state" data-state="'+esc(state)+'">'+esc(body)+'</span></div>'+(detail?'<small class="fc-ops-detail">'+esc(detail)+'</small>':'')+'</div>';
 let h=controls+'<div class="fc-admin-kpis">'+trafficMetric(system?"API 요청":"기능 실행 완료",total,"선택 기간")+trafficMetric("성공",sum("ok"),pct(sum("ok"),total))+trafficMetric("오류",sum("error"),pct(sum("error"),total))+trafficMetric(system?"호출 제한":"결과 없음",sum(system?"limited":"empty"),"선택 기간")+'</div>';
 if(!system){h+=trafficBreakdown("상세 기능 이용 · 실제 동작",opsUsage?.features||[]);h+='<section class="fc-dash-card"><h3>기능 사용 순위</h3>'+keys.sort((a,b)=>(g[b]?.n||0)-(g[a]?.n||0)).map(k=>{const x=g[k]||{n:0,ok:0,empty:0,error:0,ms:0};return '<div class="fc-traffic-row"><div><b>'+esc(opsLabels[k])+'</b><span>'+count(x.n)+'회 · 성공 '+pct(x.ok,x.n)+'</span></div><div class="fc-traffic-track"><i style="width:'+(x.n/Math.max(1,...Object.values(g).map(v=>v.n))*100)+'%"></i></div><small>결과 없음 '+count(x.empty)+' · 오류 '+count(x.error)+(x.ms?' · 평균 '+(x.ms/x.n/1000).toFixed(2)+'초':'')+'</small></div>'}).join("")+'</section><p class="fc-note">상세 기능 이용은 클릭·검색 요청 등 실제 동작 기준이며, 아래 성공·오류 통계는 완료·실패 기준입니다. 닉네임·검색어·회원 ID는 저장하지 않습니다. 관리자 및 추적 거부 이용자 제외. 수집 시작 이전 기록 및 취소·종료된 요청은 포함되지 않습니다.</p>';return h}
 const freshness=(v,limit)=>{if(!v)return "미확인";const raw=String(v),t=Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(raw)?raw+"T00:00:00+09:00":raw);if(!Number.isFinite(t)||t>Date.now()+300000)return "시각 확인 필요";const h=(Date.now()-t)/3600000;return (h>limit?"갱신 지연":"최근 갱신")+" · "+(h<1?Math.max(0,Math.round(h*60))+"분 전":h.toFixed(1)+"시간 전")};
 const m=d.manifest||{};
 h+='<div class="fc-admin-charts"><section class="fc-dash-card"><h3>API 상태 · 최근 24시간</h3>'+keys.map(k=>{const x=g[k],[text,state,detail]=apiState(k,d.latest||[]);return row(opsLabels[k],text,[detail,k!=="trade"&&x?"평균 "+(x.ms/x.n/1000).toFixed(2)+"초":""].filter(Boolean).join(" · "),state)}).join("")+'</section><section class="fc-dash-card"><h3>배포 및 데이터 상태</h3>'+row("D1 데이터베이스","연결 확인")+row("넥슨 API 키",d.nexonConfigured?"설정됨 (실제 응답은 왼쪽 참고)":"미설정")+row("현재 배포 빌드",m.built_at||"미확인")+row("선수 시세 수집",m.market_at||m.market_date||"미확인")+row("소식·축구 기사 통합 피드",m.news_at||"미확인")+row("선수 시세 상태",freshness(m.market_at||m.market_date,48))+row("뉴스 피드 상태",freshness(m.news_at,3))+row("강화 재료비 엔진",m.material_engine==="official_ovr_v2"?"공식 OVR 시세 자동 계산":"배포 상태 확인 필요")+'</section></div><p class="fc-note">실제 API HTTP 응답(캐시 포함)과 배포된 데이터의 갱신 시각을 표시합니다. 최근 요청이 없으면 정상으로 간주하지 않습니다. 잘못된 요청은 주소를 틀리게 부른 것이라 성공률에서 뺍니다. 넥슨 원본 호출량·Cloudflare 요금제 한도·실패한 미배포 작업은 별도 관리 화면 확인이 필요합니다.</p>';return h
}
let reportData=null,reportError="",reportSeq=0;
async function loadMarketReport(){const seq=++reportSeq;reportData=null;reportError="";renderAdmin();try{const r=await fetch("/market-data/daily-report.json",{cache:"no-cache"});if(!r.ok)throw Error("report");const d=await r.json();if(seq!==reportSeq)return;reportData=d}catch{if(seq!==reportSeq)return;reportError="시세 리포트를 불러오지 못했습니다."}if(adminTab==="marketReport")renderAdmin()}
function marketReportView(){if(!reportData)return '<p class="fc-note">'+esc(reportError||"시세 데이터를 불러오는 중…")+'</p>';if(!reportData.ready)return '<p class="fc-note">전일 비교 데이터가 아직 없습니다. 다음 시세 수집 후 확인해 주세요.</p>';return '<div class="fc-report-grid"><section class="fc-dash-card fc-report-preview"><div class="fc-report-heading"><h3>홍보 이미지</h3><small>1080 × 1350 PNG</small></div><canvas id="fcMarketReportCanvas" width="1080" height="1350" aria-label="일일 시세 리포트 이미지"></canvas><div class="fc-report-actions"><button type="button" class="fc-primary" data-report-action="image">이미지 저장</button><button type="button" data-report-action="share">공유</button></div></section><section class="fc-dash-card"><div class="fc-report-heading"><h3>게시글 초안</h3><small>수정 후 복사</small></div><label class="fc-report-label">제목<input id="fcMarketTitle" maxlength="150" value="'+esc(FGMarketReport.title(reportData))+'"></label><label class="fc-report-label">내용<textarea id="fcMarketText" rows="16">'+esc(FGMarketReport.body(reportData))+'</textarea></label><div class="fc-report-actions"><button type="button" data-report-action="title">제목 복사</button><button type="button" class="fc-primary" data-report-action="body">본문 복사</button></div><p class="fc-note">직접 검토 후 게시하세요. 비교 기준일과 실제 시세 수집값을 사용하며 자동 게시하지 않습니다.</p></section></div><p class="fc-note" id="fcMarketReportStatus" role="status" aria-live="polite"></p>'}
async function reportAction(action){const el=$("fcMarketReportStatus"),c=$("fcMarketReportCanvas");if(!el||!reportData?.ready)return;try{if(action==="title"||action==="body"){const target=$(action==="title"?"fcMarketTitle":"fcMarketText");try{await navigator.clipboard.writeText(target.value)}catch{target.focus();target.select();if(!document.execCommand("copy"))throw Error("복사할 내용을 선택했습니다. 직접 복사해 주세요.")}el.textContent="복사했습니다.";return}const blob=await new Promise(resolve=>c.toBlob(resolve,"image/png"));if(!blob)throw Error("이미지를 생성하지 못했습니다.");const file=new File([blob],"피파고수_시세리포트_"+reportData.date+".png",{type:"image/png"});if(action==="share"&&navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:$("fcMarketTitle").value});el.textContent="공유했습니다."}catch(e){if(e.name!=="AbortError")throw e}return}const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=file.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);el.textContent=action==="share"?"이미지를 저장한 뒤 공유해 주세요.":"이미지 저장을 요청했습니다."}catch(e){el.textContent=e.message||"처리하지 못했습니다."}}
function selectAdmin(tab){adminTab=tab;if(tab==="traffic")return loadTraffic();if(tab==="adsense")return loadAdsense();if(["usage","system"].includes(tab))return loadOps();if(tab==="marketReport")return loadMarketReport();if(tab==="feedback")return loadAdminFeedback();if(tab==="kakao")return loadKakao();renderAdmin()}

function memberRows(rows, automated = []){
 const regular=entries(rows,x=>entry(x.nickname||"닉네임 미설정",date(x.created)+" · "+(x.suspended?"정지":"정상")+" · "+(x.rank?.name||"")+" · "+count(x.rank?.points)+" 포인트",btn("상세","data-admin","member-detail:"+x.id)+btn("포인트 조정","data-admin","points:"+x.id)+btn("로그인 해제","data-admin","member-sessions:"+x.id)+btn(x.suspended?"해제":"정지","data-admin","member:"+x.id+":"+(x.suspended?0:1))));
 if(!automated.length)return regular;
 const scheduled=entries(automated,x=>{
  const label="작성용 예비계정 · "+date(x.created)+" · 댓글 "+count(x.comment_count)+(x.hidden?" · 게시글 숨김":"");
  const article=x.post_id&&!x.hidden?'<a href="/board/?id='+encodeURIComponent(x.post_id)+'">글 보기</a>':"";
  const comment=x.comment_post_id?'<a href="/board/?id='+encodeURIComponent(x.comment_post_id)+'">최근 댓글 글 보기</a>':"";
  return entry(x.nickname,label,[article,comment].filter(Boolean).join(" "));
 });
 return '<h3>일반 회원</h3>'+regular+'<h3>작성용 예비계정</h3>'+scheduled;
}
async function showMember(id){const d=await get("admin/member-detail?id="+encodeURIComponent(id)),x=d.member;$("fcMemberDetailTitle").textContent=x.nickname||"닉네임 미설정";$("fcMemberDetailBody").innerHTML='<p>'+esc(x.rank.name+" · "+count(x.rank.points)+" 포인트 · "+(x.suspended?"정지":"정상"))+'</p><p>게시글 '+count(x.posts)+' · 댓글 '+count(x.comments)+' · 유효 세션 '+count(x.sessions)+'</p><h3>포인트 내역</h3>'+pointRows(d.rows)+'<h3>관리 이력</h3>'+entries(d.audit,r=>entry(r.action,date(r.created)+" · "+r.reason));$("fcMemberDialog").showModal()}
let adminPointBusy=false,adminPointRequest=null;
let workflowHealthData=null,workflowHealthBusy=false,workflowHealthAt=0;
function workflowHealthView(){
 if(!workflowHealthData)return '<section class="fc-dash-card"><h3>자동 작업 상태</h3><p class="fc-note">상태 확인 중…</p></section>';
 const rows=workflowHealthData.runs||[];
 return '<section class="fc-dash-card"><h3>자동 작업 상태</h3>'+rows.map(r=>{const bad=["failure","cancelled","timed_out","action_required","startup_failure"].includes(r.conclusion),ok=r.conclusion==="success",state=bad?"error":ok?"ok":"",label=bad?"실패":ok?"정상":r.status==="unknown"?"확인 불가":r.status==="completed"?"완료 · 결과 확인 필요":"진행 중";return '<div class="fc-ops-row"><div class="fc-ops-line"><b>'+esc(r.label)+'</b><span class="fc-ops-state" data-state="'+state+'">'+label+'</span></div><small class="fc-ops-detail">'+esc((r.failed||[]).join(" · ")||(r.updated?new Date(r.updated).toLocaleString("ko-KR"):"GitHub 상태 조회 필요"))+'</small>'+(Number.isSafeInteger(r.id)?'<a href="https://github.com/fifagosuofficial-cmd/fifagosu/actions/runs/'+r.id+'" target="_blank" rel="noopener noreferrer">실행 기록</a>':'')+'</div>'}).join("")+'</section>';
}
async function refreshWorkflowHealth(){if(workflowHealthBusy||Date.now()-workflowHealthAt<60000)return;workflowHealthBusy=true;try{workflowHealthData=await get("admin/workflows")}catch{workflowHealthData={runs:[{label:"자동 작업",status:"unknown"}]}}finally{workflowHealthBusy=false;workflowHealthAt=Date.now();if(["overview","system"].includes(adminTab))renderAdmin()}}

const feedbackKinds={suggestion:"기능 제안",bug:"오류 제보",improvement:"개선 요청",other:"기타 의견",rights:"권리침해",privacy:"개인정보 문의"};
const feedbackStates={new:"미확인",review:"검토 중",done:"반영 완료",chat:"채팅 신고"};
let feedbackTab="new",socialData=null,socialError="",socialSeq=0,socialSaving=false;
async function loadAdminFeedback(){
 const seq=++socialSeq;socialData=null;socialError="";renderAdmin();
 try{const data=await get("admin/social");if(seq!==socialSeq)return;socialData=data}
 catch(e){if(seq!==socialSeq)return;socialError=e.message||"의견함을 불러오지 못했습니다."}
 if(adminTab==="feedback")renderAdmin();
}
function adminFeedbackView(){
 const contacts=socialData?.contacts||[],chat=socialData?.chat||[],legacy=adminData?.feedback||[];
 const buckets={new:[],review:[],done:[]};
 for(const x of contacts)if(Object.hasOwn(buckets,x.status))buckets[x.status].push({...x,source:"contact"});
 for(const x of legacy)buckets[x.status==="closed"?"done":"new"].push({...x,source:"feedback"});
 for(const rows of Object.values(buckets))rows.sort((a,b)=>b.created-a.created);
 const counts={new:buckets.new.length,review:buckets.review.length,done:buckets.done.length,chat:chat.length};
 let h='<div class="fc-feedback-toolbar"><nav class="fc-feedback-tabs" aria-label="건의·오류 소분류">'+Object.entries(feedbackStates).map(([k,v])=>'<button type="button" data-feedback-tab="'+k+'" aria-pressed="'+(feedbackTab===k)+'">'+v+(socialData?' <small>'+counts[k]+'</small>':'')+'</button>').join("")+'</nav><button type="button" data-feedback-refresh>새로고침</button></div>';
 if(!socialData&&!socialError)return h+'<div class="fg-result-loading" role="status"><span class="fg-load-spinner" aria-hidden="true"></span><strong>건의·오류 불러오는 중</strong></div>';
 if(socialError)h+='<p class="fc-error" role="alert">'+esc(socialError)+' · 새로고침해 주세요.</p>';
 if(feedbackTab==="chat")return h+(chat.length?chat.map(x=>'<article class="fc-feedback-entry"><div class="fc-feedback-head"><b>'+esc(x.nickname)+'</b><span>신고 '+count(x.reports)+'건 · '+(x.hidden?'숨김':'표시 중')+'</span><time>'+esc(date(x.created))+'</time></div><p>'+esc(x.body)+'</p><button type="button" data-chat-moderate="'+esc(x.id)+'" data-chat-legacy="'+(typeof x.id==="number")+'" data-chat-hidden="'+(!x.hidden)+'">'+(x.hidden?'복구':'숨김')+'</button></article>').join(""):'<p class="fc-note">신고된 채팅 메시지가 없습니다.</p>');
 const rows=buckets[feedbackTab];
 if(!rows.length)return h+'<p class="fc-note">'+(feedbackTab==="done"?"반영 완료된 의견이 없습니다.":feedbackTab==="review"?"검토 중인 의견이 없습니다.":"미확인 의견이 없습니다.")+'</p>';
 return h+rows.map(x=>{
 const state=x.source==="contact"?x.status:x.status==="closed"?"done":"new";
 const title='<div class="fc-feedback-head"><b>'+esc(x.nickname||"비회원")+'</b><span>'+esc(feedbackKinds[x.kind]||x.kind)+' · '+(x.source==="contact"?'채팅 의견함':'마이페이지')+'</span><time>'+esc(date(x.created))+'</time></div>';
 const body='<p class="fc-feedback-message">'+esc(x.body)+'</p>'+(x.page?'<small class="fc-feedback-page">접수 페이지 '+esc(x.page)+'</small>':'');
 if(x.source==="feedback")return '<article class="fc-feedback-entry">'+title+body+(x.reply?'<p class="fc-feedback-reply">답변: '+esc(x.reply)+'</p>':'')+(state==="done"?'':btn("답변 및 완료","data-admin","feedback:"+x.id))+'</article>';
 return '<article class="fc-feedback-entry">'+title+body+'<form class="fc-feedback-form" data-contact-id="'+esc(x.id)+'"><label>처리 상태<select name="status">'+Object.entries(feedbackStates).filter(([k])=>k!=="chat").map(([k,v])=>'<option value="'+k+'"'+(state===k?' selected':'')+'>'+v+'</option>').join("")+'</select></label><label class="fc-feedback-answer">비공개 답변<textarea name="reply" rows="2" maxlength="2000" placeholder="회원에게 전달할 답변"'+(x.nickname==="비회원"?' disabled':'')+'>'+esc(x.reply||"")+'</textarea></label><button type="submit" class="fc-primary">저장</button></form></article>';
 }).join("");
}

function renderAdmin(){
 tabs($("fcAdminTabs"),adminLabels,adminTab);let h='<h2>'+adminLabels[adminTab]+'</h2>';
 if(adminTab==="overview"){h+=workflowHealthView()+adminOverview(adminData);void refreshWorkflowHealth()}
 else if(adminTab==="traffic")h+=trafficView();
 else if(adminTab==="adsense")h+=adsenseView();
 else if(["usage","system"].includes(adminTab)){if(adminTab==="system"){h+=workflowHealthView();void refreshWorkflowHealth()}h+=opsView(adminTab==="system");if(adminTab==="system"&&opsData)h+=ingameView()}
 else if(adminTab==="marketReport")h+=marketReportView();
 else if(adminTab==="feedback")h+=adminFeedbackView();
 else if(adminTab==="kakao")h+=kakaoView();
 else{
 const rows=adminData[adminTab]||[];h+='<p class="fc-note">최근 최대 100건 · '+(rows.length+(adminTab==="members"?adminData.automatedMembers?.length||0:0))+'건 표시</p><label class="fc-admin-filter">검색<input type="search" id="fcAdminSearch" placeholder="'+(adminTab==="members"?"회원 닉네임 검색":"현재 목록에서 검색")+'">'+(adminTab==="members"?'<button type="button" id="fcMemberSearch">전체 회원 검색</button>':"")+'</label><div id="fcAdminEntries">';
 if(adminTab==="reports")h+=entries(rows,x=>entry("신고 #"+x.id+" · 글 #"+x.post_id,x.reason+" · "+x.status,'<a href="/board/?id='+x.post_id+'">글 보기</a> '+(x.status==="open"?btn("처리 완료","data-admin","report:"+x.id):"")));

 if(adminTab==="members")h+=memberRows(rows,adminData.automatedMembers);
 if(adminTab==="posts")h+=entries(rows,x=>entry(x.title,date(x.created)+" · "+(labels[x.category]||x.category)+" · 조회 "+count(x.views)+" · "+(x.hidden?"숨김":"공개"),'<a href="/board/?id='+x.id+'">보기</a> '+btn(x.hidden?"복구":"숨김","data-admin","post:"+x.id+":"+(x.hidden?0:1))));
 if(adminTab==="comments")h+=entries(rows,x=>entry(x.body,date(x.created)+" · 글 #"+x.post_id+" · "+(x.hidden?"숨김":"공개"),'<a href="/board/?id='+x.post_id+'">글 보기</a> '+btn(x.hidden?"복구":"숨김","data-admin","comment:"+x.id+":"+(x.hidden?0:1))));
 if(adminTab==="audit")h+=entries(rows,x=>entry(x.action+" · "+x.target,date(x.created)+" · "+x.reason));
 h+='</div>'}
 $("fcAdminBody").innerHTML=h;
 if($("fcMarketReportCanvas")){const canvas=$("fcMarketReportCanvas"),data=reportData;FGMarketReport.draw(canvas,data);document.fonts?.ready.then(()=>{if(canvas.isConnected)FGMarketReport.draw(canvas,data)})}
 if($("fcMemberSearch"))$("fcMemberSearch").onclick=act(async()=>{const d=await get("admin/member-search?q="+encodeURIComponent($("fcAdminSearch").value.trim()));if(adminTab==="members")$("fcAdminEntries").innerHTML=memberRows(d.rows,d.automatedMembers)});
 if($("fcAdminSearch"))$("fcAdminSearch").oninput=e=>{const q=e.target.value.trim().toLowerCase();$("fcAdminEntries").querySelectorAll(".fc-entry").forEach(el=>el.hidden=!el.textContent.toLowerCase().includes(q))};
}
if(screen==="admin"){
 $("fcAdminTabs").onclick=act(async e=>{const b=e.target.closest("[data-tab]");if(b)await selectAdmin(b.dataset.tab)});
 $("fcAdminRefresh").onclick=act(loadAdmin);
 const kakaoResult=query.get("kakao");
 const kakaoResultText={
   connected:"카카오 계정을 연결했습니다.",
   permission:"카카오톡 메시지 전송에 동의해 주세요.",
   state:"카카오 연결 요청이 만료됐거나 요청한 브라우저와 다릅니다. 다시 연결해 주세요.",
   authorization:"카카오 인증이 완료되지 않았습니다. 다시 연결해 주세요.",
   token:"카카오 토큰을 발급받지 못했습니다.",
   network:"카카오 토큰 서버에 연결할 수 없습니다.",
   response:"카카오에서 올바른 토큰 응답을 받지 못했습니다.",
   state_check:"D1에서 카카오 연결 요청을 확인하지 못했습니다.",
   db_init:"D1 카카오 설정을 초기화하지 못했습니다.",
   lease:"D1 카카오 발송 잠금을 확인하지 못했습니다.",
   busy:"다른 카카오 요청이 진행 중입니다. 잠시 후 다시 시도해 주세요.",
   encryption:"카카오 토큰을 암호화하지 못했습니다.",
   storage:"D1에 카카오 토큰을 저장하지 못했습니다.",
   service:"카카오 연결을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요."
 };
 const kakaoMessage=Object.hasOwn(kakaoResultText,kakaoResult)?kakaoResultText[kakaoResult]:
   /^KOE[0-9]{3}$/.test(kakaoResult||"")?"카카오 토큰 발급 오류 ("+kakaoResult+").":"";
 if(kakaoMessage){
   adminTab="kakao";
   query.delete("kakao");
   history.replaceState(null,"",location.pathname+(query.size?"?"+query:""));
 }
 $("fcAdminBody").addEventListener("submit",delegated("#fcKakaoSettings",async e=>{
   if(kakaoBusy)return;
   const f=e.target,b=f.querySelector("button");
   kakaoBusy=b.disabled=true;
   try{
     kakaoData=await post("admin/kakao/settings",Object.fromEntries(Object.keys(kakaoFields).map(key=>[key,f.elements[key].checked])));
     if(adminTab==="kakao")renderAdmin();
     status("카카오톡 알림 설정을 저장했습니다.");
   }finally{kakaoBusy=b.disabled=false}
 }));
 $("fcAdminBody").addEventListener("submit",delegated("form[data-ingame-name]",async e=>{
   if(ingameBusy)return;
   const f=e.target.closest("form[data-ingame-name]"),b=f.querySelector("button");
   ingameBusy=b.disabled=true;
   try{ingameItems=(await post("admin/ingame-price",{name:f.dataset.ingameName,cash:Number(f.elements.cash.value)})).items;if(adminTab==="system")renderAdmin();status("가격을 저장했습니다. 10분 안에 현질 효율에 반영됩니다.")}
   finally{ingameBusy=b.disabled=false}
 }));
 $("fcAdminBody").addEventListener("click",delegated("[data-kakao]",async e=>{
   if(kakaoBusy)return;
   const b=e.target.closest("[data-kakao]"),action=b.dataset.kakao;
   kakaoBusy=b.disabled=true;
   try{
     const result=await post("admin/kakao/"+action,{});
     if(action==="connect"){location.assign(result.url);return}
     status("전일 보고서를 카카오톡에 테스트 발송했습니다.");
   }finally{kakaoBusy=b.disabled=false}
 }));
 if(kakaoMessage)status(kakaoMessage,kakaoResult!=="connected");
 $("fcAdminBody").addEventListener("submit",delegated("form[data-contact-id]",async e=>{if(socialSaving)return;const f=e.target.closest("form[data-contact-id]"),v=form(f);socialSaving=true;const b=f.querySelector("button[type=submit]");b.disabled=true;try{await post("admin/contact",{id:Number(f.dataset.contactId),status:v.status,reply:v.reply||""});status("처리 상태를 저장했습니다.");await loadAdminFeedback()}finally{socialSaving=false;b.disabled=false}}));
 $("fcAdminBody").onclick=delegated("[data-feedback-tab],[data-feedback-refresh],[data-chat-moderate],[data-report-action],[data-ops-range],[data-traffic-range],[data-adsense-range],[data-adsense-refresh],[data-jump],[data-admin]",async e=>{const feedback=e.target.closest("[data-feedback-tab]");if(feedback&&Object.hasOwn(feedbackStates,feedback.dataset.feedbackTab)){feedbackTab=feedback.dataset.feedbackTab;renderAdmin();return}if(e.target.closest("[data-feedback-refresh]")){await loadAdmin();return}const chat=e.target.closest("[data-chat-moderate]");if(chat){if(chat.disabled)return;chat.disabled=true;try{await post("admin/live-chat",{id:chat.dataset.chatLegacy==="true"?Number(chat.dataset.chatModerate):chat.dataset.chatModerate,hidden:chat.dataset.chatHidden==="true"});await loadAdminFeedback()}finally{chat.disabled=false}return}const report=e.target.closest("[data-report-action]");if(report){await reportAction(report.dataset.reportAction);return}const ops=e.target.closest("[data-ops-range]");if(ops){opsRange=Number(ops.dataset.opsRange);await loadOps();return}const adRange=e.target.closest("[data-adsense-range]");if(adRange){adsenseRange=adRange.dataset.adsenseRange;renderAdmin();return}if(e.target.closest("[data-adsense-refresh]")){await loadAdsense();return}const range=e.target.closest("[data-traffic-range]");if(range){trafficRange=Number(range.dataset.trafficRange);await loadTraffic();return}const jump=e.target.closest("[data-jump]");if(jump&&Object.hasOwn(adminLabels,jump.dataset.jump)){await selectAdmin(jump.dataset.jump);return}const b=e.target.closest("[data-admin]");if(!b)return;const [type,id,flag]=b.dataset.admin.split(":");if(type==="member-detail"){await showMember(id);return}if(type==="points"){if(adminPointBusy)return;const raw=prompt("지급은 양수, 차감은 음수로 입력하세요. (예: 100 또는 -50)");if(raw===null)return;const amount=Number(raw);if(!Number.isSafeInteger(amount)||amount===0||Math.abs(amount)>100000)throw Error("1~100,000 범위의 정수를 입력하세요.");const reason=prompt("포인트 조정 사유 (개인정보 입력 금지)");if(!reason?.trim()||!confirm((amount>0?"지급 ":"차감 ")+Math.abs(amount)+" 포인트를 적용할까요?"))return;const key=JSON.stringify({id,amount,reason});if(!adminPointRequest||adminPointRequest.key!==key)adminPointRequest={key,id:crypto.randomUUID()};adminPointBusy=true;try{await post("admin/points",{id,amount,reason,request_id:adminPointRequest.id});adminPointRequest=null;await loadAdmin()}finally{adminPointBusy=false}return}const reason=prompt(type==="feedback"?"회원에게 전달할 답변":"처리 사유");if(!reason)return;if(type==="member-sessions"&&!confirm("이 회원의 모든 로그인 세션을 종료할까요?"))return;await post("admin/"+type,{id:type.startsWith("member")?id:Number(id),reason,hidden:flag==="1",suspended:flag==="1"});await loadAdmin()});
}
// Public board content must not wait for optional member/profile requests.
async function bootPublicBoard(initialId){
  profile();
  void get("me").then(j=>{
    member=j.member;
    profile();
    $("fcWrite").disabled=category==="popular"||!member?.nickname||!!member.suspended||!!member.needsPolicy;
    syncMobileWrite();
    if(member&&currentPost&&selected===currentPost.id){
      void readPost(selected).catch(()=>{});
    }
  }).catch(()=>{/* Optional profile failure leaves the public board usable. */});
  if(initialId>0){
    const seq=postSeq+1;
    try{await readPost(initialId,true)}catch(e){
      if(seq!==postSeq)return;
      boardError(e);
      if(!listReady)void loadPosts().catch(()=>{});
    }
  }else{
    setBoardMode("list");
    const seq=listSeq+1;
    try{await loadPosts()}catch(e){
      if(seq!==listSeq)return;
      status(e.message||"게시글 목록을 불러오지 못했습니다.",true);
      if(!listReady)$("fcPosts").innerHTML='<tr><td colspan="6" class="fc-empty">게시글 목록을 불러오지 못했습니다.</td></tr>';
    }
  }
}
const initialBoardId=screen==="board"?Number(query.get("id")):0;
if(screen==="board"&&(initialBoardId>0||!(Number(query.get("edit"))>0||query.has("write")||query.get("compose")==="1"))){
  void bootPublicBoard(initialBoardId);
  return;
}
(async()=>{try{const meP=get("me"),initialId=screen==="board"?Number(query.get("id")):0,initialPost=initialId>0?get("post?id="+initialId).catch(error=>({error})):null;const j=await meP;member=j.member;profile();if(screen==="board"){if(initialId>0)await readPost(initialId,true,initialPost);else if(Number(query.get("edit"))>0)await openComposer(Number(query.get("edit")));else if(query.has("write")||query.get("compose")==="1")await openComposer();else{setBoardMode("list");await loadPosts()}}
 if(screen==="mypage"&&member?.nickname&&!member.suspended&&!member.needsPolicy)await loadMine();if(screen==="admin"){if(member?.admin&&member.nickname&&!member.suspended&&!member.needsPolicy)await loadAdmin();else status("관리자만 접근할 수 있습니다.",true)}
}catch(e){if(e.unavailable){status("");}else status("회원 서비스를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",true);if(screen==="board"){["fcFind","fcPrev","fcNext","fcWrite","fcSearch"].forEach(k=>$(k).disabled=true);previewBoard();$("fcTabs").onclick=e=>{const b=e.target.closest("[data-tab]");if(!b)return;category=b.dataset.tab;previewBoard()}}if(screen==="mypage"){if(!member||member.needsPolicy&&!member.suspended){$("fcLogin").hidden=false;syncSignIn();status("회원 정보를 불러오지 못했습니다. 필수 동의 후 Google 로그인을 다시 시도해 주세요.",true)}else{$("fcLogin").hidden=true;status("회원 활동 정보를 불러오지 못했습니다. 다시 확인해 주세요.",true)}$("fcMine").hidden=!(member&&!member.needsPolicy&&!member.suspended);if(!$("fcMine").hidden){tabs($("fcMineTabs"),mineLabels,mineTab);$("fcMineTabs").querySelectorAll("button").forEach(b=>b.disabled=true);$("fcMineBody").textContent="회원 활동 정보를 불러오지 못했습니다."}}if(screen==="admin"){$("fcAdmin").hidden=false;tabs($("fcAdminTabs"),adminLabels,adminTab);$("fcAdminTabs").querySelectorAll("button").forEach(b=>b.disabled=true);$("fcAdminBody").textContent="관리자 인증 서버 연결 전 화면입니다. 실제 회원 정보는 표시되지 않습니다."}}})();
})();
