"""crawler/news.py 테스트 — 실제 넥슨·RSS 응답 형식을 줄인 고정 샘플로 확인해요."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "crawler"))
import news  # noqa: E402

FX = Path(__file__).resolve().parent / "fixtures"
read = lambda n: (FX / n).read_text("utf-8")


def test_notice_list_skips_pinned():
    rows = news.parse_notice_list(read("news_list.html"))
    assert [r["sn"] for r in rows] == [6383, 6373]
    assert rows[1]["sort"] == "점검" and news.nx_cat(rows[1]["sort"], rows[1]["title"]) == "check"


def test_notice_view_summary():
    v = news.parse_notice_view(read("news_view.html"))
    assert v["date"] == "2026-11-14"
    s = v["summary"]
    assert 5 <= len(s) <= 10
    assert not any(t.startswith("안녕하세요") or t == "감사합니다." for t in s)
    assert not any("초과 BP 이득" in t for t in s)          # 취소선 내용 제외
    assert not any("────" in t for t in s)
    assert any(t.startswith("1. 11/14") for t in s)
    assert all(len(t) <= 90 for t in s)


def test_update_and_events():
    u = news.parse_update_list(read("news_update.html"))
    assert u[0] == {"title": "2026 ROSTER UPDATE", "url": "https://events.fconline.nexon.com/261029/s/Update", "date": "2026-10-29"}
    ev = news.parse_event_list(read("news_events.html"))
    assert [e["title"] for e in ev] == ["MAKE YOUR 신특 설문조사", "이번 주는 버닝 위크!"]      # 종료된 이벤트 제외
    assert ev[1]["end"] == "2026-11-25" and "utm_" not in ev[1]["url"]


def test_rss_football_split_and_trim():
    items = news.parse_rss(read("news_rss.xml"), "인터풋볼", "football")
    assert len(items) == 2                                   # [포토] 제외
    assert items[0]["cat"] == "world"                        # 해외 리그 기사 ('국가대표'만으로는 국내 아님)
    assert items[1]["cat"] == "korea" and items[1]["date"] == "2026-11-21T05:00:00+09:00"
    assert items[0]["summary"] == []
    assert items[0]["date"] == "2026-11-21T15:00:00+09:00" and items[0]["kind"] == "press"


def test_rss_keyword_filter():
    items = news.parse_rss(read("news_rss_game.xml"), "경향게임스", "fcgame", news.FEEDS[2][3])
    assert [i["title"] for i in items] == ["넥슨 'FC 온라인', 신규 클래스 26UP 출시"]


class FakeHttp:
    count = 0
    def get(self, url):
        self.count += 1
        if "notice/list" in url: return read("news_list.html")
        if "notice/view" in url: return read("news_view.html")
        if "update/list" in url: return read("news_update.html")
        if "events/list" in url: return read("news_events.html")
        if "khgames" in url or "gametoc" in url: return read("news_rss_game.xml")
        if "footballist" in url: raise OSError("down")
        return read("news_rss.xml")


def test_run_merge_and_incremental(tmp_path):
    r = news.run(tmp_path, FakeHttp())
    feed = json.loads((tmp_path / "news" / "feed.json").read_text(encoding="utf-8"))
    cats = {x["cat"] for x in feed["items"]}
    assert {"notice", "check", "update", "korea", "fcgame"} <= cats
    assert any("풋볼리스트" in e for e in r["errors"])          # 한 출처가 죽어도 나머지는 저장
    assert all(x["label"] and x["url"] and x["source"] for x in feed["items"])
    assert json.loads((tmp_path / "news" / "events.json").read_text(encoding="utf-8"))["items"][0]["title"]
    h = FakeHttp(); r2 = news.run(tmp_path, h)
    # 이미 읽은 공지 본문은 다시 안 읽음 (+1은 이벤트 목록 2쪽 확인 요청)
    assert r2["added"] == 0 and h.count == 4 + len(news.FEEDS)


def test_rss_header_variants():
    xml = """<rss><channel><item><title>아스널 희소식</title><link>http://a/1</link><description>[풋볼리스트] 김진혁 기자= 아스널에 희소식이 전해졌다.</description><pubDate>2026-11-21 13:30:00</pubDate></item></channel></rss>"""
    assert news.parse_rss(xml, "풋볼리스트", "football")[0]["summary"] == []


def test_football_only_classification_and_cleanup():
    from news_classify import classify_article, clean_news_items
    cases = [
        ("야닉 시너, 윔블던 이후 무릎 수술", None),
        ("NBA 피펜보다 낫다, 그린의 수비", None),
        ("김하성, MLB 디트로이트 계약", None),
        ("[Y현장] 신병 더 무비 스크린 데뷔", None),
        ("블랙야크, 겨울용 다운 출시", None),
        ("대구, 홈경기 득점으로 모은 쌀 기부", ("korea", "K리그")),
        ("충북청주, 골키퍼 조성빈 재계약", ("korea", "K리그")),
        ("천안, 제3대 단장 선임", ("korea", "K리그")),
        ("강원, ACL2 사활 걸린 마지막 홈경기", ("korea", "ACLE·ACL2")),
        ("K리그2 수원 우승", ("korea", "K리그2")),
        ("대한민국 대표팀 A매치 명단", ("korea", "국가대표")),
        ("대한민국 국가대표 황희찬, 샬케 감독 신뢰", ("world", "분데스리가")),
        ("손흥민 LAFC MLS컵 출전", ("world", "MLS")),
        ("아스널 UCL 승리", ("world", "UCL·UEL")),
        ("넥슨 FC 온라인 신규 시즌", ("fcgame", "기타")),
        ("FC 모바일 신규 시즌", None),
        ("'이게 야구야, 축구야?' 스페인 U-17 월드컵 대승", ("world", "해외 국가대표")),
    ]
    for title, expected in cases:
        assert classify_article(title) == expected, title
    official = {"id": "notice", "cat": "notice", "kind": "official", "title": "공지", "summary": ["원문"]}
    legacy = [{"id": str(i), "cat": "world", "kind": "press", "title": title, "summary": ["old"]}
              for i, (title, _) in enumerate(cases)]
    clean = clean_news_items([official] + legacy + legacy)
    assert clean[0] == official
    assert len(clean) == 1 + sum(expected is not None for _, expected in cases)
    assert all(not x["summary"] for x in clean[1:])
    assert clean_news_items(clean) == clean


