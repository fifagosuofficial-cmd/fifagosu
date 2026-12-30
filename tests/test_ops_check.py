"""고장 알림의 판단 기준과 문장. 네트워크는 쓰지 않아요."""
import datetime as dt
import importlib.util
import json
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("ops_check", ROOT / "tools/ops_check.py")
ops = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ops)

D = dt.date
TODAY = D(2027, 1, 23)          # 토요일
BANNED = re.compile("workflow_dispatch|cron|branch|API 응답|스냅샷|D1|토큰")


def dates(last, n=10, skip=()):
    days = [last - dt.timedelta(days=i) for i in range(n)][::-1]
    return [str(d) for d in days if d not in skip]


def test_normal_days_are_silent():
    assert ops.price_issue(TODAY, TODAY, TODAY, True, False) is None
    assert ops.price_issue(D(2027, 1, 22), D(2027, 1, 22), TODAY, False, False) is None      # 아침에는 어제 시세면 정상
    assert ops.price_issue(D(2027, 1, 22), D(2027, 1, 22), TODAY, True, True) is None        # 수집이 아직 도는 중
    assert ops.short_issue({"dates": dates(TODAY), "counts": [94055] * 9 + [94051]}, TODAY) is None
    assert ops.deploy_issue(["ok"], TODAY) is None and ops.deploy_issue([], TODAY) is None
    assert ops.page_issue([], TODAY) is None and ops.idle_issue(D(2026, 12, 31), TODAY) is None
    assert ops.off_issues([("crawl.yml", "crawl-and-deploy", "active"), ("probability-health.yml", "x", "disabled_manually")], TODAY) == []


def test_missing_prices_are_told_once_then_every_third_day():
    last = D(2027, 1, 21)
    steps = [(D(2027, 1, 22), True), (D(2027, 1, 23), False), (D(2027, 1, 23), True), (D(2027, 1, 24), False), (D(2027, 1, 24), True), (D(2027, 1, 25), False)]
    found = [ops.price_issue(last, last, day, evening, False) for day, evening in steps]
    assert "오늘 시세를 다 모으지 못했어요" in found[0]["text"] and "어제 시세가 보여요" in found[0]["text"]
    assert "어제 시세를 다 모으지 못했어요" in found[1]["text"] and "그저께 시세가 보여요" in found[1]["text"]
    keys = [f["key"] for f in found]
    assert len(set(keys[:4])) == 1 and keys[4] != keys[0] and keys[5] == keys[4]             # 사흘째 저녁에만 다시 알려요
    assert "3일째" in found[4]["text"] and "1월 21일" in found[4]["text"]


def test_collected_but_not_uploaded_is_a_different_message():
    issue = ops.price_issue(D(2027, 1, 21), TODAY, TODAY, True, False)
    assert issue["key"].startswith("price-upload") and "못 올렸어요" in issue["text"]


def test_short_day_uses_the_crawler_rule():
    source = (ROOT / "crawler/fgcrawl.py").read_text("utf-8")
    assert f"SHORT_MIN = {ops.SHORT_MIN} " in source and f"SHORT_RATE = {ops.SHORT_RATE}\n" in source
    issue = ops.short_issue({"dates": dates(TODAY), "counts": [94055] * 9 + [67337]}, TODAY)
    assert "94,055장 중 67,337장" in issue["text"] and issue["key"] == "short:2027-01-23"
    assert ops.looks_short(93114, 94055) and not ops.looks_short(93115, 94055)


def run(conclusion, **steps):
    return {"conclusion": conclusion}, [{"steps": [{"name": k, "conclusion": v} for k, v in steps.items()]}]


def test_deploy_state_reads_the_upload_step_not_the_run_result():
    archive_failed = run("failure", **{"Cloudflare Pages 배포": "success", "시세 장기 보관 결과 확인": "failure"})
    assert ops.deploy_state(*archive_failed) == "ok"
    assert ops.deploy_state(*run("failure", **{"배포 폴더 만들기": "failure", "Cloudflare Pages 배포": "skipped"})) == "broken"
    assert ops.deploy_state(*run("failure", **{"Deploy to Cloudflare Pages": "failure"})) == "broken"
    assert ops.deploy_state(*run("failure", **{"수집": "failure"})) == "other"
    assert ops.deploy_state({"conclusion": "cancelled"}, []) == "skip"
    assert ops.deploy_issue(["broken", "ok"], TODAY) and ops.deploy_issue(["skip", "broken"], TODAY) and ops.deploy_issue(["other", "other"], TODAY)
    assert ops.deploy_issue(["other", "ok"], TODAY) is None and ops.deploy_issue(["other"], TODAY) is None
    workflow = "".join((ROOT / f".github/workflows/{f}").read_text("utf-8") for f in ops.DEPLOYS)
    assert all(f"- name: {step}\n" in workflow for step in ops.BUILD_STEPS)


