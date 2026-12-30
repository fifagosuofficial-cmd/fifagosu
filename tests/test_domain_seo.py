import importlib.util
from pathlib import Path
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("domain_build", ROOT / "site/build.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)
DOMAIN = "https://fifagosu.com"


def test_domain_metadata_and_sitemap(tmp_path):
    out = tmp_path / "dist"
    build.main(["--data", str(tmp_path / "empty-data"), "--out", str(out)])
    for name, route in [("index.html", "/"), ("diag.html", "/diag"),
                        ("cards.html", "/cards"), ("analysis/index.html", "/analysis/"),
                        ("sim/index.html", "/sim/"), ("sim/return/index.html", "/sim/"), ("sim/enhance/index.html", "/sim/"), ("sim/pack/index.html", "/sim/"), ("sim/cash/index.html", "/sim/"), ("fun/index.html", "/fun/")]:
        doc = BeautifulSoup((out / name).read_text("utf-8"), "html.parser")
        assert doc.select_one('link[rel="canonical"]')["href"] == DOMAIN + route
        assert doc.select_one('meta[property="og:url"]')["content"] == DOMAIN + route
        assert doc.select_one('meta[property="og:image"]')["content"].startswith(DOMAIN + "/")
    sitemap = ET.parse(out / "sitemap.xml")
    urls = [x.text for x in sitemap.findall(".//{*}loc")]
    # 수정일은 실제로 바뀐 날을 아는 트렌드 리포트에만(시세 자료가 있으면 홈·시세·강화도) 넣어요.
    dated = [u.find("{*}loc").text for u in sitemap.findall(".//{*}url") if u.find("{*}lastmod") is not None]
    assert dated and all(u.startswith(DOMAIN + "/analysis/") for u in dated)
    assert urls and all(x.startswith(DOMAIN + "/") for x in urls)
    assert DOMAIN + "/diag" in urls
    # 같은 내용이 겹치는 주소는 사이트맵에서 빼요.
    assert DOMAIN + "/sim/" in urls and not any(u.startswith(DOMAIN + "/sim/") and u != DOMAIN + "/sim/" for u in urls)
    assert DOMAIN + "/guide/" not in urls and DOMAIN + "/guide/grade" in urls
    assert 'name="robots"' in (out / "guide/index.html").read_text("utf-8")
    assert "Sitemap: " + DOMAIN + "/sitemap.xml" in (out / "robots.txt").read_text("utf-8")
    assert "fifagosu.pages.dev" not in (out / "fun/index.html").read_text("utf-8")

    # Google-style longest-match rules: exact route or query, never siblings.
    rules = [(line.split(": ", 1)[0], line.split(": ", 1)[1])
             for line in (out / "robots.txt").read_text("utf-8").splitlines()
             if line.startswith(("Allow: ", "Disallow: "))]
    def permitted(url):
        matches = [(len(rule.rstrip("$")), action == "Allow")
                   for action, rule in rules
                   if (url == rule[:-1] if rule.endswith("$") else url.startswith(rule))]
        return max(matches, default=(0, True))[1]
    for route in ("/api/community/posts", "/api/community/post", "/api/prob", "/api/shop"):
        assert permitted(route) and permitted(route + "?id=3")
        assert not permitted(route + "/private")
        assert not permitted(route + "-private")
    for route in ("/api/community/me", "/api/community/traffic", "/api/community/admin",
                  "/api/community/mine", "/api/summary", "/api/boost", "/admin/", "/mypage/"):
        assert not permitted(route)


def test_short_notice_lists_stay_out_of_search_but_keep_working(tmp_path):
    from bs4 import BeautifulSoup
    out = tmp_path / "site"
    build.main(["--data", str(tmp_path / "missing"), "--out", str(out)])
    sitemap = (out / "sitemap.xml").read_text("utf-8")
    for route in ("news", "patch"):
        doc = BeautifulSoup((out / route / "index.html").read_text("utf-8"), "html.parser")
        assert doc.select_one('meta[name="robots"]')["content"] == "noindex"
        assert f"fifagosu.com/{route}/" not in sitemap
        assert doc.select_one(f'nav.menu a[href="/{route}/"]')
    assert "https://fifagosu.com/events/" in sitemap
