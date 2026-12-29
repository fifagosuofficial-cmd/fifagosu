import importlib.util
import json
import re
from pathlib import Path

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("analysis_build", ROOT / "site/build.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


def news_data(tmp_path):
    data = tmp_path / "data"
    (data / "news").mkdir(parents=True)
    base = {"date": "2026-12-28T10:00:00+09:00", "summary": [], "source": "테스트", "league": "EPL"}
    items = [dict(base, id="p1", cat="world", kind="press", label="해외축구", title="손흥민 리그 10호 골 폭발", url="https://example.com/a"),
             dict(base, id="o1", cat="notice", kind="official", label="공지", title="공식 공지", url="https://fconline.nexon.com/news/notice/view?n4ArticleSN=1")]
    (data / "news/feed.json").write_text(json.dumps({"updated": "2026-12-28", "items": items}), "utf-8")
    return data


def test_press_is_hidden_and_home_lists_analysis(tmp_path):
    out = tmp_path / "dist"
    build.main(["--data", str(news_data(tmp_path)), "--out", str(out)])
    assert not (out / "press").exists() and not (out / "news/p1.html").exists()
    assert (out / "news/o1.html").exists()
    for page in out.rglob("*.html"):
        text = page.read_text("utf-8")
        assert "손흥민 리그 10호 골 폭발" not in text and "/press/" not in text and 'href="../press' not in text, page
    home = BeautifulSoup((out / "index.html").read_text("utf-8"), "html.parser")
    assert home.select_one(".home-news")["data-tab-label"] == "피파고수 분석"
    links = [a["href"] for a in home.select(".home-news-list a")]
    assert 12 <= len(links) <= 16 and all((out / (h.strip("/") + ".html")).is_file() for h in links)
    assert "/press/* /analysis/ 302" in (out / "_redirects").read_text("utf-8")


def test_press_switch_restores_the_old_pages(tmp_path, monkeypatch):
    site = json.loads((ROOT / "site/config.json").read_text("utf-8"))
    real = json.loads
    monkeypatch.setattr(build.json, "loads", lambda s, *a, **k: {**site, "SHOW_PRESS": True} if '"SITE_URL"' in str(s)[:200] else real(s, *a, **k))
    out = tmp_path / "dist"
    build.main(["--data", str(news_data(tmp_path)), "--out", str(out)])
    assert (out / "press/index.html").is_file() and (out / "news/p1.html").is_file()
    assert "손흥민 리그 10호 골 폭발" in (out / "index.html").read_text("utf-8")


def test_scheduled_posts_wait_for_their_day(tmp_path, monkeypatch):
    everything = build.published("9999-12-31")
    assert len(everything) == 30 and len(build.published("2026-12-29")) == 12
    assert len({p["date"] for p in everything if p["date"] > "2026-12-29"}) == 18
    monkeypatch.setattr(build, "published", lambda today, show=False: [p for p in everything if p["date"] <= "2026-12-29"])
    out = tmp_path / "dist"
    build.main(["--data", str(tmp_path / "missing"), "--out", str(out)])
    assert len(list((out / "analysis").glob("*.html"))) == 13
    for p in everything:
        for href in re.findall(r'href="/analysis/([^"]+)"', p["body"]):
            assert next(q for q in everything if q["slug"] == href)["date"] <= p["date"], (p["slug"], href)


def test_analysis_posts_are_unique_indexable_and_linked(tmp_path, monkeypatch):
    monkeypatch.setenv("FG_SHOW_SCHEDULED", "1")
    out = tmp_path / "dist"
    build.main(["--data", str(tmp_path / "missing"), "--out", str(out)])
    sitemap = (out / "sitemap.xml").read_text("utf-8")
    posts = build.published("9999-12-31")
    assert len(posts) == 30
    for key in ("slug", "title", "desc"):
        assert len({p[key] for p in posts}) == len(posts)
    for p in posts:
        doc = BeautifulSoup((out / f"analysis/{p['slug']}.html").read_text("utf-8"), "html.parser")
        assert not doc.select_one('meta[name="robots"]') and f"/analysis/{p['slug']}</loc>" in sitemap
        article = doc.select_one("article")
        assert len(re.sub(r"\s", "", article.get_text())) > 500, p["slug"]
        assert article.select("table") and article.select("figure.ch") and len(article.select(".an-pick .an-lead")) == 1 and len(doc.select("h1")) == 1
        json.loads(doc.select_one('script[type="application/ld+json"]').string)
        for a in article.select("a"):
            path = a["href"].strip("/")
            assert any((out / f).is_file() for f in (path + ".html", path + "/index.html")), a["href"]


def test_every_post_has_a_thumbnail(tmp_path):
    from analysis_posts import published
    folder = ROOT / "site/assets/img/analysis"
    for post in published("2099-01-01"):
        for ext in ("webp", "jpg"):
            assert (folder / f"{post['slug']}.{ext}").stat().st_size > 5000, post["slug"]
