// Cached public probability/shop responses are re-validated and re-sent, never handed back as stored objects.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.caches = { default: {
  match: async (req) => store.get(req.url)?.clone() ?? undefined,
  put: async (req, res) => { store.set(req.url, res); },
  delete: async (req) => store.delete(req.url),
} };
let upstream = 0;
globalThis.fetch = async (url) => {
  upstream++;
  if (String(url).includes('sn=8')) return new Response('', { status: 429, headers: { 'retry-after': '120' } });
  if (String(url).includes('sn=9')) return new Response('<h3 class="name">BP 카드</h3>판매 or 획득 가능 기간 : 상시<table><tbody><tr><td>BP · 10000</td><td>1</td><td>100%</td></tr></tbody></table>', { status: 200 });
  return new Response('', { status: 500 });
};
const { onRequest } = await import(new URL('../functions/api/[[path]].js', import.meta.url));
const call = async (path) => {
  const waits = [];
  const url = new URL('https://fifagosu.com/api' + path);
  const res = await onRequest({ request: new Request(url), env: {}, params: { path: url.pathname.split('/').slice(2) }, waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  return res;
};

test('a cache hit is served as a fresh JSON response', async () => {
  store.clear(); upstream = 0;
  const first = await call('/prob?sn=9');
  assert.equal(first.status, 200);
  assert.equal((await first.json()).rows[0].p, 100);
  const second = await call('/prob?sn=9');
  assert.equal(second.status, 200);
  assert.equal(second.headers.get('x-fg-cache'), 'hit');
  assert.equal((await second.json()).sn, 9);
  assert.equal(upstream, 1);
});

test('broken, foreign or pre-verification cache entries are evicted and refetched', async () => {
  for (const bad of ['{"sn":9,"rows":[{"n":"x","p":1}]', JSON.stringify({ sn: 9, rows: [{ n: 'x', p: 1 }] }), JSON.stringify({ sn: 8, checkedAt: 1, rows: [{ n: 'x', p: 1 }] })]) {
    store.clear(); upstream = 0;
    store.set('https://fifagosu.cache/prob/9', new Response(bad, { headers: { 'content-type': 'application/json' } }));
    const res = await call('/prob?sn=9');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.sn, 9);
    assert.ok(Number.isSafeInteger(body.checkedAt));
    assert.equal(upstream, 1);
    assert.ok(JSON.parse(await store.get('https://fifagosu.cache/prob/9').clone().text()).checkedAt);
  }
});

test('upstream failures stay JSON and are not cached', async () => {
  store.clear(); upstream = 0;
  const res = await call('/prob?sn=7');
  assert.equal(res.status, 502);
  assert.equal((await res.json()).code, 'prob_upstream');
  assert.equal(store.size, 0);
});

test('Nexon rate limits remain 429 and are not retried or cached as probability data', async () => {
  store.clear(); upstream = 0;
  const res = await call('/prob?sn=8');
  assert.equal(res.status, 429);
  assert.equal(res.headers.get('retry-after'), '120');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal((await res.json()).code, 'prob_upstream');
  assert.equal(upstream, 1);
  assert.equal(store.size, 0);
});
