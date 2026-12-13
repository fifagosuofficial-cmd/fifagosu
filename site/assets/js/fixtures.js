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
  const KST=9*36e5;
  const iso=t=>new Date(t+KST).toISOString().slice(0,10);
  const today=iso(Date.now());
  const shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
  const dates=[-1,0,1,2].map(n=>shift(today,n));
  let day=today,league='',token=0;
  const cache={};
  if(seed&&Array.isArray(seed.matches)&&seed.today===today){for(const d of seed.dates||[])cache[d]=Promise.resolve({rows:seed.matches.filter(m=>m.date===d),ok:true});}
  const W='일월화수목금토';
  const label=d=>{const t=new Date(d+'T00:00:00Z');const s=(t.getUTCMonth()+1)+'.'+t.getUTCDate()+' ('+W[t.getUTCDay()]+')';return d===today?'오늘 '+s:s;};
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
  const logo=t=>{const u=(t&&t.logo)||'';const m=/^https:\/\/a\.espncdn\.com(\/i\/teamlogos\/[\w\/.-]+\.png)$/.exec(u);return m?'https://a.espncdn.com/combiner/i?img='+m[1]+'&w=44&h=44':'';};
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
    cache[d]=Promise.all(leagues.filter(l=>l.code).flatMap(l=>ymds.map(y=>get(l.code,y).then(j=>parse(j,l.key)).catch(()=>null))))
      .then(parts=>{
        const ok=parts.some(p=>p);const seen=new Set();const rows=[];
        for(const r of parts.flat()){if(!r||r.date!==d)continue;const id=r.league+r.id;if(seen.has(id))continue;seen.add(id);rows.push(r);}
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
    dayEl.textContent=label(day);
    const i=dates.indexOf(day);
    box.querySelector('[data-fx-step="-1"]').disabled=i<=0;
    box.querySelector('[data-fx-step="1"]').disabled=i>=dates.length-1;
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
        li.append(el('span','fx-team fx-home',m.home),img(m.hl),el('span','fx-mid '+cls,t),img(m.al),el('span','fx-team fx-away',m.away));
        li.setAttribute('aria-label',`${m.home} 대 ${m.away}, ${m.state==='pre'?t+' 시작':t}`);
        ul.append(li);shown++;
      }
      g.append(ul);list.append(g);
    }
    empty.textContent=ok?'이 날짜엔 경기가 없어요':'경기 일정을 불러오지 못했어요';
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
