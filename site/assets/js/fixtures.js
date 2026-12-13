/* 홈 '경기 일정' 패널: 방문자 브라우저가 ESPN 공개 스코어보드에서 날짜별 경기를 받아 보여 줘요.
   (빌드 서버는 ESPN이 막기 때문에 브라우저에서 받아요. 빌드 때 넣은 일정이 있으면 먼저 써요.) */
(()=>{
  const box=document.querySelector('[data-fixtures]');
  if(!box)return;
  const read=sel=>{try{return JSON.parse(box.querySelector(sel)?.textContent||'null');}catch(e){return null;}};
  const cfg=read('[data-fx-config]')||{};
  const seed=read('[data-fx-data]');
  const leagues=Array.isArray(cfg.leagues)?cfg.leagues:[];
  const teams=cfg.teams||{};
  if(!leagues.length)return;
  const list=box.querySelector('[data-fx-list]'),empty=box.querySelector('[data-fx-empty]'),dayEl=box.querySelector('[data-fx-day]');
  const el0=(tag,cls)=>{const n=document.createElement(tag);n.className=cls;return n;};
  const KST=9*36e5;
  const iso=t=>new Date(t+KST).toISOString().slice(0,10);
  const today=iso(Date.now());
  const shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
  const dow=d=>new Date(d+'T00:00:00Z').getUTCDay();
  const monday=d=>shift(d,-((dow(d)+6)%7));
  const first=monday(shift(today,-7)),last=shift(monday(shift(today,21)),6);
  let day=today,week=monday(today),league='',token=0;
  const strip=el0('div','fx-week');strip.setAttribute('role','group');strip.setAttribute('aria-label','날짜 선택');
  box.querySelector('.fx-head').after(strip);
  box.querySelector('[data-fx-step="-1"]').setAttribute('aria-label','이전 주');box.querySelector('[data-fx-step="1"]').setAttribute('aria-label','다음 주');
  const cache={};
  // K리그는 빌드 때 공식 사이트에서 받아 둔 일정을 써요(ESPN에 없음).
  const kRows=seed&&Array.isArray(seed.kleague)?seed.kleague:null;
  const kOn=d=>kRows?kRows.filter(m=>m.date===d):[];
  if(seed&&Array.isArray(seed.matches)&&seed.today===today){for(const d of seed.dates||[])cache[d]=Promise.resolve({rows:seed.matches.filter(m=>m.date===d&&m.league!=='K').concat(kOn(d)).sort((a,b)=>a.time.localeCompare(b.time)),ok:true});}
  const W='일월화수목금토';
  const md=d=>(+d.slice(5,7))+'.'+(+d.slice(8,10));
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
  const logo=t=>{const u=(t&&t.logo)||'';const m=/^https:\/\/a\.espncdn\.com(\/i\/teamlogos\/[\w\/.-]+\.png)$/.exec(u);return m?'https://a.espncdn.com/combiner/i?img='+m[1]+'&w=44&h=44':'';};
  const safeLogo=u=>/^https:\/\/(a\.espncdn\.com\/combiner\/i\?img=\/i\/teamlogos\/[\w\/.-]+\.png&w=44&h=44|www\.kleague\.com\/assets\/images\/emblem\/emblem_\w+\.png)$/.test(u||'')?u:'';
  const name=t=>{t=t||{};for(const k of ['displayName','shortDisplayName','name'])if(t[k]&&teams[t[k]])return teams[t[k]];return t.shortDisplayName||t.displayName||t.abbreviation||'?';};
  function parse(json,key){
    const out=[];
    for(const ev of (json&&json.events)||[]){
      const when=Date.parse(ev.date);if(!Number.isFinite(when))continue;
      const comp=(ev.competitions||[])[0]||{};const side={};for(const c of comp.competitors||[])side[c.homeAway]=c;
      if(!side.home||!side.away)continue;
      const st=(ev.status&&ev.status.type)||{};
      let state=st.completed?'post':(st.state||'pre');
      if(/POSTPONED|CANCELED|ABANDONED/i.test(st.name||''))state='off';
      const k=new Date(when+KST).toISOString();
      const row={id:String(ev.id||''),league:key,date:k.slice(0,10),time:k.slice(11,16),home:name(side.home.team),away:name(side.away.team),hl:logo(side.home.team),al:logo(side.away.team),state};
      if(state==='in'||state==='post')row.score=(side.home.score??'0')+' - '+(side.away.score??'0');
      out.push(row);
    }
    return out;
  }
  async function get(code,ymd){
    const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/soccer/'+code+'/scoreboard?dates='+ymd,{cache:'no-store'});
    if(!r.ok)throw new Error(String(r.status));
    return r.json();
  }
  function load(d){
    if(cache[d])return cache[d];
    // ESPN 날짜는 미국 기준이라 한국 날짜 하루를 덮으려면 전날·당일을 같이 받아요.
    const ymds=[shift(d,-1),d].map(x=>x.replace(/-/g,''));
    cache[d]=Promise.all(leagues.filter(l=>l.code&&l.key!=='K').flatMap(l=>ymds.map(y=>get(l.code,y).then(j=>parse(j,l.key)).catch(()=>null))))
      .then(parts=>{
        const ok=parts.some(p=>p);const seen=new Set();const rows=[];
        for(const r of parts.flat().concat(kOn(d))){if(!r||r.date!==d)continue;const id=r.league+r.id;if(seen.has(id))continue;seen.add(id);rows.push(r);}
        rows.sort((a,b)=>a.time.localeCompare(b.time));
        if(!ok)delete cache[d];
        return {rows,ok};
      });
    return cache[d];
  }
  function mid(m){
    if(m.state==='off')return['연기','is-off'];
    if(m.state==='post')return[m.score||'종료','is-post'];
    if(m.state==='in')return[m.score||'진행 중','is-live'];
    return[m.time||'-','is-pre'];
  }
  async function render(){
    const my=++token;
    dayEl.textContent=md(week)+' – '+md(shift(week,6));
    box.querySelector('[data-fx-step="-1"]').disabled=week<=first;
    box.querySelector('[data-fx-step="1"]').disabled=shift(week,7)>last;
    strip.replaceChildren();
    for(let n=0;n<7;n++){
      const d=shift(week,n);const b=el0('button','fx-day');b.type='button';b.dataset.fxDate=d;
      b.append(el('span','fx-dow',d===today?'오늘':W[dow(d)]),el('span','fx-dnum',md(d)));
      if(d===today)b.classList.add('is-today');if(dow(d)===0||dow(d)===6)b.classList.add('is-weekend');
      b.setAttribute('aria-pressed',String(d===day));b.setAttribute('aria-label',md(d)+' '+W[dow(d)]+'요일');
      strip.append(b);
    }
    box.querySelectorAll('[data-fx-league]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.fxLeague===league)));
    list.replaceChildren();
    empty.textContent='경기 일정을 불러오는 중이에요';empty.hidden=false;
    const {rows,ok}=await load(day);
    if(my!==token)return;
    let shown=0;
    for(const l of leagues){
      if(league&&l.key!==league)continue;
      const mine=rows.filter(m=>m.league===l.key);
      if(!mine.length)continue;
      const g=el('section','fx-group');
      const h=el('h3','fx-league');h.append(el('span','fx-dot fx-'+l.key.toLowerCase()),document.createTextNode(l.name));g.append(h);
      const ul=el('ul');
      for(const m of mine){
        const [t,cls]=mid(m);
        const li=el('li','fx-row');
        const img=u=>{const i=el('img','fx-logo');i.alt='';i.width=22;i.height=22;i.loading='lazy';i.decoding='async';if(u){i.src=u;i.onerror=()=>i.classList.add('is-none');}else i.classList.add('is-none');return i;};
        li.append(el('span','fx-team fx-home',m.home),img(safeLogo(m.hl)),el('span','fx-mid '+cls,t),img(safeLogo(m.al)),el('span','fx-team fx-away',m.away));
        li.setAttribute('aria-label',`${m.home} 대 ${m.away}, ${m.state==='pre'?t+' 시작':t}`);
        ul.append(li);shown++;
      }
      g.append(ul);list.append(g);
    }
    empty.textContent=league==='K'&&kRows&&!kRows.length?'K리그는 시즌 휴식기예요. 새 시즌 일정이 나오면 자동으로 보여 드려요':league==='K'&&!kRows?'K리그 일정을 불러오지 못했어요':ok?'이 날짜엔 경기가 없어요':'경기 일정을 불러오지 못했어요';
    empty.hidden=shown>0;
  }
  box.addEventListener('click',e=>{
    const step=e.target.closest('[data-fx-step]');
    if(step){const w=shift(week,7*Number(step.dataset.fxStep));if(w>=first&&w<=last){week=w;day=(today>=w&&today<=shift(w,6))?today:w;render();}return;}
    const dd=e.target.closest('[data-fx-date]');
    if(dd){day=dd.dataset.fxDate;render();return;}
    const lg=e.target.closest('[data-fx-league]');
    if(lg){league=lg.dataset.fxLeague||'';render();}
  });
  render();
})();

/* 넓은 화면 한 줄 헤더: 검색 아이콘을 누르면 그 자리에서 검색창이 펼쳐져요. */
(()=>{
  const wrap=document.querySelector('header.top .fg-portal-search');
  const form=wrap&&wrap.querySelector('form.ask');
  if(!form)return;
  const input=form.querySelector('input'),wide=matchMedia('(min-width: 1600px)');
  const open=e=>{if(wide.matches&&!wrap.classList.contains('is-open')&&!input.value.trim()){e.preventDefault();e.stopPropagation();wrap.classList.add('is-open');setTimeout(()=>input.focus(),0);}};
  wrap.addEventListener('click',e=>{if(e.target.closest('.go'))open(e);},true);
  wrap.addEventListener('submit',open,true);
  document.addEventListener('click',e=>{if(!wrap.contains(e.target)&&!input.value.trim())wrap.classList.remove('is-open');});
  input.addEventListener('keydown',e=>{if(e.key==='Escape'){wrap.classList.remove('is-open');input.blur();}});
})();
