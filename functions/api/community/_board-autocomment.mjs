import {boardNickname} from "./_board-autopost.mjs";
import {draftBoardComment} from "./_board-drafts.mjs";

const MINUTE = 60;
const TICK = 10 * MINUTE;
const TARGET_WINDOW = 14 * 60 * MINUTE;
const COMMENT_WINDOW = 120 * MINUTE;
const pick = values => values[Math.floor(Math.random() * values.length)];

export function boardCommentTimes(authorId, created) {
  // Reuse the same plan after a retry or a new Pages isolate.
  let hash = 2166136261;
  for (const char of authorId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const roll = (min, max) => {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    return min + (hash >>> 0) % (max - min + 1);
  };
  const draw = roll(0, 99);
  if (draw < 37) return [];
  const first = created + roll(35, 245) * MINUTE;
  return draw < 83 ? [first] : [first, first + roll(85, 280) * MINUTE];
}

export async function publishBoardComment(db, {time = Math.floor(Date.now() / 1000)} = {}) {
  const tick = Math.floor(time / TICK);
  const prepare = (sql, ...params) => db.prepare(sql).bind(...params);
  const tooSoon = () => prepare(
    "SELECT 1 FROM automated_board_comment_runs WHERE tick>=? LIMIT 1", tick - 1,
  ).first();
  if (await tooSoon()) return {status: "waiting"};

  const {results} = await prepare(
    "SELECT p.id,p.title,p.body,p.category,p.created,a.id AS author_id,COUNT(r.id) AS written " +
    "FROM automated_board_accounts a JOIN posts p ON p.id=a.post_id " +
    "LEFT JOIN automated_board_comment_runs r ON r.post_id=p.id " +
    "WHERE p.hidden=0 AND p.created BETWEEN ? AND ? GROUP BY p.id ORDER BY p.created DESC LIMIT 60",
    time - TARGET_WINDOW, time - 35 * MINUTE,
  ).all();
  const eligible = results.filter(post => {
    const due = boardCommentTimes(post.author_id, post.created)[post.written];
    return due !== undefined && time >= due && time - due < COMMENT_WINDOW;
  });
  const post = pick(eligible);
  if (!post) return {status: "waiting"};

  const previous = await prepare(
    "SELECT c.body FROM automated_board_comment_runs r JOIN comments c ON c.id=r.comment_id " +
    "WHERE r.post_id=? OR r.tick>=? ORDER BY r.tick DESC LIMIT 60",
    post.id, tick - 144,
  ).all();
  const body = draftBoardComment(post.category, post.title, previous.results.map(row => row.body), post.body);
  if (!body) return {status: "waiting"};

  const existing = Math.random() < 0.55 ? await prepare(
    "SELECT a.id FROM automated_board_accounts a JOIN posts p ON p.id=a.post_id " +
    "WHERE p.hidden=0 AND a.post_id<>? AND NOT EXISTS(" +
    "SELECT 1 FROM automated_board_comment_runs r WHERE r.account_id=a.id AND r.post_id=?) " +
    "ORDER BY RANDOM() LIMIT 1", post.id, post.id,
  ).first() : null;

  for (let attempt = 0; attempt < 12; attempt++) {
    const id = crypto.randomUUID();
    const accountId = existing?.id ?? crypto.randomUUID();
    const statements = [];
    if (!existing) {
      const name = boardNickname();
      statements.push(prepare(
        "INSERT OR IGNORE INTO automated_board_accounts(id,nickname,slot,created) " +
        "SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM members WHERE nickname=? COLLATE NOCASE)",
        accountId, name, -tick, time, name,
      ));
    }
    statements.push(
      prepare(
        "INSERT OR IGNORE INTO automated_board_comment_runs(id,tick,post_id,ordinal,account_id) " +
        "SELECT ?,?,p.id,?,a.id FROM posts p JOIN automated_board_accounts a ON a.id=? " +
        "JOIN automated_board_accounts author ON author.post_id=p.id " +
        "WHERE p.id=? AND p.hidden=0 AND a.id<>author.id AND NOT EXISTS(" +
        "SELECT 1 FROM automated_board_comment_runs WHERE tick>=?)",
        id, tick, post.written, accountId, post.id, tick - 1,
      ),
      prepare(
        "INSERT INTO comments(post_id,author,body,created) " +
        "SELECT post_id,NULL,?,? FROM automated_board_comment_runs WHERE id=?",
        body, time, id,
      ),
      prepare("UPDATE automated_board_comment_runs SET comment_id=last_insert_rowid() WHERE id=?", id),
    );
    if (!existing) statements.push(prepare(
      "DELETE FROM automated_board_accounts WHERE id=? AND NOT EXISTS(" +
      "SELECT 1 FROM automated_board_comment_runs WHERE account_id=?)",
      accountId, accountId,
    ));
    const changes = await db.batch(statements);
    if (changes[existing ? 0 : 1].meta.changes === 1) return {status: "commented"};
    if (existing || await tooSoon() || await prepare(
      "SELECT 1 FROM automated_board_comment_runs WHERE post_id=? AND ordinal=?",
      post.id, post.written,
    ).first()) return {status: "waiting"};
  }
  return {status: "waiting"};
}