def test_missing_posts_and_weekly_post():
    pytest.importorskip("analysis_weekly")
    feed = "<link>https://fifagosu.com/analysis/old</link>"
    posts = [("old", "2027-01-22", "옛 글"), ("new", "2027-01-23", "아주 긴 제목 " * 20)]
    assert [i["key"] for i in ops.post_issues(feed, posts, dates(TODAY), TODAY, False)] == ["post:weekly-2027-01-22"]
    assert [i["key"] for i in ops.post_issues(feed, posts, dates(TODAY), TODAY, True)] == ["post:new", "post:weekly-2027-01-22"]
    assert ops.post_issues(feed + "/analysis/weekly-20270122<", posts, dates(TODAY), TODAY, False) == []
    gaps = [D(2027, 1, 17), D(2027, 1, 18), D(2027, 1, 19)]
    assert ops.post_issues(feed, posts[:1], dates(TODAY, skip=gaps), TODAY, True) == []      # 시세가 모자라 쉬는 주
    assert ops.post_issues(feed, posts[:1], dates(D(2027, 1, 16)), D(2027, 1, 16), True) == []   # 첫 글 전


def test_weekly_post_waits_while_prices_are_still_coming():
    pytest.importorskip("analysis_weekly")
    friday = D(2027, 1, 22)
    assert ops.post_issues("", [], dates(friday), friday, True, weekly=False) == []
    texts = [ops.post_issues("", [], dates(day), day, evening)[0]["text"] for day, evening in ((friday, True), (TODAY, False), (TODAY, True), (D(2027, 1, 24), False))]
    assert ["토요일 새벽" in t for t in texts] == [True, True, False, False]


def test_every_message_fits_one_kakao_talk_and_ends_with_something_to_do():
    last = D(2026, 11, 28)
    messages = [ops.price_issue(D(2027, 1, 21), D(2027, 1, 21), TODAY, True, False), ops.price_issue(D(2026, 11, 1), D(2026, 11, 1), TODAY, True, False),
                ops.price_issue(D(2027, 1, 21), TODAY, TODAY, True, False), ops.short_issue({"dates": dates(TODAY), "counts": [94055] * 9 + [0]}, TODAY),
                ops.deploy_issue(["broken"], TODAY), ops.page_issue(["첫 화면", "전적 진단 화면"], TODAY), ops.page_issue([n for _, n in ops.PAGES], TODAY),
                ops.idle_issue(last, TODAY), *ops.off_issues([(f, "Collect verified shop probabilities", "disabled_inactivity") for f in ops.SCHEDULED], TODAY),
                *ops.post_issues("", [("a", "2027-01-23", "가" * 90)], dates(TODAY), TODAY, True)]
    server = (ROOT / "functions/api/community/_ops-check.mjs").read_text("utf-8")
    limit = int(re.search(r"MAX_TEXT = (\d+)", server)[1])
    assert len(messages) >= 12
    for issue in messages:
        assert len(issue["text"]) <= limit and 3 <= issue["text"].count("\n") + 1 <= 4 and not BANNED.search(issue["text"]), issue["text"]
        assert re.fullmatch(r"[a-zA-Z0-9:._-]{3,80}", issue["key"])


