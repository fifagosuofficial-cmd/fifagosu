import json
import lzma
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "crawler"))
import derive  # noqa: E402
import fg_index  # noqa: E402
import price_archive  # noqa: E402


def put(root, name, value):
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value), encoding="utf-8")


def store(root, dates, cards):
    put(root, "market/all_card_history_dates.json",
        {"basis": "full-list-snapshots", "dates": dates, "counts": [len(cards)] * len(dates)})
    shards = {}
    for card, grades in cards.items():
        shards.setdefault(int(card) % 200, {})[card] = grades
    for shard, rows in shards.items():
        put(root, f"market/all_card_history/{shard}.json", rows)


def remote_repo(tmp_path):
    remote = tmp_path / "remote.git"
    subprocess.run(["git", "init", "-q", "--bare", str(remote)], check=True)
    subprocess.run(["git", "-C", str(remote), "config", "uploadpack.allowFilter", "true"], check=True)
    return remote


def show(remote, name):
    return subprocess.run(["git", "-C", str(remote), "show", f"price-history:{name}"],
                          check=True, capture_output=True).stdout


def listing(remote):
    out = subprocess.run(["git", "-C", str(remote), "ls-tree", "-r", "--name-only", "price-history"],
                         check=True, capture_output=True, text=True).stdout
    return out.split()


def test_archive_backfills_then_adds_only_new_days_and_never_loses_old_ones(tmp_path):
    data, remote = tmp_path / "data", remote_repo(tmp_path)
    url = remote.as_uri()
    store(data, ["2026-12-30", "2026-12-31"], {
        "200000002": {"1": [["2026-12-30", 1200], ["2026-12-31", 1300]], "13": [["2026-12-31", 99000]]},
        "100000001": {"1": [["2026-12-29", 5], ["2026-12-31", 1000]]},
    })
    assert price_archive.archive(data, url) == ["2026-12-30", "2026-12-31"]
    assert price_archive.archive(data, url) == []
    text = lzma.decompress(show(remote, "2026/12/2026-12-31.csv.xz")).decode()
    assert text == ("spid,g1,g2,g3,g4,g5,g6,g7,g8,g9,g10,g11,g12,g13\n"
                    "100000001,1000,,,,,,,,,,,,\n200000002,1300,,,,,,,,,,,,99000\n")

    # The working window moved on; archived days stay untouched and only the new day is added.
    before = show(remote, "2026/12/2026-12-30.csv.xz")
    store(data, ["2027-01-01"], {"100000001": {"1": [["2027-01-01", 1100]]}})
    assert price_archive.archive(data, url) == ["2027-01-01"]
    assert listing(remote) == ["2026/12/2026-12-30.csv.xz", "2026/12/2026-12-31.csv.xz",
                               "2027/01/2027-01-01.csv.xz", "README.md"]
    assert show(remote, "2026/12/2026-12-30.csv.xz") == before


def test_archive_ignores_partial_history_and_reports_empty_days(tmp_path):
    data, remote = tmp_path / "data", remote_repo(tmp_path)
    assert price_archive.archive(data, remote.as_uri()) == []
    store(data, ["2026-12-31"], {"100000001": {"1": [["2026-12-30", 1000]]}})
    with pytest.raises(RuntimeError, match="2026-12-31"):
        price_archive.archive(data, remote.as_uri())


def test_recent_loader_keeps_every_day_the_site_compares(tmp_path):
    dates = [f"2026-12-{day:02d}" for day in range(1, 31)]
    store(tmp_path, dates, {
        "100000001": {"1": [[day, 1000 + i] for i, day in enumerate(dates)]},
        "100000201": {"1": [["2026-12-01", 10], ["2026-12-02", 20], ["2026-12-03", 30], ["2026-12-30", 40]]},
    })
    recent = fg_index.load_recent(tmp_path, dates)
    assert [day for day, _ in recent["100000001"]["1"]] == dates[19:]
    # Sparse cards keep three valid prices so ranking eligibility does not change.
    assert recent["100000201"]["1"] == [("2026-12-02", 20), ("2026-12-03", 30), ("2026-12-30", 40)]
    # After a long outage the previous snapshot is still available for the daily comparison.
    assert fg_index.recent_cutoff(["2026-11-01", "2026-12-30"]) == "2026-11-01"


def test_working_window_is_bounded_but_covers_the_longest_comparison(tmp_path):
    assert max(derive.DIAG_TREND_DAYS) < derive.MARKET_KEEP_DAYS <= 45
    dates = [f"2026-{month:02d}-{day:02d}" for month in (10, 11) for day in range(1, 31)]
    store(tmp_path, dates, {"100000001": {"1": [[day, 1000] for day in dates]}})
    put(tmp_path, "state.json", {"full_at": "2026-12-01T05:00:00+09:00", "full_snapshot_date": "2026-12-01"})
    put(tmp_path, "list/1.json", {"100000001": {"at": "2026-12-01T04:00:00+09:00", "price": [1100] * 13}})
    result = derive.step_market_history(tmp_path, "2026-12-01")
    rows = json.loads((tmp_path / "market/all_card_history/1.json").read_text())["100000001"]["1"]
    assert result["market_history_days"] == derive.MARKET_KEEP_DAYS
    assert len(rows) <= derive.MARKET_KEEP_DAYS and rows[-1] == ["2026-12-01", 1100]


def test_workflows_archive_prices_and_keep_raw_history_off_the_site():
    crawl = (ROOT / ".github/workflows/crawl.yml").read_text(encoding="utf-8")
    assert crawl.index("python crawler/fgcrawl.py daily") < crawl.index("python crawler/price_archive.py data")
    assert "steps.price_archive.outcome == 'failure'" in crawl
    for name in ("crawl.yml", "news.yml", "adsense-validation.yml"):
        flow = (ROOT / ".github/workflows" / name).read_text(encoding="utf-8")
        assert flow.index("cp -r data dist/") < flow.index("rm -rf dist/data/market/all_card_history")
