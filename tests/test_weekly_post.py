"""매주 금요일 시장 글: 발행 규칙, 숫자, 문장 모양, 사이트 연결."""
import datetime as dt
import importlib.util
import json
import math
import re
import subprocess
import sys
from pathlib import Path

import pytest
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "site"), str(ROOT / "crawler"), str(ROOT / "tools")]
import analysis_weekly as weekly  # noqa: E402
import indexnow  # noqa: E402
import weekly_market  # noqa: E402

FRIDAY = dt.date(2027, 1, 22)
POS = ["ST", "LW", "CAM", "CM", "CDM", "LB", "CB", "GK"]


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False), "utf-8")


def make_data(folder, last=FRIDAY, weekly_move=-.1, skip=(), days=40):
    """카드 160장. 5강은 매일 같은 비율로 움직이고, 마지막 20장은 한 달 내내 가격이 그대로예요(거래 드묾)."""
    dates = [str(last - dt.timedelta(days=i)) for i in range(days)][::-1]
    dates = [d for d in dates if d not in skip]
    step = (1 + weekly_move) ** (1 / 7)
    level = lambda d: step ** (dt.date.fromisoformat(d) - dt.date.fromisoformat(dates[0])).days
    write(folder / "market/all_card_history_dates.json", {"basis": "full-list-snapshots", "dates": dates, "counts": [160] * len(dates)})
    shards, cards, index = {}, {}, {}
    for n in range(160):
        card = 878000001 + n
        extra = (lambda d: 3 if n < 3 and d == str(last) else 1)
        prices = {g: [[d, int(1_000_000 * int(g) * (1 + n / 50) * (level(d) if n < 140 else 1) * extra(d))] for d in dates] for g in ("1", "3", "5", "8", "10")}
        shards.setdefault(card % 200, {})[str(card)] = prices
        cards.setdefault(card % 200, {})[str(card)] = {"spid": card, "name": f"선수<{n}>"}
        index[str(card)] = [120, POS[n % 8], 28, 1, 1, 1]
    for shard in shards:
        write(folder / f"market/all_card_history/{shard}.json", shards[shard])
        write(folder / f"list/{shard}.json", cards[shard])
    write(folder / "index.json", {"c": index})
    write(folder / "meta/seasonid.json", [{"seasonId": 878, "className": "26UP (26 UP)"}])
    usage = [{"id": 878000001 + n, "uses": 200 - n} for n in range(160)]
    write(folder / "market/ranker_usage.json", {"cards": usage})
    write(folder / "market/ranker_top_usage.json", {"cards": usage})
    write(folder / "market/popular_index.json", {"basis": weekly_market.POPULAR_BASIS, "points": [{"date": d, "value": 1000 * level(d)} for d in dates]})
    write(folder / "market/fg_index.json", {"points": [{"date": d, "value": 1000.0 + i} for i, d in enumerate(dates)]})
    return folder


def saved(data):
    return sorted(p.name for p in (data / "analysis-weekly").glob("*")) if (data / "analysis-weekly").exists() else []


def test_first_post_waits_for_january_22(tmp_path):
    data = make_data(tmp_path, dt.date(2027, 1, 15))
    for day in (dt.date(2027, 1, 15), dt.date(2027, 1, 16), dt.date(2027, 1, 21)):
        weekly.publish(data, day)
    assert saved(data) == []
    assert weekly.FIRST == FRIDAY and FRIDAY.weekday() == 4
    from analysis_posts_daily import DAILY
    assert max(p["date"] for p in DAILY) < str(FRIDAY)


def test_published_post_never_changes(tmp_path):
    data = make_data(tmp_path)
    assert "만들었어요" in weekly.publish(data, FRIDAY)
    target = data / "analysis-weekly/2027-01-22.json"
    before = target.read_bytes()
    make_data(tmp_path, weekly_move=.3)             # 나중에 시세가 달라져도
    assert "그대로" in weekly.publish(data, FRIDAY) and "그대로" in weekly.publish(data, FRIDAY + dt.timedelta(days=1))
    assert target.read_bytes() == before and saved(data) == ["2027-01-22.json"]
    make_data(tmp_path, FRIDAY + dt.timedelta(days=7), .2)
    weekly.publish(data, FRIDAY + dt.timedelta(days=7))
    assert target.read_bytes() == before and saved(data) == ["2027-01-22.json", "2027-01-29.json"]


