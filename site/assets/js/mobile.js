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
    news.querySelector('h2').after(seg(['축구 소식','FC온라인 공지'],'m-seg-news',i=>{news.dataset.mtab=i?'notice':'news';}));
  }
  const mk=document.querySelector('#v-home .market-dashboard[data-home="true"]'),panel=mk&&mk.querySelector('.mk-panel');
  if(panel&&!mk.querySelector('.m-seg')){
    mk.dataset.mtab='up';
    panel.before(seg(['급등 TOP 10','급락 TOP 10'],'m-seg-market',i=>{mk.dataset.mtab=i?'down':'up';}));
  }
})();

/* 모바일 홈 자동 슬라이드(아래 점으로 위치 표시): 1장 = 축구 소식 + 경기 일정, 2장 = 시세 그래프 + 선수 급등락 + FC온라인 공지.
   점을 누르거나 옆으로 밀면 자동 넘김을 멈춰요. 넓은 화면으로 바뀌면 원래 자리로 돌려놓아요. */
(()=>{
  const home=document.querySelector('#v-home'),pl=home&&home.querySelector('.home-pl');
  if(!pl)return;
  const parts=[['news','.home-news',0],['fx','.home-fixtures',0],['ix','.fg-index',1],['mk','.home-dashboard-market > .home-primary',1],['nt','.home-notices',1]]
    .map(([k,sel,s])=>({k,el:home.querySelector(sel),s}));
  if(parts.some(p=>!p.el))return;
  const mq=matchMedia('(max-width:760px)'),still=matchMedia('(prefers-reduced-motion: reduce)'),DELAY=7000;
  let car=null,view=null,track=null,slides=[],tabs=[],idx=0,timer=0,stopped=false,ro=null;
  const fit=()=>{if(view)view.style.height=slides[idx].offsetHeight+'px';};
  const go=i=>{
    idx=(i+slides.length)%slides.length;
    track.style.transform='translateX('+(-100*idx)+'%)';
    tabs.forEach((b,j)=>{b.setAttribute('aria-current',j===idx?'true':'false');});
    slides.forEach((s,j)=>{s.inert=j!==idx;s.setAttribute('aria-hidden',String(j!==idx));});
    fit();
    if(!stopped){car.classList.remove('is-auto');void car.offsetWidth;car.classList.add('is-auto');}
  };
  const stop=()=>{stopped=true;clearInterval(timer);car&&car.classList.remove('is-auto');};
  const tick=()=>{
    if(document.hidden||car.matches(':hover,:focus-within'))return;
    const r=car.getBoundingClientRect();
    if(r.top<-80||r.top>innerHeight)return;
    go(idx+1);
  };
  function build(){
    if(car)return;
    parts.forEach(p=>{p.mark=document.createComment('m-car-'+p.k);p.el.before(p.mark);});
    car=document.createElement('section');car.className='m-car';
    car.setAttribute('aria-roledescription','carousel');car.setAttribute('aria-label','홈 요약');
    car.innerHTML='<div class="m-car-view"><div class="m-car-track"><div class="m-slide" role="group" aria-roledescription="slide" aria-label="1 / 2"></div><div class="m-slide" role="group" aria-roledescription="slide" aria-label="2 / 2"></div></div></div><div class="m-car-dots" role="group" aria-label="슬라이드 선택"><button type="button" aria-label="1번째 슬라이드"><i></i></button><button type="button" aria-label="2번째 슬라이드"><i></i></button></div>';
    view=car.querySelector('.m-car-view');track=car.querySelector('.m-car-track');
    slides=[...car.querySelectorAll('.m-slide')];tabs=[...car.querySelectorAll('.m-car-dots button')];
    parts.forEach(p=>slides[p.s].append(p.el));
    const news=parts[0].el;news.dataset.mtab='news';
    pl.prepend(car);
    tabs.forEach((b,i)=>b.addEventListener('click',()=>{stop();go(i);}));
    let x0=0,y0=0,t=false;
    view.addEventListener('touchstart',e=>{t=true;x0=e.touches[0].clientX;y0=e.touches[0].clientY;},{passive:true});
    view.addEventListener('touchend',e=>{if(!t)return;t=false;const dx=e.changedTouches[0].clientX-x0,dy=e.changedTouches[0].clientY-y0;
      if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.3){stop();go(idx+(dx<0?1:-1));}},{passive:true});
    slides.forEach(s=>s.addEventListener('click',stop));
    ro=new ResizeObserver(fit);slides.forEach(s=>ro.observe(s));
    stopped=still.matches;
    go(0);
    if(!stopped)timer=setInterval(tick,DELAY);
  }
  function unbuild(){
    if(!car)return;
    clearInterval(timer);ro&&ro.disconnect();
    parts.forEach(p=>{p.mark.replaceWith(p.el);});
    slides.forEach(s=>{s.inert=false;});
    car.remove();car=null;stopped=false;
  }
  const sync=()=>mq.matches?build():unbuild();
  sync();
  mq.addEventListener&&mq.addEventListener('change',sync);
})();
