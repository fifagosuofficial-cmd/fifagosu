import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "crawler"))
import manager_rankers as mr

spec = importlib.util.spec_from_file_location("build_for_managers", ROOT / "site/build.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)

ROW = """<div class="tr"><span class="td rank_no">{rank}</span><span class="td rank_coach"><span class="coach_wrap"><span class="name" data-sn="1">{name}</span></span>
<span class="price" title="155,379,533,330">1,553억 7,953만</span></span><span class="td rank_r_win_point">4461.67</span>
<span class="td rank_before"><span class="top">46.8%</span><span class="bottom">502 <em>|</em> 103 <em>|</em> 468</span></span>
<span class="td team_color"><span class="ico_rank"><img src="https://x/l1.png"></span><span class="name"><span class="inner">아스널 <small>(11명)</small></span></span></span>
<span class="td formation">4-1-2-3</span></div>"""


def page(*rows):
    return '<p>2027-01-02 22:00:00</p><div class="datacenter_rank_list"><div class="tbody">' + "".join(ROW.format(rank=r, name=n) for r, n in rows) + "</div></div>"


def test_rank_page_is_parsed():
    at, rows, crests = mr.parse_page(page((1, "가나"), (2, "다라")))
    assert at == "2027-01-02 22:00:00" and crests == {"아스널": "https://x/l1.png"}
    assert rows[0] == [1, "가나", 15537953, 4461.67, 502, 103, 468, "아스널", 11, "4-1-2-3"]


def test_targets_keep_the_top_of_every_team():
    rows = [[i + 1, f"n{i}", 0, 0, 0, 0, 0, "A" if i % 10 else "B", 11, ""] for i in range(400)]
    names = mr.targets(rows, team_top=5, overall=10)
    assert names[:10] == [f"n{i}" for i in range(10)] and "n40" in names and "n50" not in names and "n11" not in names


class Fake:
    def __init__(self, sides): self.sides, self.calls = sides, []
    def get(self, url, params, timeout):
        self.calls.append(url)
        body = {"ouid": "me", "matches": ["m1"]} if url.endswith("/summary") else [{"matchType": 52, "matchDate": "2027-01-02T10:00:00", "matchInfo": self.sides}]
        return type("R", (), {"status_code": 200, "ok": True, "json": lambda s: body})()


def side(ouid, first=100000001):
    spots = [0, 3, 4, 6, 7, 10, 13, 15, 17, 18, 19]
    return {"ouid": ouid, "player": [{"spPosition": p, "spId": first + i, "spGrade": 8} for i, p in enumerate(spots)] + [{"spPosition": 28, "spId": 5, "spGrade": 1}]}


def test_lineups_are_collected_without_account_ids():
    state = {}
    assert mr.collect_lineups(Fake([side("me"), side("you", 200000001)]), ["가나"], state, 10, pause=0) == 1
    assert len(state["items"]["가나"]["p"]) == 11 and len(state["seen"]) == 1
    assert "you" not in json.dumps(state) and "ouid" not in json.dumps(state)
    assert mr.lineup({"player": [{"spPosition": 0, "spId": 1, "spGrade": 1}]}) is None


def test_site_data_has_ranks_team_usage_and_squads(tmp_path):
    def put(name, value):
        path = tmp_path / "data" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, ensure_ascii=False), "utf-8")
    me = mr.lineup(side("me"))
    put("manager/ranks.json", {"at": "2027-01-02 22:00:00", "crests": {"아스널": "https://x/l1.png"}, "rows": [[1, "가나", 15537953, 4461.67, 5, 1, 4, "아스널", 11, "4-1-2-3"], [2, "다라", 10, 4400.0, 5, 1, 4, "첼시", 11, "4-1-2-3"]]})
    put("manager/lineups.json", {"updated": "2027-01-02T22:30:00+09:00", "items": {"가나": {"at": "2027-01-02T10:00:00", "p": me}}, "seen": {"ab": {"at": "2027-01-02T10:00:00", "p": me}}})
    cards = {100000001 + i: {"name": f"선수{i}", "season": "AA", "pay": 20, "prices": [10 ** 8] * 13, "teams": {1}, "traits": ["2개의 심장", "강철몸"]} for i in range(11)}
    got = build.manager_data(tmp_path / "data", tmp_path / "out", cards, {1: {"id": 1, "name": "아스널"}})
    assert got == {"ranks": 2, "squads": 1, "teams": 1}
    base = tmp_path / "out/assets/managers"
    ranks = json.loads((base / "ranks.json").read_text("utf-8"))
    assert ranks["teams"] == ["아스널", "첼시"] and ranks["rows"][0][-1] == 1 and ranks["rows"][1][-1] == 0
    team = json.loads((base / "team/1.json").read_text("utf-8"))
    assert team["tiers"] == [2, 0, 0, 0, 0] and team["squads"][0]["name"] == "가나" and team["squads"][0]["total"] == 110000
    assert ["CAM", 0, 2] in team["seats"] and ["LM", 0, 2] not in team["seats"]
    assert ["CAM", 100000010, 0, 2, 8] in team["use"] and team["cards"]["100000010"][3] == ["2개의 심장"]
    shard = json.loads((base / "squads/1.json").read_text("utf-8"))
    assert shard["items"]["가나"]["p"][0][3] == 10000 and shard["items"]["가나"]["p"][0][4] is None and shard["cards"]["100000001"][4] is None