@pytest.mark.parametrize("status,told,code", [("clear", [], 0), ("sent", ["알림"], 0), ("already_sent", ["알림"], 0), ("failed", ["넥슨 알림"], 1), ("failed", [], 1), ("unreachable", [], 1)])
def test_failure_to_notify_fails_the_job(tmp_path, monkeypatch, capsys, status, told, code):
    monkeypatch.setattr(ops, "inspect", lambda now: ([], TODAY))
    monkeypatch.setattr(ops, "deliver", lambda issues: (status, told))
    monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)
    note = tmp_path / "note.json"
    assert ops.main(["--note", str(note)]) == code
    assert ("::error" in capsys.readouterr().out) == bool(code)
    line = json.loads(note.read_text("utf-8"))["note"]
    assert len(line) <= 60 and (("1건" in line) if told else line == "사이트 점검: 이상 없음 · 시세 1월 23일")


def test_inspect_survives_a_dead_site_and_a_dead_github(monkeypatch):
    monkeypatch.setattr(ops, "site", lambda path, tries=3: None)
    monkeypatch.setattr(ops, "github", lambda *a, **k: (_ for _ in ()).throw(OSError("down")))
    issues, day = ops.inspect(dt.datetime(2027, 1, 23, 20, 10, tzinfo=ops.KST))
    assert day is None and [i["key"] for i in issues] == ["page:2027-01-23"] and "통째로" in issues[0]["text"]


def test_inspect_is_quiet_when_everything_works(monkeypatch):
    now = dt.datetime(2027, 1, 23, 20, 10, tzinfo=ops.KST)
    meta = json.dumps({"dates": dates(TODAY), "counts": [94055] * 10})
    monkeypatch.setattr(ops, "site", lambda path, tries=3: meta if path.endswith(".json") else "/analysis/weekly-20270122<" if path.endswith("feed.xml") else "피파고수</html>")
    done = {"id": 1, "status": "completed", "event": "schedule", "conclusion": "success", "path": ".github/workflows/crawl.yml", "updated_at": "2027-01-22T21:00:00Z"}

    def github(path, raw=False):
        if path.startswith("contents"):
            return json.loads(meta)
        if path.endswith("/jobs"):
            return {"jobs": run("success", **{"Cloudflare Pages 배포": "success"})[1]}
        if "/runs?" in path:
            return {"workflow_runs": [done]}
        if path.startswith("actions/workflows?"):
            return {"workflows": [{"path": ".github/workflows/crawl.yml", "name": "crawl-and-deploy", "state": "active"}]}
        return [{"commit": {"committer": {"date": "2026-12-31T09:00:00Z"}}}]
    monkeypatch.setattr(ops, "github", github)
    assert ops.inspect(now) == ([], TODAY)


@pytest.mark.parametrize("status,skip", [("in_progress", ()), ("completed", (D(2027, 1, 22),))])
def test_friday_evening_is_one_message_at_most(monkeypatch, status, skip):
    """금요일 저녁에 수집이 도는 중이면 조용히, 실패했으면 시세 알림 한 통만."""
    friday = D(2027, 1, 22)
    meta = {"dates": dates(friday, skip=skip) if skip else dates(D(2027, 1, 21)), "counts": []}
    monkeypatch.setattr(ops, "site", lambda path, tries=3: json.dumps(meta) if path.endswith(".json") else "<rss/>" if path.endswith("feed.xml") else "피파고수</html>")
    crawl = {"id": 1, "status": status, "event": "schedule", "conclusion": "success", "path": ".github/workflows/crawl.yml", "updated_at": "2027-01-22T01:00:00Z"}
    monkeypatch.setattr(ops, "github", lambda path, raw=False: meta if path.startswith("contents") else {"workflow_runs": [crawl]} if "/runs?" in path
                        else {"jobs": run("success", **{"Cloudflare Pages 배포": "success"})[1]} if path.endswith("/jobs") else {"workflows": []} if "workflows?" in path
                        else [{"commit": {"committer": {"date": "2027-01-10T00:00:00Z"}}}])
    issues, _ = ops.inspect(dt.datetime(2027, 1, 22, 20, 10, tzinfo=ops.KST))
    assert [i["key"].split(":")[0] for i in issues] == (["price"] if skip else [])


def test_workflow_keeps_the_identity_the_server_checks():
    text = (ROOT / ".github/workflows/kakao-ops.yml").read_text("utf-8")
    route = (ROOT / "functions/api/community/[[path]].js").read_text("utf-8")
    assert ops.CHECK_URL in route and "https://fifagosu.com/api/community/ops/kakao/daily" in text
    assert "id-token: write" in text and "actions: read" in text and "secrets." not in text
