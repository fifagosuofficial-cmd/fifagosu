export const kstDay = (time = Date.now()) => new Date(time + 32400000).toISOString().slice(0, 10);
const key = p => p.id + ":" + p.grade;
const safePrice = p => Number.isSafeInteger(p) && p > 0;
export const total = cards => cards.reduce((n, p) => n + BigInt(p.price || 0), 0n);

export function lineup(match, ouid) {
  const side = match.matchInfo?.find(x => x.ouid === ouid);
  if (side?.matchDetail?.matchEndType !== 0 ||
      !["승", "무", "패"].includes(side.matchDetail.matchResult)) return null;
  const cards = (side.player || []).filter(x => Number.isInteger(x.spPosition) &&
    x.spPosition >= 0 && x.spPosition < 28).map(x => ({
      id: x.spId, grade: x.spGrade, pos: x.spPosition
    }));
  if (cards.length !== 11 || new Set(cards.map(key)).size !== 11 ||
      cards.some(x => !Number.isSafeInteger(x.id) || x.id <= 0 ||
        !Number.isInteger(x.grade) || x.grade < 1 || x.grade > 13)) return null;
  return cards.sort((a, b) => a.pos - b.pos || a.id - b.id);
}

export function compare(before, after) {
  const old = new Map(before.map(p => [key(p), p]));
  const current = new Map(after.map(p => [key(p), p]));
  const held = after.filter(p => old.has(key(p)));
  const entered = after.filter(p => !old.has(key(p)));
  const left = before.filter(p => !current.has(key(p)));
  const heldKnown = held.filter(p => safePrice(p.price) && safePrice(old.get(key(p)).price));
  return {
    entered, left, heldCount: heldKnown.length, heldTotal: held.length,
    market: heldKnown.length ? (total(heldKnown) - total(heldKnown.map(p => old.get(key(p))))).toString() : null,
    swaps: entered.concat(left).every(p => safePrice(p.price)) ?
      (total(entered) - total(left)).toString() : null
  };
}

const ddl = [
  `CREATE TABLE IF NOT EXISTS asset_clubs (
    member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    ouid TEXT, nickname TEXT, retry_at INTEGER NOT NULL DEFAULT 0, lease_until INTEGER NOT NULL DEFAULT 0, done_day TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS asset_due ON asset_clubs(done_day,retry_at)`,
  `CREATE TABLE IF NOT EXISTS asset_days (
    member_id TEXT REFERENCES asset_clubs(member_id) ON DELETE CASCADE,
    day TEXT, match_date TEXT NOT NULL, priced_at TEXT NOT NULL, checked_at TEXT NOT NULL, cards TEXT NOT NULL,
    PRIMARY KEY(member_id,day)
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS asset_cards (
    member_id TEXT REFERENCES asset_clubs(member_id) ON DELETE CASCADE,
    card_key TEXT, initial_price INTEGER, initial_date TEXT, paid INTEGER,
    PRIMARY KEY(member_id,card_key)
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS asset_changes (
    member_id TEXT REFERENCES asset_clubs(member_id) ON DELETE CASCADE,
    match_date TEXT, observed TEXT NOT NULL, comparison TEXT NOT NULL,
    PRIMARY KEY(member_id,match_date)
  ) WITHOUT ROWID`
];
const migrations = new WeakMap();
export function migrate(db) {
  if (!migrations.has(db)) migrations.set(db, db.batch(ddl.map(s => db.prepare(s)))
    .catch(error => { migrations.delete(db); throw error; }));
  return migrations.get(db);
}

export class AssetError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}
const fail = (message, status) => { throw new AssetError(message, status); };
const query = (db, sql, ...args) => db.prepare(sql).bind(...args);
const rows = async (db, sql, ...args) => (await query(db, sql, ...args).all()).results;
const first = (db, sql, ...args) => query(db, sql, ...args).first();

