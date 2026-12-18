
import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "crawler"))
from event_calendar import collect, detail_dates, official_url, parse_list
from meta_lab import build_payload, compact_match, save_samples, gold_traits, official_windows
from meta_rank import parse_rank
from meta_traits import normalize
import manager_traits
from manager_traits import gold_selections, latest_side, matching_slot, starting_lineup


EVENT = """
<div class="content event"><div class="list_wrap"><div class="tr">
<a href="https://events.fconline.nexon.com/example?utm_source=list">
<span class="subject"><span class="txt">스쿼드 챌린지</span>새 글</span>
<span class="date">2026-12-26 ~ 2027-01-06</span>
</a></div></div></div>
"""
DETAIL = '''<meta name="description" content="이벤트 기간 2026.12.26(토) ~ 1.2(토) 23:59 | 보상 수령 기간 ~ 1.6(수) 23:59">'''


def test_official_event_and_year_boundary():
    row, = parse_list(EVENT)
    assert row["title"] == "스쿼드 챌린지"
    assert row["type"] == "play"
    assert row["url"].endswith("/example")
    assert detail_dates(DETAIL, row) == {
        "end": "2027-01-02", "endTime": "23:59", "reward": "2027-01-06", "rewardTime": "23:59",
    }
    assert detail_dates('<meta name="description" content="보상은 1.6 지급">', row) == {}
    assert official_url("https://nexon.com.attacker.example/demo") is None


def test_calendar_refresh_keeps_verified_dates():
    class HTTP:
        def get(self, url):
            if "list" in url:
                return EVENT
            if self.failed:
                raise TimeoutError()
            return DETAIL

    http = HTTP()
    http.failed = False
    first = collect(http, {}, dt.datetime(2026, 12, 27))
    http.failed = True
    latest = collect(http, first, dt.datetime(2026, 12, 30))
    assert latest["items"][0]["reward"] == "2027-01-06"
    assert latest["items"][0]["end"] == "2027-01-02"


def test_match_unique_kst_windows_and_missing_fields(tmp_path):
    def side(result):
        return {"matchDetail": {"matchEndType": 0, "matchResult": result},
                "player": [{"spPosition": p, "spId": 100000000 + p,
                            "status": {"dribbleTry": 2, "dribbleSuccess": 1}}
                           for p in (0, 3, 4, 6, 7, 9, 11, 17, 18, 19, 25)],
                "shoot": {"goalInPenalty": 1, "goalOutPenalty": 0,
                          "shootInPenalty": 4, "shootOutPenalty": 2}}

    match = {"matchId": "raw-id", "matchDate": "2026-12-08T17:00:00", "matchType": 50,
             "matchInfo": [side("승"), side("패")]}
    match["matchInfo"][1]["shoot"] = {}
    match["matchInfo"][0]["shootDetail"] = [
        {"type": 3, "result": 3, "goalTime": 1300, "inPenalty": True},
        {"type": 1, "result": 1, "goalTime": 1000},
        {"type": 9, "result": 3, "goalTime": (4 << 24) + 100},
    ]
    key, row = compact_match(match, "50")
    assert row["day"] == "2026-12-09"
    assert compact_match(match, "52") is None
    assert "raw-id" not in key
    for _ in range(2):
        save_samples(tmp_path, {key: row}, now=dt.datetime(2026, 12, 10))
    data = build_payload(tmp_path, dt.date(2026, 12, 10))
    current = data["modes"]["50"]["current"]
    assert current["matches"] == 1
    assert current["formations"] == [{"label": "4-2-3-1", "value": 2, "total": 2, "wins": 1}]
    assert current["goalTeams"] == 1
    assert data["modes"]["50"]["finish"]["before"] == [{"label": "박스 안 헤더", "shots": 1, "goals": 1}]
    assert current["attack"] == {"distanceTeams": 1, "dribbleTeams": 2, "outside": 2,
                                 "shots": 6, "outsideGoals": 0, "dribbles": 44, "dribbleSuccess": 22}
    assert current["daily"][-1]["shots"] == 6
    assert current["daily"][-2]["distanceTeams"] == 0
    assert "players" not in current and "seasons" not in current
    assert current["goalTypes"] == [{"label": "헤더", "value": 1, "total": 1}]
    assert data["modes"]["52"]["current"]["matches"] == 0