def test_official_mode_uses_its_own_match_type_files_and_roles(tmp_path):
    assert mr.MODES["official"] == ("1vs1", 50, "official-")
    state = {}
    assert mr.collect_lineups(Fake([side("me"), side("you")]), ["가나"], state, 10, pause=0, matchtype=50) == 1
    assert "p" not in state["items"]["가나"] and not state["seen"]  # 감독모드 경기는 섞이지 않아요
    folder = tmp_path / "data/manager"
    folder.mkdir(parents=True)
    me = mr.lineup(side("me"))
    (folder / "official-ranks.json").write_text(json.dumps({"rows": [[1, "가나", 5, 1.0, 1, 0, 0, "아스널", 11, "4-3-3"]]}), "utf-8")
    (folder / "official-lineups.json").write_text(json.dumps({"items": {"가나": {"at": "2027-01-02T10:00:00", "p": me}}}), "utf-8")
    cards = {100000001 + i: {"name": f"선수{i}", "season": "AA", "pay": 20, "prices": [10 ** 8] * 13, "teams": {1}, "traits": []} for i in range(11)}
    assert build.manager_data(tmp_path / "data", tmp_path / "out", cards, {1: {"id": 1, "name": "아스널"}}, True) == {"ranks": 1, "squads": 1, "teams": 1}
    use = json.loads((tmp_path / "out/assets/managers/official/team/1.json").read_text("utf-8"))["use"]
    assert {u[0] for u in use} == {"GK", "RB", "CB", "LB", "CDM", "CM", "CAM"}


def test_missing_manager_data_still_builds(tmp_path):
    assert build.manager_data(tmp_path, tmp_path / "out", {}, {}) == {"ranks": 0, "squads": 0, "teams": 0}


def test_slot_ovr_uses_listed_position_then_the_shared_formula():
    formulas = build.slot_formulas()
    assert {"CB", "FB", "CDM", "CM", "CAM", "WM", "ST", "CF", "WG"} <= set(formulas) and abs(sum(formulas["ST"].values()) - 1) < .03
    card = {"pos": {"ST": 120}, "stats": {k: 100 for f in formulas.values() for k in f}}
    assert build.slot_base(card, 25, formulas) == 120 and build.slot_base(card, 18, formulas) in (99, 100)
    assert build.slot_base({"pos": {"ST": 120}, "stats": {}}, 18, formulas) is None


def test_collection_stops_at_its_time_budget_and_keeps_what_it_has():
    state = {"items": {"다라": {"p": [1]}}}
    assert mr.collect_lineups(Fake([side("me"), side("you")]), ["가나"], state, 10, pause=0, minutes=-1) == 0
    assert state["items"]["다라"] == {"p": [1]}