async function data(url, path) {
  const response = await fetch(new URL(path, url));
  if (!response.ok) fail("시세 파일을 불러오지 못했습니다.", 503);
  return response.json();
}
async function nexon(context, path) {
  const response = await context.nexon("/fconline/v1/" + path);
  if (!response.ok) fail(response.status === 404 ? "구단주를 찾을 수 없습니다." :
    "넥슨 경기 조회에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    response.status === 429 || response.status === 404 ? response.status : 502);
  return response.json();
}

async function latestLineup(context, ouid) {
  const ids = await nexon(context, "user/match?ouid=" + encodeURIComponent(ouid) + "&matchtype=50&offset=0&limit=10");
  for (const id of new Set(ids)) {
    if (!/^[a-f0-9]{16,40}$/i.test(id)) continue;
    const match = await nexon(context, "match-detail?matchid=" + encodeURIComponent(id));
    const cards = lineup(match, ouid);
    const time = match.matchDate;
    const date = typeof time === "string" && !/(?:Z|[+-]\d{2}:?\d{2})$/.test(time) ? time + "+09:00" : time;
    if (cards && typeof date === "string" && Number.isFinite(Date.parse(date))) return { cards, date };
  }
  fail("최근 공식경기 10건에서 정상 종료된 경기의 선발 11명을 찾지 못했습니다.", 422);
}

export async function refresh(context, id, nickname, daily = false) {
  const {db, url} = context;
  const day = kstDay(), now = Date.now();
  const lock = await first(db, `INSERT INTO asset_clubs(member_id,retry_at,lease_until) VALUES(?,?,?)
    ON CONFLICT(member_id) DO UPDATE SET retry_at=excluded.retry_at,lease_until=excluded.lease_until
    WHERE asset_clubs.retry_at<=? RETURNING ouid,nickname`, id, now + 600000, now + 90000, now);
  if (!lock) fail("10분 후 다시 갱신할 수 있습니다.", 429);
  try {
    let club = lock;
    if (nickname) {
      const match = await nexon(context, "id?nickname=" + encodeURIComponent(nickname));
      if (!match.ouid) fail("구단주를 찾을 수 없습니다.", 404);
      if (club.ouid && club.ouid !== match.ouid) fail("다른 구단주를 연결하려면 기존 기록을 먼저 삭제해 주세요.", 409);
      const basic = await nexon(context, "user/basic?ouid=" + encodeURIComponent(match.ouid));
      club = {ouid:match.ouid, nickname:basic.nickname || nickname};
    }
    if (!club.ouid) fail("구단주를 먼저 연결해 주세요.", 400);
    const squad = await latestLineup(context, club.ouid);
    const manifest = await data(url, "/data/assets-market/manifest.json");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(manifest.date)) fail("시세 자료 준비 중입니다.", 503);
    if (daily && manifest.date < day) fail("오늘 시세 자료를 기다리는 중입니다.", 503);
    const bucket = n => n % 200;
    const shards = new Map();
    const buckets = [...new Set(squad.cards.map(p => bucket(p.id)))];
    for (let i = 0; i < buckets.length; i += 5) {
      await Promise.all(buckets.slice(i, i + 5).map(async n => {
        const file = await data(url, "/data/assets-market/" + n + ".json");
        if (file.date !== manifest.date) fail("시세 자료 갱신 중입니다.", 503);
        shards.set(n, file.cards);
      }));
    }
    const cards = squad.cards.map(p => {
      const row = shards.get(bucket(p.id))?.[p.id];
      return {...p, name:row?.[0] || String(p.id), season:row?.[1] || String(Math.floor(p.id / 1000000)),
        price:safePrice(row?.[p.grade + 1]) ? row[p.grade + 1] : null};
    });
    const previous = await first(db, "SELECT * FROM asset_days WHERE member_id=? ORDER BY day DESC LIMIT 1", id);
    if (previous && Date.parse(previous.match_date) > Date.parse(squad.date)) fail("최근 경기 자료가 아직 동기화되지 않았습니다.", 503);
    const statements = [
      query(db, "UPDATE asset_clubs SET ouid=?,nickname=?,done_day=? WHERE member_id=?", club.ouid, club.nickname, manifest.date === day ? day : null, id),
      query(db, `INSERT INTO asset_days VALUES(?,?,?,?,?,?) ON CONFLICT(member_id,day)
        DO UPDATE SET match_date=excluded.match_date,priced_at=excluded.priced_at,checked_at=excluded.checked_at,cards=excluded.cards`,
        id, day, squad.date, manifest.date, new Date().toISOString(), JSON.stringify(cards))
    ];
    if (previous) {
      const delta = compare(JSON.parse(previous.cards), cards);
      if (delta.entered.length || delta.left.length) statements.push(query(db,
        "INSERT OR IGNORE INTO asset_changes VALUES(?,?,?,?)", id, squad.date, day, JSON.stringify(delta)));
    }
    for (const p of cards) statements.push(query(db, `INSERT INTO asset_cards(member_id,card_key,initial_price,initial_date)
      VALUES(?,?,?,?) ON CONFLICT(member_id,card_key) DO UPDATE
      SET initial_price=COALESCE(asset_cards.initial_price,excluded.initial_price),
      initial_date=COALESCE(asset_cards.initial_date,excluded.initial_date)`,
      id, key(p), p.price, p.price === null ? null : manifest.date));
    await db.batch(statements);
  } finally {
    await query(db,"UPDATE asset_clubs SET lease_until=0 WHERE member_id=? AND lease_until=?",id,now + 90000).run();
  }
}

