/* 게임 안 상점에서만 파는 상품.
   - 넥슨 웹 상점 목록에는 없어서, 공식 '유료화 상품 판매 안내' 공지에서 '게임 판매 · 웹 상점 미판매' 상품을 읽어요.
   - 공지에는 가격이 없어요. 가격은 추측하지 않고, 관리자 화면에서 넣기 전까지 '가격 확인 중'으로 둬요. */
const NX = 'https://fconline.nexon.com/news/notice/';
export const NO_PRICE = '가격 확인 중';
export const nn = (s) => String(s || '').replace(/^★/, '').replace(/\s+/g, '').toLowerCase();
/* 앞에 붙은 [FCO 전용]·[11강 20%] 같은 꼬리표를 뗀 이름 */
export const bareName = (s) => String(s || '').trim().replace(/^(\[[^\]]*\]\s*)+/, '').trim();
const strip = (h) => String(h).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

export const FIXED = [
  { name: '[FCO 전용] 2027 신년 운세 패키지 + 2027 신년 금고', price: '99,000 캐시', place: 'PC 게임 안 상점 전용 · 계정 1회', date: '2027.01.01(금) 00:00 ~ 01.28(목) 08:00', until: Date.parse('2027-01-28T08:00:00+09:00') / 1000 },
];
export function ingamePid(name) {
  let h = 2166136261;
  for (const c of nn(name)) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  return 900000000 + (h % 99999999);
}
/* 공지 목록 → 이번 달(한국 시간) 판매 안내 공지 번호. 지난달 공지는 끝난 상품이 섞여 있어 쓰지 않아요. */
export function salesNotice(html, now = Date.now()) {
  const month = new Date(now + 9 * 3600000).getUTCMonth() + 1;
  let best = 0;
  for (const m of String(html).matchAll(/<a\b[^>]*n4ArticleSN=(\d+)[^>]*>([\s\S]*?)<\/a>/gi)) {
    const t = strip(m[2]).match(/(\d{1,2})월\s*유료화 상품 판매 안내/);
    if (t && +t[1] === month) best = Math.max(best, +m[1]);
  }
  return best;
}
/* 공지 본문의 표 → 게임에서만 파는 상품. 칸 순서는 제목 줄을 보고 정해요(예전 공지는 상품명이 마지막 칸). */
export function parseSales(html) {
  const out = []; let cols = null, tables = 0;
  for (const tr of String(html).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const c = [...tr[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((x) => strip(x[1]));
    if (c.length < 4) continue;
    const at = (re) => { const i = c.findIndex((x) => re.test(x)); return i < 0 ? null : i - c.length; };
    if (c.includes('상품명')) { cols = { name: at(/^상품명$/), pc: at(/\(PC\)/i), mobile: at(/\(모바일\)/), web: at(/웹\s*상점/) }; if (Object.values(cols).includes(null)) cols = null; else tables++; continue; }
    if (!cols) continue;
    const cell = (k) => c[c.length + cols[k]] || '', on = (k) => /^(판매|O)/i.test(cell(k)), name = cell('name').slice(0, 120);
    if (!name || on('web') || !(on('pc') || on('mobile'))) continue;
    out.push({ name, place: (on('pc') && on('mobile') ? '' : on('pc') ? 'PC ' : '모바일 ') + '게임 안 상점 전용' });
  }
  return tables ? out : null;
}
export async function fetchSales(get, now = Date.now()) {
  const list = await get(NX + 'list');
  if (!list) return null;
  const sn = salesNotice(list, now);
  if (!sn) return [];
  const view = await get(NX + 'view?n4ArticleSN=' + sn);
  return view ? parseSales(view) : null;
}
/* '2027 신년 금고' → 넥슨 확률표의 '[11강 20%] 2027 신년 금고'. 꼬리표만 다른 이름이 하나일 때만 이어요. */
export function findOfficial(name, list) {
  const full = list.find((x) => nn(x.name) === nn(name)) || list.find((x) => nn(x.name) === nn(bareName(name)));
  if (full) return full;
  const near = list.filter((x) => nn(bareName(x.name)) === nn(bareName(name)));
  return near.length === 1 ? near[0] : null;
}
/* 상품 이름('A + B X 2')을 구성품으로 나누고, 웹 상점 패키지는 그 구성품으로 풀어요. 못 찾은 이름은 그대로 남겨 계산에서 드러나게 해요. */
export async function ingameParts(name, prob, shop, viewParts) {
  const whole = findOfficial(name, prob);
  if (whole) return [{ name: whole.name, count: 1, img: '' }];
  const out = [];
  for (const raw of bareNameKeepTags(name).split(/\s+\+\s+/)) {
    const m = raw.match(/^(.*?)\s*[xX×]\s*(\d{1,3})$/), part = (m ? m[1] : raw).trim(), count = m ? Math.max(1, Math.min(100, +m[2])) : 1;
    const own = findOfficial(part, prob);
    if (own) { out.push({ name: own.name, count, img: '' }); continue; }
    const pack = findOfficial(part, shop.filter((x) => !x.place));
    const sub = pack && await viewParts(pack.pid);
    if (sub?.length) out.push(...sub.map((p) => ({ name: p.name, count: p.count * count, img: p.img || '' })));
    else out.push({ name: part, count, img: '' });
  }
  return out;
}
const bareNameKeepTags = (s) => String(s).replace(/^\s*(\[(?:FCO|FCOM|PC|모바일|쓸돌)[^\]]*\]\s*)+/i, '').trim();
/* 모아서 바꾸는 교환권('[복주머니 30개] 초대왕 복주머니')의 교환 목록 */
export function exchangeList(explain, name, prob) {
  const rows = [];
  for (const line of String(explain).split(/<br\s*\/?>/i).map(strip)) {
    const m = line.match(/^\[(.+?)\s*(\d{1,4})개\]\s*(.+)$/);
    if (!m || !nn(name).includes(nn(m[1]))) continue;
    const hit = prob.find((x) => nn(x.name) === nn(line)) || findOfficial(m[3], prob);
    if (hit && +m[2] > 0) rows.push({ need: +m[2], name: hit.name });
  }
  return rows.length > 1 ? rows : null;
}

/* ---------- 가격 저장 (D1) ---------- */
const DDL = 'CREATE TABLE IF NOT EXISTS ingame_products(name TEXT PRIMARY KEY, cash INTEGER, seen INTEGER NOT NULL)';
const now = () => Math.floor(Date.now() / 1000);
export async function rememberSales(db, sales) {
  if (!db) return;
  await db.prepare(DDL).run();
  for (const x of sales.slice(0, 40)) await db.prepare('INSERT INTO ingame_products(name,cash,seen) VALUES(?,NULL,?) ON CONFLICT(name) DO UPDATE SET seen=excluded.seen').bind(x.name, now()).run();
}
export async function ingameRows(db, hours = 24) {
  if (!db) return [];
  await db.prepare(DDL).run();
  return (await db.prepare('SELECT name,cash,seen FROM ingame_products WHERE seen>? ORDER BY name').bind(now() - hours * 3600).all()).results;
}
export async function setIngamePrice(db, name, cash) {
  await db.prepare(DDL).run();
  const row = await db.prepare('SELECT name FROM ingame_products WHERE name=?').bind(name).first();
  if (!row) return false;
  await db.prepare('UPDATE ingame_products SET cash=? WHERE name=?').bind(cash, name).run();
  return true;
}
export const cashText = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' 캐시';
/** 가격을 아직 모르는 상품마다 한 번씩만 카카오로 알려요. */
export async function unpricedIssues(db) {
  try {
    return (await ingameRows(db)).filter((x) => !x.cash).slice(0, 3).map((x) => ({ key: 'ingame-price:' + ingamePid(x.name), text: `새 게임 전용 상품이 나왔어요.\n${x.name.slice(0, 70)}\n넥슨 공지에 가격이 없어요. 관리자 화면의 시스템 상태 > 게임 전용 상품에 가격만 넣어 주세요.` }));
  } catch { return []; }
}