def test_late_or_short_weeks(tmp_path):
    thursday = make_data(tmp_path / "a", FRIDAY - dt.timedelta(days=1))
    weekly.publish(thursday, FRIDAY + dt.timedelta(days=1))         # 금요일 수집이 통째로 실패 → 토요일에 목요일 시세로
    post = json.loads((thursday / "analysis-weekly/2027-01-22.json").read_text("utf-8"))
    assert post["date"] == "2027-01-23" and post["facts"]["to"] == "2027-01-21"
    late = make_data(tmp_path / "b")
    weekly.publish(late, FRIDAY + dt.timedelta(days=2))
    assert saved(late) == []
    gaps = [str(FRIDAY - dt.timedelta(days=n)) for n in (1, 2, 3)]
    assert "쉬어요" in weekly.publish(make_data(tmp_path / "c", skip=gaps), FRIDAY) and saved(tmp_path / "c") == []
    assert "만들었어요" in weekly.publish(make_data(tmp_path / "d", skip=gaps[:2]), FRIDAY)
    old = make_data(tmp_path / "e", FRIDAY - dt.timedelta(days=2))
    assert "쉬어요" in weekly.publish(old, FRIDAY)


def test_numbers_match_the_prices(tmp_path):
    facts, reason = weekly_market.compute(make_data(tmp_path), "2027-01-22")
    assert reason == "" and (facts["from"], facts["to"], facts["days"]) == ("2027-01-15", "2027-01-22", 7)
    assert facts["change"] == facts["prev"] == -10.0 and facts["month"] == "low"
    assert facts["cards"] == 140 and facts["up"] == 3 and facts["down"] == 137           # 거래 드묾 20장은 빠져요
    assert all(abs(facts["grades"][g]["change"] + 10) < .2 for g in ("1", "3", "5", "8", "10"))
    assert all(p["change"] == pytest.approx(-10, abs=.2) for p in facts["positions"])
    assert len(facts["movers"]) == 5 and {m["id"] for m in facts["movers"][:3]} == {878000001, 878000002, 878000003}
    assert facts["movers"][0]["change"] == pytest.approx(170, abs=1) and all(m["id"] < 878000141 for m in facts["movers"])
    assert facts["rule"]["down"]["hit"] == facts["rule"]["down"]["n"] > 20 and facts["rule"]["up"]["n"] == 0


def test_partly_collected_days_step_back_instead_of_losing_the_post(tmp_path):
    """시세 날짜에는 있지만 인기 카드 지수가 없는 날(카드가 일부만 모인 날)."""
    def drop(*gone):
        data = make_data(tmp_path)
        path = data / "market/popular_index.json"
        index = json.loads(path.read_text("utf-8"))
        write(path, dict(index, points=[p for p in index["points"] if p["date"] not in gone]))
        return weekly_market.compute(data, "2027-01-22")
    facts, _ = drop("2027-01-22")
    assert (facts["from"], facts["to"], facts["days"], facts["span"]) == ("2027-01-14", "2027-01-21", 6, 7)
    facts, _ = drop("2027-01-15", "2027-01-19")
    assert (facts["from"], facts["to"], facts["span"], facts["missing"]) == ("2027-01-14", "2027-01-22", 8, ["2027-01-15", "2027-01-19"])
    assert len(facts["moves"]) == 6
    for n in range(4):
        post = weekly.write_post(facts, n, "2027-01-22")
        assert "2027.01.14 ~ 01.22 수집한 시세(01.15·01.19 제외)" in post["basis"]
        assert "일주일" not in post["body"] + post["desc"] and "1주 전" not in post["body"] and "8일" in post["body"]
    assert drop("2027-01-20", "2027-01-21", "2027-01-22")[0] is None


