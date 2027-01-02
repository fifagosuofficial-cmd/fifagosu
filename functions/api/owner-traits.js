/* 구단주가 선발 선수에게 직접 단 특성. /api/owner-traits?nickname=&mode=52|50&cards=선수번호-강화,…
   랭킹 화면에서 구단주를 찾고, 공식 스쿼드메이커의 인게임 스쿼드 세 칸 중 선발이 가장 비슷한 칸을 읽어요.
   구단주 고유 번호는 응답에 넣지 않아요. */
const BASE = 'https://fconline.nexon.com';
const TTL = 1800;
const HEADERS = { 'user-agent': 'Mozilla/5.0 (compatible; fifagosu/1.0; +https://fifagosu.com)', 'accept-language': 'ko-KR,ko;q=0.9' };

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
});
const plain = (s) => s.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();

export function ownerNumber(html, nickname) {
  for (const m of html.matchAll(/<span\b([^>]*\bdata-sn=["'](\d+)["'][^>]*)>([\s\S]*?)<\/span>/g)) {
    if (/\bclass=["'][^"']*\bname\b/.test(m[1]) && plain(m[3]).toLowerCase() === nickname.toLowerCase()) return m[2];
  }
  return null;
}

/* 선발이 가장 많이 겹치는 칸. 특성 값이 -2(기록 없음)뿐인 칸은 빼요. */
export function pickSquad(squads, cards) {
  let best = null;
  for (const players of squads) {
    const found = {};
    let same = 0;
    for (const p of players) {
      if (p?.state !== 1 || !Array.isArray(p.traits)) continue;
      if (cards.has(`${p.spid}-${p.buildUp}`)) same++;
      const traits = p.traits.slice(0, 2).filter((t) => Number.isInteger(t) && t >= 0);
      if (traits.length) found[p.spid] = traits;
    }
    if (Object.keys(found).length && same >= 6 && (!best || same > best.same)) best = { same, traits: found };
  }
  return best;
}

async function squad(sn, kind, slot) {
  const r = await fetch(BASE + '/squadmakerapi/SquadMakerProc', {
    method: 'POST',
    headers: { ...HEADERS, 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', 'x-requested-with': 'XMLHttpRequest', origin: BASE, referer: BASE + '/datacenter/squadmaker' },
    body: new URLSearchParams({ strMethod: 'getingameinfo', n1TeamType: kind, n1TeamPart: slot, n4TeamSeq: 0, n8TargetNexonSN: sn }).toString(),
  });
  if (!r.ok) throw new Error(String(r.status));
  const data = await r.json();
  return data?.ResultData?.Squadinfo?.players || [];
}

export async function onRequestGet({ request, waitUntil }) {
  const q = new URL(request.url).searchParams;
  const nickname = (q.get('nickname') || '').trim(), mode = q.get('mode') === '50' ? '50' : '52', raw = q.get('cards') || '';
  if (!nickname || nickname.length > 24 || !/^(\d{8,10}-\d{1,2})(,\d{8,10}-\d{1,2}){10}$/.test(raw)) return json(400, { code: 'bad_request', message: '구단주명과 선발 11명을 확인해 주세요.' });
  const cards = new Set(raw.split(',')), sorted = [...cards].sort().join(',');
  const cache = caches.default, key = new Request(`https://fifagosu.cache/owner-traits/v1/${mode}/${encodeURIComponent(nickname.toLowerCase())}/${sorted}`);
  const hit = await cache.match(key);
  if (hit) return hit;
  try {
    const page = await fetch(`${BASE}/datacenter/rank_inner?rt=${mode === '50' ? '1vs1' : 'manager'}&n4seasonno=0&strCharacterName=${encodeURIComponent(nickname)}`, { headers: HEADERS });
    if (!page.ok) throw new Error(String(page.status));
    const sn = ownerNumber(await page.text(), nickname);
    let best = null;
    if (sn) for (const kind of mode === '50' ? [0, 1] : [1, 0]) { // 경기 종류에 맞는 세 칸을 먼저, 못 찾으면 나머지 세 칸
      best = pickSquad(await Promise.all([0, 1, 2].map((slot) => squad(sn, kind, slot))), cards);
      if (best) break;
    }
    const response = json(200, { same: best?.same || 0, traits: best?.traits || {} }, { 'cache-control': `public, max-age=${TTL}` });
    waitUntil(cache.put(key, response.clone()));
    return response;
  } catch {
    return json(502, { code: 'upstream', message: '넥슨에서 특성을 가져오지 못했어요.' });
  }
}
