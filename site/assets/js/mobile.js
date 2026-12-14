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