def test_rank_snapshot_counts_reported_colors_only():
    html = """
    <div class="datacenter_rank_list"><div class="tbody"><div class="tr">
    <span class="rank_coach"><span class="name">구단주</span></span>
    <span class="team_color"><span class="inner">아스널 <small>(11명)</small></span></span>
    <span class="td formation">4-2-3-1</span></div></div></div>
    <p>2026-12-10 09:00:00 기준</p>
    """
    result, seeds = parse_rank(html)
    assert result["at"] == "2026-12-10T09:00:00+09:00"
    assert result["teams"] == [{"label": "아스널", "value": 1, "total": 1}]
    assert seeds == ["구단주"]

def test_trait_rank_retains_source_counts_and_empty_grades():
    row = {"name": "낮은 슛", "count": 214, "ratio": 0.2561}
    result = normalize({"updatedate": "2026-12-10T10:00:00+09:00", "TraitList_5": [],
                        "TraitList_8": [row, {**row, "ratio": 1.5}], "TraitList_11": []})
    assert result["grades"]["8"] == [{"label": "낮은 슛", "count": 214, "ratio": 0.2561, "description": ""}]
    assert result["grades"]["11"] == []


def test_gold_traits_skip_generic_and_coach_slots():
    raw = {"ST": {"updated": "2026-12-10T10:00:00+09:00", "grades": {
        "5": [{"label": "예리한 감아차기", "count": 1000}],
        "8": [{"label": "라인 브레이커", "count": 211}],
        "11": [{"label": "근거리 슛 향상", "count": 1500}],
    }}}
    assert gold_traits(raw)["ST"]["rows"] == [{"label": "라인 브레이커", "count": 211}]


def test_official_rates_weight_attempts_and_omit_patch_day():
    def day(date, count, inside):
        return {"day": date, "count": count, "inside": inside, "outside": [2, 1], "heading": [1, 0]}

    rows = [day("2026-12-08", 100, [5, 2]), day("2026-12-09", 200, [2, 1]),
            day("2026-12-10", 100, [4, 3]), day("2026-12-11", 300, [5, 3])]
    before = official_windows(rows, dt.date(2026, 12, 11))
    assert before["phase"] == "before"
    assert before["current"]["records"] == 300
    assert before["current"]["rates"]["inside"] == 44.4
    after = official_windows(rows, dt.date(2026, 12, 12))
    assert after["phase"] == "after"
    assert after["current"]["records"] == 300
    assert after["current"]["rates"]["inside"] == 60

def test_manager_traits_use_matched_starters_and_gold_slot_only():
    positions = (0, 3, 4, 6, 7, 10, 13, 15, 23, 25, 27)
    lineup = starting_lineup({"player": [{"spId": i + 1000, "spGrade": 8, "spPosition": pos}
                                         for i, pos in enumerate(positions)]})
    assert len(lineup) == 11
    team = [{"spid": i + 1000, "buildUp": 8, "state": 1, "traits": [13, 52, 0]} for i in range(11)]
    team.append({"spid": 2000, "buildUp": 8, "state": 0, "traits": [13, 63, 0]})
    payload = {"ResultCode": 1, "ResultData": {"Squadinfo": {"players": team}}}
    verified = matching_slot(payload, lineup)
    team[1]["traits"] = [63, 13, 0]
    team[2]["traits"] = [13, -1, 0]
    assert len(gold_selections(verified, lineup)) == 10
    assert ("RB", "스피드스터") in gold_selections(verified, lineup)
    assert ("ST", "라인 브레이커") in gold_selections(verified, lineup)
    team[3]["buildUp"] = 9
    assert matching_slot(payload, lineup) is None


def test_manager_traits_verify_most_recent_match_division_and_age():
    now = dt.datetime.fromisoformat("2026-12-10T18:00:00+09:00")
    side = {"ouid": "A", "division": 900, "matchDetail": {"matchEndType": 0}}
    match = {"matchType": 52, "matchDate": "2026-12-10T06:00:00", "matchInfo": [side]}
    assert latest_side([match], "A", 900, now) == side
    assert latest_side([match], "A", 800, now) is None
    assert latest_side([{**match, "matchDate": "2026-11-20T06:00:00"}], "A", 900, now) is None

