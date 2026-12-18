import {isBoardPreview, readPreviewBoard} from "../_preview-board.mjs";

const categories = {free:"자유게시판", squad:"스쿼드 평가", review:"선수 후기", tips:"공략·팁", pack:"강화·득템"};
const prefixes = {question:"질문", answer:"답변", notice:"공지"};
const html = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const postLink = id => "/board/?id=" + Number(id);
const number = value => Number.isSafeInteger(value) ? value.toLocaleString("ko-KR") : "—";
const boardTime = new Intl.DateTimeFormat("ko-KR", {timeZone:"Asia/Seoul", month:"2-digit", day:"2-digit"});
const baseSelect = "SELECT p.id,p.category,p.prefix,p.title,p.created,p.views," +
  "COALESCE(m.nickname,a.nickname,'탈퇴 회원') nickname,a.id IS NOT NULL automated," +
  "(SELECT count(*) FROM votes v WHERE v.post_id=p.id) upvotes," +
  "(SELECT count(*) FROM post_dislikes d WHERE d.post_id=p.id) downvotes," +
  "(SELECT count(*) FROM comments c WHERE c.post_id=p.id AND c.hidden=0) replies";
const publicPosts = " FROM posts p LEFT JOIN members m ON m.id=p.author" +
  " LEFT JOIN automated_board_accounts a ON a.post_id=p.id WHERE p.hidden=0";
const options = {html:true};

function author(row) {
  return html(row.nickname) + (row.automated ? '<small class="fc-auto-label">자동 작성</small>' : "");
}

function renderList(rows) {
  if (!rows.length) return '<tr><td colspan="6" class="fc-empty">등록된 게시글이 없습니다.</td></tr>';
  return rows.map(row => {
    const kind = html(prefixes[row.prefix] || categories[row.category] || "게시판");
    const when = boardTime.format(row.created * 1000);
    const net = number(row.likes ?? (row.upvotes - row.downvotes));
    const views = number(row.views);
    return '<tr><td class="fc-type">' + kind + '</td><td class="fc-title-cell">' +
      '<a class="fc-post-title" data-post="' + Number(row.id) + '" href="' + postLink(row.id) + '">' + html(row.title) + '</a>' +
      (row.replies ? '<span class="fc-replies">[' + number(row.replies) + ']</span>' : "") +
      '<div class="fc-mobile-meta"><span>' + when + '</span><span>' + kind + '</span><span>' + author(row) +
      '</span><span class="fc-mobile-views">' + views + '</span><span>' + net + '</span></div>' +
      '</td><td class="fc-author">' + author(row) + '</td><td class="fc-date">' + when +
      '</td><td class="fc-count fc-views">' + views + '</td><td class="fc-count fc-likes">' + net + '</td></tr>';
  }).join("");
}

function renderPost(post) {
  const squad = post.squad ? '<p><a href="/squad/?s=' + html(encodeURIComponent(post.squad)) + '">첨부 스쿼드 불러오기</a></p>' : "";
  const card = Number(post.card_id) > 0 ? '<p><a href="/cards?card=' + Number(post.card_id) + '">선수 카드 검색</a></p>' : "";
  return '<nav class="fc-detail-nav fc-detail-top"><strong>' + html(categories[post.category] || "게시판") +
    '</strong><a href="/board/">목록 보기</a></nav><header class="fc-detail-head"><h1>' + html(post.title) +
    '</h1><div class="fc-post-meta"><b class="fc-detail-author">' + author(post) + '</b><span>조회 <strong>' +
    number(post.views) + '</strong></span><span>추천 <strong>' + number(post.upvotes ?? post.likes) +
    '</strong></span><span>댓글 <strong>' + number(post.replies) + '</strong></span></div></header>' +
    '<div class="fc-post-body fc-text">' + html(post.body) + squad + card + '</div>';
}

