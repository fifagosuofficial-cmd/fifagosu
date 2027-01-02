"""거래 드묾 표시와 인기 카드 지수."""
import re
import datetime as dt
import importlib.util
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "crawler"))
import derive  # noqa: E402
import fg_index  # noqa: E402

spec = importlib.util.spec_from_file_location("build_for_trust", ROOT / "site/build.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


def put(root, name, value):
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")


def read(root, name):
    return json.loads((root / name).read_text("utf-8"))


def days(count, start="2026-11-24"):
    first = dt.date.fromisoformat(start)
    return [(first + dt.timedelta(days=i)).isoformat() for i in range(count)]


def history(root, dates, cards):
    """cards: {id: {grade: {date: price}}}"""
    shards = {}
    for card, grades in cards.items():
        shards.setdefault(int(card) % 200, {})[str(card)] = {
            str(grade): [[day, prices[day]] for day in dates if prices.get(day)] for grade, prices in grades.items()}
    for shard, rows in shards.items():
        put(root, f"market/all_card_history/{shard}.json", rows)
    put(root, "market/all_card_history_dates.json", {"basis": "full-list-snapshots", "dates": dates})


# ---------------------------------------------------------------- 거래 드묾

def test_quiet_needs_enough_days_and_ignores_missed_scans():
    dates = days(35)
    still = [[day, 480000] for day in dates]
    assert fg_index.quiet(still)
    # Three changes in 34 comparisons are under 10%; four are not.
    steps = lambda changed: [[day, 100 + sum(i >= at for at in changed)] for i, day in enumerate(dates)]
    assert fg_index.quiet(steps([5, 15, 25])) and not fg_index.quiet(steps([5, 15, 25, 30]))
    # New cards are never judged: 14 comparisons need 15 observed prices.
    assert not fg_index.quiet(still[:14]) and fg_index.quiet(still[:15])
    # A missed scan is skipped, so the price before and after it is compared once.
    moving = [[day, 100 + i] for i, day in enumerate(dates)]
    holes = [row if i not in (14, 23, 27, 29) else [row[0], None] for i, row in enumerate(moving)]
    assert not fg_index.quiet(holes)
    assert fg_index.quiet([row for i, row in enumerate(still) if i not in (14, 23, 27, 29)])
    # Only the last month counts, so an old move does not hide a frozen price.
    old = [[day, 100 + min(i, 9)] for i, day in enumerate(days(45))]
    assert not fg_index.quiet(old[:40]) and fg_index.quiet(old, fg_index.quiet_since(days(45)))


def test_quiet_marks_reach_pool_squad_catalog_and_mini_game(tmp_path):
    dates = days(20)
    flat, move = {day: 1000 for day in dates}, {day: 1000 + i for i, day in enumerate(dates)}
    history(tmp_path, dates, {100000001: {1: move, 5: flat, 13: flat}, 100000002: {1: move, 5: move}})
    prices = [1000] * 13
    rows = [[100000001, "가", 110, prices], [100000002, "나", 111, prices]]
    put(tmp_path, "market/pool.json", {"date": dates[-1], "items": rows})
    assert fg_index.mark_quiet(tmp_path) == 1
    pool = read(tmp_path, "market/pool.json")
    assert pool["items"] == [rows[0] + [1 << 4 | 1 << 12], rows[1]]
    assert pool["quiet"] == {"days": 35, "ratio": 0.1, "minimum": 14}
    # Running again replaces the marks instead of stacking them, and the build step leaves them alone.
    assert fg_index.mark_quiet(tmp_path) == 1 and read(tmp_path, "market/pool.json") == pool
    assert fg_index.mark_quiet(tmp_path, only_missing=True) is None

    put(tmp_path, "list/1.json", {"100000001": {"name": "가", "pay": 20, "pos": [["ST", 110]], "price": prices}})
    put(tmp_path, "list/2.json", {"100000002": {"name": "나", "pay": 20, "pos": [["ST", 111]], "price": prices}})
    build.squad_catalog(tmp_path, tmp_path / "out")
    catalog = {row[0]: row for row in read(tmp_path, "out/assets/squad-data/ST.json")}
    assert catalog[100000001][14] == 1 << 4 | 1 << 12 and catalog[100000002][14] == 0

    many = [[100000000 + i, "카드", 100, [1000 + i] * 13] + ([8191] if i % 2 else []) for i in range(12)]
    put(tmp_path, "market/pool.json", {"date": dates[-1], "items": many})
    build.arcade_price_pool(tmp_path, tmp_path / "out")
    assert len(read(tmp_path, "out/fun/price-pool.json")["groups"][0]["cards"]) == 12


def test_replacement_lists_get_quiet_and_side_marks(tmp_path):
    base = [0] * 9 + [[], 0]
    items = [[card, *base[1:]] for card in (100000001, 100000002, 100000003)]
    put(tmp_path, "market/pool.json", {"quiet": {}, "items": [[100000001, "가", 1, [], 17], [100000002, "나", 1, []]]})
    put(tmp_path, "list/1.json", {"100000001": {"pos": [["RB", 100], ["LB", 100]]}})
    put(tmp_path, "list/2.json", {"100000002": {"pos": [["LB", 100], ["LWB", 98], ["CB", 90]]}})
    put(tmp_path, "list/3.json", {"100000003": {"pos": [["RWB", 100]]}})
    for group in ("FB", "CB"):
        put(tmp_path, f"reco/{group}.json", {"g": group, "fields": derive.RECO_FIELDS, "items": items})
    for _ in range(2):          # 다시 돌려도 쌓이지 않아요.
        fg_index.mark_reco(tmp_path)
        assert read(tmp_path, "reco/FB.json")["items"] == [items[0] + [17], items[1] + [0, 2], items[2] + [0, 1]]
        assert read(tmp_path, "reco/CB.json")["items"] == [items[0] + [17], *items[1:]]
    assert fg_index.mark_reco(tmp_path / "none") == 0
    # 측면 미드필더로는 양쪽, 윙어로는 오른쪽만 뛰는 카드
    names = {"RM", "LM", "RW", "RB"}
    assert [fg_index.reco_side(group, names) for group in ("WM", "W", "FB", "CB")] == [0, 1, 1, 0]


def test_catalog_and_marks_work_with_older_data(tmp_path):
    assert fg_index.mark_quiet(tmp_path) is None
    put(tmp_path, "market/pool.json", {"date": "2026-12-29", "items": [[1000001, "가", 110, [1000] * 13]]})
    assert fg_index.mark_quiet(tmp_path) is None
    put(tmp_path, "list/1.json", {"1000001": {"name": "가", "pay": 20, "pos": [["ST", 110]], "price": [1000] * 13}})
    build.squad_catalog(tmp_path, tmp_path / "out")
    assert read(tmp_path, "out/assets/squad-data/ST.json")[0][14] == 0


def test_daily_run_marks_the_pool_after_writing_it(tmp_path):
    dates = days(20)
    day = dates[-1]
    history(tmp_path, dates[:-1], {100000001: {1: {d: 1000 for d in dates}}})
    put(tmp_path, "state.json", {"full_snapshot_date": day, "full_at": f"{day}T02:00:00+09:00"})
    put(tmp_path, "list/1.json", {"100000001": {"name": "가", "ovr": 110, "at": f"{day}T01:00:00+09:00",
                                                "price": [1000], "pos": [["ST", 110]]}})
    assert derive.run(tmp_path, day, no_meta=True)["quiet_cards"] == 1
    assert read(tmp_path, "market/pool.json")["items"][0][4] == 1


# ---------------------------------------------------------------- 인기 카드 지수

IDS = [800000000 + i for i in range(120)]


def popular_data(root, dates, price, missing=()):
    """price(card number, day number); ``missing``: {(card number, date)}"""
    history(root, dates, {card: {8: {day: price(n, i) for i, day in enumerate(dates) if (n, day) not in missing}}
                          for n, card in enumerate(IDS)})


def usage(root, ids, uses=3):
    put(root, "market/ranker_usage.json", {"cards": [{"id": card, "uses": uses} for card in ids]})


def test_popular_index_ignores_extremes_and_skips_half_scans(tmp_path):
    dates = days(20)
    usage(tmp_path, IDS)
    wild = lambda n, i: 10 ** 9 if n < 5 and i % 2 else 100000 * (1 + i)
    popular_data(tmp_path, dates, wild)
    points = fg_index.build_popular(tmp_path)["points"]
    assert [p["date"] for p in points] == dates
    assert points[-1]["value"] == pytest.approx(1000 * 20, rel=1e-6)       # 5 broken prices change nothing
    # A day with only 60% of the cards is left out and the next day links to the last good one.
    half = {(n, dates[7]) for n in range(48)}
    popular_data(tmp_path, dates, wild, half)
    skipped = {p["date"]: p for p in fg_index.build_popular(tmp_path)["points"]}
    assert dates[7] not in skipped and skipped[dates[8]]["from"] == dates[6]
    assert skipped[dates[-1]]["value"] == pytest.approx(1000 * 20, rel=1e-6)
    # Losing 25% of the cards is fine because each step compares the same cards on both days.
    some = {(n, dates[7]) for n in range(30)}
    popular_data(tmp_path, dates, wild, some)
    kept = {p["date"]: p for p in fg_index.build_popular(tmp_path)["points"]}
    assert kept[dates[7]]["sample"] == 90 and kept[dates[7]]["value"] == pytest.approx(8000, rel=1e-6)


def test_popular_index_leaves_out_rare_uses_and_frozen_prices(tmp_path):
    dates = days(20)
    popular_data(tmp_path, dates, lambda n, i: 100000 * (1 + i) if n < 105 else 5000)
    put(tmp_path, "market/ranker_usage.json", {"cards": [{"id": card, "uses": 3 if n != 0 else 2} for n, card in enumerate(IDS)]})
    result = fg_index.build_popular(tmp_path)
    assert result["basket"] == [str(card) for card in IDS[1:105]]
    # Too few cards to mean anything: no line at all.
    usage(tmp_path, IDS[:50])
    assert fg_index.build_popular(tmp_path)["points"] == []


def test_popular_index_is_append_only_and_uses_yesterdays_cards(tmp_path):
    dates = days(20)
    usage(tmp_path, IDS)
    popular_data(tmp_path, dates, lambda n, i: 100000 + 1000 * i)
    put(tmp_path, "market/fg_index.json", {"basis": fg_index.BASIS, "points": [{"date": dates[-1], "value": 1234.5}]})
    fg_index.persist(tmp_path)
    first = read(tmp_path, "market/popular_index.json")
    assert first["backfilledTo"] == dates[-1] and len(first["points"]) == 20
    assert read(tmp_path, "market/fg_index.json")["points"] == [{"date": dates[-1], "value": 1234.5}]
    fg_index.persist(tmp_path)
    assert read(tmp_path, "market/popular_index.json") == first

    # Next day every listed card doubles, while a card that just became popular rose 100 times.
    later = days(21)
    newcomer = 900000001
    cards = {card: {8: {day: (100000 + 1000 * i) * (2 if i == 20 else 1) + n % 2 * 1000 for i, day in enumerate(later)}}
             for n, card in enumerate(IDS)}
    cards[newcomer] = {8: {day: 1000 * (i + 1) * (100 if i == 20 else 1) for i, day in enumerate(later)}}
    history(tmp_path, later, cards)
    usage(tmp_path, IDS + [newcomer])
    fg_index.persist(tmp_path)
    second = read(tmp_path, "market/popular_index.json")
    assert second["points"][:20] == first["points"] and second["points"][-1]["date"] == later[-1]
    assert second["points"][-1]["sample"] == 120
    assert second["points"][-1]["value"] / first["points"][-1]["value"] == pytest.approx(2.0, rel=.03)
    assert str(newcomer) in second["basket"] and second["backfilledTo"] == dates[-1]
    # A day without a usable ranker sample keeps the previous list.
    usage(tmp_path, [])
    fg_index.persist(tmp_path)
    assert read(tmp_path, "market/popular_index.json")["basket"] == second["basket"]


def test_popular_index_failure_does_not_stop_the_daily_save(tmp_path, monkeypatch, capsys):
    def broken(*_args, **_kwargs):
        raise ValueError("bad sample")
    monkeypatch.setattr(fg_index, "build_popular", broken)
    fg_index.persist(tmp_path)
    assert "POPULAR INDEX skipped: ValueError" in capsys.readouterr().out


def test_new_values_are_saved_and_deployed():
    crawl = (ROOT / ".github/workflows/crawl.yml").read_text("utf-8")
    # The index is written after today's ranker cards and before the whole data folder is saved.
    order = ["python crawler/rating.py", "python crawler/fg_index.py data", "save_data_snapshot.sh crawl"]
    assert [crawl.index(x) for x in order] == sorted(crawl.index(x) for x in order)
    assert 'cp -r "$source_dir" data' in (ROOT / "tools/save_data_snapshot.sh").read_text("utf-8")
    # A long crawl that started before a release still gets the matching calculator at build time.
    assert "crawler/fg_index.py" in crawl.split("for p in site", 1)[1].split("; do", 1)[0]
    script = (ROOT / "tools/build_static_site.sh").read_text("utf-8")
    assert script.index("fg_index.py data --mark-quiet") < script.index("build_sim_initial.cjs")


def test_posts_do_not_recommend_trading_on_the_breadth_index():
    from analysis_posts import POSTS
    from analysis_posts_daily import DAILY
    posts = {post["slug"]: post["body"] for post in [*POSTS, *DAILY]}
    pick = posts["weekday-price"].split("피파고수의 추천", 1)[1]
    assert "추천해요" in pick and "시세 탭의 그래프" in pick
    for body in posts.values():
        assert "시장지수가 꺾일 때" not in body and "지수가 내리는 중" not in body


def test_posts_talk_about_the_grades_and_ovr_people_use_now():
    """1강 OVR 122나 5강 가격으로 결론을 내지 않아요. 요즘 실전은 8강·11강에 팀컬러까지 더한 150 안팎이에요."""
    from analysis_posts import published
    for post in published("2099-01-01"):
        pick = post["body"].split("피파고수의 추천", 1)[1]
        assert "5강" not in post["title"] + post["desc"] + pick, post["slug"]
        assert not re.search(r"(?<!1강 )OVR 1[0-3]\d", post["title"] + post["desc"]), post["slug"]


def test_active_cards_need_frequent_and_recent_price_moves(tmp_path):
    """4 changes in 35 days is not 'quiet', but AI squad must not recommend it."""
    rows = lambda prices: [[day, price] for day, price in zip(days(len(prices)), prices)]
    rare = [100] * 8 + [101] * 8 + [102] * 8 + [103] * 8 + [104] * 3
    assert not fg_index.quiet(rows(rare)) and not fg_index.active(rows(rare))
    assert fg_index.active(rows([100 + i // 2 for i in range(34)]))
    assert not fg_index.active(rows([100 + i for i in range(26)] + [125] * 9))   # 최근 7일 멈춤
    assert fg_index.active(rows([100, 100])) and not fg_index.active([])