def facts_for(tmp_path, change, prev, rule=(11, 14)):
    facts, _ = weekly_market.compute(make_data(tmp_path), "2027-01-22")
    scale = change / -10
    facts.update(change=change, prev=prev, rule={k: {"hit": rule[0], "n": rule[1]} for k in ("down", "up")})
    for row in facts["positions"]:
        row["change"] = round(row["change"] * scale + POS.index({"FW": "ST", "W": "LW", "AM": "CAM", "DM": "CDM", "FB": "LB"}.get(row["key"], row["key"])), 1)
    for i, row in enumerate(facts["grades"].values()):
        row["change"] = round(row["change"] * scale + i * 2, 1)
    for i, move in enumerate(facts["moves"]):
        move["change"] = round(change / 7 + (-1) ** i * 1.3, 1)
    return facts


@pytest.mark.parametrize("change,prev", [(-18, 10), (-6, -7), (1.2, -8), (0.4, 0.2), (-2.4, None), (5, 4), (24, 10), (24, -20)])
@pytest.mark.parametrize("rule", [(11, 14), (5, 14), (3, 4)])
def test_every_layout_reads_like_a_finished_post(tmp_path, change, prev, rule):
    facts = facts_for(tmp_path, change, prev, rule)
    titles, bodies = set(), set()
    for n in range(4):
        post = weekly.write_post(facts, n, "2027-01-22")
        doc = BeautifulSoup(post["body"], "html.parser")
        text = doc.get_text(" ")
        assert len(re.sub(r"\s", "", text)) > 500
        assert doc.select("table") and doc.select("figure.ch") and len(doc.select(".an-pick .an-lead")) == 1 and not doc.select("h1")
        assert 1 <= len(doc.select("figure.ch")) <= 2 and 2 <= len(doc.select(".an-pick li")) <= 3
        assert not re.search(r"None|nan|\{|\}|--|\+-|이\(가\)|을\(를\)", text), text
        assert "선수<0>" in text and "선수<" not in post["body"]                       # 이름은 화면에 안전하게
        assert "추천해요" in doc.select_one(".an-lead").get_text() and not re.search("오를 거예요|내릴 거예요|오를 것|내릴 것", text)
        assert "넷째 주" in post["title"] and len(post["title"]) <= 60 and len(post["desc"]) <= 130
        state = weekly.tone_of(change)
        assert post["thumb"] in weekly.THUMBS[state]
        titles.add(post["title"]); bodies.add(post["body"])
    assert len(bodies) == 4 and len(titles) >= 3


def test_wording_helpers():
    assert [weekly.josa(w, "이/가") for w in ("센터백", "풀백", "윙어")] == ["센터백이", "풀백이", "윙어가"]
    assert [weekly.bp(v) for v in (775_000, 1_050_000, 152_000_000, 200_000_000, 1_270_000_000)] == ["78만", "105만", "1억 5,200만", "2억", "12억 7,000만"]
    assert [weekly.size(v) for v in (17.7, -4.8, 5.0, 0)] == ["18%", "4.8%", "5%", "0%"] and weekly.signed(-17.7) == "-18%" and weekly.signed(0.0) == "0%"
    assert weekly.moved(.4) == "거의 그대로였어요" and weekly.moved(-3) == "3% 내렸어요"
    assert [weekly.week_name(d) for d in ("2027-01-22", "2027-01-29", "2027-02-05")] == ["1월 넷째 주", "1월 다섯째 주", "2월 첫째 주"]
    for values in ([-17.7, 0, 3], [0.1, 0.2], [-300, 5], [0, 0]):
        marks = weekly.ticks(values)
        assert marks[0] <= min(0, *values) and marks[-1] >= max(0, *values) and 2 <= len(marks) <= 7 and 0 in marks
    ratio = lambda a, b: weekly.ratio_text({"from": a, "to": b, "change": (b / a - 1) * 100})
    assert [ratio(1, 2), ratio(1, 2.4), ratio(1, 3.1), ratio(1, 5.5), ratio(10, 5), ratio(10, 3)] == \
        ["두 배 올랐어요", "두 배 넘게 올랐어요", "세 배 넘게 올랐어요", "5배 넘게 올랐어요", "절반 아래로 내려왔어요", "3분의 1 아래로 내려왔어요"]


