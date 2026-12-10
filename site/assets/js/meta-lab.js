
(() => {
  const data = JSON.parse(document.getElementById('lab-data').textContent);
  const facts = document.getElementById('lab-facts');
  const charts = document.getElementById('lab-charts');
  const modeButtons = document.getElementById('lab-mode');
  const number = new Intl.NumberFormat('ko-KR');
  const kst = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
  const fmt = n => number.format(n);
  const pct = (n, total) => 100 * n / total;
  const rate = (n, total) => pct(n, total).toFixed(1) + '%';
  const time = stamp => stamp ? kst.format(new Date(stamp)) + ' KST' : '수집 기록 없음';
  const period = group => group.start + ' ~ ' + group.end;
  const enough = group => group.matches >= data.minimum;
  const insufficient = '표본 부족 · 완료 경기 ' + data.minimum + '건부터 표시합니다.';

  function tag(name, text, className) {
    const node = document.createElement(name);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function panel(title, subtitle) {
    const section = tag('section', '', 'research-panel lab-panel');
    section.append(tag('h2', title), tag('p', subtitle, 'research-muted'));
    charts.append(section);
    return section;
  }

  function fact(label, value) {
    const box = tag('div', '', 'lab-fact');
    box.append(tag('span', label), tag('strong', value));
    return box;
  }

  function bar(value, total, name, accent = '') {
    const meter = tag('meter', '', 'lab-meter ' + accent);
    meter.max = 100;
    meter.value = pct(value, total);
    meter.setAttribute('aria-label', name + ' ' + rate(value, total));
    return meter;
  }

  function draw(section, rows, empty, winRate = false) {
    if (!rows.length) {
      section.append(tag('p', empty, 'lab-empty'));
      return;
    }
    const list = tag('ol', '', 'lab-bars');
    for (const [index, row] of rows.entries()) {
      const li = tag('li', '', index === 0 ? 'lab-rank-first' : '');
      const heading = tag('div', '', 'lab-bar-heading');
      const name = tag('span', '', 'lab-ranked-name');
      name.append(tag('span', String(index + 1).padStart(2, '0'), 'lab-rank'), tag('span', row.label));
      heading.append(name, tag('strong', rate(row.value, row.total)));
      li.append(heading, bar(row.value, row.total, row.label));
      if (winRate) {
        li.append(tag('small', fmt(row.value) + '팀 · ' + (row.value >= data.minimum ?
          '승률 ' + rate(row.wins, row.value) : '승률 표본 부족')));
      } else {
        li.append(tag('small', fmt(row.value) + ' / ' + fmt(row.total)));
      }
      list.append(li);
    }
    section.append(list);
  }

  function compare(section, before, after) {
    if (!enough(before) || !enough(after) || !before.lineups || !after.lineups) {
      section.append(tag('p', '비교 구간의 포메이션 표본이 부족합니다.', 'lab-empty'));
      return;
    }
    const list = tag('ol', '', 'lab-bars');
    const legend = tag('div', '', 'lab-legend');
    legend.append(tag('span', '이전', 'lab-legend-before'), tag('span', '이후', 'lab-legend-after'));
    section.append(legend);
    const baseline = before.allFormations;
    for (const row of after.formations.slice(0, 5)) {
      const count = baseline[row.label] || 0;
      const delta = pct(row.value, row.total) - pct(count, before.lineups);
      const li = tag('li');
      const label = tag('div', '', 'lab-bar-heading');
      label.append(tag('span', row.label), tag('strong', (delta > 0 ? '+' : '') + delta.toFixed(1) + '%p', delta > 0 ? 'lab-delta-up' : delta < 0 ? 'lab-delta-down' : 'lab-delta-flat'));
      li.append(label, bar(count, before.lineups, '이전', 'previous'),
        bar(row.value, row.total, '이후'),
        tag('small', rate(count, before.lineups) + ' → ' + rate(row.value, row.total)));
      list.append(li);
    }
    section.append(list);
  }

  const attackTrends = document.getElementById('attack-trends');
  function renderFinish(finish) {
    const section = tag('article', '', 'research-panel finish-panel');
    const threshold = data.finishMinimum;
    const eligible = rows => rows.filter(row => row.shots >= threshold);
    const latest = finish.matches >= data.minimum ? eligible(finish.rows) : [];
    const before = finish.beforeMatches >= data.minimum ? eligible(finish.before) : [];
    const historical = !latest.length && before.length > 0;
    const current = historical ? before : latest;
    const matches = historical ? finish.beforeMatches : finish.matches;
    section.append(tag('h3', '실전 슛 데이터', 'lab-panel-heading'));
    if (finish.patchAt) {
      const note = tag('p', '게임 플레이 패치 ' + time(finish.patchAt) + ' · ', 'research-muted finish-note');
      const source = tag('a', '넥슨 공지 ↗');
      source.href = finish.patchUrl;
      source.target = '_blank';
      source.rel = 'noopener noreferrer';
      note.append(source);
      section.append(note);
    }
    section.append(tag('p', (historical ? '패치 전 참고 · ' : finish.patchAt ? '패치 후 · ' : '최근 7일 · ') +
      fmt(matches) + '경기 슛 상세 표본', 'finish-scope'));
    if (historical || !current.length) {
      const scope = finish.patchAt ? '패치 후 확보 ' : '최근 7일 확보 ';
      section.append(tag('p', scope + fmt(finish.matches) + '경기 · 비교 기준 ' + data.minimum +
        '경기 및 유형별 ' + threshold + '슛', 'research-muted finish-note'));
    }
    if (!current.length) {
      section.append(tag('p', '충분한 슛 표본이 확보되면 공격 패턴별 순위가 표시됩니다.', 'lab-empty'));
      return section;
    }
    const byRate = [...current].sort((a,b) => b.goals / b.shots - a.goals / a.shots || b.shots - a.shots);
    const leaders = tag('div', '', 'finish-leaders');
    const mostGoals = [...current].sort((a,b) => b.goals - a.goals || b.shots - a.shots)[0];
    function leader(label, row, value) {
      const item = tag('div', '', 'lab-fact lab-leader');
      item.append(tag('span', label), tag('strong', value), tag('span', row.label, 'lab-leader-name'));
      return item;
    }
    leaders.append(leader('최고 득점률', byRate[0], rate(byRate[0].goals, byRate[0].shots)),
      leader('최다 득점', mostGoals, fmt(mostGoals.goals) + '골'));
    section.append(leaders);
    const table = tag('table', '', 'finish-table');
    const caption = tag('caption', '득점률 순 · 슛 ' + threshold + '회 이상');
    const header = tag('tr');
    for (const label of ['공격 패턴','득점률','슛','골']) {
      const column = tag('th', label);
      column.scope = 'col';
      header.append(column);
    }
    const head = tag('thead');
    head.append(header);
    const body = tag('tbody');
    for (const [index, row] of byRate.entries()) {
      const tr = tag('tr', '', index === 0 ? 'lab-table-first' : '');
      const label = tag('th');
      label.scope = 'row';
      const name = tag('span', '', 'lab-ranked-name');
      name.append(tag('span', String(index + 1).padStart(2, '0'), 'lab-rank'), tag('span', row.label));
      label.append(name);
      const value = tag('td');
      value.append(tag('strong', rate(row.goals,row.shots)), bar(row.goals,row.shots,row.label));
      tr.append(label, value, tag('td', fmt(row.shots)), tag('td', fmt(row.goals)));
      body.append(tr);
    }
    table.append(caption,head,body);
    section.append(table);
    return section;
  }

  function renderOfficial(official) {
    if (!official?.current) return null;
    const now = official.current;
    const section = tag('article', '', 'research-panel official-attack');
    const heading = tag('div', '', 'lab-section-head');
    const source = tag('a','넥슨 데일리차트 ↗');
    source.href = 'https://fconline.nexon.com/datacenter/dailyrecord';
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    heading.append(tag('h3','넥슨 공식 슛 효율'), source);
    const note = '상위 1만 명 · 집계 기록 ' + fmt(now.records) + '건 · ' + period(now) + ' KST';
    section.append(heading,tag('p',note,'research-muted'));
    if (official.phase) section.append(tag('p', official.phase === 'after' ?
      '패치 후 공식 기록 · 패치 당일 제외' : '패치 전 공식 기록', 'research-muted finish-note'));
    const cards = tag('div','','official-attack-grid');
    for (const [key, label] of [['inside','박스 안'],['outside','중거리'],['heading','헤더']]) {
      const n = now.rates[key];
      const previous = official.prior?.rates[key];
      const item = tag('div','','official-stat');
      item.append(tag('span',label),tag('strong',n == null ? '—' : n.toFixed(1) + '%'));
      if (n !== null && previous != null && now.days === 7 && official.prior.days === 7) {
        const change = Number((n - previous).toFixed(1));
        item.append(tag('small','전주 ' + (change > 0 ? '+' : '') + change.toFixed(1) + '%p', change > 0 ? 'lab-delta-up' : change < 0 ? 'lab-delta-down' : 'lab-delta-flat'));
      }
      cards.append(item);
    }
    section.append(cards);
    return section;
  }

  function renderAttack(finish, official) {
    const cross = tag('p', '크로스 직후 슛·골은 패스 유형 미제공으로 집계할 수 없습니다.', 'research-muted finish-note');
    attackTrends.replaceChildren(renderFinish(finish), ...[renderOfficial(official)].filter(Boolean), cross);
  }

  const position = document.getElementById('trait-position');
  const traitChart = document.getElementById('trait-chart');

  function renderTraits() {
    const isOfficial = activeMode === '50';
    const manager = data.managerTraits;
    const hasManager = Boolean(manager?.updated);
    const source = document.getElementById('trait-source');
    const method = document.getElementById('trait-method');
    const link = document.getElementById('trait-source-link');
    const group = isOfficial ? data.traits[position.value] : manager?.positions?.[position.value];
    const fresh = isOfficial || hasManager;
    for (const node of [document.getElementById('trait-controls'), method, source]) node.hidden = !fresh;
    link.href = isOfficial ? 'https://fconline.nexon.com/datacenter/coachhelper' :
      'https://fconline.nexon.com/datacenter/rank?rt=manager';
    link.textContent = isOfficial ? '넥슨 공식 통계 ↗' : '넥슨 감독모드 랭킹 ↗';
    if (isOfficial) {
      const info = '1대1 공식경기 · 슈퍼챔피언스~월드클래스3';
      source.textContent = group?.updated ? info + ' · ' + time(group.updated) : info;
      method.textContent = '넥슨 금빛 획득 특성 순위 · 포지션 기준';
    } else if (hasManager) {
      const cohort = (name, row) => name + ' ' +
        (Number.isInteger(row.ranked) ? '공개 랭킹 ' + fmt(row.ranked) + ' · ' : '') +
        '대조 ' + fmt(row.checked) + ' · 일치 ' + fmt(row.matched) + '구단';
      source.textContent = cohort('챔피언스', manager.divisions['900']) + ' / ' +
        cohort('슈퍼챔피언스', manager.divisions['800']) + ' · ' + time(manager.updated);
      method.textContent = group?.total ? '금빛 장착 확인 ' + fmt(group.total) + '명 중 · 스쿼드 조회 시점' +
        (group.total < 5 ? ' · 표본 적음' : '') : '최근 선발과 일치한 스쿼드의 조회 시점 장착 표본';
    }
    const rows = group?.rows || [];
    if (!rows.length) {
      const message = fresh ? '이 포지션에 확인된 신규 특성 표본이 없습니다.' :
        '챔피언스~슈퍼챔피언스 감독모드의 확인된 장착 표본을 수집 중입니다.';
      traitChart.replaceChildren(tag('p', message, 'lab-empty'));
      return;
    }
    const list = tag('ol', '', 'lab-bars trait-bars');
    const total = isOfficial ? rows[0].count : group.total;
    for (const [index, row] of rows.entries()) {
      const item = tag('li', '', index === 0 ? 'lab-rank-first' : '');
      const header = tag('div', '', 'lab-bar-heading');
      const count = isOfficial ? fmt(row.count) + '회' : rate(row.count, total) + ' · ' + fmt(row.count) + '명';
      const name = tag('span', '', 'lab-ranked-name');
      name.append(tag('span', String(index + 1).padStart(2, '0'), 'lab-rank'), tag('span', row.label));
      header.append(name, tag('strong', count));
      const meter = tag('meter', '', 'lab-meter');
      meter.max = total;
      meter.value = row.count;
      meter.setAttribute('aria-label', row.label + ' ' + count);
      item.append(header, meter);
      list.append(item);
    }
    traitChart.replaceChildren(list);
  }

  position.addEventListener('change', renderTraits);

  const detailButtons = document.getElementById('lab-detail');
  let activeMode = '50';
  let activeDetail = 'goals';

  function renderDetails() {
    const {current, prior, patch, rank} = data.modes[activeMode];
    charts.replaceChildren();
    if (activeDetail === 'goals') {
      draw(panel('득점 위치', '페널티 박스 안·밖 · 기록 확인 ' + fmt(current.goalTeams) + '팀'),
        enough(current) ? current.goals : [], enough(current) ? '집계 가능한 득점이 없습니다.' : insufficient);
      draw(panel('득점 유형', '슛 상세에 기록된 득점 · 승부차기 제외'),
        enough(current) ? current.goalTypes : [], enough(current) ? '확인 가능한 슛 상세가 없습니다.' : insufficient);
      return;
    }
    if (activeDetail === 'tactics') {
      draw(panel('포메이션 사용률과 승률', '포지션으로 추정 · 선발 확인 ' + fmt(current.lineups) + '팀'),
        enough(current) ? current.formations : [], enough(current) ? '분류 가능한 선발 정보가 없습니다.' : insufficient, true);
      draw(panel('팀컬러', rank ? '랭킹 상위 ' + rank.total + '명 · ' + time(rank.at) : '공식 데이터센터 상위 랭킹'),
        rank?.teams || [], '표시된 팀컬러 표본이 없습니다.');
      return;
    }
    const weekly = panel('주간 포메이션 변화',
      period(prior) + ' (' + fmt(prior.matches) + '경기) → ' + period(current) + ' (' + fmt(current.matches) + '경기)');
    compare(weekly, prior, current);
    const patchPanel = panel('업데이트 전후 포메이션',
      patch ? patch.title + ' · ' + patch.date + ' KST' : 'FC온라인 공식 업데이트 기준');
    if (patch) {
      patchPanel.append(tag('p', period(patch.before) + ' (' + fmt(patch.before.matches) + '경기) → ' +
        period(patch.after) + ' (' + fmt(patch.after.matches) + '경기)', 'research-muted'));
      compare(patchPanel, patch.before, patch.after);
    } else {
      patchPanel.append(tag('p', '최근 비교 구간을 확보하지 못했습니다.', 'lab-empty'));
    }
  }

  function renderMode() {
    const {current, finish, official, updated} = data.modes[activeMode];
    const dateLabel = value => value.slice(5).replace('-', '.');
    const windowLabel = current.start.slice(0, 4) === current.end.slice(0, 4)
      ? dateLabel(current.start) + ' ~ ' + dateLabel(current.end) : period(current);
    const dateFact = fact('상세 분석 기간 · KST', windowLabel);
    dateFact.title = period(current);
    facts.replaceChildren(
      dateFact,
      fact('피파고수 표본', fmt(current.matches) + '경기'),
      fact('넥슨 데일리차트', official?.current ? fmt(official.current.records) + '건' : '집계 없음'),
      fact('최근 경기 수집', time(updated)),
    );
    renderAttack(finish, official);
    renderTraits();
    renderDetails();
  }

  detailButtons.addEventListener('click', ({target}) => {
    if (!target.dataset.detail) return;
    activeDetail = target.dataset.detail;
    for (const button of detailButtons.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button === target));
    }
    renderDetails();
  });

  modeButtons.addEventListener('click', ({target}) => {
    if (!target.dataset.mode) return;
    for (const button of modeButtons.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button === target));
    }
    activeMode = target.dataset.mode;
    renderMode();
  });
  renderMode();
})();
