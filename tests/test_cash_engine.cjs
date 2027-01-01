// Structures taken from the official Nexon probability pages observed on 2026-12-18
// (sum-200 "both rewards" boxes, event currency rewards, parts without a probability table).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), os = require('node:os');
const { generate } = require('../tools/build_cash_initial.cjs');
const store = require('../tools/prob_store.cjs');
const { collect } = require('../tools/collect_probability.cjs');
const src = fs.readFileSync(path.join(__dirname, '../site/assets/js/sim.js'), 'utf8');

const NOW = 1800000000, DATE = '2026-12-18';
const seasons = [{ seasonId: 100, className: 'DR' }, { seasonId: 101, className: '26KB' }];
// Three DR cards with an 11th-grade price, one 26KB card.
const price11 = v => [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, v];
const pool = [[100000001, '가', 120, price11(300)], [100000002, '나', 120, price11(200)], [100000003, '다', 120, price11(100)], [101000001, '라', 120, price11(50)]];
const top = (prefix, n, p) => Array.from({ length: n }, (_, i) => ({ n: `${prefix} · 개봉일 0~1시 사이 기준가 TOP ${i + 1}`, amt: '1', p }));
function world(tables, shop, parts = {}) {
  const list = Object.entries(tables).map(([sn, t]) => ({ sn: +sn, name: t.name }));
  const calls = [];
  const request = async url => {
    calls.push(url);
    const sn = url.match(/sn=(\d+)/), pid = url.match(/pid=(\d+)/);
    if (sn && tables[sn[1]]) return { sn: +sn[1], ...tables[sn[1]] };
    if (pid && parts[pid[1]]) return { pid: +pid[1], parts: parts[pid[1]] };
    throw Error('official probability unavailable');
  };
  return { list, request, calls, run: () => generate(pool, seasons, shop, list, request, NOW, DATE) };
}
const row = (x, pid) => x.cash.coverage.find(r => r.pid === pid);

test('a box whose rows are all 100% gives every reward instead of halving them', async () => {
  const w = world({
    1: { name: 'DR 11강 + 3억 BP', rows: [{ n: 'DR Top Price 3 (11강)', amt: '1', p: 100 }, { n: 'BP 카드 3억', amt: '1', p: 100 }] },
    2: { name: 'DR Top Price 3 (11강)', rows: top('DR', 3, 100 / 3) },
    3: { name: 'BP 카드 3억', rows: [{ n: 'BP · 300000000', amt: '1', p: 100 }] },
  }, [{ pid: 9, name: '확정 상자 패키지', price: '1,000 FC' }], { 9: [{ name: 'DR 11강 + 3억 BP', count: 1 }] });
  const x = await w.run();
  const r = row(x, 9);
  assert.equal(r.status, 'complete');
  assert.equal(r.bpCards, 300000000);
  assert.ok(Math.abs(r.playerValueBeforeFee - 200) < 1e-9);
});

