import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet, ownerNumber, pickSquad } from '../functions/api/owner-traits.js';

const ids = Array.from({ length: 11 }, (_, i) => 100000001 + i), cards = ids.map((i) => i + '-11');
const team = (n, traits) => ids.map((spid, i) => ({ spid: i < n ? spid : spid + 500, buildUp: 11, state: 1, traits })).concat([{ spid: 9, buildUp: 1, state: 2, traits: [1, 2, 3] }]);
const html = '<span class="name profile_pointer" data-sn="111">가나다</span><span class="name profile_pointer" data-sn="222">가나</span>';

test('owner is matched by exact name only', () => {
  assert.equal(ownerNumber(html, '가나'), '222');
  assert.equal(ownerNumber(html, '가'), null);
});
test('the slot closest to the real line-up wins and empty slots are ignored', () => {
  const best = pickSquad([team(8, [28, 55, 5]), team(11, [-2]), team(10, [23, 68, -1])], new Set(cards));
  assert.equal(best.same, 10);
  assert.deepEqual(best.traits[ids[0]], [23, 68]);
  assert.equal(pickSquad([team(3, [28, 55, 5])], new Set(cards)), null);
});
test('endpoint answers without exposing the owner number, and validates input', async () => {
  const posts = [];
  globalThis.caches = { default: { match: async () => null, put: async () => {} } };
  globalThis.fetch = async (url, opt) => opt?.method === 'POST' ? (posts.push(opt.body), Response.json({ ResultData: { Squadinfo: { players: team(11, [28, 52, 3]) } } })) : new Response(html);
  const call = (q) => onRequestGet({ request: new Request('https://x/api/owner-traits?' + q), waitUntil() {} });
  const r = await call(`nickname=${encodeURIComponent('가나')}&mode=52&cards=${cards.join(',')}`), text = await r.text();
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(text).traits[ids[3]], [28, 52]);
  assert.ok(!text.includes('222') && posts.length === 3 && posts.every((p) => p.includes('n1TeamType=1')));
  assert.equal((await call('nickname=a&cards=1-1')).status, 400);
  globalThis.fetch = async () => new Response('', { status: 403 });
  assert.equal((await call(`nickname=b&cards=${cards.join(',')}`)).status, 502);
});
