"""카드 창 "시세" 탭의 30일 그래프 데이터와 끄는 스위치."""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "crawler"), str(ROOT / "site"), str(ROOT / "tests")]
import build  # noqa: E402
import fg_index  # noqa: E402
import price_graph  # noqa: E402
from test_trade_trust import days, history  # noqa: E402

DATES = [day for day in days(36, "2026-11-25") if day != "2026-12-17"]     # 11-25 ~ 12-30, 하루 빠짐
WINDOW = [day for day in DATES if day >= "2026-11-30"]
CARD = 100000001


def price_of(code):
    return code % 1000 * 10 ** (code // 1000)


def decode(entry, days):
    """price-graph.js 의 points() 와 같은 규칙."""
    out, last = {}, -1
    for i, day in enumerate(days):
        code = entry[i] if i < len(entry) else 0
        last = code or last
        if last > 0:
            out[day] = price_of(last)
    return out


def make(tmp_path, cards, dates=DATES, **kwargs):
    history(tmp_path / "data", dates, cards)
    on = price_graph.publish(tmp_path / "data", tmp_path / "out", **kwargs)
    return on, lambda card: json.loads((tmp_path / "out" / f"{card % price_graph.FILES}.json").read_text("utf-8"))


def test_every_price_since_30_days_ago_survives_and_nothing_older(tmp_path):
    moving = {day: 1000000 + 10000 * i for i, day in enumerate(DATES)}
    holes = {day: value for day, value in moving.items() if day not in ("2026-12-08", "2026-12-21", "2026-12-30")}
    on, read = make(tmp_path, {CARD: {1: moving, 5: holes}})
    data = read(CARD)
    assert on and data["d"] == WINDOW and len(WINDOW) == 30 and "2026-12-17" not in data["d"]
    row = data["c"][str(CARD)]
    assert len(row) == 13 and row[1:4] == [0, 0, 0]
    assert decode(row[0], WINDOW) == {day: moving[day] for day in WINDOW}
    assert decode(row[4], WINDOW) == {day: holes[day] for day in WINDOW if day in holes}   # 빠진 날은 0이 아니라 없음


def test_repeated_prices_are_not_stored_again(tmp_path):
    still = {day: 480000 for day in DATES}
    steps = {day: 100000 + 10000 * sum(day >= at for at in ("2026-11-27", "2026-12-03", "2026-12-05", "2026-12-07", "2026-12-09")) for day in DATES}
    on, read = make(tmp_path, {CARD: {1: still, 2: steps}, CARD + 200: {1: still}})
    row = read(CARD)["c"][str(CARD)]
    assert row[0] == price_graph.STILL
    assert row[1] == [3110, 0, 0, 3120, 0, 3130, 0, 3140, 0, 3150]      # 마지막으로 바뀐 날 뒤는 적지 않아요
    assert read(CARD + 200)["c"] == {}                               # 그래프가 없는 카드는 빼요


def test_rarely_traded_marks_match_the_rest_of_the_site(tmp_path):
    rare = {day: 100000 if day < "2026-12-10" else 300000 for day in DATES}
    busy = {day: 100000 + 1000 * i for i, day in enumerate(DATES)}
    _, read = make(tmp_path, {CARD: {1: rare, 2: busy}})
    rows = [[day, rare[day]] for day in DATES]
    assert fg_index.quiet(rows, fg_index.quiet_since(DATES))
    assert read(CARD)["c"][str(CARD)][:2] == [price_graph.STILL, price_graph.encode([price_graph.price_code(busy[d]) for d in WINDOW])]


def test_rarely_traded_is_exactly_the_shared_rule(tmp_path):
    dates = days(36, "2026-11-25")
    late = lambda count: {day: 1000000 for day in dates[-count:]}
    # 한 달은 그대로지만 그 전에 자주 바뀐 카드: 공통 기준(35일)으로 드묾이 아니면 선을 그려요.
    old = {day: 100000 + 10000 * min(i, 5) for i, day in enumerate(dates)}
    cards = {CARD: {1: late(14), 2: late(15), 3: old, 4: {day: 100000 + 1000 * i for i, day in enumerate(dates)}}}
    _, read = make(tmp_path, cards, dates)
    row, since = read(CARD)["c"][str(CARD)], fg_index.quiet_since(dates)
    for grade, prices in cards[CARD].items():
        assert (row[grade - 1] == price_graph.STILL) == fg_index.quiet([[d, prices[d]] for d in dates if d in prices], since)
    assert row[:3] == [price_graph.FEW, price_graph.STILL, [3150]]


def test_new_cards_wait_for_a_few_days(tmp_path):
    late = lambda count: {day: 1000000 + 50000 * i for i, day in enumerate(DATES[-count:])}
    same = {day: 1000000 for day in DATES[-8:]}
    _, read = make(tmp_path, {CARD: {1: late(4), 2: late(5), 3: same}})
    row = read(CARD)["c"][str(CARD)]
    assert row[0] == row[2] == price_graph.FEW and decode(row[1], WINDOW) == late(5)


def test_price_codes_round_like_the_history():
    for value in (1, 40, 999, 1000, 1040, 12300000, 987000000000, 9007199254740991):
        assert abs(price_of(price_graph.price_code(value)) - value) <= value * 0.005
    assert price_graph.price_code(999999) == 4100 and price_graph.price_code(12300000) == 5123


def test_missing_short_or_broken_history_never_stops_the_build(tmp_path, monkeypatch, capsys):
    out = tmp_path / "out"
    assert not price_graph.publish(tmp_path / "missing", out) and not out.exists()
    on, _ = make(tmp_path, {CARD: {1: {day: 100 + i for i, day in enumerate(DATES[:4])}}}, DATES[:4])
    assert not on and not out.exists()
    history(tmp_path / "data", DATES, {CARD: {1: {day: 100 + i for i, day in enumerate(DATES)}}})
    (tmp_path / "data/market/all_card_history/7.json").write_text('{"207":{"1":[["2026-12-30"', "utf-8")
    assert price_graph.publish(tmp_path / "data", out)               # 깨진 묶음 하나는 건너뛰어요
    (tmp_path / "data/market/all_card_history/7.json").write_text('{"207":[1]}', "utf-8")
    assert not price_graph.publish(tmp_path / "data", out) and not out.exists()
    assert "::warning::PRICE GRAPH skipped" in capsys.readouterr().out


def test_switch_turns_off_files_and_screen(tmp_path, monkeypatch):
    history(tmp_path / "data", DATES, {CARD: {1: {day: 100000 + 1000 * i for i, day in enumerate(DATES)}}})
    monkeypatch.setattr(build, "market_period_views", lambda data, market: market)
    out, folder = tmp_path / "site", tmp_path / "site/data/price-graph"
    run = lambda: build.main(["--data", str(tmp_path / "data"), "--out", str(out)])
    page = lambda: re.search(r"<html[^>]*>", (out / "index.html").read_text("utf-8")).group()
    assert json.loads((ROOT / "site/config.json").read_text("utf-8"))["SHOW_PRICE_GRAPH"] is True
    assert run() == 0 and "data-price-graph" in page()
    # 묶음 파일만 있고 전체 목록 파일은 없어요.
    assert {p.name for p in folder.iterdir()} == {f"{i}.json" for i in range(price_graph.FILES)}
    real = json.loads
    monkeypatch.setattr(build.json, "loads", lambda s, *a, **k: {**real(s, *a, **k), "SHOW_PRICE_GRAPH": False}
                        if '"SITE_URL"' in str(s)[:200] else real(s, *a, **k))
    assert run() == 0 and "data-price-graph" not in page() and not folder.exists()


def test_deploys_carry_the_new_builder_and_keep_raw_history_out():
    for name in ("crawl", "news"):
        flow = (ROOT / f".github/workflows/{name}.yml").read_text("utf-8")
        assert re.search(r"(for p in|checkout -q FETCH_HEAD --) site ", flow)
        assert flow.index("build_static_site.sh\n") < flow.index("cp -r data dist/") < flow.index("rm -rf dist/data/market/all_card_history")
