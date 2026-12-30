import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "crawler"))
import fgcrawl  # noqa: E402

FX = HERE / "fixtures"


def test_parse_list_rows():
    rows = fgcrawl.parse_list((FX / "list_rows.html").read_text("utf-8"))
    assert [r["spid"] for r in rows] == [100190042, 886005471]
    m = rows[0]
    assert m["name"] == "마라도나" and m["season"] == "ICONTM"
    assert m["ovr"] == 127 and m["pay"] == 33
    assert m["pos"] == [["CAM", 127], ["CF", 127]]
    assert m["foot"] == {"l": 5, "r": 3, "main": "L"}
    assert m["price"][0] == 85_800_000 and m["price"][12] == 149_000_000_000 and len(m["price"]) == 13
    assert m["score"] == 6.5 and m["games"] == 114
    l = rows[1]
    assert l["foot"]["main"] == "R" and l["price"][0] == 29_600 and l["price"][1] is None
    assert l["score"] is None and l["games"] == 0


def test_parse_list_empty():
    assert fgcrawl.parse_list((FX / "empty.html").read_text("utf-8")) == []


def test_parse_preview():
    d = fgcrawl.parse_preview((FX / "preview.html").read_text("utf-8"), 886005471)
    assert d["name"] == "프랭크 램파드" and d["ovr"] == 114 and d["pay"] == 29
    assert d["pos"] == [["CM", 114], ["CAM", 114]]
    assert d["birth"] == "1978.06.20" and d["height"] == 184 and d["weight"] == 89 and d["body"] == "보통"
    assert d["skill"] == 4 and d["foot"] == {"l": 4, "r": 5, "main": "R"} and d["rep"] == "월드클래스"
    assert d["nation"] == "잉글랜드" and d["nationId"] == 14 and d["teamId"] == 130823 and d["leagueId"] == 2028
    assert d["traits"] == [["커맨더", 59], ["중거리 슛 선호", 16], ["패스 마스터", 27], ["긴 패스 선호", 15], ["플레이 메이커", 18]]
    assert d["summary"] == [["스피드", 108], ["슛", 116], ["패스", 115], ["드리블", 112], ["수비", 96], ["피지컬", 109]]
    assert len(d["stats"]) == 34 and all(v is not None for v in d["stats"].values())
    assert d["stats"]["sprintspeed"] == 108 and d["stats"]["dribbling"] == 111 and d["stats"]["gkpositioning"] == 16
    assert d["clubs"][1] == ["2014 ~ 2015", "맨체스터 시티", 1]
    assert d["adaptation"] == 1          # 데이터센터 기본(n1Grow=0) = 적응도 1단계
    assert fgcrawl.parse_preview((FX / "preview.html").read_text("utf-8"), 886005471, 2)["adaptation"] == 2


class FakeClient:
    """OVR 범위로만 걸러 주는 가짜 데이터센터: 450장(같은 OVR 210장 포함)"""
    def __init__(self):
        self.cards = [(i, 60 + (i % 50)) for i in range(240)] + [(1000 + i, 100) for i in range(210)]
        self.count = 0
        self.bytes = 0

    def post(self, path, form):
        self.count += 1
        lo, hi = int(form["n4OvrMin"]), int(form["n4OvrMax"])
        plo, phi = int(form["n4SalaryMin"]), int(form["n4SalaryMax"])
        blo, bhi = int(form["n4BirthYearMin"]), int(form["n4BirthYearMax"])
        hit = [(s, o) for s, o in self.cards
               if lo <= o <= hi and plo <= (s % 96) + 4 <= phi and blo <= 1950 + (s % 60) <= bhi][:200]
        return "".join(
            f'<div class="tr"><a data-no="{878000000 + s}" class="btn_preview"></a><div class="name">p{s}</div>'
            f'<div class="td td_ar"><span class="pay">{(s % 96) + 4}</span></div>'
            f'<div class="td td_ar "><span><span class="skillData_x"> {o} </span></span></div>'
            f'<div class="td td_ar_bp"><span class="span_bp1" alt="1,000">1</span></div></div>' for s, o in hit)


