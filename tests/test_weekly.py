from datetime import date
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "crawler"))
import weekly


def match(timestamp, missing=False):
    lineup = [{"spId": 1000000 + i, "spPosition": i, "spGrade": None if missing else 5} for i in range(11)]
    side = {"ouid": "never-store", "nickname": "never-store", "matchDetail": {"matchEndType": 0, "matchResult": "무"},
            "player": lineup + [{"spId": 1000020, "spPosition": 28, "spGrade": 8}]}
    return {"matchDate": timestamp, "matchInfo": [side, side]}


def test_kst_week_boundaries_and_dedup(tmp_path):
    before = weekly.clean_match(match("2026-12-06T14:59:59Z", missing=True))
    after = weekly.clean_match(match("2026-12-06T15:00:00Z"))
    assert before["date"] == "2026-12-06"
    assert after["date"] == "2026-12-07"
    assert "never-store" not in str(before)
    assert weekly.last_week(date(2026, 12, 7)) == (date(2026, 11, 30), date(2026, 12, 6))
    today = date(2026, 12, 7)
    weekly.record(tmp_path, {"example": before}, today)
    weekly.record(tmp_path, {"example": before, "next": after}, today)
    cache = weekly.load(tmp_path / "weekly-samples.json", {})
    assert cache["daily"]["2026-12-06"]["dedup"] == ["example"]
    assert "lineups" not in cache["daily"]["2026-12-06"]["positions"]
    weekly.publish(tmp_path, today)
    path = tmp_path / "weekly/2026-11-30.json"
    report = weekly.load(path, {})
    assert report["matches"] == 1 and report["lineups"] == 2
    assert report["gradesKnown"] == 0 and report["popular"] == []
    assert report["index"] is None and report["up"] == []
    weekly.publish(tmp_path, date(2026, 12, 8))
    assert weekly.load(path, {}) == report


def test_minimum_sample_and_no_substitutes():
    sample = weekly.clean_match(match("2026-12-06T09:00:00"))
    days = weekly.combine_days({}, {str(i): sample for i in range(20)}, "2026-11-30", "2026-12-06")
    summary = weekly.summarize(days, "2026-11-30", "2026-12-06", {}, {})
    assert len(summary["positions"]) == 11
    assert summary["grades"] == [{"grade": 5, "n": 440, "pct": 100.0}]
    assert summary["popular"][0]["pct"] == 100