def test_rss_categories_and_description_are_evidence_not_content():
    xml = """<rss><channel>
    <item><title>새로운 도전</title><link>https://example.com/1</link><category>국내축구</category><description>충북청주 FC 구단의 새 시즌</description></item>
    <item><title>선수들의 도전</title><link>https://example.com/2</link><category>야구</category><description>MLB 새 시즌</description></item>
    <item><title>새 소식</title><link>https://example.com/3</link><category>연예</category></item>
    </channel></rss>"""
    rows = news.parse_rss(xml, "테스트", "football")
    assert len(rows) == 1 and rows[0]["cat"] == "korea"
    assert rows[0]["summary"] == [] and rows[0]["topicVersion"] == 2
    assert "description" not in rows[0]


def test_press_links_go_directly_to_publisher_and_legacy_pages_only_redirect():
    from jinja2 import Environment, FileSystemLoader
    from bs4 import BeautifulSoup
    root = Path(__file__).resolve().parents[1]
    env = Environment(loader=FileSystemLoader(root / "site" / "templates"))
    x = {"id": "123", "cat": "world", "title": "아스널 경기", "label": "해외축구", "source": "언론사", "date": "2026-11-29", "url": "https://example.com/article?a=1&b=2", "summary": ["본문은 표시하지 않음"]}
    item = env.get_template("_news.html").module.press_item(x, 1)
    doc = BeautifulSoup(item, "html.parser")
    assert doc.a["href"] == x["url"] and doc.a["target"] == "_blank"
    assert not doc.find("details") and x["summary"][0] not in item
    legacy = BeautifulSoup(env.get_template("press_redirect.html").render(source_url=x["url"]), "html.parser")
    assert legacy.find("meta", attrs={"http-equiv": "refresh"})["content"] == "0;url=" + x["url"]
    assert legacy.a["href"] == x["url"] and x["title"] not in str(legacy)
    home = (root / "site" / "templates" / "index.html").read_text("utf-8")
    board = (root / "site" / "templates" / "news.html").read_text("utf-8")
    build = (root / "site" / "build.py").read_text("utf-8")
    # The home now renders all headlines in a single loop; test the actual HTML,
    # not the obsolete lead variable. Verify escaping and every publisher link.
    section = '<section ' + home.split('<section class="portal-list portal-news home-news"', 1)[1].split('</section>', 1)[0] + '</section>'
    section = section.replace('<section ', '<section class="portal-list portal-news home-news" ', 1)
    articles = [dict(x, id=str(i), url=f"https://example.com/article/{i}?a=1&b=2") for i in range(9)]
    rendered = env.from_string('{% import "_news.html" as N with context %}' + section).render(
        root="/", news={"world": articles}
    )
    headlines = BeautifulSoup(rendered, "html.parser").select(".home-news-list a")
    assert len(headlines) == 8
    assert [a["href"] for a in headlines] == [a["url"] for a in articles[:8]]
    assert all(a["target"] == "_blank" and "noopener" in a["rel"] and "noreferrer" in a["rel"] for a in headlines)
    assert x["summary"][0] not in rendered
    assert '{% if P %}href="{{ x.url|e }}"' in board
    assert '"press_redirect.html"' in build and "valid_press_url" in build


def test_patch_page_keeps_updates_outside_the_general_feed(tmp_path):
    import importlib.util

    path = Path(__file__).resolve().parents[1] / "site" / "build.py"
    spec = importlib.util.spec_from_file_location("patch_test_build", path)
    build = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(build)
    directory = tmp_path / "news"
    directory.mkdir()
    older = {"title": "10월 업데이트", "date": "2026-10-29",
             "url": "https://events.fconline.nexon.com/261029/s/update", "summary": []}
    recent = {"title": "11월 업데이트", "date": "2026-11-26",
              "url": "https://events.fconline.nexon.com/261126/s/update", "summary": ["신규 기능 추가"]}
    (directory / "patch.json").write_text(json.dumps({"items": [older, recent]}), encoding="utf-8")
    patches = build.load_news(tmp_path, "2026-12-16")["patches"]
    assert [x["url"] for x in patches] == [recent["url"], older["url"]]
    assert "id" not in patches[0]

    item = {**recent, "id": "known", "cat": "update", "kind": "official",
            "source": "FC온라인 공식", "label": "업데이트", "date": "2026-11-26T00:00:00+09:00", "summary": []}
    (directory / "feed.json").write_text(json.dumps({"items": [item]}), encoding="utf-8")
    patches = build.load_news(tmp_path, "2026-12-16")["patches"]
    assert [x["url"] for x in patches] == [recent["url"], older["url"]]
    assert patches[0]["id"] == "known"
    assert patches[0]["summary"] == ["신규 기능 추가"]
