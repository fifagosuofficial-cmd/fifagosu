// The preview binding is only used by these SELECT queries.
export function isBoardPreview(url) {
  return url.protocol === "https:" && !url.port && /^[a-z0-9-]+\.fifagosu\.pages\.dev$/.test(url.hostname);
}

const joins = " FROM posts p LEFT JOIN members m ON m.id=p.author" +
  " LEFT JOIN automated_board_accounts a ON a.post_id=p.id";
const nickname = "COALESCE(m.nickname,a.nickname,'탈퇴 회원')";
const up = "(SELECT count(*) FROM votes v WHERE v.post_id=p.id)";
const down = "(SELECT count(*) FROM post_dislikes d WHERE d.post_id=p.id)";
const net = "(" + up + "-" + down + ")";
const replies = "(SELECT count(*) FROM comments c WHERE c.post_id=p.id AND c.hidden=0)";
const basic = "SELECT p.id,p.category,p.prefix,p.title,p.created,p.card_id,p.views," +
  nickname + " nickname,a.id IS NOT NULL automated,";
const cats = new Set(["free", "squad", "review", "tips", "pack"]);

export async function readPreviewBoard(db, route, params) {
  if (route === "posts") {
    const category = params.get("category") || "all";
    if (!cats.has(category) && category !== "all" && category !== "popular") {
      return {status:400, body:{message:"게시판 분류 오류"}};
    }
    const where = ["p.hidden=0"], args = [];
    if (cats.has(category)) {
      where.push("p.category=?");
      args.push(category);
    }
    if (category === "popular") where.push(net + ">=30");
    const search = (params.get("q") || "").slice(0, 100);
    if (search) {
      const mode = params.get("search");
      if (mode === "author") {
        where.push("instr(" + nickname + ",?)>0");
        args.push(search);
      } else if (mode === "title") {
        where.push("instr(p.title,?)>0");
        args.push(search);
      } else {
        where.push("(instr(p.title,?)>0 OR instr(p.body,?)>0)");
        args.push(search, search);
      }
    }
    const card = Number(params.get("card"));
    if (Number.isSafeInteger(card) && card > 0) {
      where.push("p.card_id=?");
      args.push(card);
    }
    const page = Math.min(100, Math.max(1, parseInt(params.get("page"), 10) || 1));
    const order = category === "popular" ? "likes DESC,replies DESC,p.created DESC" :
      "CASE WHEN p.prefix='notice' THEN 0 ELSE 1 END,p.created DESC";
    const {results} = await db.prepare(basic + net + " likes," + replies + " replies" + joins +
      " WHERE " + where.join(" AND ") + " ORDER BY " + order + " LIMIT 30 OFFSET ?").bind(...args,(page-1)*30).all();
    return {status:200, body:{posts:results}};
  }
  if (route !== "post") throw new Error("Unsupported preview read");
  const raw = params.get("id") || "", id = Number(raw);
  const post = /^\d+$/.test(raw) && Number.isSafeInteger(id) && id > 0
    ? await db.prepare(basic + up + " likes," + down + " dislikes," + replies +
      " replies,p.body,p.squad,0 own,0 my_vote,0 bookmarked" + joins +
      " WHERE p.id=? AND p.hidden=0").bind(id).first()
    : null;
  if (!post) return {status:404, body:{message:"게시물을 찾을 수 없습니다."}};
  const {results:comments} = await db.prepare(
    "SELECT c.id,c.created,c.body,COALESCE(m.nickname,a.nickname,'탈퇴 회원') nickname," +
    "a.id IS NOT NULL automated,0 own,r.parent_id,0 my_vote," +
    "(SELECT count(*) FROM comment_votes v WHERE v.comment_id=c.id AND v.value=1) likes," +
    "(SELECT count(*) FROM comment_votes v WHERE v.comment_id=c.id AND v.value=-1) dislikes" +
    " FROM comments c LEFT JOIN members m ON m.id=c.author" +
    " LEFT JOIN comment_replies r ON r.comment_id=c.id" +
    " LEFT JOIN automated_board_comment_runs ac ON ac.comment_id=c.id" +
    " LEFT JOIN automated_board_accounts a ON a.id=ac.account_id" +
    " WHERE c.post_id=? AND c.hidden=0 ORDER BY c.created LIMIT 200").bind(id).all();
  return {status:200, body:{post,comments}};
}