function pageResponse(page, status, noindex = false) {
  const headers = new Headers(page.headers);
  headers.delete("content-length");
  headers.delete("etag");
  headers.set("cache-control", "private, no-store");
  if (noindex) headers.set("x-robots-tag", "noindex");
  return new Response(page.body, {status, headers});
}

export async function onRequest({request, env, next}) {
  if (request.method !== "GET" && request.method !== "HEAD") return next();
  const url = new URL(request.url);
  const q = url.searchParams;
  const page = await next();
  if (!page.ok || !page.headers.get("content-type")?.includes("text/html")) return page;
  if (q.has("write") || q.has("edit") || q.has("compose")) return pageResponse(page, 200, true);
  const rawID = q.get("id");
  if (rawID === null && ["category", "q", "search", "page", "card"].some(key => q.has(key))) return pageResponse(page, 200, true);
  const id = Number(rawID);
  const db = env.COMMUNITY_DB;
  const previewDb = isBoardPreview(url) ? env.PREVIEW_COMMUNITY_DB : undefined;
  if (!db && !previewDb) return pageResponse(page, 503, true);

  try {
    if (rawID === null) {
      const rows = db
        ? (await db.prepare(baseSelect + publicPosts +
          " ORDER BY CASE WHEN p.prefix='notice' THEN 0 ELSE 1 END,p.created DESC LIMIT 30").all()).results
        : (await readPreviewBoard(previewDb, "posts", new URLSearchParams())).body.posts;
      const markup = renderList(rows);
      return new HTMLRewriter().on("#fcPosts", {element(el) {
        el.setAttribute("data-initial-board", "list").setInnerContent(markup, options);
      }}).transform(pageResponse(page, 200, true));
    }
    let post = null;
    if (/^\d+$/.test(rawID) && Number.isSafeInteger(id) && id > 0) {
      if (db) {
        post = await db.prepare(baseSelect + ",p.body,p.squad,p.card_id" + publicPosts + " AND p.id=?").bind(id).first();
      } else {
        const {status, body} = await readPreviewBoard(previewDb, "post", new URLSearchParams({id}));
        if (status === 200 && body.post?.id === id) post = {...body.post, replies:body.comments.length};
        else if (status !== 404) throw new Error("Unexpected public post response");
      }
    }
    if (!post) {
      return new HTMLRewriter().on("#fcStatus", {element(el) {el.setInnerContent("게시물을 찾을 수 없습니다.");}})
        .transform(pageResponse(page, 404, true));
    }
    const canonical = new URL(postLink(post.id), "https://fifagosu.com").href;
    const title = post.title + " | 피파고수 게시판";
    const description = Array.from(post.body.replace(/\s+/g, " ").trim()).slice(0, 150).join("");
    const metaDescription = {element(el) {el.setAttribute("content", description);}};
    const hide = {element(el) {el.setAttribute("hidden", "");}};
    const rewriter = new HTMLRewriter();
    if (!post.automated && description) rewriter.on('meta[name="robots"]', {element(el) {el.remove();}});
    return rewriter
      .on("title", {element(el) {el.setInnerContent(title);}})
      .on('link[rel="canonical"]', {element(el) {el.setAttribute("href", canonical);}})
      .on('meta[property="og:url"]', {element(el) {el.setAttribute("content", canonical);}})
      .on('meta[property="og:title"]', {element(el) {el.setAttribute("content", title);}})
      .on('meta[name="description"]', metaDescription)
      .on('meta[property="og:description"]', metaDescription)
      .on("#fcBoardHeading", hide)
      .on("#fcBoardList", hide)
      .on("#fcPost", {element(el) {
        el.removeAttribute("hidden").setAttribute("data-initial-board", String(post.id)).setInnerContent(renderPost(post), options);
      }})
      .transform(pageResponse(page, 200, Boolean(post.automated || !description)));
  } catch (error) {
    console.error("Public board HTML query failed", error.name);
    return pageResponse(page, 503, true);
  }
}
