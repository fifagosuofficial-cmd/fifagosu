
/* Server-authoritative 포인트 and game turns. */
(()=>{"use strict";
const G={penalty:["승부차기 챌린지","⚽","도트 경기장에서 좌·중·우 슈팅"],player:["선수 맞히기","👤","국적·기록 힌트로 선수 찾기"],price:["시세 맞히기","📈","두 카드 중 더 비싼 카드 찾기"],lifting:["리프팅 챌린지","🏟️","좌우로 움직이는 공을 발끝에서 차 올리기"]};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const bp=v=>{let n=Math.round(v),a=[];for(const [d,l] of [[1e12,"조"],[1e8,"억"],[1e4,"만"]]){let x=Math.floor(n/d);if(x)a.push(x.toLocaleString("ko-KR")+l);n%=d}return a.join(" ")||n.toLocaleString("ko-KR")+" BP"};
async function request(path,body){const start=Date.now(),r=await fetch("/api/community/"+path,{credentials:"same-origin",cache:"no-store",...(body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});const d=await r.json().catch(()=>({}));if(!r.ok){const e=Error(d.message||"연결을 확인해 주세요.");e.status=r.status;throw e}d.rtt=Date.now()-start;return d}

// Original low-resolution sprites, drawn in integer pixel coordinates (no external image downloads).
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const rect=(c,x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))};
function poly(c,points,color){c.fillStyle=color;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(Math.round(x),Math.round(y)):c.moveTo(Math.round(x),Math.round(y)));c.closePath();c.fill()}
function pixelBall(c,x,y,size=4){x=Math.round(x);y=Math.round(y);const d=size;rect(c,x-d,y-d+1,d*2+1,d*2-1,"#17252d");rect(c,x-d+1,y-d,d*2-1,d*2+1,"#17252d");rect(c,x-d+1,y-d+1,d*2-1,d*2-1,"#fff8e8");rect(c,x-1,y-1,3,3,"#263945");rect(c,x-d+1,y,2,2,"#65757e");rect(c,x+1,y-d+1,2,2,"#263945")}
// Human footballers, drawn as pixel sprites; no external assets or game-start dependency.
async function requireSprite(){return true}
function footballer(c,frame,x,floor,size=48,flip=false,angle=0,keeper=false){
 const i=frame|0,kit=keeper?"#e6b846":"#e9eee6",trim=keeper?"#8e6825":"#176548",skin="#dca57e",shadow="#172b36";
 c.save();c.translate(Math.round(x),Math.round(floor-size/2));if(angle)c.rotate(angle);c.scale((flip?-1:1)*size/48,size/48);
 const stride=i===3?4:i===4?-4:0,kick=i===6||i===7;
 // Outline, hair, skin, jersey, shorts, socks and boots.
 rect(c,-8,-23,16,15,shadow);rect(c,-6,-21,12,12,skin);rect(c,-7,-23,14,5,"#382e29");rect(c,4,-17,3,4,skin);rect(c,3,-16,2,2,shadow);
 rect(c,-11,-9,22,20,shadow);rect(c,-9,-7,18,16,kit);rect(c,-9,-7,18,3,trim);rect(c,-3,-4,6,7,trim);rect(c,-8,8,16,8,"#183947");
 if(i===11){rect(c,-15,-18,5,15,kit);rect(c,10,-18,5,15,kit);rect(c,-15,-22,5,5,skin);rect(c,10,-22,5,5,skin)}
 else if(keeper){rect(c,-18,-8,9,5,kit);rect(c,9,-8,9,5,kit);rect(c,-21,-9,5,7,"#f2eee2");rect(c,16,-9,5,7,"#f2eee2")}
 else{rect(c,-15,-4+stride,6,11,kit);rect(c,9,-4-stride,6,11,kit);rect(c,-15,5+stride,5,5,skin);rect(c,10,5-stride,5,5,skin)}
 rect(c,-8,15,6,7,kit);rect(c,-9,21,9,3,shadow);
 if(kick){rect(c,2,15,8,5,kit);rect(c,8,12,10,5,kit);rect(c,17,11,5,7,shadow)}
 else{rect(c,3,15-stride,6,7,kit);rect(c,3,21-stride,10,3,shadow)}
 c.restore();
}
function crowd(c,w=256){rect(c,0,0,w,17,"#17273d");rect(c,0,17,w,18,"#31455e");rect(c,0,35,w,6,"#536a76");for(let j=0;j<3;j++)for(let i=0;i<43;i++){let x=i*6+((j%2)*3),y=10+j*8;rect(c,x,y,3,3,["#d8b498","#b7d8d1","#ec7580","#7c9bb6","#eef2d4"][(i*7+j*3)%5]);rect(c,x-1,y+3,5,3,["#536d9a","#b14a62","#389a83","#e4c46a"][(i+j*2)%4])}rect(c,0,39,w,5,"#f0e5c7");for(let i=0;i<8;i++)rect(c,i*32,40,29,3,i%2?"#568fba":"#d36e72")}
function pitch(c){crowd(c);rect(c,0,44,256,100,"#398b61");for(let i=0;i<6;i++){const y=44+i*16;rect(c,0,y,256,16,i%2?"#429967":"#388b5e")}poly(c,[[90,47],[166,47],[248,143],[8,143]],"#4da86f");for(let i=0;i<4;i++){const y=56+i*23,half=38+(y-44)*.82;poly(c,[[128-half,y],[128+half,y],[128+half+9,y+9],[128-half-9,y+9]],"#469d66")}poly(c,[[79,57],[177,57],[215,105],[41,105]],"#e1f2d7");poly(c,[[81,59],[175,59],[210,103],[46,103]],"#4a9f68");poly(c,[[104,58],[152,58],[165,78],[91,78]],"#e1f2d7");poly(c,[[106,60],[150,60],[162,76],[94,76]],"#4a9f68");rect(c,125,106,6,3,"#f3f5dc")}
function goal(c){rect(c,88,20,80,35,"#1e514c");for(let x=90;x<168;x+=7)rect(c,x,21,1,33,"#60927f");for(let y=23;y<55;y+=6)rect(c,89,y,78,1,"#60927f");rect(c,83,17,90,4,"#fcf4dd");rect(c,83,20,4,38,"#e4ebda");rect(c,169,20,4,38,"#e4ebda");rect(c,86,55,84,2,"#b8d5c2")}
function label(c,x,y,text,color="#fff6da"){c.font="bold 10px monospace";c.textAlign="center";c.fillStyle="#16312a";c.fillText(text,x+1,y+1);c.fillStyle=color;c.fillText(text,x,y)}
function penaltyFrame(c,t=0,shot=null,keeper=null,scored=null){
 const active=shot!==null,run=active?clamp(t/420):0,fly=active?clamp((t-440)/460):0,d=keeper===null?0:clamp((t-470)/340),side=keeper===null?0:keeper-1;
 const impact=active?Math.max(0,1-Math.abs(t-440)/65):0;
 c.save();c.translate(Math.round(impact*Math.sin(t*.3)*2),0);
 pitch(c);
 // Layered stadium lighting and grass texture.
 for(let i=0;i<90;i++){let x=(i*73)%256,y=62+(i*37)%80;rect(c,x,y,2,1,i%2?"#56a773":"#347e54")}
 for(let i=0;i<4;i++){rect(c,8+i*79,3,12,3,"#fff5cb");rect(c,10+i*79,6,8,2,"#a9c9cf")}
 const ripple=scored&&fly>=1?Math.sin((t-900)/45)*Math.max(0,1-(t-900)/400)*4:0;
 poly(c,[[83,17],[173,17],[166,24],[90,24]],"#a9c9c2");goal(c);
 if(ripple)for(let y=25;y<55;y+=6){for(let x=90;x<168;x+=7)rect(c,x+Math.round(ripple*Math.sin(y*.2)),y,2,1,"#d6e8d4")}
 const kx=128+side*32*d,ky=43-7*Math.sin(Math.PI*d);
 rect(c,kx-11,57,22,2,"#285c49");
 footballer(c,d>.1?3:0,kx,ky+15,38,side<0,side*d*.82,true);
 const stride=active&&run<1?Math.sin(t/48)*Math.sin(Math.PI*run):0,px=104+run*19,py=126-run*17;
 const swing=active?Math.sin(Math.PI*clamp((t-280)/330)):0;
 rect(c,px-12,py+15,26,3,"#286a45");
 const frame=scored!==null&&t>920?(scored?11:10):swing>.28?6:active&&run<1?(Math.floor(t/85)%2?3:4):2;
 footballer(c,frame,px-5,py+15,52,false);
 const end=shot===null?128:99+29*shot;
 let bx=128+(end-128)*fly,by=108-63*fly-12*Math.sin(Math.PI*fly);
 if(scored===false&&fly===1){bx=kx+side*8;by=ky-5}
 if(fly>0&&fly<1){for(let i=3;i>=1;i--){let f=Math.max(0,fly-i*.055);c.globalAlpha=.13*(4-i);pixelBall(c,128+(end-128)*f,108-63*f-12*Math.sin(Math.PI*f),3)}c.globalAlpha=1}
 rect(c,bx-4,108-51*fly,8,2,"#286a45");pixelBall(c,bx,by,Math.max(2,Math.round(5-2*fly)));
 if(impact>0)for(let i=0;i<8;i++){let angle=i*Math.PI/4;rect(c,128+Math.cos(angle)*12,108+Math.sin(angle)*8,2,2,"#fff2a0")}
 if(scored!==null&&t>920){rect(c,79,63,98,18,"#17273d");label(c,128,76,scored?"GOAL!!":"SAVE!",scored?"#fff39d":"#ffb5a8")}
 c.restore();
}

