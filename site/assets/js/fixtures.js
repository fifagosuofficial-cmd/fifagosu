/* 홈 '경기 일정' 패널: 빌드 때 넣은 일정 JSON을 날짜·리그별로 보여 줘요. */
(()=>{
  const box=document.querySelector('[data-fixtures]');
  if(!box)return;
  let data;
  try{data=JSON.parse(box.querySelector('[data-fx-data]').textContent||'{}');}catch(e){return;}
  const dates=Array.isArray(data.dates)?data.dates:[];
  const leagues=Array.isArray(data.leagues)?data.leagues:[];
  const matches=Array.isArray(data.matches)?data.matches:[];
  if(!dates.length)return;
  const list=box.querySelector('[data-fx-list]'),empty=box.querySelector('[data-fx-empty]'),dayEl=box.querySelector('[data-fx-day]');
  const kstToday=new Date(Date.now()+9*36e5).toISOString().slice(0,10);
  let day=dates.includes(kstToday)?kstToday:(dates.includes(data.today)?data.today:dates[0]);
  let league='';
  const W='일월화수목금토';
  const label=d=>{const t=new Date(d+'T00:00:00Z');const s=(t.getUTCMonth()+1)+'.'+t.getUTCDate()+' ('+W[t.getUTCDay()]+')';return d===kstToday?'오늘 '+s:s;};
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
  function mid(m){
    if(m.state==='off')return['연기','is-off'];
    if(m.state==='post')return[m.score||'종료','is-post'];
    if(m.state==='in')return[m.score||'진행 중','is-live'];
    return[m.time||'-','is-pre'];
  }
  function render(){
    dayEl.textContent=label(day);
    const i=dates.indexOf(day);
    box.querySelector('[data-fx-step="-1"]').disabled=i<=0;
    box.querySelector('[data-fx-step="1"]').disabled=i>=dates.length-1;
    box.querySelectorAll('[data-fx-league]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.fxLeague===league)));
    list.replaceChildren();
    let shown=0;
    for(const l of leagues){
      if(league&&l.key!==league)continue;
      const rows=matches.filter(m=>m.league===l.key&&m.date===day);
      if(!rows.length)continue;
      const g=el('section','fx-group');
      const h=el('h3','fx-league');h.append(el('span','fx-dot fx-'+l.key.toLowerCase()),document.createTextNode(l.name));g.append(h);
      const ul=el('ul');
      for(const m of rows){
        const [t,cls]=mid(m);
        const li=el('li','fx-row');
        li.append(el('span','fx-team fx-home',m.home),el('span','fx-mid '+cls,t),el('span','fx-team fx-away',m.away));
        li.setAttribute('aria-label',`${m.home} 대 ${m.away}, ${m.state==='pre'?t+' 시작':t}`);
        ul.append(li);shown++;
      }
      g.append(ul);list.append(g);
    }
    empty.hidden=shown>0;
  }
  box.addEventListener('click',e=>{
    const step=e.target.closest('[data-fx-step]');
    if(step){const i=dates.indexOf(day)+Number(step.dataset.fxStep);if(i>=0&&i<dates.length){day=dates[i];render();}return;}
    const lg=e.target.closest('[data-fx-league]');
    if(lg){league=lg.dataset.fxLeague||'';render();}
  });
  render();
})();
