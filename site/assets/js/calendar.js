
(() => {
  const data = JSON.parse(document.getElementById('event-data').textContent);
  const byId = id => document.getElementById(id);
  const grid = byId('calendar-grid');
  const agenda = byId('event-agenda');
  const types = {play: '플레이·출석', pc: 'PC방', shop: '상점·프로모션', other: '기타'};
  const kst = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
  const now = kst.format(new Date());
  const today = now.slice(0, 10);
  const date = (y, m, d) => new Date(Date.UTC(y, m, d));
  const key = d => d.toISOString().slice(0, 10);
  const soon = key(new Date(Date.parse(today) + 3 * 86400000));
  let [year, month] = today.split('-').map(Number);
  let chosen = null;
  let status = 'all';

  function element(tag, text, className) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function rows() {
    return (data.items || []).flatMap(event => [
      {...event, time: event.endTime, rewardOnly: false},
      ...(event.reward ? [{...event, start: event.reward, end: event.reward,
                           time: event.rewardTime, rewardOnly: true}] : []),
    ]);
  }

  function matchesStatus(event) {
    const overlapsToday = event.start <= today && (!event.end || event.end >= today);
    const ended = (!event.rewardOnly && event.closed) ||
      (event.end && (event.end < today || (event.end === today && event.time && now >= today + ' ' + event.time)));
    if (status === 'today') return overlapsToday;
    if (status === 'active') return !event.rewardOnly && overlapsToday && !ended;
    if (status === 'soon') return !ended && event.end && event.end >= today && event.end <= soon;
    if (status === 'upcoming') return event.start > today;
    return true;
  }

  function item(event) {
    const li = element('li', '', event.rewardOnly ? 'agenda-item reward' : 'agenda-item');
    li.dataset.type = event.rewardOnly ? 'reward' : (types[event.type] ? event.type : 'other');
    const label = event.rewardOnly ? '보상 수령 마감' : types[event.type] || types.other;
    const due = event.end || '';
    const box = element('span', '', 'agenda-date');
    box.setAttribute('aria-hidden', 'true');
    if (due) {
      box.append(element('small', Number(due.slice(5, 7)) + '월'), element('b', String(Number(due.slice(8, 10)))));
      const left = Math.round((Date.parse(due) - Date.parse(today)) / 86400000);
      if (left < 0) li.classList.add('is-ended');
      box.append(element('em', left < 0 ? '종료' : left === 0 ? '오늘' : 'D-' + left, left >= 0 && left <= 3 ? 'hot' : ''));
    } else {
      box.append(element('b', '–'));
    }
    li.append(box);
    li.append(element('span', label, 'agenda-type'));
    const source = element('a', event.title + ' ↗');
    source.href = event.url;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    li.append(source);
    const start = event.start.replaceAll('-', '.');
    const end = event.end?.replaceAll('-', '.') || '종료일 미공개';
    const duration = event.rewardOnly || event.start === event.end ? start : start + ' ~ ' + end;
    li.append(element('span', duration + (event.time ? ' ' + event.time : ''), 'agenda-period'));
    return li;
  }

  function render(refocus = false) {
    byId('calendar-month').textContent = year + '년 ' + month + '월';
    const first = date(year, month - 1, 1);
    const last = date(year, month, 0);
    const type = byId('event-type').value;
    const entries = rows().filter(event => (type === 'all' || event.type === type) && matchesStatus(event));
    grid.replaceChildren(...['월', '화', '수', '목', '금', '토', '일'].map(label => element('span', label, 'calendar-weekday')));
    const offset = (first.getUTCDay() + 6) % 7;
    for (let i = 0; i < offset; i++) grid.append(element('span', '', 'calendar-pad'));
    for (let day = 1; day <= last.getUTCDate(); day++) {
      const value = key(date(year, month - 1, day));
      const events = entries.filter(e => e.start <= value && (!e.end || value <= e.end));
      const regular = events.filter(e => !e.rewardOnly).length;
      const rewards = events.length - regular;
      const starts = events.filter(e => !e.rewardOnly && e.start === value).length;
      const ends = events.filter(e => !e.rewardOnly && e.end === value).length;
      const button = element('button', '', 'calendar-day');
      button.append(element('span', String(day), 'calendar-num'));
      button.type = 'button';
      button.setAttribute('aria-pressed', String(chosen === value));
      button.setAttribute('aria-label', value + ', 진행 이벤트 ' + regular + '건, 시작 ' + starts + '건, 종료 ' + ends + '건, 보상 마감 ' + rewards + '건');
      if (value === today) button.setAttribute('aria-current', 'date');
      if (value < today) button.classList.add('is-past');
      const dow = (offset + day - 1) % 7;
      if (dow === 5) button.classList.add('is-sat');
      if (dow === 6) button.classList.add('is-sun');
      if (regular) button.dataset.load = regular >= 15 ? '3' : regular >= 8 ? '2' : '1';
      const marks = element('span', '', 'calendar-marks');
      marks.setAttribute('aria-hidden', 'true');
      if (starts) marks.append(element('span', String(starts), 'calendar-mark start'));
      if (ends) marks.append(element('span', String(ends), 'calendar-mark end'));
      if (rewards) marks.append(element('span', String(rewards), 'calendar-mark reward'));
      button.append(marks);
      button.addEventListener('click', () => {
        chosen = chosen === value ? null : value;
        render();
        grid.children[7 + offset + day - 1].focus();
      });
      grid.append(button);
    }
    const from = chosen || key(first);
    const until = chosen || key(last);
    const visible = entries.filter(e => e.start <= until && (!e.end || e.end >= from));
    visible.sort((a, b) => {
      const order = event => event.end && event.end < today ? '1' + event.end : '0' + (event.end || '9999');
      return order(a).localeCompare(order(b)) || a.title.localeCompare(b.title, 'ko');
    });
    byId('agenda-title').textContent = chosen ? month + '월 ' + Number(chosen.slice(-2)) + '일 일정' : '이달 일정';
    byId('agenda-reset').hidden = !chosen;
    byId('agenda-count').textContent = !data.updated ? '공식 일정을 아직 불러오지 못했습니다.' :
      visible.length ? visible.length + '건' : '조건에 맞는 일정이 없습니다.';
    agenda.replaceChildren(...visible.map(item));
    if (refocus) byId('month-today').focus();
  }

  function move(delta) {
    const target = date(year, month - 1 + delta, 1);
    year = target.getUTCFullYear();
    month = target.getUTCMonth() + 1;
    chosen = null;
    render();
  }

  byId('month-prev').addEventListener('click', () => move(-1));
  byId('month-next').addEventListener('click', () => move(1));
  byId('month-today').addEventListener('click', () => {
    [year, month] = today.split('-').map(Number);
    chosen = today;
    render(true);
  });
  byId('agenda-reset').addEventListener('click', () => {
    chosen = null;
    render(true);
  });
  byId('event-type').addEventListener('change', () => render());
  byId('event-status').addEventListener('click', ({target}) => {
    if (!target.dataset.status) return;
    status = target.dataset.status;
    if (status === 'today' || status === 'soon') {
      [year, month] = today.split('-').map(Number);
    }
    chosen = status === 'today' ? today : null;
    for (const button of byId('event-status').querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button === target));
    }
    render();
  });
  byId('calendar-updated').textContent = data.updated ? ' · 마지막 갱신 ' + kst.format(new Date(data.updated)) + ' KST' : '';
  render();
})();