// Existing timing and motion paths are independent of the character artwork.
function liftPose(elapsed,q,combo,pose="normal",pressed=q.direction){
 const dir=q.direction===0?-1:1,prev=q.fromDirection===0?-1:1,side=pressed===0?-1:1;
 const target=q.target,window=q.window,p=clamp(elapsed/target),smooth=p*p*(3-2*p);
 const start=combo?q.fromX-prev*23:128,end=q.landX-dir*23,move=clamp(p/.86);
 const travel=move*move*(3-2*move),playerX=start+(end-start)*travel;
 const walk=p>0&&p<.86?Math.sin(elapsed/64)*Math.sin(Math.PI*move):0;
 let x=q.fromX+(q.landX-q.fromX)*smooth,y=106;
 if(elapsed>=0){
  const arc=combo?Math.pow(Math.sin(Math.PI*p),1.5):1-p*p;
  y=106-q.height*arc;
  if(elapsed>target)y=106+Math.min(24,(elapsed-target)*24/window);
 }else if(!combo)y=106-q.height;
 const contact=Math.abs(elapsed-target)<=window&&elapsed>=0&&p>.64;
 const anticip=clamp((p-.7)/.3);
 let kick=0,kickSide=dir;
 if(elapsed<0&&combo){kick=clamp((-elapsed)/(q.tier==="HYPER"?85:q.tier==="EXPERT"?150:260));kickSide=prev}
 if(pose==="tap"){kick=1;kickSide=side}
 if(pose==="miss"){kick=0;y=131}
 return {x,y,playerX,walk,anticip,kick,kickSide,contact,dir,p,miss:pose==="miss"};
}
function liftPlayer(c,x,walk,anticip,kick,dir,miss=false){
 const px=Math.round(x),bob=Math.round(Math.abs(walk)*3),bend=Math.round(anticip*(1-kick)*2);
 rect(c,px-16,132,33,3,"#286a45");rect(c,px-11,131,23,1,"#286a45");
 const frame=miss?10:kick>.35?7:Math.abs(walk)>.15?(walk>0?3:4):anticip>.5?2:0;
 footballer(c,frame,px,132+bend-bob,64,dir<0);
}
function liftFrame(c,elapsed,q,combo,pose="normal",pressed=q.direction){
 crowd(c);rect(c,0,44,256,100,"#388b5e");for(let i=0;i<5;i++)rect(c,0,44+i*20,256,10,"#419967");rect(c,0,129,256,2,"#e4f3db");rect(c,0,131,256,13,"#367b55");
 const v=liftPose(elapsed,q,combo,pose,pressed);
 rect(c,v.x-7,130,14,2,"#245d47");liftPlayer(c,v.playerX,v.walk,v.anticip,v.kick,v.kickSide,v.miss);
 if(v.contact&&!v.miss){rect(c,q.landX-8,114,17,2,"#d7ed9b");rect(c,q.landX-5,117,11,1,"#f2cf67")}
 if(pose==="tap")for(let i=0;i<4;i++){const dx=(i%2?1:-1)*(9+i*2);rect(c,q.landX+dx,100-i*2,3,3,"#fff39a")}
 pixelBall(c,v.x,v.y,5);
 label(c,128,15,"COMBO "+combo,combo?"#fff39d":"#fff6da");label(c,128,30,q.tier||"ROOKIE",q.tier==="HYPER"?"#ff9c79":q.tier==="EXPERT"?"#fff39d":"#e5f5dc");
 if(v.miss)label(c,128,56,"MISS!","#ffb5a8");
}
function pixelContext(canvas){const c=canvas.getContext("2d");c.imageSmoothingEnabled=false;return c}

