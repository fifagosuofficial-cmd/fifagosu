import {draftBoardPost,replacementBoardPost} from "./_board-drafts.mjs";

const STEP = 600;
const DAY = 86400;
const START = 7 * 60;
const KST_DAY_OFFSET = 3600;
const NIGHT_START = 17 * 3600;

export const automatedBoardDDL = [
  "CREATE TABLE IF NOT EXISTS automated_board_accounts (id TEXT PRIMARY KEY, nickname TEXT NOT NULL COLLATE NOCASE UNIQUE, slot INTEGER NOT NULL UNIQUE, created INTEGER NOT NULL, post_id INTEGER UNIQUE REFERENCES posts(id) ON DELETE SET NULL)",
  "CREATE INDEX IF NOT EXISTS automated_board_created ON automated_board_accounts(created)",
  "CREATE TABLE IF NOT EXISTS automated_board_comment_runs (id TEXT PRIMARY KEY, tick INTEGER NOT NULL UNIQUE, post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, ordinal INTEGER NOT NULL, account_id TEXT NOT NULL REFERENCES automated_board_accounts(id) ON DELETE CASCADE, comment_id INTEGER UNIQUE REFERENCES comments(id) ON DELETE SET NULL, UNIQUE (post_id,ordinal), UNIQUE (post_id,account_id))",
  "CREATE INDEX IF NOT EXISTS automated_board_comment_author ON automated_board_comment_runs(account_id,tick DESC)",
];

const given = ["골대", "침투", "빠른", "은카", "야간", "박스앞", "퇴근후", "빈털", "우당탕", "석양", "프리킥", "중거리", "무과금", "연장전", "바깥발", "옆그물", "달리는", "램프", "뒷공간", "소나기", "축구장", "스프린트"];
const suffix = ["두더지", "수집가", "커피", "왼발", "연습생", "백호", "참새", "버스", "주인", "중미", "토끼", "루키", "마실", "까치", "로버", "대장", "조교", "소금빵", "패스", "고래", "감독", "산책"];
const pick = list => list[Math.floor(Math.random() * list.length)];
export function boardNickname() {
  const base = pick(given) + pick(suffix);
  return Math.random() < 0.25 ? base + Math.floor(Math.random() * 100) : base;
}

export function boardSchedule(day) {
  // One stable schedule per Korean 08:00-to-08:00 day, even across isolates and retries.
  let value = Math.imul(day + 1, 0x9e3779b1) >>> 0;
  const roll = (min, max) => {
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    return min + ((value >>> 0) % (max - min + 1));
  };
  const base = day * DAY - KST_DAY_OFFSET + START;
  const daytime = [];
  for (let i = roll(0, 5); i < 102; i += roll(6, 12)) {
    daytime.push(base + i * STEP);
  }
  const overnight = roll(0, 1)
    ? [roll(108, 119), roll(126, 137)]
    : [roll(108, 137)];
  return [...daytime, ...overnight.map(i => base + i * STEP)];
}

function dueSlot(time, last) {
  const day = Math.floor((time + KST_DAY_OFFSET) / DAY);
  const start = day * DAY - KST_DAY_OFFSET;
  const schedule = boardSchedule(day);
  if (time < start + NIGHT_START) {
    // Measure from the actual previous publication. A delayed job remains eligible.
    const delay = last ? (6 + (Math.imul(Math.floor(last.slot / STEP), 0x9e3779b1) >>> 30)) * STEP : 0;
    if (time >= schedule[0] && (!last || time >= last.created + delay)) {
      return Math.floor(time / STEP) * STEP;
    }
    return undefined;
  }
  return schedule.findLast(slot => slot >= start + NIGHT_START && time >= slot);
}