def test_list_season_partitions_past_cap():
    fc = FakeClient()
    got, complete, trunc = fgcrawl.list_season(fc, 878, time.time() + 60)
    assert complete and trunc == 0
    assert len(got) == 450


def test_store_and_index(tmp_path, monkeypatch):
    monkeypatch.setattr(fgcrawl, "DATA", tmp_path)
    st = fgcrawl.Store(tmp_path)
    for r in fgcrawl.parse_list((FX / "list_rows.html").read_text("utf-8")):
        st.put("list", r)
    st.put("detail", fgcrawl.parse_preview((FX / "preview.html").read_text("utf-8"), 886005471))
    st.save()
    st2 = fgcrawl.Store(tmp_path)
    assert st2.has("list", 100190042) and st2.has("detail", 886005471) and not st2.has("detail", 100190042)
    fgcrawl.cmd_index(st2)
    idx = json.loads((tmp_path / "index.json").read_text("utf-8"))
    assert idx["c"]["100190042"] == [127, "CAM", 33, 85_800_000, 114, 0]
    assert idx["c"]["886005471"][-1] == 1


def test_fetch_traits_parses_new_group():
    class R:  # 데이터센터 검색 화면 일부
        encoding = None
        text = "".join(f"<a onclick=\"DataCenter.SetAbilitySearch('{n}', 'strTrait1'); fn_CheckSearchCount();\">{n}</a>"
                       for n in ["", "크로스 포쳐", "트릭스터", "체이서", "예리한 감아차기", "승부욕"])
    class S:
        def get(self, *a, **k): return R()
    class C: s = S()
    tr = fgcrawl.fetch_traits(C())
    assert tr["new"] == ["크로스 포쳐", "트릭스터", "체이서"] and tr["all"][-1] == "승부욕"


def test_adaptation_rule_matches_datacenter():
    """2026-11-21 실측: 수집 기준 적응도 1, 단계마다 +1"""
    import json
    rule = json.loads((Path(__file__).resolve().parent.parent / "crawler" / "rules" / "adaptation_bonus.json").read_text("utf-8"))
    assert rule["baseLevel"] == 1 and rule["bonusFromBase"] == [None, 0, 1, 2, 3, 4] and rule["verified"] is True


def test_targeted_detail_repair_prioritizes_dr_and_preserves_existing_cards(tmp_path):
    st = fgcrawl.Store(tmp_path)
    ids = [881000001, 881000002, 886000003, 100000004]
    for spid in ids:
        st.put("list", {"spid": spid, "games": 10, "price": [100]})
    st.put("detail", {"spid": ids[0], "stats": {"finishing": 120}})
    class PreviewClient:
        count = 0
        calls = []
        def post(self, path, form):
            self.count += 1
            self.calls.append(form["spid"])
            return (FX / "preview.html").read_text("utf-8")
    c = PreviewClient()
    assert fgcrawl.cmd_detail(c, st, 20, 1, season_ids={881}) == 1
    assert c.calls == [ids[1]]
    assert st.has("detail", ids[0]) and st.has("detail", ids[1])
    assert not st.has("detail", ids[2])
    assert fgcrawl.cmd_detail(c, st, 20, 1, season_ids={881}) == 0


def test_dr_missing_detail_is_prioritized(tmp_path):
    st = fgcrawl.Store(tmp_path)
    for spid in (886000001, 881000002):
        st.put("list", {"spid": spid, "games": 10})
    class PreviewClient:
        count = 0
        def post(self, path, form):
            self.count += 1
            assert form["spid"] == 881000002
            return (FX / "preview.html").read_text("utf-8")
    assert fgcrawl.cmd_detail(PreviewClient(), st, 1, 1) == 1


class FakeClock:
    """Runs the crawl loop without real waiting."""
    def __init__(self):
        self.now, self.rests = 0.0, []

    def time(self):
        return self.now

    def sleep(self, seconds):
        self.rests.append(seconds / 60)
        self.now += seconds

    @staticmethod
    def strftime(_):
        return "00:00:00"


