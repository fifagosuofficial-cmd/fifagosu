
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

  function render(mode) {
    const {current, prior, updated, patch, rank} = data.modes[mode];
    facts.replaceChildren(
      fact('집계 기간 · KST', period(current)),
      fact('경기 표본 / 선발 확인', fmt(current.matches) + '경기 / ' + fmt(current.lineups) + '팀'),
      fact('최근 경기 수집', time(updated)),
    );
    charts.replaceChildren();
    const weekly = panel('주간 메타 변화',
      period(prior) + ' (' + fmt(prior.matches) + '경기) → ' + period(current) + ' (' + fmt(current.matches) + '경기)');
    compare(weekly, prior, current);

    draw(panel('포메이션 사용률과 승률', '포지션으로 추정 · 선발 확인 ' + fmt(current.lineups) + '팀'),
      enough(current) ? current.formations : [], enough(current) ? '분류 가능한 선발 정보가 없습니다.' : insufficient, true);
    draw(panel('팀컬러', rank ? '랭킹 상위 ' + rank.total + '명 · ' + time(rank.at) : '공식 데이터센터 상위 랭킹'),
      rank?.teams || [], '표시된 팀컬러 표본이 없습니다.');
    draw(panel('선수 카드 사용률', '선발 출전 슬롯 기준'),
      enough(current) ? current.players : [], enough(current) ? '선발 카드 정보가 없습니다.' : insufficient);
    draw(panel('시즌 사용률', '선발 출전 슬롯 기준'),
      enough(current) ? current.seasons : [], enough(current) ? '시즌 정보가 없습니다.' : insufficient);
    draw(panel('득점 위치', '득점 위치 통계를 제공한 ' + fmt(current.goalTeams) + '팀 · 페널티 박스 기준'),
      enough(current) ? current.goals : [], enough(current) ? '집계 가능한 득점이 없습니다.' : insufficient);

    draw(panel('득점 유형', '슛 상세에 기록된 득점 · 승부차기 제외'),
      enough(current) ? current.goalTypes : [], enough(current) ? '확인 가능한 슛 상세가 없습니다.' : insufficient);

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

  modeButtons.addEventListener('click', ({target}) => {
    if (!target.dataset.mode) return;
    for (const button of modeButtons.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button === target));
    }
    render(target.dataset.mode);
  });
  render('50');
})();