export async function publishBoardPost(db, category, {time = Math.floor(Date.now() / 1000), preview = false} = {}) {
  if (preview) return {status: "preview", category, ...draftBoardPost(category, [])};
  await db.batch(automatedBoardDDL.map(sql => db.prepare(sql)));
  const prepare = (sql, ...params) => db.prepare(sql).bind(...params);
  const last = await prepare(
    "SELECT slot,created FROM automated_board_accounts WHERE slot>0 ORDER BY created DESC LIMIT 1",
  ).first();
  const slot = dueSlot(time, last);
  if (slot === undefined) return {status: "waiting"};

  const taken = await prepare("SELECT id FROM automated_board_accounts WHERE slot=? OR (slot>0 AND created>?) LIMIT 1", slot, time - 3600).first();
  if (taken) return {status: "waiting"};

  const recent = await prepare(
    "SELECT p.title,p.body FROM automated_board_accounts a JOIN posts p ON p.id=a.post_id WHERE p.category=? ORDER BY a.created DESC LIMIT 28", category,
  ).all();
  const post = draftBoardPost(category, recent.results.map(row => row.title), recent.results.map(row => row.body));
  if (!post) return {status: "waiting"};
  for (let attempt = 0; attempt < 12; attempt++) {
    const id = crypto.randomUUID();
    const name = boardNickname();
    const results = await db.batch([
      prepare(
        "INSERT OR IGNORE INTO automated_board_accounts(id,nickname,slot,created) SELECT ?,?,?,? " +
        "WHERE NOT EXISTS(SELECT 1 FROM automated_board_accounts WHERE slot=? OR (slot>0 AND created>?) OR nickname=?) " +
        "AND NOT EXISTS(SELECT 1 FROM members WHERE nickname=? COLLATE NOCASE)",
        id, name, slot, time, slot, time - 3600, name, name,
      ),
      prepare(
        "INSERT INTO posts(author,category,prefix,title,body,created) " +
        "SELECT NULL,?,'normal',?,?,? FROM automated_board_accounts WHERE id=?",
        category, post.title, post.body, time, id,
      ),
      prepare("UPDATE automated_board_accounts SET post_id=last_insert_rowid() WHERE id=?", id),
    ]);
    if (results[0].meta.changes === 1) {
      return {status: "posted", id: results[1].meta.last_row_id, category};
    }
    const occupied = await prepare("SELECT id FROM automated_board_accounts WHERE slot=? OR (slot>0 AND created>?) LIMIT 1", slot, time - 3600).first();
    if (occupied) return {status: "waiting"};
  }
  throw new Error("Could not allocate a board author");
}

// One bounded, idempotent editorial revision pass per authorized scheduler call.
// Retain the original text; do not touch member-authored content or any post
// with comments, votes, bookmarks or reports. Preserve views, IDs and timestamps.
const EDITORIAL_CUTOFF=1797498021;
const revisionEligibility="p.author IS NULL AND p.hidden=0 AND p.prefix='normal' AND p.card_id IS NULL AND p.squad IS NULL AND p.created<=? AND EXISTS(SELECT 1 FROM automated_board_accounts a WHERE a.post_id=p.id) AND NOT EXISTS(SELECT 1 FROM comments c WHERE c.post_id=p.id) AND NOT EXISTS(SELECT 1 FROM votes v WHERE v.post_id=p.id) AND NOT EXISTS(SELECT 1 FROM post_dislikes d WHERE d.post_id=p.id) AND NOT EXISTS(SELECT 1 FROM bookmarks b WHERE b.post_id=p.id) AND NOT EXISTS(SELECT 1 FROM reports r WHERE r.post_id=p.id)";
export async function reviseEditorialPosts(db){
 const q=(sql,...params)=>db.prepare(sql).bind(...params);
 await db.prepare("CREATE TABLE IF NOT EXISTS automated_board_revisions(post_id INTEGER PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,old_title TEXT NOT NULL,old_body TEXT NOT NULL,new_title TEXT,new_body TEXT,created INTEGER NOT NULL)").run();
 const {results:rows}=await q("SELECT p.id,p.category,p.title,p.body FROM posts p WHERE "+revisionEligibility+" AND NOT EXISTS(SELECT 1 FROM automated_board_revisions r WHERE r.post_id=p.id) ORDER BY p.created DESC LIMIT 40",EDITORIAL_CUTOFF).all();
 if(!rows.length)return {revised:0,examined:0};
 const {results:recent}=await q("SELECT title,body FROM posts WHERE hidden=0 ORDER BY created DESC LIMIT 500").all();
 const titles=recent.map(p=>p.title),bodies=recent.map(p=>p.body);
 let revised=0;
 for(const p of rows){
  const next=replacementBoardPost(p.category,p.title,titles,bodies);
  const save=q("INSERT OR IGNORE INTO automated_board_revisions(post_id,old_title,old_body,new_title,new_body,created) SELECT p.id,p.title,p.body,?,?,? FROM posts p WHERE p.id=? AND p.title=? AND p.body=? AND "+revisionEligibility,next?.title??null,next?.body??null,Math.floor(Date.now()/1000),p.id,p.title,p.body,EDITORIAL_CUTOFF);
  if(!next){await save.run();continue}
  const update=q("UPDATE posts AS p SET title=?,body=? WHERE p.id=? AND p.title=? AND p.body=? AND "+revisionEligibility+" AND EXISTS(SELECT 1 FROM automated_board_revisions r WHERE r.post_id=p.id AND r.new_title=? AND r.new_body=?)",next.title,next.body,p.id,p.title,p.body,EDITORIAL_CUTOFF,next.title,next.body);
  const changes=await db.batch([save,update]);
  if(changes[1].meta.changes){titles.unshift(next.title);bodies.unshift(next.body);revised++}
 }
 return {revised,examined:rows.length};
}