def run_full(tmp_path, monkeypatch, cards, answer, minutes=270):
    """cards: {season: known count}, answer(season, minute) -> cards Nexon returns at that moment."""
    clock, calls = FakeClock(), []
    monkeypatch.setattr(fgcrawl, "time", clock)
    monkeypatch.setattr(fgcrawl, "fetch_seasons", lambda: list(cards))
    store = fgcrawl.Store(tmp_path)
    for season, count in cards.items():
        for n in range(count):
            store.put("list", {"spid": season * 1_000_000 + n, "at": "2026-12-20T05:00:00+09:00", "price": [1], "games": 0})
        store.state["seasons"][str(season)] = "2026-12-20T05:00:00+09:00"

    def list_season(_client, season, _deadline):
        count = answer(season, clock.now / 60)
        clock.now += 60
        calls.append((season, count))
        return {season * 1_000_000 + n: {"spid": season * 1_000_000 + n, "price": [2], "games": 0}
                for n in range(count)}, True, 0

    monkeypatch.setattr(fgcrawl, "list_season", list_season)
    client = type("C", (), {"count": 0, "bytes": 0})()
    fgcrawl.cmd_list(client, store, "full", minutes, full_snapshot=True)
    fresh = sum(r["price"] == [2] for r in store.all("list").values())
    return store, calls, clock, fresh


def test_empty_lists_are_fetched_again_after_a_rest(tmp_path, monkeypatch):
    cards = {season: 100 for season in range(300, 320)}
    # Nexon answers with empty lists from minute 5 to minute 20.
    store, calls, clock, fresh = run_full(tmp_path, monkeypatch, cards,
                                          lambda season, minute: 0 if 5 <= minute < 20 else 100)
    assert fresh == 2000 and store.state["full_at"] and "full_started" not in store.state
    assert clock.rests == [3, 5, 10]          # Waiting, not hammering, while the list stays empty.
    assert len(calls) <= len(cards) + 5


def test_partly_empty_season_is_not_marked_complete(tmp_path, monkeypatch):
    cards = {319: 600, 320: 100, 321: 100}
    seen = []

    def answer(season, _minute):
        seen.append(season)
        return 150 if season == 319 and seen.count(319) == 1 else cards[season]

    store, calls, clock, fresh = run_full(tmp_path, monkeypatch, cards, answer)
    assert [season for season, _ in calls] == [319, 320, 321, 319]
    assert fresh == 800 and clock.rests == [] and store.state["full_at"]


def test_long_outage_leaves_the_day_incomplete_instead_of_partial(tmp_path, monkeypatch, capsys):
    cards = {season: 100 for season in range(300, 320)}
    store, calls, clock, _ = run_full(tmp_path, monkeypatch, cards, lambda season, minute: 0)
    assert not store.state["full_at"] and store.state["full_started"]
    assert len(calls) <= 25 and clock.now <= 270 * 60
    assert "::warning" in capsys.readouterr().out


def test_cards_really_removed_by_nexon_do_not_block_the_day(tmp_path, monkeypatch):
    cards = {season: 500 for season in range(300, 320)}
    cards[320] = 40
    store, calls, clock, _ = run_full(tmp_path, monkeypatch, cards,
                                      lambda season, _: 20 if season == 320 else cards[season])
    assert store.state["full_at"] and calls.count((320, 20)) == fgcrawl.SHORT_TRIES
    assert sum(clock.rests) <= 10


def test_known_cards_forget_cards_missing_for_days(tmp_path):
    store = fgcrawl.Store(tmp_path)
    for n, at in enumerate(["2026-12-20T05:00:00+09:00", "2026-12-21T05:00:00+09:00", "2026-12-10T05:00:00+09:00"]):
        store.put("list", {"spid": 319000000 + n, "at": at})
    assert fgcrawl.known_cards(store) == {319: 2}
    assert not fgcrawl.looks_short(498, 500) and fgcrawl.looks_short(0, 2) and fgcrawl.looks_short(1630, 6291)
