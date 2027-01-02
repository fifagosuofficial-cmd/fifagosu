/**
 * 피파고수 API 중계 (Cloudflare Pages Functions)
 * 브라우저 → /api/... → 넥슨 Open API(open.api.nexon.com)
 * - API 키는 Cloudflare 환경 변수 NEXON_API_KEY 에만 두고 브라우저에는 노출하지 않아요(약관 제5조 ①).
 * - 허용된 경로만 중계하고, 응답을 캐시해서 넥슨 서버 호출 수를 줄여요(약관 제5조 ⑧ 과부하 금지).
 *
 * 묶음 경로(D1-5) — 진단 1회의 브라우저 요청 수를 줄여 Functions 하루 한도(10만 건)를 아껴요.
 *   /api/summary?nickname=&matchtype=50&limit=30  닉네임 → {ouid, basic, maxdivision, matches:[경기ID]}
 *   /api/matches?ids=a,b,c (최대 10개)              경기 상세 배열(실패한 경기는 null)
 *   30경기 진단: 기존 약 36회 → summary 1 + matches 3 = 4회
 */
import { FIXED, NO_PRICE, bareName, cashText, exchangeList, fetchSales, ingameParts, ingamePid, ingameRows, nn, rememberSales } from './_ingame.mjs';
const NEXON = 'https://open.api.nexon.com';
const ALLOW = [
  /^\/fconline\/v1\/id$/,
  /^\/fconline\/v1\/user\/(basic|maxdivision|match)$/,
  /^\/fconline\/v1\/match-detail$/,
  /^\/static\/fconline\/meta\/(spid|seasonid|spposition|division|matchtype)\.json$/,
  /^\/fconline\/v1\/ranker-stats$/,          // TOP 10,000 랭커가 쓴 같은 선수·포지션의 20경기 평균 (약점 진단 비교 기준)
];
const MATCH_TYPES = new Set(['30', '40', '50', '52', '60', '204', '214']);
const MAX_IDS = 10;
const ID_RE = /^[0-9a-f]{16,40}$/i;

// 경로별 캐시 시간(초)
const ttlFor = (p) =>
  p.startsWith('/static/') ? 6 * 3600 :          // 카드·시즌 목록: 6시간
  p.endsWith('/match-detail') ? 7 * 86400 :     // 끝난 경기 상세는 바뀌지 않음
  p.endsWith('/user/match') ? 60 :              // 최근 경기 목록: 1분
  p.endsWith('/ranker-stats') ? 12 * 3600 :     // 랭커 평균은 자주 안 바뀜: 12시간
  600;                                          // 닉네임·기본정보·최고등급: 10분

const json = (status, body, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...extra } });

