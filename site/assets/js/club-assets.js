(() => {
  "use strict";
  const root = document.querySelector("#fcMineBody");
  if (!root) return;
  const endpoint = "/api/community/assets";
  const escape = x => String(x ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[c]);
  const number = n => BigInt(n).toLocaleString("ko-KR");
  const bp = n => n == null ? "미확인" : number(n) + " BP";
  const amount = cards => cards.reduce((sum, p) => sum + BigInt(p.price || 0), 0n);
  const complete = s => s && s.cards.every(p => p.price != null);
  const clock = s => new Date(s).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"});
  const cardKey = p => p.id + ":" + p.grade;
  const name = p => escape(p.name) + " · " + escape(p.season) + " " + p.grade + "강";
  const periods = [[1,"1일"],[7,"1주"],[30,"1개월"],[90,"3개월"]];
  const days = (date, n) => new Date(Date.parse(date) - n * 86400000).toISOString().slice(0,10);
  let snapshot, range = 7, active = false, generation = 0;
  const colors = n => n > 0 ? "fg-value-up" : n < 0 ? "fg-value-down" : "";
  const movement = n => n == null ? "비교 자료 없음" :
    '<span class="' + colors(n) + '">' + (n > 0 ? "+" : "") + bp(n) + "</span>";
  const percent = (before, after) => {
    if (before == null || after == null) return "—";
    const pct = (after / before - 1) * 100;
    return '<span class="' + colors(pct) + '">' + (pct > 0 ? "+" : "") + pct.toFixed(2) + "%</span>";
  };
  async function api(body) {
    const options = body ? {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)} : {cache:"no-store"};
    const response = await fetch(endpoint, options);
    const result = await response.json();
    if (!response.ok) throw Error(result.message || "자산 정보를 불러오지 못했습니다.");
    return result;
  }
  function chart(history, current) {
    const start = days(current.day, range);
    const observed = history.filter(s => s.day >= start && complete(s));
    if (observed.length < 2 || new Set(observed.map(s => s.priced_at)).size < 2)
      return "<p>선택한 기간에 비교할 전체 시세 기록이 없습니다.</p>";
    const values = observed.map(s => Number(amount(s.cards)));
    const min = Math.min(...values), max = Math.max(...values);
    return '<figure class="fg-value-figure"><canvas id="fgAssetChart" width="720" height="175" aria-label="선발 시세 추이"></canvas>' +
      '<figcaption>' + observed.at(-1).day + " ~ " + current.day + " · " + observed.length +
      "개 기록 · " + bp(Math.trunc(min)) + " ~ " + bp(Math.trunc(max)) + '</figcaption>' +
      '<details><summary>기록별 시세</summary>' + observed.map(s => '<div>' + s.day + ' · ' + bp(amount(s.cards)) + '</div>').join("") +
      '</details></figure>';
  }
  function drawChart(history, current) {
    const canvas = document.querySelector("#fgAssetChart");
    if (!canvas) return;
    const start = days(current.day,range);
    const points = history.filter(s => s.day >= start && complete(s)).reverse();
    const values = points.map(s => Number(amount(s.cards)));
    const min = Math.min(...values), max = Math.max(...values);
    const ctx = canvas.getContext("2d");
    ctx.strokeStyle = "#198451";
    ctx.fillStyle = "#198451";
    ctx.lineWidth = 3;
    points.forEach((s, i) => {
      const x = 14 + (Date.parse(s.day) - Date.parse(start)) / 86400000 / range * 692;
      const y = max === min ? 87 : 155 - (values[i] - min) / (max - min) * 132;
      if (!i) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
  function render() {
    const {nickname, history, peak, costs, changes, today} = snapshot;
    const current = history[0];
    const panel = root.querySelector("#fgAssets");
    if (!panel) return;
    const intro = '<p>최근 확인된 공식경기 선발 스쿼드의 추정 시세입니다. 전체 구단 자산과 BP 잔고는 포함하지 않습니다.</p>';
    if (!current) {
      panel.innerHTML = intro + '<form data-asset="link"><label>구단주 닉네임 <input required name="nickname" maxlength="30"></label>' +
        '<label><input required type="checkbox" name="confirmed"> 이 구단주의 경기 기록을 내 마이페이지에 연결합니다.</label>' +
        '<p class="fc-note">넥슨 공개 전적의 닉네임을 확인합니다. 게임 계정 소유권 인증은 지원하지 않습니다.</p>' +
        '<button class="fc-primary">구단주 연결</button></form><p class="fg-asset-status" role="status"></p>';
      return;
    }
    const yesterday = history.find(x => x.day === days(today,1));
    const exact = history.find(x => x.day === days(current.day,range));
    const baseline = new Map(exact && exact.priced_at !== current.priced_at ? exact.cards.map(p => [cardKey(p),p.price]) : []);
    const miss = current.cards.filter(p => p.price == null).length;
    const marketDate = escape(current.priced_at);
    const costByCard = new Map(costs.map(c => [c.card_key,c]));
    const table = current.cards.map(p => {
      const c = costByCard.get(cardKey(p));
      return "<tr><th scope=\"row\">" + name(p) + "</th><td>" + bp(p.price) + "</td><td>" +
        percent(baseline.get(cardKey(p)),p.price) + "</td><td>" + bp(c?.initial_price) +
        (c?.initial_date ? '<br><small>' + escape(c.initial_date) + '</small>' : '') + '</td><td><form data-asset="paid" data-card="' +
        cardKey(p) + '"><input aria-label="실제 매입가 BP (빈 값은 삭제)" name="paid" type="number" min="1" max="9007199254740991" value="' +
        (c?.paid ?? "") + '"><button>저장</button></form></td></tr>';
    }).join("");
    const swaps = changes.map(x => {
      const d = x.comparison;
      return '<li><b>' + escape(x.observed) + '</b> · 추가 ' + d.entered.map(name).join(", ") + ' · 제외 ' +
        d.left.map(name).join(", ") + '<br>동일 카드 등락 ' + movement(d.market) +
        ' (' + d.heldCount + '/' + d.heldTotal + '장) · 교체 카드 차액 ' + movement(d.swaps) + '</li>';
    }).join("");
    panel.innerHTML = intro + '<div class="fc-row"><b>' + escape(nickname) + '</b><div class="fg-asset-actions">' +
      '<form data-asset="refresh"><button>경기·시세 갱신</button></form><form data-asset="unlink"><button>연결 및 기록 삭제</button></form></div></div>' +
      '<p class="fg-asset-status" role="status"></p><div class="fg-asset-metrics"><div><small>' + (miss ? "확인된 카드 합계" : "선발 11명 시세 합계") +
      '</small><strong>' + (miss === 11 ? "미확인" : bp(amount(current.cards))) + '</strong></div><div><small>최고 가치</small><strong>' +
      bp(peak) + '</strong></div><div><small>전일 대비</small><strong>' +
      movement(current.day === today && complete(current) && complete(yesterday) && current.priced_at !== yesterday.priced_at ? amount(current.cards)-amount(yesterday.cards) : null) +
      '</strong></div></div><p class="fc-note">시세 기준 ' + marketDate + ' KST · 누락 ' + miss + '/11 · 최근 경기 ' +
      escape(clock(current.match_date)) + " · 가격 확인 " + escape(clock(current.checked_at)) + '</p><div class="fc-tabs" aria-label="조회 기간">' +
      periods.map(([n,label]) => '<button type="button" data-asset-range="' + n + '" aria-pressed="' + (range === n) + '">' + label + '</button>').join("") +
      '</div>' + chart(history,current) +
      '<div class="fg-asset-scroll"><table><thead><tr><th>선수</th><th>현재 시세</th><th>기간 변동률</th><th>최초 확인 시세</th><th>실제 매입가 (BP)</th></tr></thead><tbody>' +
      table + '</tbody></table></div><details><summary>선발 스쿼드 교체 이력</summary>' +
      (swaps ? '<p class="fc-note">추가 카드의 현재 시세에서 제외 카드의 직전 시세를 뺍니다.</p><ul>' + swaps + '</ul>' : '<p>기록된 교체가 없습니다.</p>') + '</details>';
    drawChart(history,current);
  }
  document.addEventListener("fg:assets-open", async () => {
    active = true;
    const turn = ++generation;
    try {
      const result = await api();
      if (turn === generation) { snapshot = result; render(); }
    } catch (e) {
      const panel = root.querySelector("#fgAssets");
      if (turn === generation && panel) panel.textContent = e.message;
    }
  });
  root.addEventListener("click", e => {
    const button = e.target.closest("[data-asset-range]");
    if (button) { range = Number(button.dataset.assetRange); render(); root.querySelector('[data-asset-range="' + range + '"]').focus(); }
  });
  root.addEventListener("submit", async e => {
    const form = e.target;
    const action = form.dataset.asset;
    if (!active || !action) return;
    e.preventDefault();
    const body = {action};
    if (action === "unlink" && !confirm("연결과 저장된 시세·매입가 기록을 삭제할까요?")) return;
    if (action === "link") Object.assign(body,{nickname:form.nickname.value,confirmed:form.confirmed.checked});
    if (action === "paid") Object.assign(body,{card:form.dataset.card,paid:form.paid.value === "" ? null : Number(form.paid.value)});
    root.querySelectorAll("#fgAssets button").forEach(b => b.disabled = true);
    const turn = generation;
    try {
      const result = await api(body);
      if (turn === generation) { snapshot = result; render(); }
    } catch (e) {
      const status = root.querySelector(".fg-asset-status");
      if (turn === generation && status) status.textContent = e.message;
    } finally {
      root.querySelectorAll("#fgAssets button").forEach(b => b.disabled = false);
    }
  });
})();