def test_manager_trait_sampling_spans_rank_quarters(monkeypatch):
    def page(client, division, number):
        size = 20 if division == 800 else 6980
        rows = [(str(number), str(i)) for i in range((number - 1) * 20, number * 20)]
        return size, rows

    monkeypatch.setattr(manager_traits, "rank_page", page)
    now = dt.datetime.fromisoformat("2026-12-10T16:00:00+09:00")
    ranked, rows = manager_traits.rankers(None, 900, now)
    assert ranked == 6980
    assert len(rows) == len(set(rows)) == 40
    assert len({page for page, _ in rows}) == 4
    assert min(int(x[1]) for x in rows) < 1745
    assert max(int(x[1]) for x in rows) > 5235
    ranked, rows = manager_traits.rankers(None, 800, now)
    assert ranked == len(rows) == 20


def test_meta_lab_readability_structure():
    from pathlib import Path
    root = Path(__file__).resolve().parents[1] / "site"
    template = (root / "templates/meta-lab.html").read_text()
    css = (root / "assets/css/meta-lab.css").read_text()
    script = (root / "assets/js/meta-lab.js").read_text()
    for fragment in ("lab-masthead", "lab-facts", "lab-jump", "attack-title", "traits-title", "detail-title"):
        assert fragment in template
    assert 'data-theme="dark"' in css and "@media(max-width:540px)" in css
    assert "lab-ranked-name" in script and "lab-legend-before" in script
    assert "lab-empty" in script and "finishMinimum" in script


def test_initial_lab_matches_thresholds_and_renders_public_data(tmp_path):
    import importlib.util
    from jinja2 import Environment, FileSystemLoader, StrictUndefined
    from bs4 import BeautifulSoup
    root = Path(__file__).resolve().parents[1]
    spec = importlib.util.spec_from_file_location("site_build_lab_initial", root / "site/build.py")
    build = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(build)
    payload = build_payload(tmp_path, dt.date(2026, 12, 18))
    initial = build.initial_lab(payload)
    assert not initial["rows"]
    mode = payload["modes"]["50"]
    mode["current"].update(matches=payload["minimum"], goals=[{"label":"박스 안","value":3,"total":4}])
    mode["finish"].update(matches=payload["minimum"], rows=[
        {"label":"감아차기","shots":1000,"goals":587},
        {"label":"헤더","shots":1000,"goals":250},
        {"label":"표본 미달","shots":1,"goals":1},
    ])
    initial = build.initial_lab(payload)
    assert initial["rows"][0]["label"] == "감아차기"
    assert len(initial["rows"]) == 2
    env = Environment(loader=FileSystemLoader(root / "site/templates"), undefined=StrictUndefined, autoescape=True)
    module = env.get_template("_lab_initial.html").module
    html = str(module.attack(initial)) + str(module.goals(initial))
    doc = BeautifulSoup(html, "html.parser")
    assert doc.select_one(".finish-table tbody tr").get_text(" ",strip=True).find("58.7%") >= 0
    assert "표본 미달" not in html and "75.0%" in html
    mode["finish"].update(matches=0,beforeMatches=payload["minimum"],before=[{"label":"패치 전","shots":1000,"goals":500}])
    initial = build.initial_lab(payload)
    assert initial["historical"] and initial["rows"][0]["label"] == "패치 전"


def test_initial_calendar_preserves_real_event_dates_and_rewards():
    import importlib.util
    root = Path(__file__).resolve().parents[1]
    spec = importlib.util.spec_from_file_location("site_build_calendar_initial", root / "site/build.py")
    build = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(build)
    data = {"updated": "2026-12-18T10:00:00+09:00", "items": [
        {"title":"테스트 일정","url":"https://events.fconline.nexon.com/example",
         "type":"play","start":"2026-12-15","end":"2026-12-20","reward":"2026-12-21","rewardTime":"23:59"},
        {"title":"다음 달","url":"https://events.fconline.nexon.com/next",
         "start":"2027-01-01","end":"2027-01-02","type":"play"},
    ]}
    initial = build.initial_calendar(data, dt.date(2026,12,18))
    assert len(initial["days"]) == 31 and initial["offset"] == 1
    assert initial["count_label"] == "2건"
    assert initial["agenda"][0]["duration"] == "2026.12.15 ~ 2026.12.20"
    assert initial["agenda"][1]["duration"] == "2026.12.21 23:59"
    assert initial["days"][17]["regular"] == 1 and initial["days"][20]["rewards"] == 1
    assert build.initial_calendar({}, dt.date(2026,12,18))["agenda"] == []
