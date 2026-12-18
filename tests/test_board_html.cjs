const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {DatabaseSync} = require("node:sqlite");

const board = import("../functions/board/index.js");
const post = {id:7, title:"<제목>", body:'게시글 <script>본문</script>', nickname:"닉네임", created:1780000000,
  upvotes:1, downvotes:0, replies:0, views:10};

async function run(query, mockPost = post, origin = "https://fifagosu.com") {
  const elements = new Map(), statements = [];
  global.HTMLRewriter = class {
    on(selector, handler) {
      const attrs = {};
      const el = {
        setAttribute(key, value) {attrs[key] = value; return this;},
        removeAttribute() {return this;},
        setInnerContent(content, options) {el.content = content; el.options = options; return this;},
        attrs,
      };
      handler.element(el);
      elements.set(selector, el);
      return this;
    }
    transform(response) {return response;}
  };
  const {onRequest} = await board;
  let bind;
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(fs.readFileSync(path.resolve(__dirname, "../community/schema.sql"), "utf8"));
  sqlite.exec("CREATE TABLE automated_board_accounts (id TEXT PRIMARY KEY, post_id INTEGER, nickname TEXT)");
  sqlite.prepare("INSERT INTO posts(id,category,prefix,title,body,created,views,hidden) VALUES(?,?,?,?,?,?,?,?)")
    .run(post.id,"free","normal",post.title,post.body,post.created,post.views,mockPost ? 0 : 1);
  const response = await onRequest({
    request:new Request(origin + "/board/" + query, {headers:{cookie:"fg_session=secret"}}),
    env:origin === "https://fifagosu.com" ? {COMMUNITY_DB:{prepare(sql) {
      statements.push(sql);
      assert.match(sql, /^SELECT /);
      assert.match(sql, /WHERE p\.hidden=0/);
      const stmt = sqlite.prepare(sql);
      return {
        bind(id) {bind = id; return this;},
        async all() {return {results:stmt.all()};},
        async first() {return stmt.get(bind);},
      };
    }}} : {},
    next:() => new Response("html", {headers:{"Content-Type":"text/html", ETag:"initial"}}),
  });
  assert.equal(sqlite.prepare('SELECT views FROM posts WHERE id=7').get().views, post.views);
  sqlite.close();
  return {response, elements, statements, bind};
}

test("public board lists real posts with escaped titles and follows existing detail URLs", async () => {
  const {response, elements, statements} = await run("");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.match(statements[0], /LIMIT 30$/);
  assert.match(elements.get("#fcPosts").content, /href="\/board\/\?id=7"[^>]*>&lt;제목&gt;/);
});

test("public detail escapes the post body and uses a canonical without navigation filters", async () => {
  const {response, elements, statements, bind} = await run("?id=7&category=free");
  assert.equal(response.status, 200);
  assert.equal(bind, 7);
  assert.equal(statements.length, 1);
  assert.equal(elements.get('link[rel="canonical"]').attrs.href, "https://fifagosu.com/board/?id=7");
  const detail = elements.get("#fcPost").content;
  assert.match(detail, /게시글 &lt;script&gt;본문&lt;\/script&gt;/);
  assert.doesNotMatch(detail, /<script>/);
});

test("missing and hidden posts get 404 and the composer gets noindex without data reads", async () => {
  assert.equal((await run("?id=7", null)).response.status, 404);
  assert.equal((await run("?id=-1")).statements.length, 0);
  const composer = await run("?edit=7");
  assert.equal(composer.response.headers.get("x-robots-tag"), "noindex");
  assert.equal(composer.statements.length, 0);
});

test("preview serves live public data without binding or forwarding a caller session", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://fifagosu.com/api/community/post?id=7");
    assert.deepEqual(init.headers, {accept:"application/json"});
    assert.equal(init.redirect, "error");
    return Response.json({post:{...post, likes:1}, comments:[]});
  });
  const preview = "https://ad-preview.fifagosu.pages.dev";
  const {response, elements} = await run("?id=7&category=free", post, preview);
  assert.equal(response.status, 200);
  assert.match(elements.get("#fcPost").content, /게시글 &lt;script&gt;/);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal((await run("?id=7", post, "https://other.pages.dev")).response.status, 503);
  assert.equal(fetch.mock.callCount(), 1);
});
