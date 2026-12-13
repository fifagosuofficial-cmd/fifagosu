import datetime as dt
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "crawler"))
import fixtures  # noqa: E402


def _ev(i, when, home, away, state="pre", hs="0", as_="0", name=None):
    st = {"state": state, "completed": state == "post"}
    if name:
        st["name"] = name
    return {"id": str(i), "date": when, "status": {"type": st}, "competitions": [{"competitors": [
        {"homeAway": "home", "score": hs, "team": {"displayName": home, "shortDisplayName": home}},
        {"homeAway": "away", "score": as_, "team": {"displayName": away, "shortDisplayName": away}}]}]}


def test_parse_converts_to_kst_and_korean_names():
    rows = fixtures.parse_events({"events": [
        _ev(1, "2026-12-13T14:00Z", "Arsenal", "AFC Bournemouth"),
        _ev(2, "2026-12-12T17:30Z", "Manchester City", "Chelsea", "post", "3", "3"),
        _ev(3, "2026-12-13T19:00Z", "Some FC", "Other FC", name="STATUS_POSTPONED"),
    ]}, "EPL")
    assert rows[0] == {"id": "1", "league": "EPL", "date": "2026-12-13", "time": "23:00", "home": "아스널", "away": "본머스", "state": "pre"}
    assert rows[1]["date"] == "2026-12-13" and rows[1]["time"] == "02:30" and rows[1]["score"] == "3 - 3" and rows[1]["state"] == "post"
    assert rows[2]["state"] == "off" and "score" not in rows[2] and rows[2]["home"] == "Some FC"


def test_parse_skips_malformed_events():
    assert fixtures.parse_events({"events": [{"id": "x"}, {"date": "bad"}]}, "EPL") == []
    assert fixtures.parse_events(None, "EPL") == []


def test_collect_filters_dates_dedupes_and_survives_failures():
    calls = []

    def get(url, params):
        calls.append((url, params["dates"]))
        if "kor.1" in url:
            raise RuntimeError("down")
        if "eng.1" in url:
            return {"events": [_ev(1, "2026-12-13T14:00Z", "Arsenal", "Everton"), _ev(9, "2026-12-30T14:00Z", "Arsenal", "Chelsea")]}
        return {"events": []}

    data = fixtures.collect(dt.date(2026, 12, 13), get=get)
    assert data["dates"] == ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15"]
    assert [m["id"] for m in data["matches"]] == ["1"]
    assert data["failed"] == ["K"]
    assert [l["key"] for l in data["leagues"]] == ["EPL", "LL", "BL", "SA", "L1", "UCL", "UEL", "UECL", "K"]
    assert sum(1 for u, _ in calls if "kor.1" in u) == 2


def test_build_uses_saved_fixtures_without_network(tmp_path, monkeypatch):
    sys.path.insert(0, str(ROOT / "site"))
    import build
    import json
    monkeypatch.setenv("FG_FIXTURES_LIVE", "0")
    monkeypatch.setenv("FG_KLEAGUE", "0")
    assert build.load_fixtures(tmp_path, "2026-12-13") is None
    saved = {"leagues": [{"key": "EPL", "chip": "EPL", "name": "프리미어리그"}], "dates": ["2026-12-13"], "matches": []}
    (tmp_path / "fixtures.json").write_text(json.dumps(saved), encoding="utf-8")
    assert build.load_fixtures(tmp_path, "2026-12-13") == saved


def test_kleague_parse_and_collect():
    import datetime as dt
    import fixtures as f
    pay = {"data": {"clubList": [{"teamId": "K03", "teamName": "포항 스틸러스"}],
                    "scheduleList": [
                        {"year": 2027, "leagueId": 1, "gameId": 1, "gameDate": "2027.03.01", "gameTime": "14:00",
                         "endYn": "N", "homeTeam": "K03", "awayTeam": "K04", "awayTeamName": "제주"},
                        {"year": 2027, "leagueId": 1, "gameId": 2, "gameDate": "2027.04.20", "gameTime": "19:30",
                         "endYn": "Y", "homeTeam": "K04", "awayTeam": "K03", "homeGoal": 2, "awayGoal": 0},
                        {"gameDate": "garbage"}]}}
    rows = f.parse_kleague(pay)
    assert [r["league"] for r in rows] == ["K", "K"]
    assert rows[0]["home"] == "포항 스틸러스" and rows[0]["away"] == "제주" and rows[0]["state"] == "pre"
    assert rows[0]["hl"].endswith("emblem_K03.png")
    assert rows[1]["state"] == "post" and rows[1]["score"] == "2 - 0"
    got = f.collect_kleague(dt.date(2027, 2, 24), dt.date(2027, 3, 21), post=lambda url, body: pay)
    assert [r["id"] for r in got] == ["2027-1-1"]

    def boom(url, body):
        raise RuntimeError("down")
    assert f.collect_kleague(dt.date(2027, 2, 24), dt.date(2027, 3, 21), post=boom) is None
