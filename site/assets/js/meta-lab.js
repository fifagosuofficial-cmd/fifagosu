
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
    for (const row of rows) {
      const li = tag('li');
      const heading = tag('div', '', 'lab-bar-heading');
      heading.append(tag('span', row.label), tag('strong', rate(row.value, row.total)));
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
    const baseline = before.allFormations;
    for (const row of after.formations.slice(0, 5)) {
      const count = baseline[row.label] || 0;
      const delta = pct(row.value, row.total) - pct(count, before.lineups);
      const li = tag('li');
      const label = tag('div', '', 'lab-bar-heading');
      label.append(tag('span', row.label), tag('strong', (delta > 0 ? '+' : '') + delta.toFixed(1) + '%p'));
      li.append(label, bar(count, before.lineups, '이전', 'previous'),
        bar(row.value, row.total, '이후'),
        tag('small', rate(count, before.lineups) + ' → ' + rate(row.value, row.total)));
      list.append(li);
    }
    section.append(list);
  }

  const attackTrends = document.getElementById('attack-trends');
  const attackMetrics = [
    {className: 'distance', title: '중거리', caption: '박스 밖 슛 비중', denominator: 'distanceTeams',
      unit: '%', deltaUnit: '%p', primary: a => a.shots ? pct(a.outside, a.shots) : null,
      secondary: '중거리 득점률', value: a => a.outside ? rate(a.outsideGoals, a.outside) : '—'},
    {className: 'dribble', title: '드리블', caption: '팀당 드리블 시도', denominator: 'dribbleTeams',
      unit: '회', deltaUnit: '회', primary: a => a.dribbleTeams ? a.dribbles / a.dribbleTeams : null,
      secondary: '드리블 성공률', value: a => a.dribbles ? rate(a.dribbleSuccess, a.dribbles) : '—'},
  ];

  function attackChart(metric, current, prior) {
    const section = tag('article', '', 'research-panel attack-card ' + metric.className);
    section.append(tag('h3', metric.title));
    const valid = group => enough(group) && group.attack[metric.denominator] >= data.minimum;
    const value = valid(current) ? metric.primary(current.attack) : null;
    const previous = valid(prior) ? metric.primary(prior.attack) : null;
    section.append(tag('strong', value === null ? '—' : value.toFixed(1) + metric.unit, 'attack-number'),
      tag('span', metric.caption, 'attack-caption'));
    const delta = value === null || previous === null ? null : value - previous;
    const rounded = delta === null ? 0 : Number(delta.toFixed(1));
    section.append(tag('span', delta === null ? '전주 비교 표본 부족' :
      '전주 ' + (rounded > 0 ? '+' : '') + rounded.toFixed(1) + metric.deltaUnit,
      'attack-delta' + (rounded > 0 ? ' up' : rounded < 0 ? ' down' : '')));
    const figure = tag('figure', '', 'attack-daily');
    const bars = tag('div', '', 'attack-daily-rows');
    const values = current.daily.map(day => day[metric.denominator] >= 4 ? metric.primary(day) : null);
    const scale = Math.ceil(Math.max(1, ...values.filter(n => n !== null)) / 10) * 10;
    for (const [index, day] of current.daily.entries()) {
      const item = tag('div', '', 'attack-day');
      const count = values[index];
      if (count === null) {
        const gap = tag('span', '','attack-gap');
        gap.setAttribute('aria-label', day.day + ' 표본 부족');
        gap.title = '표본 부족';
        item.append(gap);
      } else {
        const meter = tag('meter');
        meter.max = scale;
        meter.value = count;
        meter.title = day.day + ' ' + count.toFixed(1) + metric.unit;
        meter.setAttribute('aria-label', meter.title);
        item.append(meter);
      }
      item.append(tag('span', day.day.slice(-2)));
      bars.append(item);
    }
    figure.append(bars, tag('figcaption', values.some(n => n !== null) ? '일별 · 0–' + scale + metric.unit : '일별 표본 부족', 'attack-scale'));
    section.append(figure);
    const support = tag('div', '', 'attack-secondary');
    support.append(tag('span', metric.secondary), tag('strong', value === null ? '—' : metric.value(current.attack)),
                   tag('span', fmt(current.attack[metric.denominator]) + '팀 집계'));
    section.append(support);
    return section;
  }

  function renderAttack(current, prior) {
    const cross = tag('article', '', 'research-panel attack-card cross');
    const crossNote = tag('p', '최근 경기 기록에 마지막 패스 유형 없음 · ', 'attack-unavailable');
    const source = tag('a', '과거 공식 통계 ↗');
    source.href = 'https://fconline.nexon.com/news/play/view?n4ArticleSN=26';
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    crossNote.append(source);
    cross.append(tag('h3', '크로스'), crossNote);
    attackTrends.replaceChildren(...attackMetrics.map(metric => attackChart(metric, current, prior)), cross);
  }

  const position = document.getElementById('trait-position');
  const traitChart = document.getElementById('trait-chart');

  function renderTraits() {
    const group = data.traits[position.value];
    const rows = group?.rows || [];
    const info = '1대1 공식경기 · 슈퍼챔피언스~월드클래스3';
    document.getElementById('trait-source').textContent = group?.updated ? info + ' · ' + time(group.updated) : info;
    if (!rows.length) {
      traitChart.replaceChildren(tag('p', '이 포지션의 공개 통계가 없습니다.', 'lab-empty'));
      return;
    }
    const list = tag('ol', '', 'lab-bars trait-bars');
    const highest = rows[0].count;
    for (const [index, row] of rows.entries()) {
      const item = tag('li');
      const header = tag('div', '', 'lab-bar-heading');
      const count = fmt(row.count) + '회';
      header.append(tag('span', (index + 1) + '. ' + row.label), tag('strong', count));
      const meter = tag('meter', '', 'lab-meter');
      meter.max = highest;
      meter.value = row.count;
      meter.setAttribute('aria-label', row.label + ' 공개 횟수 ' + count);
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
    const {current, prior, updated} = data.modes[activeMode];
    const dateLabel = value => value.slice(5).replace('-', '.');
    const windowLabel = current.start.slice(0, 4) === current.end.slice(0, 4)
      ? dateLabel(current.start) + ' ~ ' + dateLabel(current.end) : period(current);
    const dateFact = fact('집계 기간 · KST', windowLabel);
    dateFact.title = period(current);
    facts.replaceChildren(
      dateFact,
      fact('경기 표본 / 선발 확인', fmt(current.matches) + '경기 / ' + fmt(current.lineups) + '팀'),
      fact('최근 경기 수집', time(updated)),
    );
    renderAttack(current, prior);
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
  renderTraits();
  renderMode();
})();