def test_thumbnails_exist():
    folder = ROOT / "site/assets/img/analysis"
    for name in sum(weekly.THUMBS.values(), ()):
        for ext in ("webp", "jpg"):
            assert (folder / f"{name}.{ext}").stat().st_size > 5000


def test_site_lists_the_post_everywhere(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("weekly_build", ROOT / "site/build.py")
    build = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(build)
    prices = make_data(tmp_path / "prices")
    weekly.publish(prices, FRIDAY)
    data = tmp_path / "data"
    post = json.loads((prices / "analysis-weekly/2027-01-22.json").read_text("utf-8"))
    today = dt.datetime.now(weekly.KST).date().isoformat()
    write(data / "analysis-weekly/a.json", dict(post, date=today))
    write(data / "analysis-weekly/b.json", dict(post, date="2099-01-01", slug="weekly-20990101"))      # 아직 나갈 날이 아님
    write(data / "analysis-weekly/c.json", dict(post, slug="../evil"))
    (data / "analysis-weekly/d.json").write_text("{깨진 파일", "utf-8")
    assert [p["slug"] for p in weekly.load_weekly(data, today)] == ["weekly-20270122"]
    assert weekly.load_weekly(tmp_path / "missing", today) == []
    out = tmp_path / "dist"
    build.main(["--data", str(data), "--out", str(out)])
    page = BeautifulSoup((out / "analysis/weekly-20270122.html").read_text("utf-8"), "html.parser")
    assert page.h1.get_text() == post["title"] and not page.select_one('meta[name="robots"]')
    assert page.select_one('meta[property="og:image"]')["content"].endswith(f"/assets/img/analysis/{post['thumb']}.jpg")
    assert json.loads(page.select_one('script[type="application/ld+json"]').string)["datePublished"] == today
    for a in page.select("article a"):
        path = a["href"].strip("/")
        if path != "analysis/weekday-price":        # 1월 7일에 나가는 글이라 첫 주간 글보다 먼저 있어요
            assert any((out / f).is_file() for f in (path + ".html", path + "/index.html")), a["href"]
    assert "/analysis/weekly-20270122" in (out / "analysis/index.html").read_text("utf-8")
    assert "/analysis/weekly-20270122" in (out / "index.html").read_text("utf-8")
    assert "/analysis/weekly-20270122</link>" in (out / "analysis/feed.xml").read_text("utf-8")
    assert any(u.endswith("/analysis/weekly-20270122") for u in indexnow.changed_urls((out / "sitemap.xml").read_text("utf-8"), today))
    assert not (out / "analysis/weekly-20990101.html").exists()


def test_build_needs_only_the_site_folder(tmp_path):
    """긴 수집은 시작할 때의 옛 작업 순서로 돌고 site 폴더만 새로 받아요. 새 crawler 파일이 없어도 빌드돼야 해요."""
    code = ("import sys; sys.modules['weekly_market'] = sys.modules['fg_index'] = None; sys.path.insert(0, sys.argv[1]); "
            "import analysis_weekly as w; print(w.load_weekly(sys.argv[2], '2099-01-01'))")
    done = subprocess.run([sys.executable, "-c", code, str(ROOT / "site"), str(tmp_path)], capture_output=True, text=True)
    assert done.returncode == 0 and done.stdout.strip() == "[]", done.stderr


def test_workflow_order():
    crawl = (ROOT / ".github/workflows/crawl.yml").read_text("utf-8")
    steps = ["python crawler/fg_index.py data", "python site/analysis_weekly.py data", "tools/save_data_snapshot.sh crawl", "tools/build_static_site.sh\n"]
    assert [crawl.index(s) for s in steps] == sorted(crawl.index(s) for s in steps)
    for name in ("crawl.yml", "news.yml"):
        assert "rm -rf dist/data/analysis-weekly" in (ROOT / ".github/workflows" / name).read_text("utf-8")
