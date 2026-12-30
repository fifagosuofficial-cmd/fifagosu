"""사이트가 혼자 잘 돌고 있는지 하루 두 번 확인하고, 고장이면 카카오로 알려요. (.github/workflows/kakao-ops.yml)

  python tools/ops_check.py            # 확인하고 알림까지
  python tools/ops_check.py --dry-run  # 확인만 하고 화면에 보여 줘요

보는 것: 시세 날짜와 카드 수, 사이트 배포, 주요 화면, 새 글, 자동 작업이 꺼졌는지. 넥슨 키는 사이트 서버가 봐요.
- 정상이면 아무 메시지도 보내지 않아요. 같은 고장은 key 가 같아서 한 번만 가요.
- 카카오로 못 보내면 이 작업이 실패로 끝나고, 깃허브가 저장소 계정 메일로 알려 줘요.
- 넥슨에는 요청하지 않아요.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "site"), str(ROOT / "crawler")]

SITE = "https://fifagosu.com"
CHECK_URL = SITE + "/api/community/ops/kakao/check"
KST = dt.timezone(dt.timedelta(hours=9))
EVENING = 17                    # 이 시각 뒤에는 오늘 새벽 수집과 오늘 글까지 끝나 있어야 해요.
SHORT_MIN, SHORT_RATE = 5, 0.01     # crawler/fgcrawl.py 의 looks_short 와 같은 기준 (테스트로 묶어 둠)
PAGES = (("/", "첫 화면"), ("/diag", "전적 진단 화면"), ("/market/", "시세 화면"))
DEPLOYS = ("crawl.yml", "news.yml")
DEPLOY_STEPS = ("Cloudflare Pages 배포", "Deploy to Cloudflare Pages")
BUILD_STEPS = ("배포 폴더 만들기", "Build site", "Check Pages asset sizes", *DEPLOY_STEPS)
SCHEDULED = {"crawl.yml": "시세 수집", "news.yml": "소식 수집", "probability-collect.yml": "확률 수집"}
IDLE_DAYS = 53                  # 공개 저장소는 60일 동안 활동이 없으면 예약 작업이 꺼져요.


# ---- 판단 (여기는 네트워크를 쓰지 않아서 테스트로 확인해요)
def ago(day, today):
    gap = (today - day).days
    return {0: "오늘", 1: "어제", 2: "그저께"}.get(gap) or f"{day.month}월 {day.day}일"


def price_issue(live, saved, today, evening, running):
    """live·saved: 사이트와 저장소에 있는 가장 최근 시세 날짜."""
    due = today if evening else today - dt.timedelta(days=1)
    if live >= due or running:
        return None             # 수집이 아직 도는 중이면 다음 점검에서 봐요.
    if saved > live:
        return {"key": f"price-upload:{today}", "text": f"새 시세는 모았는데 사이트에 못 올렸어요.\n사이트에는 {ago(live, today)} 시세가 보여요.\n"
                "다음 자동 작업이 다시 올려요. 내일도 이 알림이 오면 확인이 필요해요."}
    missed = (due - live).days
    if missed >= 3:
        text = (f"시세를 {missed}일째 못 모으고 있어요.\n사이트에는 {live.month}월 {live.day}일 시세가 보여요.\n"
                "깃허브 Actions에서 crawl-and-deploy를 열고 Run workflow를 눌러 주세요. 그래도 안 되면 넥슨이 막은 것일 수 있어요.")
    else:
        text = (f"{ago(due, today)} 시세를 다 모으지 못했어요.\n사이트에는 {ago(live, today)} 시세가 보여요.\n"
                "다음 새벽에 저절로 다시 모아요. 3일 넘게 이어지면 확인이 필요해요.")
    return {"key": f"price:{live}:{missed // 3}", "text": text}


def looks_short(count, expected):
    missing = expected - count
    return missing > 0 and (count == 0 or missing >= max(SHORT_MIN, expected * SHORT_RATE))


def short_issue(meta, today):
    dates, counts = meta["dates"], meta.get("counts") or []
    if len(counts) != len(dates) or len(counts) < 2:
        return None
    usual = max(counts[-4:-1])
    if not looks_short(counts[-1], usual):
        return None
    day = dt.date.fromisoformat(dates[-1])
    return {"key": f"short:{day}", "text": f"{ago(day, today)} 시세가 평소보다 적게 모였어요({usual:,}장 중 {counts[-1]:,}장).\n"
            "빠진 카드는 그날 등락이 비어 보여요.\n다음 새벽에 저절로 전부 다시 모아요. 이틀 이어지면 확인이 필요해요."}


def deploy_state(run, jobs):
    """이 실행이 사이트를 새로 올렸는지: ok / broken(만들기·올리기 실패) / other(그 전 단계 실패) / skip(취소)."""
    steps = {s["name"]: s.get("conclusion") for job in jobs for s in job.get("steps") or []}
    if any(steps.get(name) == "success" for name in DEPLOY_STEPS):
        return "ok"
    if run.get("conclusion") in ("cancelled", "skipped"):
        return "skip"
    return "broken" if any(steps.get(name) in ("failure", "timed_out") for name in BUILD_STEPS) else "other"


def deploy_issue(states, today):
    """states: 최근 실행부터. 만들기·올리기가 실패했거나 두 번 연달아 못 올렸으면 알려요."""
    states = [s for s in states if s != "skip"]
    if not states or states[0] == "ok" or (states[0] == "other" and states[1:2] in ([], ["ok"])):
        return None
    return {"key": f"deploy:{today}", "text": "사이트를 새로 올리는 작업이 실패했어요.\n방문자에게는 이전 화면이 그대로 보여요.\n"
            "다음 자동 작업이 다시 올려요. 내일도 이 알림이 오면 확인이 필요해요."}


def page_issue(broken, today):
    if not broken:
        return None
    names = "사이트가 통째로" if len(broken) == len(PAGES) else "·".join(broken) + "이"
    return {"key": f"page:{today}", "text": f"{names} 안 열려요.\n방문자도 지금 못 볼 수 있어요.\n"
            "휴대폰으로 fifagosu.com을 열어 보고, 1시간 뒤에도 안 열리면 확인이 필요해요."}


def post_issues(feed, posts, dates, today, evening, weekly=True):
    """예약 글과 금요일 시장 글이 사이트(RSS)에 올라왔는지. posts: (주소, 공개일, 제목).

    weekly=False: 수집이 아직 돌거나 시세 고장을 이미 알리는 중이라 주간 글은 다음 점검에서 봐요."""
    due = today if evening else today - dt.timedelta(days=1)
    out = []
    for slug, day, title in posts:
        if due - dt.timedelta(days=3) <= dt.date.fromisoformat(day) <= due and f"/analysis/{slug}<" not in feed:
            title = title if len(title) <= 40 else title[:39] + "…"
            out.append({"key": f"post:{slug}", "text": f"{ago(dt.date.fromisoformat(day), today)} 올라왔어야 할 글이 안 보여요.\n제목: {title}\n"
                        "다음 자동 작업이 다시 올려요. 내일도 사이트에 없으면 확인이 필요해요."})
    if not weekly:
        return out
    try:
        from analysis_weekly import FIRST
        from weekly_market import MIN_DAYS, WEEK
    except ImportError:
        return out              # 주간 글 기능이 없는 코드에서는 예약 글만 봐요.
    friday = due - dt.timedelta(days=(due.weekday() - 4) % 7)
    if friday >= FIRST and (due - friday).days <= 3 and f"/analysis/weekly-{friday:%Y%m%d}<" not in feed:
        week = [d for d in dates if friday - dt.timedelta(days=WEEK) < dt.date.fromisoformat(d) <= friday]
        if len(week) < MIN_DAYS:
            print(f"주간 글: 시세가 {len(week)}일뿐이라 쉬는 주예요.")
        else:
            out.append({"key": f"post:weekly-{friday}", "text": f"{ago(friday, today)} 나갔어야 할 이번 주 시장 글이 없어요.\n다른 화면에는 영향이 없어요.\n"
                        + ("이번 주는 쉬고 다음 금요일에 다시 나가요. 두 주 이어지면 확인이 필요해요." if (today - friday).days + evening >= 2
                           else "토요일 새벽에 한 번 더 만들어요. 그래도 없으면 이번 주는 쉬고 다음 금요일에 나가요.")})
    return out


def off_issues(workflows, today):
    week = today - dt.timedelta(days=today.weekday())
    return [{"key": f"off:{file}:{week}", "text": f"자동 작업 하나가 꺼져 있어요({SCHEDULED[file]}).\n켤 때까지 새 내용이 올라오지 않아요.\n"
             f"깃허브 Actions에서 아래 작업을 열고 Enable workflow를 눌러 주세요.\n{name}"}
            for file, name, state in workflows if file in SCHEDULED and state.startswith("disabled")]


def idle_issue(last_commit, today):
    days = (today - last_commit).days
    if days < IDLE_DAYS:
        return None
    return {"key": f"idle:{last_commit}:{(days - IDLE_DAYS) // 3}", "text": f"{days}일 동안 코드를 고치지 않아서 깃허브가 자동 작업을 끌 수 있어요.\n꺼지면 시세와 새 글이 멈춰요.\n"
            "깃허브에서 README.md를 열어 한 글자 고치고 저장해 주세요."}


# ---- 확인하러 가는 부분
def request(url, headers=None, data=None, timeout=20):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": "FIFAGOSU-ops-check/1.0", "Cache-Control": "no-cache", **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return res.read().decode("utf-8", "replace")


def site(path, tries=3):
    for left in range(tries - 1, -1, -1):
        try:
            return request(f"{SITE}{path}{'&' if '?' in path else '?'}check={time.time_ns()}")
        except (urllib.error.URLError, OSError) as error:
            print(f"{path}: {getattr(error, 'code', '')} {str(error)[:120]}")
            if left:
                time.sleep(20)
    return None


def github(path, raw=False):
    token = os.environ.get("GITHUB_TOKEN")
    headers = {"Accept": "application/vnd.github.raw+json" if raw else "application/vnd.github+json", **({"Authorization": f"Bearer {token}"} if token else {})}
    return json.loads(request(f"https://api.github.com/repos/{os.environ.get('GITHUB_REPOSITORY', 'fifagosuofficial-cmd/fifagosu')}/{path}", headers))


def attempt(label, action, default=None):
    """확인 하나가 안 돼도 나머지는 계속 봐요."""
    try:
        return action()
    except Exception as error:  # noqa: BLE001
        print(f"::warning title=점검 일부를 못 했어요::{label}: {error.__class__.__name__} {str(error)[:150]}")
        return default


def recent_runs():
    runs = [r for file in DEPLOYS for r in github(f"actions/workflows/{file}/runs?branch=main&per_page=30")["workflow_runs"]]
    crawling = any(r["status"] != "completed" and r["event"] != "push" and "/crawl.yml" in r["path"] for r in runs)
    done = sorted((r for r in runs if r["status"] == "completed"), key=lambda r: r["updated_at"], reverse=True)
    states = []
    for run in done[:5]:
        states.append(deploy_state(run, github(f"actions/runs/{run['id']}/jobs")["jobs"]))
        if states[-1] == "ok":
            break
    return crawling, states


def inspect(now):
    from analysis_posts import published
    today, evening = now.date(), now.hour >= EVENING
    pages = {name: site(path) for path, name in PAGES}
    broken = [name for name, html in pages.items() if not html or "</html>" not in html or "피파고수" not in html]
    issues = [page_issue(broken, today)]
    crawling, states = attempt("깃허브 작업 기록", recent_runs, (False, []))
    deploy = deploy_issue(states, today)
    text = site("/data/market/all_card_history_dates.json") if len(broken) < len(PAGES) else None
    live = attempt("시세 날짜", lambda: json.loads(text)) if text else None
    saved = attempt("저장된 시세 날짜", lambda: github("contents/data/market/all_card_history_dates.json?ref=data", raw=True))
    latest = lambda meta: dt.date.fromisoformat(meta["dates"][-1])
    price = None
    if live and live.get("dates"):
        price = price_issue(latest(live), latest(saved) if saved else latest(live), today, evening, crawling)
        issues += [price, None if price else short_issue(live, today)]
        if price and price["key"].startswith("price-upload"):
            deploy = None       # 같은 고장을 두 번 말하지 않아요.
    issues.append(deploy)
    feed = site("/analysis/feed.xml") if not broken and not deploy else None
    if feed:
        posts = [(p["slug"], p["date"], p["title"]) for p in published(today.isoformat())]
        issues += attempt("새 글", lambda: post_issues(feed, posts, (live or {}).get("dates") or [], today, evening, not (crawling or price)), [])
    flows = attempt("자동 작업 상태", lambda: [(w["path"].split("/")[-1], w["name"], w["state"]) for w in github("actions/workflows?per_page=100")["workflows"]], [])
    issues += off_issues(flows, today)
    commit = attempt("마지막 코드 변경일", lambda: github("commits?sha=main&per_page=1")[0]["commit"]["committer"]["date"])
    if commit:
        issues.append(idle_issue(dt.datetime.fromisoformat(commit.replace("Z", "+00:00")).astimezone(KST).date(), today))
    return [i for i in issues if i][:6], latest(live) if live and live.get("dates") else None


def job_token(audience):
    url, secret = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"], os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]
    token = json.loads(request(f"{url}&audience={audience}", {"Authorization": f"bearer {secret}"}))["value"]
    print(f"::add-mask::{token}")
    return token


def deliver(issues):
    """(상태, 서버가 알려 준 고장 문장들). 서버가 답하지 않으면 unreachable."""
    for left in (1, 0):
        try:
            body = json.dumps({"issues": issues}, ensure_ascii=False).encode()
            answer = json.loads(request(CHECK_URL, {"Authorization": f"Bearer {job_token(CHECK_URL)}", "Content-Type": "application/json"}, body, 60))
            return answer["status"], answer.get("issues") or []
        except urllib.error.HTTPError as error:
            try:
                answer = json.loads(error.read())
            except ValueError:
                answer = {}
            print("카카오 알림 실패:", error.code, answer.get("message", ""))
            result = "failed", answer.get("issues") or []
        except Exception as error:  # noqa: BLE001
            print("사이트 서버가 답하지 않아요:", error.__class__.__name__, str(error)[:150])
            result = "unreachable", []
        if left:
            time.sleep(100)     # 카카오 발송 잠금(90초)이 풀릴 시간
    return result


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--test", action="store_true", help="시험 알림을 한 통 보내요")
    ap.add_argument("--note", help="매일 보고에 붙일 한 줄을 저장할 파일")
    a = ap.parse_args(argv)
    issues, day = inspect(dt.datetime.now(KST))
    if a.test:
        issues.append({"key": f"test:{os.environ.get('GITHUB_RUN_ID', time.time_ns())}", "text": "시험 알림이에요.\n고장이 나면 이렇게 도착해요. 지금 할 일은 없어요."})
    print("\n\n".join(i["text"] for i in issues) or "이상 없음")
    if a.dry_run:
        return 0
    status, told = deliver(issues)
    print("알림 결과:", status)
    texts = told or [i["text"] for i in issues]
    if a.note:
        note = f"사이트 점검: 확인할 일 {len(texts)}건 (따로 보냈어요)" if texts else "사이트 점검: 이상 없음" + (f" · 시세 {day.month}월 {day.day}일" if day else "")
        Path(a.note).write_text(json.dumps({"note": note}, ensure_ascii=False), "utf-8")
    if status not in ("failed", "unreachable"):
        return 0
    if not texts:
        texts = ["사이트 서버가 답하지 않아서 카카오 알림을 보낼 수 없어요. fifagosu.com이 열리는지 확인해 주세요." if status == "unreachable"
                 else "카카오 알림을 보내지 못했어요. fifagosu.com/admin 에서 카카오 계정을 다시 연결해 주세요."]
    # 카카오로 못 보냈으니 작업을 실패로 끝내서 깃허브가 메일로 알리게 해요.
    for text in texts:
        print("::error title=피파고수 확인 필요::" + text.replace("\n", " "))
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write("## 카카오로 못 보낸 알림\n\n" + "\n\n".join(f"- {t}" for t in texts).replace("\n", " \n") + "\n")
    return 1


if __name__ == "__main__":
    sys.exit(main())