test('event currency is a separate reward, never a zero BP value, and does not fail the BP valuation', async () => {
  const w = world({
    1: { name: '눈꽃 설탕 단지', rows: [{ n: '눈꽃 설탕', amt: '200', p: 0.02 }, { n: '눈꽃 설탕', amt: '3', p: 39.98 }, { n: '눈꽃 설탕 1개 + 눈꽃 설탕 1/2개', amt: '1', p: 60 }] },
    2: { name: '눈꽃 설탕 1개 + 눈꽃 설탕 1/2개', rows: [{ n: '눈꽃 설탕', amt: '1', p: 100 }, { n: '눈꽃 설탕 1/2개', amt: '1', p: 100 }] },
    3: { name: 'BP 카드 1억', rows: [{ n: 'BP · 100000000', amt: '1', p: 100 }] },
  }, [{ pid: 1, name: '[쓸돌] 눈꽃 설탕 단지', price: '2,000 FC' }, { pid: 2, name: 'BP 묶음', price: '1,000 FC' }],
  { 1: [{ name: '눈꽃 설탕 단지', count: 1 }, { name: '[블랙페스타] 쓸돌 코인', count: 4 }], 2: [{ name: 'BP 카드 1억', count: 1 }, { name: '[블랙페스타] 쓸돌 코인', count: 20 }] });
  const x = await w.run();
  const sugar = row(x, 1), bp = row(x, 2);
  assert.equal(sugar.status, 'special');
  assert.equal(sugar.expectedBp, null);
  assert.ok(Math.abs(sugar.special['눈꽃 설탕'] - (200 * 0.0002 + 3 * 0.3998 + 0.6)) < 1e-9);
  assert.ok(Math.abs(sugar.special['눈꽃 설탕 1/2개'] - 0.6) < 1e-9);
  assert.equal(sugar.special['[블랙페스타] 쓸돌 코인'], 4);
  assert.equal(bp.status, 'complete');
  assert.equal(bp.expectedBp, 100000000);
  assert.deepEqual(bp.special, { '[블랙페스타] 쓸돌 코인': 20 });
  assert.match(x.cash.html, /별도 보상: \[블랙페스타\] 쓸돌 코인 20개/);
  assert.match(x.cash.html, /BP 환산 기준 없음/);
  assert.equal(x.cash.special, 1);
  assert.equal(x.cash.failures, 0);
  // Only the fully valued FC product is ranked.
  assert.equal((x.cash.html.match(/cr-rank">1</g) || []).length, 1);
});

test('a rank beyond the collected market is unknown, not the last player price', async () => {
  const w = world({ 1: { name: 'DR Top Price 5 (11강)', rows: top('DR', 5, 20) } }, [{ pid: 1, name: 'DR Top Price 5 (11강)', price: '100 FC' }]);
  const r = row(await w.run(), 1);
  assert.equal(r.status, 'partial');
  assert.equal(r.playerValueBeforeFee, (300 + 200 + 100) * 0.2);
  assert.ok(Math.abs(r.maxComponentUnknownProbability - 0.4) < 1e-9);
});

test("'Top Price ALL' packs rank every card and grade of the listed class", async () => {
  const w = world({ 1: { name: 'DR Top Price ALL (11강)', rows: top('DR', 3, 100 / 3) } }, [{ pid: 1, name: 'DR Top Price ALL (11강)', price: '100 FC' }]);
  const r = row(await w.run(), 1);
  assert.equal(r.status, 'complete');
  assert.ok(Math.abs(r.playerValueBeforeFee - 200) < 1e-9);
});

test('invalid sums, cycles and missing tables are data failures, not special rewards', async () => {
  const w = world({
    1: { name: '이상한 상자', rows: [{ n: 'BP · 10000000', amt: '1', p: 60 }, { n: 'BP · 20000000', amt: '1', p: 60 }] },
    2: { name: '순환 A', rows: [{ n: '순환 B', amt: '1', p: 100 }] },
    3: { name: '순환 B', rows: [{ n: '순환 A', amt: '1', p: 50 }, { n: 'BP · 10000000', amt: '1', p: 50 }] },
    5: { name: '하위표 없음', rows: [{ n: 'BP · 10000000', amt: '1', p: 50 }, { n: '수집 실패 팩', amt: '1', p: 50 }] },
    6: { name: '수집 실패 팩', rows: [] },
  }, [{ pid: 1, name: '이상한 상자', price: '100 FC' }, { pid: 2, name: '순환 A', price: '100 FC' }, { pid: 3, name: '팩 누락 패키지', price: '100 FC' }, { pid: 5, name: '하위표 없음', price: '100 FC' }],
  { 3: [{ name: 'DR Top Price 9 (11강)', count: 1 }] });
  const x = await w.run();
  assert.equal(row(x, 1).status, 'unavailable');
  assert.equal(row(x, 2).status, 'partial');
  assert.ok(row(x, 2).dataFailureProbability > 0);
  assert.equal(row(x, 3).status, 'unavailable');
  assert.deepEqual(row(x, 3).excluded, ['DR Top Price 9 (11강)']);
  assert.equal(row(x, 5).status, 'partial');
  assert.equal(x.cash.failures, 4);
});

test('pack simulator opens every reward of an all-100% box and refuses invalid tables', async () => {
  const pick = src.slice(src.indexOf('function pick(rows)'), src.indexOf("/* '기준가 TOP N'"));
  const helpers = src.slice(src.indexOf('const namedCashKey='), src.indexOf('const EVC={};'));
  const tables = { 2: { sn: 2, name: '하위', rows: [{ n: 'BP · 1', amt: '1', p: 100 }] } };
  const c = vm.createContext({ POOL: null, SEASONS: {},  findItem: n => (n === '하위' ? { sn: 2 } : null), getItem: async sn => tables[sn] });
  vm.runInContext(helpers + pick, c);
  c.box = { sn: 1, name: '확정', rows: [{ n: '하위', amt: '1', p: 100 }, { n: 'BP · 2', amt: '1', p: 100 }] };
  const chains = await vm.runInContext('openChains(box)', c);
  assert.deepEqual(JSON.parse(JSON.stringify(chains.map(ch => ch.map(s => s.n)))), [['하위', 'BP · 1'], ['BP · 2']]);
  c.bad = { sn: 3, name: '오류', rows: [{ n: 'a', amt: '1', p: 60 }, { n: 'b', amt: '1', p: 60 }] };
  await assert.rejects(vm.runInContext('openChains(bad)', c), /합계/);
});

test('store keeps newer verified data and never serves expired entries', () => {
  const s = { version: 1, entries: {}, cooldownUntil: 0, runs: [] };
  const t = (at, p = 100) => ({ sn: 5, checkedAt: at, name: 'x', rows: [{ n: 'BP · 10000', amt: '1', p }] });
  assert.equal(store.merge(s, '/api/prob?sn=5', t(NOW)), true);
  assert.equal(store.merge(s, '/api/prob?sn=5', t(NOW - 10)), false);
  assert.equal(store.merge(s, '/api/prob?sn=5', { sn: 5, checkedAt: NOW + 5, rows: [] }), false);
  assert.equal(s.entries['/api/prob?sn=5'].checkedAt, NOW);
  assert.equal(store.usable('/api/prob?sn=5', s.entries['/api/prob?sn=5'], NOW + 71 * 3600), true);
  assert.equal(store.usable('/api/prob?sn=5', s.entries['/api/prob?sn=5'], NOW + 73 * 3600), false);
  assert.equal(store.usable('/api/shop', { checkedAt: NOW, items: [{ pid: 1, name: 'a' }] }, NOW + 13 * 3600), false);
});

test('combining stores keeps the newer entry from either side and the later cooldown', () => {
  const t = at => ({ sn: 5, checkedAt: at, name: 'x', rows: [{ n: 'BP · 10000', amt: '1', p: 100 }] });
  const a = { entries: { '/api/prob?sn=5': t(NOW), '/api/prob?sn=6': { ...t(NOW), sn: 6 } }, cooldownUntil: 5, runs: [{ at: 1 }] };
  const b = { entries: { '/api/prob?sn=5': t(NOW - 100), '/api/prob?sn=7': { ...t(NOW), sn: 7 } }, cooldownUntil: 9, runs: [{ at: 2 }] };
  const c = store.combine(a, b);
  assert.deepEqual(Object.keys(c.entries).sort(), ['/api/prob?sn=5', '/api/prob?sn=6', '/api/prob?sn=7']);
  assert.equal(c.entries['/api/prob?sn=5'].checkedAt, NOW);
  assert.equal(c.cooldownUntil, 9);
});

test('collector resolves repeated names to the first listed item, like the site', () => {
  const plan = store.plan({
    '/api/shop': { checkedAt: NOW, items: [{ pid: 1, name: 'BP 카드 10억' }] },
    '/api/prob': { checkedAt: NOW, items: [{ sn: 30, name: 'BP 카드 10억' }, { sn: 20, name: 'BP 카드 10억' }] },
  });
  assert.deepEqual([...plan.missing], ['/api/prob?sn=30']);
});

test('collector fills missing nested tables first, stops on 429 and persists the cooldown', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prob-')), file = path.join(dir, 'store.json');
  const NOW = Math.floor(Date.now() / 1000), clock = NOW;
  const bodies = {
    '/api/shop': { checkedAt: NOW, items: [{ pid: 1, name: '상자' }, { pid: 2, name: '패키지' }] },
    '/api/prob': { checkedAt: NOW, items: [{ sn: 10, name: '상자' }, { sn: 11, name: '하위' }, { sn: 12, name: '구성' }] },
    '/api/prob?sn=10': { checkedAt: NOW, sn: 10, name: '상자', rows: [{ n: '하위', amt: '1', p: 100 }] },
    '/api/prob?sn=11': { checkedAt: NOW, sn: 11, name: '하위', rows: [{ n: 'BP · 10000', amt: '1', p: 100 }] },
    '/api/shop?pid=2': { checkedAt: NOW, pid: 2, parts: [{ name: '구성', count: 1 }] },
  };
  const seen = [];
  const fetcher = async url => {
    const u = new URL(url), key = u.pathname + (u.searchParams.has('sn') ? '?sn=' + u.searchParams.get('sn') : u.searchParams.has('pid') ? '?pid=' + u.searchParams.get('pid') : '');
    seen.push(key);
    if (key === '/api/prob?sn=12') return new Response('limited', { status: 429, headers: { 'retry-after': '7200' } });
    return Response.json(bodies[key]);
  };
  const quiet = () => {};
  const first = await collect({ file, fetcher, pause: async () => {}, now: () => clock, log: quiet });
  assert.deepEqual(seen, ['/api/shop', '/api/prob', '/api/prob?sn=10', '/api/prob?sn=11', '/api/shop?pid=2', '/api/prob?sn=12']);
  assert.match(first.stoppedBy, /cooldown/);
  const saved = store.load(file);
  assert.equal(Object.keys(saved.entries).length, 5);
  assert.ok(saved.cooldownUntil >= Math.floor(Date.now() / 1000) + 7000);
  seen.length = 0;
  const second = await collect({ file, fetcher, pause: async () => {}, now: () => Math.floor(Date.now() / 1000), log: quiet });
  assert.deepEqual(seen, []);
  assert.match(second.stoppedBy, /saved cooldown/);
  assert.equal(Object.keys(store.load(file).entries).length, 5);
});