export async function readAssets(db, id) {
  const club = await first(db, "SELECT nickname FROM asset_clubs WHERE member_id=?", id);
  const [history, changes, costs, peak] = await Promise.all([
    rows(db,"SELECT * FROM asset_days WHERE member_id=? ORDER BY day DESC LIMIT 93",id),
    rows(db,"SELECT observed,match_date,comparison FROM asset_changes WHERE member_id=? ORDER BY match_date DESC LIMIT 50",id),
    rows(db,"SELECT card_key,initial_price,initial_date,paid FROM asset_cards WHERE member_id=?",id),
    first(db,`SELECT CAST(MAX(value) AS TEXT) AS amount FROM (
      SELECT SUM(json_extract(p.value,'$.price')) AS value
      FROM asset_days s, json_each(s.cards) p
      WHERE s.member_id=? GROUP BY s.day
      HAVING COUNT(json_extract(p.value,'$.price'))=11
    )`,id)
  ]);
  return {nickname:club?.nickname, today:kstDay(), peak:peak?.amount ?? null,
    history:history.map(({member_id, cards, ...x}) => ({...x, cards:JSON.parse(cards)})),
    changes:changes.map(x => ({...x, comparison:JSON.parse(x.comparison)})), costs};
}

export async function writeAssets(context, id, body) {
  const {db} = context;
  if (body?.action === "refresh") await refresh(context, id);
  else if (body?.action === "link") {
    const nick = typeof body.nickname === "string" ? body.nickname.trim() : "";
    if (body.confirmed !== true || !nick || nick.length > 30) fail("구단주 닉네임과 연결 동의를 확인해 주세요.", 400);
    await refresh(context, id, nick);
  } else if (body?.action === "paid") {
    if (!/^\d{1,12}:(?:[1-9]|1[0-3])$/.test(body.card) ||
        (body.paid !== null && !safePrice(body.paid))) fail("매입가를 확인해 주세요.", 400);
    await query(db,"UPDATE asset_cards SET paid=? WHERE member_id=? AND card_key=?",body.paid,id,body.card).run();
  } else if (body?.action === "unlink") {
    await query(db,"DELETE FROM asset_clubs WHERE member_id=? AND lease_until<=?",id,Date.now()).run();
    if (await first(db,"SELECT 1 FROM asset_clubs WHERE member_id=?",id)) fail("갱신 중입니다. 잠시 후 다시 시도해 주세요.",409);
  } else fail("요청을 확인해 주세요.", 400);
  return readAssets(db, id);
}

export async function runDaily(context, policy) {
  const {db} = context;
  const due = await first(db, `SELECT c.member_id FROM asset_clubs c JOIN members m ON m.id=c.member_id
    WHERE ouid IS NOT NULL AND retry_at<=? AND (done_day IS NULL OR done_day<>?)
    AND m.suspended=0 AND m.policy=? ORDER BY done_day,retry_at LIMIT 1`,Date.now(),kstDay(),policy);
  if (!due) return {done:true};
  try { await refresh(context, due.member_id, undefined, true); return {done:false, updated:true}; }
  catch (error) { return {done:false, updated:false, rateLimited:error.status === 429}; }
}
