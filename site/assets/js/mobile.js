/* 모바일 홈: 소식/공지, 급등/급락을 한 카드 안의 탭으로 묶어요. 탭은 모바일 CSS에서만 보여요. */
(()=>{
  const seg=(labels,cls,onPick)=>{
    const t=document.createElement('div');t.className='m-seg '+cls;t.setAttribute('role','tablist');
    labels.forEach((label,i)=>{const b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-selected',String(i===0));b.textContent=label;
      b.addEventListener('click',()=>{t.querySelectorAll('button').forEach((x,j)=>x.setAttribute('aria-selected',String(j===i)));onPick(i);});t.append(b);});
    return t;
  };
  const news=document.querySelector('#v-home .home-news'),notices=document.querySelector('#v-home .home-notices .portal-headlines');
  if(news&&notices&&!news.querySelector('.m-seg')){
    const pane=notices.cloneNode(true);pane.classList.add('m-notice-pane');news.append(pane);news.dataset.mtab='news';
    news.querySelector('h2').after(seg([news.dataset.tabLabel||'축구 소식','FC온라인 공지'],'m-seg-news',i=>{news.dataset.mtab=i?'notice':'news';}));
  }
  const mk=document.querySelector('#v-home .market-dashboard[data-home="true"]'),panel=mk&&mk.querySelector('.mk-panel');
  if(panel&&!mk.querySelector('.m-seg')){
    mk.dataset.mtab='up';
    panel.before(seg(['급등 TOP 10','급락 TOP 10'],'m-seg-market',i=>{mk.dataset.mtab=i?'down':'up';}));
  }
})();