const liftReward=s=>s>=50?100:s>=30?70:s>=20?50:s>=15?35:s>=10?20:s>=5?12:s*2;
function mount(app,layout){
 let alive=true,busy=false,status=null,round=null,raf=0,scene=null;
 const $=id=>app.querySelector("#"+id);
 const render=html=>{if(!alive)return;cancelAnimationFrame(raf);app.innerHTML='<section class="arcade">'+html+'</section>';layout()};
 const update=d=>{if(!alive)return;status=d;if(d.member)document.dispatchEvent(new CustomEvent("fg:member",{detail:d.member}))};
 const error=e=>{if($("arcError"))$("arcError").textContent=e.message};
 const controls=disabled=>app.querySelectorAll("button").forEach(b=>b.disabled=disabled);
 const err='<p id="arcError" class="arc-error" role="status"></p>';
 function home(){
  if(!alive||!status)return;
  const d=status,points=d.member.rank.points,practice=d.used>=d.limit||d.fee>points,fee=practice?"무료 연습":d.fee===0?"무료":"2 포인트";
  round=null;
  render('<section class="hub-hero"><h1>미니게임</h1><p>축구 실력으로 포인트를 모아 등급을 올려 보세요.</p></section><div class="arc-summary"><div><small>보유 포인트</small><div class="arc-xp">'+points.toLocaleString("ko-KR")+' 포인트</div></div><div><small>오늘 포인트 보상 '+d.used+'/'+d.limit+'판</small><br><b>다음 참가 '+fee+'</b></div></div>'+
   (d.pending?'<button class="cta" id="arcResume">진행 중인 '+G[d.pending.game][0]+' 이어하기</button>':'')+
   '<div class="arc-grid">'+Object.entries(G).map(([id,[name,emoji,desc]])=>'<button type="button" class="arc-tile" data-game="'+id+'" '+(d.pending?'disabled':'')+'><span class="arc-emoji" aria-hidden="true">'+emoji+'</span><b>'+name+'</b><small>'+desc+'</small><em>'+(practice?"무료 연습 · 포인트 없음":id==="lifting"?"최대 +100 포인트":"최대 +12 포인트")+'</em></button>').join("")+'</div>'+
   '<div class="arc-panel"><h2>포인트 보상</h2><p class="arc-notice">하루 첫 판 무료 · 이후 2 포인트 · 포인트 보상 최대 5판<br>이후에는 무료 연습으로 무제한 플레이할 수 있습니다.<br>다른 게임: 성공 0~4개는 개당 2 포인트 · 5개 성공 12 포인트<br>리프팅: 횟수 제한 없음 · 5/10/15/20/30/50콤보부터 12/20/35/50/70/100 포인트. 4콤보 이하는 개당 2 포인트.<br>포인트는 현금·BP로 교환할 수 없는 활동 점수입니다. 중단한 게임은 10분 이내 이어할 수 있으며 만료 시 참가비를 환급합니다(참가 횟수는 차감).</p></div>'+
   '<div class="arc-panel"><h2>주간 랭킹</h2><small>월요일~일요일 · 게임별 최고 점수</small>'+Object.entries(G).map(([id,[name]])=>{const rows=(d.leaderboard||[]).filter(r=>r.game===id);return '<details class="arc-rank"><summary>'+name+'</summary>'+(rows.length?'<ol>'+rows.map(r=>'<li>'+esc(r.nickname)+' <span>'+r.score+(id==="lifting"?' 콤보':'/5')+'</span></li>').join("")+'</ol>':'<p class="arc-muted">아직 기록이 없습니다.</p>')+'</details>'}).join("")+'</div>'+
   (practice&&!d.pending?'<p class="arc-notice">'+(d.used>=d.limit?'오늘 포인트 보상 횟수를 모두 사용했습니다.':'참가 포인트가 부족합니다.')+' 무료 연습으로 계속 플레이하세요. 연습 기록은 주간 랭킹에 반영되지 않습니다.</p>':'')+err);
  app.querySelectorAll("[data-game]").forEach(b=>b.onclick=()=>confirmGame(b.dataset.game));if($("arcResume"))$("arcResume").onclick=async()=>{if(busy)return;busy=true;controls(true);try{await requireSprite(d.pending.game);busy=false;if(alive)play(d.pending,null,d.rtt)}catch(e){error(e);controls(false)}finally{busy=false}};
 }
 function confirmGame(game){const practice=status.used>=status.limit||status.fee>status.member.rank.points,fee=practice?0:status.fee;render('<div class="arc-panel"><h1>'+G[game][0]+'</h1><p>'+G[game][2]+'</p><div class="arc-summary"><span>참가비</span><b>'+(fee?fee+" 포인트":"무료")+'</b></div><div class="arc-summary"><span>최고 보상</span><b class="arc-xp">'+(practice?"보상 없음":game==="lifting"?"100 포인트":"12 포인트")+'</b></div><p class="arc-notice">'+(game==="lifting"?"공이 날아가는 쪽 버튼을 발끝에 닿을 때 누르세요. 횟수 제한 없이 도전! 5번째 공부터 EXPERT, 15번째부터 HYPER. 5/10/15/20/30/50콤보 보상: 12/20/35/50/70/100 포인트.":"5번 도전한 결과에 따라 포인트를 받습니다.")+(practice?" 무료 연습 모드에서는 포인트 차감 및 지급이 없습니다.":" 시작하면 참가비가 차감됩니다.")+'</p><button class="cta" id="arcStart">'+(practice?"무료 연습 시작":"게임 시작")+'</button><button class="ghost" id="arcBack">돌아가기</button>'+err+'</div>');$("arcBack").onclick=home;$("arcStart").onclick=async()=>{if(busy)return;busy=true;controls(true);const started=Date.now();try{await requireSprite(game);const d=await request("game-start",{game,fee,practice});window.FGMetric?.("mini_game","ok",Date.now()-started);d.leaderboard=status.leaderboard;update(d);if(alive)play(d.round,null,d.rtt)}catch(e){window.FGMetric?.("mini_game","error",Date.now()-started);error(e);controls(false)}finally{busy=false}}}

 function play(r,feedback=null,rtt=0){
  if(!alive)return;round=r;if(r.state!==0){result(r);return}
  const q=r.question,game=r.game,action=game==="penalty"||game==="lifting";
  const feedbackText=feedback?(feedback.correct?"성공! ":"아쉽네요. ")+(game==="price"&&feedback.prices?feedback.prices.map(bp).join(" / "):game==="player"?"정답: "+feedback.answer:""):"";
  let answers="";
  if(game==="penalty")answers='<canvas id="arcCanvas" class="arc-pixel" width="256" height="144" role="img" aria-label="선수와 골키퍼의 승부차기"></canvas><div class="arc-shot-controls">'+q.choices.map((name,i)=>'<button type="button" data-answer="'+i+'"><span aria-hidden="true">'+["↖","↑","↗"][i]+'</span>'+name+'</button>').join("")+'</div><p class="arc-muted">방향을 고르면 선수가 슛합니다. 골키퍼의 방향은 매번 무작위입니다.</p>';
  else if(game==="lifting")answers='<canvas id="arcCanvas" class="arc-pixel" width="256" height="144" role="img" aria-label="축구공을 차 올리는 픽셀 선수"></canvas><div class="arc-lift-controls"><button type="button" class="arc-lift-button" data-answer="0">◀ 왼쪽</button><button type="button" class="arc-lift-button" data-answer="1">오른쪽 ▶</button></div><p class="arc-muted">공이 날아가는 쪽의 버튼을 발끝에 닿을 때 누르세요. 방향이나 타이밍을 놓치면 종료!</p>';
  else answers='<div class="arc-answers">'+q.choices.map((x,i)=>'<button class="arc-choice" type="button" data-answer="'+i+'">'+esc(x)+'</button>').join("")+'</div>'+(game==="price"?'<p class="arc-muted">피파고수 일일 시세 스냅샷 '+esc(q.date||"")+' 기준</p>':'');
  render('<div class="arc-game-head"><b>'+G[game][0]+(r.practice?" · 연습":"")+'</b><small>'+(game==="lifting"?r.score+' 콤보 · '+esc(q.tier):(r.step+1)+' / 5 · '+r.score+' 성공')+'</small></div>'+(game==="lifting"?'<div class="arc-lift-record"><span>기록 도전 · 무제한</span><b>'+ (r.practice?"연습 모드":'현재 보상 '+liftReward(r.score)+' 포인트')+'</b></div>':'<div class="arc-progress"><i style="width:'+r.step*20+'%"></i></div>')+'<div class="arc-panel'+(action?' arc-pixel-panel':'')+'"><div class="arc-feedback" id="arcFeedback" role="status">'+esc(feedbackText)+'</div><h2>'+esc(q.prompt)+'</h2>'+answers+err+'</div><button class="ghost" id="arcBack">미니게임 목록 (나중에 이어하기)</button>');
  $("arcBack").onclick=refresh;
  scene=null;
  if(action){
    const canvas=$("arcCanvas"),c=pixelContext(canvas),origin=performance.now(),elapsed=r.serverNow-r.issued+(game==="lifting"?Math.min(250,rtt):rtt/2);
    scene={canvas,c,q,r,elapsed:()=>elapsed+performance.now()-origin};
    if(game==="penalty")penaltyFrame(c);
    else{
      const tick=()=>{if(!alive||!canvas.isConnected||busy)return;const t=scene.elapsed();liftFrame(c,t,q,r.score);if(t>q.target+q.window+120){if(!scene.autoSubmitted){scene.autoSubmitted=true;void answer(2)}return}raf=requestAnimationFrame(tick)};scene.tick=tick;raf=requestAnimationFrame(tick);
    }
  }
  app.querySelectorAll("[data-answer]").forEach(b=>b.onclick=()=>answer(Number(b.dataset.answer)));
 }
 function animate(draw,duration){return new Promise(resolve=>{const start=performance.now();const tick=()=>{if(!alive){resolve();return}const t=Math.min(duration,performance.now()-start);draw(t);if(t>=duration)resolve();else requestAnimationFrame(tick)};tick()})}
 async function answer(a){
  if(busy||!round||round.state!==0)return;busy=true;controls(true);cancelAnimationFrame(raf);
  const prior=round,view=scene;
  try{
    const pending=request("game-answer",{id:prior.id,step:prior.step,answer:a});
    // A short anticipation pose while the server returns the hidden keeper direction.
    if(view&&prior.game==="penalty")penaltyFrame(view.c,300,a);
    if(view&&prior.game==="lifting")liftFrame(view.c,view.elapsed(),view.q,prior.score,a===2?"miss":"tap",a);
    const d=await pending;d.leaderboard=status.leaderboard;update(d);if(!alive)return;
    if(view&&prior.game==="penalty"&&d.feedback){
      await animate(t=>penaltyFrame(view.c,t,a,d.feedback.keeper,d.feedback.correct),1400);
      if(alive)play({...d.round,serverNow:d.round.serverNow+1400},d.feedback,0);
    }else if(view&&prior.game==="lifting"&&d.feedback&&!d.feedback.correct){
      liftFrame(view.c,view.q.target+400,view.q,prior.score,"miss",a);
      if($("arcFeedback"))$("arcFeedback").textContent=a!==2&&a!==view.q.direction?"방향이 틀렸습니다!":"타이밍을 놓쳤습니다!";
      await animate(()=>{},650);if(alive)result(d.round);
    }else if(alive){
      // Schedule the next bounce using the authoritative server timestamp; never trust a client score.
      busy=false;play(d.round,d.feedback,d.rtt);
    }
  }catch(e){if(!alive)return;error(e);controls(false);busy=false;if(view&&prior.game==="lifting"&&a!==2){raf=requestAnimationFrame(view.tick)}}
  finally{busy=false}
 }
 function result(r){render('<div class="arc-panel"><h1>'+(r.state===2?"게임 만료":r.practice?"연습 완료":"게임 완료")+'</h1><div class="arc-result">'+r.score+(r.game==="lifting"?' 콤보':' / 5')+'</div><div class="arc-summary"><span>획득 포인트</span><b class="arc-xp">+'+r.reward+' 포인트</b></div><div class="arc-summary"><span>참가비</span><b>−'+r.fee+' 포인트</b></div><div class="arc-summary"><span>최종 포인트 변화</span><b>'+((r.reward-r.fee)>=0?"+":"")+(r.reward-r.fee)+' 포인트</b></div><button class="cta" id="arcReplay">다시 도전</button><button class="ghost" id="arcDone">미니게임 목록</button></div>');$("arcDone").onclick=refresh;$("arcReplay").onclick=()=>confirmGame(r.game)}
 async function refresh(){if(!alive)return;render('<section class="hub-hero"><h1>미니게임</h1><p>포인트와 기록을 불러오는 중…</p></section>');try{const d=await request("game-status");update(d);if(alive)home()}catch(e){render('<section class="hub-hero"><h1>미니게임</h1><p>축구 미니게임으로 포인트를 모아 보세요.</p></section><div class="arc-panel"><p>'+esc(e.message)+'</p>'+(e.status===401||e.status===403?'<a class="cta" href="/mypage/">로그인 / 닉네임 설정</a>':'<button class="cta" id="arcRetry">다시 시도</button>')+'</div>');if($("arcRetry"))$("arcRetry").onclick=refresh}}
 refresh();return ()=>{alive=false;cancelAnimationFrame(raf)}
}
window.FGArcade={mount};
})();
