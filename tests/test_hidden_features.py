"""이용자가 늘 때까지 숨긴 기능(게시판·채팅·거래소)과 검색 기본기(수정일·RSS·새 글 알림) 확인."""
import json
import re
import subprocess
import sys
from pathlib import Path
from xml.etree import ElementTree

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "site"), str(ROOT / "tools")]
import build  # noqa: E402
import indexnow  # noqa: E402

PAGES = ("index.html", "diag.html", "cards.html", "market/index.html", "sim/index.html", "guide/official.html",
         "news/index.html", "analysis/index.html", "squad/index.html", "privacy.html", "fun/index.html")


def make(tmp_path, monkeypatch=None, **flags):
    out = tmp_path / "site"
    if flags:
        real = json.loads
        monkeypatch.setattr(build.json, "loads", lambda s, *a, **k: {**real(s, *a, **k), **flags}
                            if '"SITE_URL"' in str(s)[:200] else real(s, *a, **k))
    build.main(["--data", str(tmp_path / "missing"), "--out", str(out)])
    return out


def test_hidden_features_leave_no_links_or_empty_panels(tmp_path):
    out = make(tmp_path)
    assert not (out / "trade").exists()
    redirects = (out / "_redirects").read_text("utf-8")
    assert "/trade /market/ 302" in redirects and "/trade/* /market/ 302" in redirects
    for name in PAGES:
        html = (out / name).read_text("utf-8")
        doc = BeautifulSoup(html, "html.parser")
        assert not doc.select('a[href^="/board"], a[href^="/trade"], #fgChatToggle, #fgLiveChat'), name
        assert "실시간 채팅</h2>" not in html and "연결 대기" not in html, name
        # 건의하기는 떠 있는 버튼과 창이 그대로 있어야 해요.
        assert len(doc.select("#fgContactOpen[data-fg-contact]")) == 1 and doc.select_one("#fgContactDialog form"), name
    home = BeautifulSoup((out / "index.html").read_text("utf-8"), "html.parser")
    links = [a["href"] for a in home.select(".home-guides li a")]
    assert len(links) == 12 and links[0] == "/guide/official" and "/sim/cash/" in links
    for href in links:
        target = href.strip("/")
        assert (out / f"{target}.html").exists() or (out / target / "index.html").exists(), href


def test_features_come_back_with_config(tmp_path, monkeypatch):
    out = make(tmp_path, monkeypatch, SHOW_BOARD=True, SHOW_CHAT=True, SHOW_TRADE=True)
    home = BeautifulSoup((out / "index.html").read_text("utf-8"), "html.parser")
    assert home.select_one('nav.menu a[href="/board/"]') and home.select_one('nav.menu a[href="/trade/"]')
    assert home.select_one("#fgChatToggle") and home.select_one("#fgLiveChat[hidden]") and not home.select_one("#fgContactOpen")
    assert home.select_one('[data-portal-posts="popular"]') and home.html.has_attr("data-show-board")
    trade = BeautifulSoup((out / "trade/index.html").read_text("utf-8"), "html.parser")
    assert trade.select_one("main#v-trade") and trade.select_one('script[src*="trade.js"]')
    assert "/trade" not in (out / "_redirects").read_text("utf-8")


def test_privacy_has_no_internal_memo(tmp_path):
    out = make(tmp_path)
    text = BeautifulSoup((out / "privacy.html").read_text("utf-8"), "html.parser").get_text(" ")
    for memo in ("구체화할 필요", "정기 점검해야", "정책 요건을 확인"):
        assert memo not in text
    assert "Google LLC(미국)" in text and "Cloudflare, Inc.(미국)" in text
    assert "제3자 광고 사업자는 쿠키" in text and "www.aboutads.info" in text


def test_sitemap_lastmod_feed_and_indexnow(tmp_path, monkeypatch):
    out = make(tmp_path)
    sitemap = (out / "sitemap.xml").read_text("utf-8")
    ElementTree.fromstring(sitemap)
    posts = build.published(build.dt.datetime.now(build.KST).date().isoformat())
    for p in posts:
        assert f"/analysis/{p['slug']}</loc><lastmod>{max(p.get('updated') or '', p['date'])}</lastmod>" in sitemap
    assert "/guide/official</loc></url>" in sitemap  # 바뀐 날을 모르는 주소는 비워 둠
    feed = ElementTree.fromstring((out / "analysis/feed.xml").read_text("utf-8"))
    items = feed.findall("./channel/item")
    assert [i.findtext("link").rsplit("/", 1)[1] for i in items] == [p["slug"] for p in posts]
    assert all(re.search(r"\+0900$", i.findtext("pubDate")) for i in items)
    assert 'type="application/rss+xml"' in (out / "index.html").read_text("utf-8")
    assert indexnow.find_key(out) == build.INDEXNOW_KEY
    assert indexnow.changed_urls(sitemap, posts[0]["date"])[0].startswith("https://fifagosu.com/")
    assert indexnow.changed_urls(sitemap, "1999-01-01") == []


def test_old_game_name_appears_once_in_descriptions(tmp_path):
    out = make(tmp_path)
    for name in ("index.html", "diag.html", "cards.html", "market/index.html"):
        doc = BeautifulSoup((out / name).read_text("utf-8"), "html.parser")
        assert doc.select_one('meta[name="description"]')["content"].count("피파온라인4") == 1, name


def test_closed_trade_api_rejects_posts_and_purges_expired():
    code = """
const m = await import('file://%s/functions/api/trade.js');
const calls = [];
const db = {prepare: q => ({bind: (...a) => ({run: async () => {calls.push([q, a])}})})};
const out = [];
for (const init of [{}, {method: 'POST', body: JSON.stringify({action: 'create'})}]) {
  const r = await m.onRequest({request: new Request('https://fifagosu.com/api/trade', init), env: {TRADE_DB: db}});
  out.push([r.status, (await r.json()).code]);
}
console.log(JSON.stringify({out, sql: calls.map(c => c[0]), age: Math.round((Date.now() / 1000 - calls[0][1][0]) / 86400)}));
""" % ROOT
    res = subprocess.run(["node", "--input-type=module", "-e", code], capture_output=True, text=True, check=True)
    got = json.loads(res.stdout)
    assert got["out"] == [[410, "closed"], [410, "closed"]] and got["age"] == 30
    assert all(q.startswith("DELETE FROM trade_posts WHERE created <") for q in got["sql"])


def test_shared_diagnosis_link_starts_after_script_is_ready():
    # /diag?nick=… 로 열면 아래쪽에서 선언하는 ensureCards 등을 쓰므로, 스크립트가 끝까지 준비된 뒤 시작해야 해요.
    js = (ROOT / "site/assets/js/app.js").read_text("utf-8")
    line = next(x for x in js.splitlines() if x.startswith("if(LIVE){const q=new URLSearchParams(location.search),nick=q.get('nick')"))
    assert "queueMicrotask(()=>runDiag(nick))" in line