/* 홈 슬라이드는 사용자가 조작하면 현재 페이지를 떠날 때까지 자동 전환하지 않아요. */
(()=>{
let manuallyPaused=false;

/* 모바일 홈 자동 슬라이드(상단 점으로 위치 표시): 1장 = 시세 그래프 + 선수 급등락 + FC온라인 공지, 2장 = NEWS + FIXTURES.
   같은 방향으로 계속 넘겨도 끊김 없이 반복돼요. 10초마다 자동으로 넘어가고, 직접 조작하면 자동 전환을 중지해요.
   넓은 화면으로 바뀌면 원래 자리로 돌려놓아요. */
(()=>{
  const home=document.querySelector('#v-home'),pl=home&&home.querySelector('.home-pl');
  if(!pl)return;
  const parts=[['ix','.fg-index',0],['mk','.home-dashboard-market > .home-primary',0],['nt','.home-notices',0],['news','.home-news',1],['fx','.home-fixtures',1]]
    .map(([k,sel,s])=>({k,el:home.querySelector(sel),s}));
  if(parts.some(p=>!p.el))return;
  const mq=matchMedia('(max-width:760px)'),still=matchMedia('(prefers-reduced-motion: reduce)'),DELAY=10000,MS=450;
  let car=null,view=null,track=null,slides=[],dots=[],idx=0,timer=0,ro=null,busy=false;
  const N=()=>slides.length;
  const fit=el=>{if(view)view.style.height=(el||track.firstElementChild).offsetHeight+'px';};
  const mark=()=>{
    dots.forEach((b,j)=>b.setAttribute('aria-current',j===idx?'true':'false'));
    slides.forEach((s,j)=>{s.inert=j!==idx;s.setAttribute('aria-hidden',String(j!==idx));});
    car.classList.remove('is-auto');
    if(!manuallyPaused&&!still.matches){void car.offsetWidth;car.classList.add('is-auto');}
  };
  const jump=x=>{track.style.transition='none';track.style.transform='translateX('+x+'%)';void track.offsetWidth;track.style.transition='';};
  /* 트랙은 항상 [지금 슬라이드, ...] 순서로 두고, 넘길 때마다 순서를 돌려서 끝없이 이어지게 해요. */
  const step=dir=>{
    if(busy||N()<2)return;
    const instant=still.matches;busy=!instant;
    idx=(idx+dir+N())%N();
    const next=slides[idx];
    if(dir>0){
      track.insertBefore(next,track.firstElementChild.nextSibling);
      fit(next);
      if(instant){track.appendChild(track.firstElementChild);jump(0);}
      else{track.style.transform='translateX(-100%)';
        setTimeout(()=>{while(track.firstElementChild!==next)track.appendChild(track.firstElementChild);jump(0);busy=false;},MS);}
    }else{
      track.insertBefore(next,track.firstElementChild);
      fit(next);
      if(instant){jump(0);}
      else{jump(-100);track.style.transform='translateX(0%)';setTimeout(()=>{busy=false;},MS);}
    }
    mark();
  };
  const goTo=i=>{if(i===idx)return;step(((i-idx+N())%N())<=N()/2?1:-1);};
  /* 수동 전환이나 카드 조작 후에는 자동 전환을 다시 시작하지 않아요. */
  const stop=()=>{manuallyPaused=true;clearInterval(timer);timer=0;if(car)car.classList.remove('is-auto');};
  const tick=()=>{
    if(manuallyPaused||still.matches||!car||document.hidden||car.matches(':focus-within'))return;
    const r=car.getBoundingClientRect();
    if(r.top<-80||r.top>innerHeight)return;
    step(1);
  };
  function build(){
    if(car)return;
    parts.forEach(p=>{p.mark=document.createComment('m-car-'+p.k);p.el.before(p.mark);});
    car=document.createElement('section');car.className='m-car';
    car.setAttribute('aria-roledescription','carousel');car.setAttribute('aria-label','홈 요약');
    car.innerHTML='<div class="m-car-view"><div class="m-car-track"><div class="m-slide" role="group" aria-roledescription="slide" aria-label="1 / 2"></div><div class="m-slide" role="group" aria-roledescription="slide" aria-label="2 / 2"></div></div></div><div class="m-car-dots" role="group" aria-label="슬라이드 선택"><button type="button" aria-label="1번째 슬라이드"><i></i></button><button type="button" aria-label="2번째 슬라이드"><i></i></button></div>';
    view=car.querySelector('.m-car-view');track=car.querySelector('.m-car-track');
    slides=[...car.querySelectorAll('.m-slide')];dots=[...car.querySelectorAll('.m-car-dots button')];
    parts.forEach(p=>slides[p.s].append(p.el));
    parts.find(p=>p.k==='news').el.dataset.mtab='news';
    pl.prepend(car);
    dots.forEach((b,i)=>b.addEventListener('click',()=>{stop();goTo(i);}));
    let x0=0,y0=0,t=false;
    view.addEventListener('touchstart',e=>{t=true;x0=e.touches[0].clientX;y0=e.touches[0].clientY;},{passive:true});
    view.addEventListener('touchend',e=>{if(!t)return;t=false;const dx=e.changedTouches[0].clientX-x0,dy=e.changedTouches[0].clientY-y0;
      if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.3){stop();step(dx<0?1:-1);}},{passive:true});
    slides.forEach(s=>s.addEventListener('click',stop));
    ro=new ResizeObserver(()=>{if(!busy)fit();});slides.forEach(s=>ro.observe(s));
    idx=0;jump(0);fit();mark();
    if(!manuallyPaused&&!still.matches)timer=setInterval(tick,DELAY);
  }
  function unbuild(){
    if(!car)return;
    clearInterval(timer);ro&&ro.disconnect();
    parts.forEach(p=>{p.mark.replaceWith(p.el);});
    slides.forEach(s=>{s.inert=false;});
    car.remove();car=null;busy=false;
  }
  const sync=()=>mq.matches?build():unbuild();
  sync();
  mq.addEventListener&&mq.addEventListener('change',sync);
})();

/* PC 홈 자동 슬라이드(761px 이상): 1장 = 시세 그래프·NEWS·FIXTURES, 2장 = TRANSFER MARKET, 3장 = 새 카드·커뮤니티·이벤트.
   7초마다 다음 장으로 넘어가고 끝에서 다시 1장으로 이어져요. 화살표·점을 누르거나 안을 만지면 자동 전환을 중지해요.
   3장은 내용이 적어서 다른 장 높이에 가깝게 늘려요. 좁은 화면으로 바뀌면 원래 자리로 돌려놓아요. */
(()=>{
  const home=document.querySelector('#v-home');if(!home)return;
  const secs=['.home-dashboard-top','.home-dashboard-market','.home-lower-grid'].map(s=>home.querySelector(':scope > '+s));
  if(secs.some(x=>!x))return;
  const mq=matchMedia('(min-width:761px)'),still=matchMedia('(prefers-reduced-motion: reduce)'),DELAY=7000,MS=550;
  let car=null,view=null,track=null,slides=[],dots=[],idx=0,timer=0,busy=false,ro=null,marks=[];
  const N=()=>slides.length;
  const fit=el=>{if(view)view.style.height=(el||track.firstElementChild).offsetHeight+'px';};
  const even=()=>{const h=Math.max(slides[0].offsetHeight,slides[1].offsetHeight);secs[2].style.minHeight=Math.round(h*.9)+'px';};
  const mark=()=>{
    dots.forEach((b,j)=>b.setAttribute('aria-current',j===idx?'true':'false'));
    slides.forEach((s,j)=>{s.inert=j!==idx;s.setAttribute('aria-hidden',String(j!==idx));});
    car.classList.remove('is-auto');
    if(!manuallyPaused&&!still.matches){void car.offsetWidth;car.classList.add('is-auto');}
  };
  const jump=x=>{track.style.transition='none';track.style.transform='translateX('+x+'%)';void track.offsetWidth;track.style.transition='';};
  const step=dir=>{
    if(busy)return;const instant=still.matches;busy=!instant;
    idx=(idx+dir+N())%N();const next=slides[idx];
    if(dir>0){track.insertBefore(next,track.firstElementChild.nextSibling);fit(next);
      if(instant){while(track.firstElementChild!==next)track.appendChild(track.firstElementChild);jump(0);}
      else{track.style.transform='translateX(-100%)';setTimeout(()=>{while(track.firstElementChild!==next)track.appendChild(track.firstElementChild);jump(0);busy=false;},MS);}
    }else{track.insertBefore(next,track.firstElementChild);fit(next);
      if(instant)jump(0);else{jump(-100);track.style.transform='translateX(0%)';setTimeout(()=>{busy=false;},MS);}
    }
    mark();
  };
  const stop=()=>{manuallyPaused=true;clearInterval(timer);timer=0;if(car)car.classList.remove('is-auto');};
  const tick=()=>{if(manuallyPaused||still.matches||!car||document.hidden||car.matches(':focus-within'))return;const r=car.getBoundingClientRect();if(r.bottom<120||r.top>innerHeight)return;step(1);};
  const goTo=i=>{if(i===idx)return;const f=(i-idx+N())%N();step(f<=N()/2?1:-1);if(f>1&&f<=N()/2)setTimeout(()=>step(1),MS+20);};
  function build(){
    if(car)return;
    marks=secs.map(s=>{const m=document.createComment('d-car');s.before(m);return m;});
    car=document.createElement('section');car.className='d-car';car.setAttribute('aria-roledescription','carousel');car.setAttribute('aria-label','홈 요약');
    car.innerHTML='<div class="d-car-view"><div class="d-car-track">'+secs.map((_,i)=>'<div class="d-slide" role="group" aria-roledescription="slide" aria-label="'+(i+1)+' / '+secs.length+'"></div>').join('')+'</div></div>'+
      '<div class="d-car-ctrl"><button type="button" class="d-car-arrow" data-d="-1" aria-label="이전 슬라이드">‹</button><div class="d-car-dots" role="group" aria-label="슬라이드 선택">'+
      ['시세·소식·경기','이적시장','새 카드·커뮤니티·이벤트'].map((t,i)=>'<button type="button" aria-label="'+(i+1)+'번째 슬라이드: '+t+'"><i></i></button>').join('')+
      '</div><button type="button" class="d-car-arrow" data-d="1" aria-label="다음 슬라이드">›</button></div>';
    view=car.querySelector('.d-car-view');track=car.querySelector('.d-car-track');
    slides=[...car.querySelectorAll('.d-slide')];dots=[...car.querySelectorAll('.d-car-dots button')];
    marks[0].before(car);secs.forEach((s,i)=>slides[i].append(s));
    dots.forEach((b,i)=>b.addEventListener('click',()=>{stop();goTo(i);}));
    car.querySelectorAll('.d-car-arrow').forEach(b=>b.addEventListener('click',()=>{stop();step(+b.dataset.d);}));
    slides.forEach(s=>s.addEventListener('click',stop));
    ro=new ResizeObserver(()=>{even();if(!busy)fit();});slides.forEach(s=>ro.observe(s));
    idx=0;jump(0);even();fit();mark();
    if(!manuallyPaused&&!still.matches)timer=setInterval(tick,DELAY);
  }
  function unbuild(){
    if(!car)return;clearInterval(timer);ro&&ro.disconnect();
    secs.forEach((s,i)=>{marks[i].replaceWith(s);s.style.minHeight='';});
    slides.forEach(s=>{s.inert=false;});car.remove();car=null;busy=false;
  }
  const sync=()=>mq.matches?build():unbuild();
  sync();mq.addEventListener&&mq.addEventListener('change',sync);
})();
})();