/** 넥슨 호출: 연결 실패·5xx면 잠깐 쉬고 1번 더 시도. 끝내 연결이 안 되면 null */
async function nexonFetch(env, target) {
  for (let i = 0; i < 2; i++) {
    try {
      const up = await fetch(target, { headers: { 'x-nxopen-api-key': env.NEXON_API_KEY } });
      if (up.status < 500 || i === 1) return up;
    } catch (e) {
      if (i === 1) return null;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
}

/** 넥슨 호출 + Cache API. 같은 주소는 일반 중계·묶음 경로가 캐시를 함께 써요. */
export async function cachedFetch(env, waitUntil, pathWithQuery) {
  const path = pathWithQuery.split('?')[0];
  const target = NEXON + pathWithQuery;
  const cache = caches.default;
  const key = new Request(target);
  const hit = await cache.match(key);
  if (hit) return hit;
  const up = await nexonFetch(env, target);
  if (!up) return json(503, { code: 'upstream', message: '넥슨 서버 연결이 불안정해요. 잠시 후 다시 시도해 주세요.' });
  const ttl = ttlFor(path);
  const res = new Response(up.body, {
    status: up.status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': up.ok ? `public, max-age=${ttl}` : 'no-store',
    },
  });
  if (up.ok) waitUntil(cache.put(key, res.clone()));
  return res;
}

async function summary(url, env, waitUntil) {
  const nick = (url.searchParams.get('nickname') || '').trim();
  const mt = url.searchParams.get('matchtype') || '50';
  const limit = Math.max(1, Math.min(100, parseInt(url.searchParams.get('limit') || '30', 10) || 30));
  if (!nick || nick.length > 30) return json(400, { code: 'bad_nick', message: '닉네임을 확인해 주세요.' });
  if (!MATCH_TYPES.has(mt)) return json(400, { code: 'bad_type', message: '지원하지 않는 경기 종류예요.' });

  const idRes = await cachedFetch(env, waitUntil, '/fconline/v1/id?nickname=' + encodeURIComponent(nick));
  if (idRes.status === 429) return json(429, { code: 'rate', message: '요청이 많아 잠시 막혔어요.' });
  if (idRes.status === 503) return idRes;
  if (idRes.status >= 500) return json(502, { code: 'upstream', message: `넥슨 API 응답 오류(${idRes.status})예요. 잠시 후 다시 시도해 주세요.` });
  if (!idRes.ok) return json(404, { code: 'no_user', message: '해당 닉네임의 구단주를 찾지 못했어요.' });
  const { ouid } = await idRes.json().catch(() => ({}));
  if (!ouid) return json(404, { code: 'no_user', message: '해당 닉네임의 구단주를 찾지 못했어요.' });

  // lite=1: 경기 목록만 필요한 곳(랭커 스쿼드)은 프로필·최고 등급을 부르지 않아 넥슨 호출을 2번 줄여요.
  const lite = url.searchParams.get('lite') === '1';
  const [b, m, l] = await Promise.all([
    lite ? new Response('null') : cachedFetch(env, waitUntil, '/fconline/v1/user/basic?ouid=' + ouid),
    lite ? new Response('null') : cachedFetch(env, waitUntil, '/fconline/v1/user/maxdivision?ouid=' + ouid),
    cachedFetch(env, waitUntil, `/fconline/v1/user/match?ouid=${ouid}&matchtype=${mt}&offset=0&limit=${limit}`),
  ]);
  if ([b, m, l].some((r) => r.status === 429)) return json(429, { code: 'rate', message: '요청이 많아 잠시 막혔어요.' });
  if (!l.ok) return json(502, { code: 'upstream', message: `넥슨 API 응답 오류(${l.status})예요. 잠시 후 다시 시도해 주세요.` });
  return json(200, {
    ouid,
    basic: b.ok ? await b.json().catch(() => null) : null,
    maxdivision: m.ok ? await m.json().catch(() => []) : [],
    matches: await l.json().catch(() => []),
  }, { 'cache-control': 'no-store' });
}

async function matches(url, env, waitUntil) {
  const ids = (url.searchParams.get('ids') || '').split(',').filter(Boolean);
  if (!ids.length || ids.length > MAX_IDS || !ids.every((x) => ID_RE.test(x)))
    return json(400, { code: 'bad_ids', message: `경기 ID는 1~${MAX_IDS}개까지 보낼 수 있어요.` });
  const parts = await Promise.all(ids.map(async (id) => {
    try {
      const r = await cachedFetch(env, waitUntil, '/fconline/v1/match-detail?matchid=' + id);
      if (r.status === 429) return 'RATE';
      return r.ok ? await r.text() : 'null';
    } catch {
      return 'null';
    }
  }));
  if (parts.every((p) => p === 'RATE')) return json(429, { code: 'rate', message: '요청이 많아 잠시 막혔어요.' });
  // 각 응답을 다시 파싱하지 않고 그대로 이어 붙여요(CPU 시간 절약)
  const body = '[' + parts.map((p) => (p === 'RATE' ? 'null' : p)).join(',') + ']';
  return new Response(body, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}


/* ---------- 확률형 아이템(넥슨 공식 공개 페이지) 중계: 팩 오픈 시뮬레이터용 ----------
 *  /api/prob          → 판매 중 아이템 목록 [{sn,name}]
 *  /api/prob?sn=123   → {sn,name,period,rows:[{n,amt,p}]}  (p는 % 숫자)
 *  출처: https://iteminfo.nexon.com/probability/fco  — 6시간 캐시로 호출 최소화 */
const PROB = 'https://iteminfo.nexon.com/probability/fco';
async function publicFetch(url, options) {
  for (let attempt=0; attempt<2; attempt++) {
    try {
      const response=await fetch(url, {...options, signal:AbortSignal.timeout(6500)});
      if (response.status<500 || attempt===1) return response;
    } catch (err) { if (attempt===1) return null; }
    await new Promise(resolve=>setTimeout(resolve,300));
  }
  return null;
}
/* Cache API hits are re-read and re-sent as a new response. A stored entry that cannot be read completely,
   is not the expected JSON, or predates the verification timestamp is evicted and fetched again from the official page.
   (Returning stored responses directly produced edge "error code: 502" for some entries at some data centers.)
   Large tables (up to ~2.5 MB for 6,530 rows) are checked by their fixed JSON header and closing bracket instead of a
   full JSON.parse on every hit, which keeps each hit within the Functions CPU limit. */
const shape = (text, head) => text.length > 20 && head.test(text.slice(0, 600)) && text.endsWith(']}');
async function cachedPublic(cache, key, valid) {
  const hit = await cache.match(key);
  if (!hit) return null;
  try {
    const text = await hit.text();
    if (!valid(text)) throw Error('stale cache entry');
    return new Response(text, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=21600', 'x-fg-cache': 'hit' } });
  } catch {
    await cache.delete(key).catch(() => false);
    return null;
  }
}
function publicFailure(up, code, label) {
  if (up?.status === 429) {
    const retry = up.headers.get('retry-after');
    return json(429, {code, message: label + ' 요청이 제한되어 잠시 후 다시 시도해 주세요.'}, {'cache-control':'no-store','retry-after':retry || '60'});
  }
  return json(502, {code, message: label + ' 응답 오류(' + (up?.status || 'connection') + ')예요.'}, {'cache-control':'no-store'});
}
const strip = (h) => h.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
async function prob(url, waitUntil) {
  const sn = url.searchParams.get('sn');
  if (sn && !/^\d{1,8}$/.test(sn)) return json(400, { message: '잘못된 아이템 번호예요.' });
  const cache = caches.default;
  const key = new Request('https://fifagosu.cache/prob/' + (sn || 'list'));
  const hit = await cachedPublic(cache, key, (t) => sn ? shape(t, new RegExp('^\\{"source":"[^"]{1,300}","checkedAt":\\d{9,11},"sn":' + (+sn) + ',"name":"[^]*?"rows":\\[\\{"n":')) : shape(t, /^\{"source":"[^"]{1,300}","checkedAt":\d{9,11},"items":\[\{"sn":\d/));
  if (hit) return hit;
  const up = await publicFetch(PROB + (sn ? '?sn=' + sn : ''), { headers: { 'user-agent': 'Mozilla/5.0 (compatible; fifagosu-prob/1.0; +https://fifagosu.com)', 'accept-language': 'ko-KR,ko;q=0.9' } });
  if (!up || !up.ok) return publicFailure(up, 'prob_upstream', '넥슨 확률 페이지');
  const html = await up.text();
  let body;
  if (!sn) {
    const items = []; const seen = new Set();
    for (const m of html.matchAll(/href\s*=\s*["\x27](?:https:\/\/iteminfo\.nexon\.com)?\/probability\/fco\?sn=(\d+)["\x27][^>]*>([\s\S]*?)<\/a>/gi)) {
      const name = strip(m[2]);
      if (!name || seen.has(m[1])) continue;
      seen.add(m[1]);
      items.push({ sn: +m[1], name });
    }
    if (!items.length) return json(502, { code: 'prob_parse', message: '확률 목록을 읽지 못했어요.' }, {'cache-control':'no-store'});
    body = { source: PROB, checkedAt: Math.floor(Date.now()/1000), items };
  } else {
    const name = strip((html.match(/<h3 class="name">([\s\S]*?)<\/h3>/) || [])[1] || '');
    const period = strip((html.match(/판매 or 획득 가능 기간\s*:\s*([^<]*)/) || [])[1] || '');
    const tbody = (html.match(/<tbody>([\s\S]*?)<\/tbody>/) || [])[1] || '';
    const rows = []; let carry = '';
    for (const tr of tbody.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
      const cells = [...tr[1].matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)].map((c) => ({ a: c[1], t: strip(c[2]) }));
      if (cells.length < 2) continue;
      const rawPct = cells[cells.length - 1].t.replace(/%\s*$/, '').trim();
      const pct = Number(rawPct);
      if (!rawPct || !Number.isFinite(pct) || pct<0 || pct>100) return json(502, {code:'prob_parse',message:'확률표 수치를 확인하지 못했어요.'}, {'cache-control':'no-store'});
      const amt = cells[cells.length - 2].t;
      let names = cells.slice(0, -2);
      if (names.length && /rowspan/.test(names[0].a) && /rating/.test(names[0].a + 'rating')) carry = names[0].t;
      let n = names.map((c) => c.t).filter(Boolean).join(' · ');
      if (carry && !n.startsWith(carry) && names.length === 1 && /TOP|기준가|순위/.test(n)) n = carry + ' · ' + n;
      rows.push({ n, amt, p: pct });
    }
    if (!name || !rows.length) return json(502, { code: 'prob_parse', message: '확률표를 읽지 못했어요.' }, {'cache-control':'no-store'});
    body = { source: PROB + '?sn=' + sn, checkedAt: Math.floor(Date.now()/1000), sn: +sn, name, period, rows };
  }
  const res = json(200, body, { 'cache-control': 'public, max-age=21600' });
  waitUntil(cache.put(key, res.clone()));
  return res;
}

/* 웹 상점 판매 목록 (이미지·이름·가격·기간) — /api/shop, 6시간 캐시. 출처: https://shop.fconline.nexon.com/ */
async function shop(waitUntil, db) {
  return withPrices(await shopList(waitUntil, db), db);
}
/* 관리자 화면에서 넣은 게임 전용 상품 가격을 저장된 목록 위에 바로 입혀요. */
async function withPrices(res, db) {
  if (!res.ok || !db) return res;
  const body = await res.clone().json().catch(() => null);
  if (!body?.items?.some((x) => x.price === NO_PRICE)) return res;
  try {
    const cash = new Map((await ingameRows(db, 24 * 40)).filter((x) => x.cash).map((x) => [x.name, x.cash]));
    for (const x of body.items) if (x.price === NO_PRICE && cash.has(x.name)) x.price = cashText(cash.get(x.name));
  } catch { return res; }
  return json(200, body, { 'cache-control': 'public, max-age=600' });
}
async function ingameItems(items, db) {
  const t = Date.now() / 1000, get = async (u) => { const r = await publicFetch(u, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; fifagosu-shop/1.0; +https://fifagosu.com)', 'accept-language': 'ko-KR,ko;q=0.9' } }); return r?.ok ? r.text() : ''; };
  let sales = null;
  try {
    sales = await fetchSales(get);
    if (sales) await rememberSales(db, sales.filter((x) => !FIXED.some((f) => nn(f.name) === nn(x.name))));
    else sales = (await ingameRows(db)).map((x) => ({ name: x.name, place: '게임 안 상점 전용' }));   // 공지를 못 읽은 날은 하루 안에 본 상품을 그대로 둬요
  } catch { sales = sales || []; }
  const fixed = FIXED.filter((x) => t < x.until), known = new Set([...FIXED, ...items].map((x) => nn(x.name)));
  return [...fixed, ...sales.filter((x) => !known.has(nn(x.name)))].map((x) => {
    const bits = bareName(x.name).split(/\s+\+\s+/).map((b) => nn(bareName(b).replace(/\s*[xX×]\s*\d+$/, '')));
    return { pid: ingamePid(x.name), name: x.name, img: (items.find((i) => bits.includes(nn(bareName(i.name)))) || {}).img || '', price: x.price || NO_PRICE, date: x.date || '', place: x.place };
  });
}
async function shopList(waitUntil, db) {
  const cache = caches.default;
  const key = new Request('https://fifagosu.cache/shop/list3');
  const hit = await cachedPublic(cache, key, (t) => shape(t, /^\{"source":"[^"]{1,300}","checkedAt":\d{9,11},"items":\[\{"pid":\d/));
  if (hit) return hit;
  // 상품 목록은 메인 HTML이 아니라 /Shop/List 조각(탭 1: 일반 상품, 탭 3: 마일리지)으로 따로 내려와요. 탭 2(FC 충전)는 제외.
  const hdr = { headers: { 'user-agent': 'Mozilla/5.0 (compatible; fifagosu-shop/1.0; +https://fifagosu.com)', 'accept-language': 'ko-KR,ko;q=0.9', 'x-requested-with': 'XMLHttpRequest' } };
  const pages = await Promise.all([1, 3].map((t) => publicFetch(`https://shop.fconline.nexon.com/Shop/List?n1TabType=${t}&n1OrderType=1&n1PageNo=1&strSType=[]`, hdr).then((r) => (r?.ok ? r.text() : '')).catch(() => '')));
  const html = pages.join('\n');
  if (!html) return json(502, { message: '넥슨 웹 상점 응답 오류예요.' });
  const items = []; const seen = new Set();
  for (const blk of html.split('class="product-inner').slice(1)) {
    const pid = (blk.match(/strPid=(\d+)/) || [])[1];
    if (!pid || seen.has(pid)) continue;
    const img = (blk.match(/<div class="thumb">\s*<img src="([^"]+)"/) || [])[1] || '';
    const name = strip((blk.match(/<p class="text">([\s\S]*?)<\/p>/) || [])[1] || '');
    const price = strip((blk.match(/<p class="price[^"]*">([\s\S]*?)<\/p>/) || [])[1] || '');
    const date = strip((blk.match(/<div class="date[^"]*">([\s\S]*?)<\/div>/) || [])[1] || '');
    if (!name) continue;
    seen.add(pid);
    items.push({ pid: +pid, name, img, price, date });
  }
  if (!items.length) return json(502, { message: '상점 목록을 읽지 못했어요.' });
  items.unshift(...await ingameItems(items, db));
  const res = json(200, { source: 'https://shop.fconline.nexon.com/', checkedAt: Math.floor(Date.now()/1000), items }, { 'cache-control': 'public, max-age=21600' });
  waitUntil(cache.put(key, res.clone()));
  return res;
}

/* 패키지 구성품 — /api/shop?pid=44730 → {pid, parts:[{name,count,img}]}, 6시간 캐시.
   웹 상점 상품 상세(/Shop/View, 로그인 없이 공개)의 '구성품' 목록을 읽어요. 구성품 이름은 넥슨 확률표 아이템 이름과 같아요. */
const probItems = async (waitUntil) => { const r = await prob(new URL('https://fifagosu.cache/api/prob'), waitUntil); return r.ok ? (await r.json()).items : null; };
async function shopParts(pid, waitUntil, db) {
  if (!/^\d{1,9}$/.test(pid)) return json(400, { message: '상품 번호를 확인해 주세요.' });
  const cache = caches.default;
  const key = new Request('https://fifagosu.cache/shop/view2/' + pid);
  const hit = await cachedPublic(cache, key, (t) => shape(t, new RegExp('^\\{"pid":' + (+pid) + ',"source":"[^"]{1,300}","checkedAt":\\d{9,11},"parts":\\[\\{"name":')));
  if (hit) return hit;
  if (+pid >= 900000000) {
    const [list, probs] = await Promise.all([shopList(waitUntil, db).then((r) => (r.ok ? r.json() : null)), probItems(waitUntil)]);
    const own = list?.items.find((x) => x.pid === +pid);
    if (!list || !probs) return json(502, { message: '구성품을 확인하지 못했어요.' }, { 'cache-control': 'no-store' });
    if (!own) return json(404, { message: '지금 팔지 않는 상품이에요.' });
    const parts = await ingameParts(own.name, probs, list.items, async (id) => { const r = await shopParts(String(id), waitUntil, db); return r.ok ? (await r.json()).parts : null; });
    const res = json(200, { pid: +pid, source: PROB, checkedAt: Math.floor(Date.now()/1000), parts }, { 'cache-control': 'public, max-age=3600' });
    waitUntil(cache.put(key, res.clone()));
    return res;
  }
  const up = await publicFetch('https://shop.fconline.nexon.com/Shop/View?strPid=' + pid, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; fifagosu-shop/1.0; +https://fifagosu.com)', 'accept-language': 'ko-KR,ko;q=0.9' } }).catch(() => null);
  if (!up || !up.ok) return publicFailure(up, 'shop_upstream', '넥슨 웹 상점');
  const html = await up.text();
  const list = (html.split('<ul class="product">')[1] || '').split('</ul>')[0];
  const parts = [];
  for (const m of list.matchAll(/<li class=['"]item['"]>([\s\S]*?)<\/li>/g)) {
    const b = m[1];
    const name = strip((b.match(/class=['"]text['"]>\s*<strong>([\s\S]*?)<\/strong>/) || [])[1] || '');
    if (!name) continue;
    const count = +((b.match(/class=['"]plus['"]>\s*x\s*<strong>(\d+)/) || [])[1] || 1);
    const img = (b.match(/<img src=['"]([^'"]+)['"]/) || [])[1] || '';
    const part = { name, count: Math.max(1, Math.min(100, count)), img }, explain = (b.match(/class=['"]explain['"]>([\s\S]*?)<\/p>/) || [])[1] || '';
    if (/\[[^\]]+\s*\d+개\]/.test(explain)) { const exchange = exchangeList(explain, name, (await probItems(waitUntil)) || []); if (exchange) part.exchange = exchange; }
    parts.push(part);
  }
  if (!parts.length) return json(404, { message: '구성품 정보를 찾지 못했어요.' });
  const res = json(200, { pid: +pid, source: 'https://shop.fconline.nexon.com/Shop/View?strPid=' + pid, checkedAt: Math.floor(Date.now()/1000), parts }, { 'cache-control': 'public, max-age=21600' });
  waitUntil(cache.put(key, res.clone()));
  return res;
}

export async function onRequest(ctx) {
  try {
    const res = await route(ctx);
    // 일반 중계에서 넥슨이 5xx를 주면 그대로 넘기지 않고 안내 문구를 붙여요
    if (res.status >= 500 && !(res.headers.get('content-type') || '').includes('json')) return json(502, { code: 'upstream', message: `넥슨 API 응답 오류(${res.status})예요. 잠시 후 다시 시도해 주세요.` });
    if (res.status >= 500) {
      const body = await res.clone().json().catch(() => null);
      if (!body || !(body.code || body.message)) return json(502, { code: 'upstream', message: `넥슨 API 응답 오류(${res.status})예요. 잠시 후 다시 시도해 주세요.` });
    }
    if (res.status >= 500) res.headers.set('cache-control', 'no-store');
    return res;
  } catch (e) {
    return json(502, { code: 'upstream', message: '넥슨 서버 연결이 불안정해요. 잠시 후 다시 시도해 주세요.' }, {'cache-control':'no-store'});
  }
}

async function route({ request, env, params, waitUntil }) {
  if (request.method !== 'GET') return json(405, { message: 'GET만 지원해요.' });
  const path = '/' + [].concat(params.path || []).join('/');
  const url = new URL(request.url);
  if (path === '/prob') return prob(url, waitUntil);
  if (path === '/shop') return url.searchParams.has('pid') ? shopParts(url.searchParams.get('pid'), waitUntil, env.COMMUNITY_DB) : shop(waitUntil, env.COMMUNITY_DB);
  if (!env.NEXON_API_KEY) return json(500, { code: 'config', message: 'NEXON_API_KEY 환경 변수가 없어요.' });
  if (path === '/summary') return summary(url, env, waitUntil);
  if (path === '/matches') return matches(url, env, waitUntil);
  if (!ALLOW.some((r) => r.test(path))) return json(404, { message: '지원하지 않는 경로예요.' });
  return cachedFetch(env, waitUntil, path + url.search);
}
