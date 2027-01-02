"""감독모드·공식경기 랭킹 1만 명과 팀컬러별 상위 구단주의 최근 선발 11명을 모아요.

순위·구단가치·전적·팀컬러는 넥슨 데이터센터 랭킹 화면, 선발은 넥슨 오픈 API(피파고수 /api 경유)예요.
선발은 팀컬러마다 위에서 TEAM_TOP명까지만, 오래된 것부터 하루 limit명씩 새로 받아요."""
import argparse
import datetime as dt
import hashlib
import json
import re
import time
from pathlib import Path

import requests
from bs4 import BeautifulSoup

KST = dt.timezone(dt.timedelta(hours=9))
RANK = "https://fconline.nexon.com/datacenter/rank_inner"
API = "https://fifagosu.com/api"
MAX_PAGES = 500
TEAM_TOP = 20
OVERALL_TOP = 300
# 이름: (랭킹 화면 구분, 오픈 API 경기 종류, 파일 이름 앞머리)
MODES = {"manager": ("manager", 52, ""), "official": ("1vs1", 50, "official-")}
KEEP_DAYS = 21
SEEN_MAX = 6000


class Stop(Exception):
    """막히거나 한도에 걸리면 모은 데까지만 저장하고 멈춰요."""


def number(text):
    digits = re.sub(r"[^\d]", "", str(text or ""))
    return int(digits) if digits else 0


def parse_page(html):
    doc = BeautifulSoup(html, "html.parser")
    stamp = re.search(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}", html)
    rows, crests = [], {}
    for tr in doc.select(".datacenter_rank_list .tbody .tr"):
        name = tr.select_one(".rank_coach .name")
        rank = tr.select_one(".rank_no")
        if not name or not rank or not name.get_text(strip=True):
            continue
        price = tr.select_one(".rank_coach .price")
        record = [number(x) for x in (tr.select_one(".rank_before .bottom") or tr).get_text(" ", strip=True).split("|")]
        team_node, team, count = tr.select_one(".team_color .inner"), "", 0
        if team_node:
            found = re.fullmatch(r"(.*?)\s*\((\d+)명\)", team_node.get_text(" ", strip=True))
            if found:
                team, count = found.group(1).strip(), int(found.group(2))
        crest = tr.select_one(".team_color img[src^='https://']")
        if team and crest:
            crests[team] = crest["src"]
        score = re.search(r"[\d.]+", (tr.select_one(".rank_r_win_point") or tr).get_text())
        form = tr.select_one(".formation")
        form = form.get_text(strip=True) if form else ""
        rows.append([number(rank.get_text()), name.get_text(strip=True),
                     number(price.get("title") if price else 0) // 10000,  # 만 BP
                     float(score.group()) if score else 0,
                     *(record if len(record) == 3 else [0, 0, 0]),
                     team, count, form if re.fullmatch(r"\d(?:-\d){2,4}", form) else ""])
    return stamp.group() if stamp else None, rows, crests


def get(session, url, **params):
    last = None
    for attempt in range(3):
        try:
            response = session.get(url, params=params, timeout=15)
        except requests.RequestException as error:
            last = error
        else:
            if response.status_code in (403, 429):
                raise Stop(str(response.status_code))
            if response.ok:
                return response
            if response.status_code == 404:
                return None
            last = response.status_code
        time.sleep(1.5 * (attempt + 1))
    raise requests.RequestException(str(last))


def collect_ranks(session, pages=MAX_PAGES, pause=.35, rt="manager"):
    stamp, rows, crests = None, {}, {}
    for page in range(1, pages + 1):
        response = get(session, RANK, rt=rt, n4seasonno=0, n4pageno=page)
        at, found, images = parse_page(response.text)
        fresh = [r for r in found if r[1] not in rows]
        if not fresh:
            break
        stamp = stamp or at
        crests.update(images)
        for row in fresh:
            rows[row[1]] = row
        time.sleep(pause)
    return {"at": stamp, "crests": crests, "rows": sorted(rows.values(), key=lambda r: r[0])}


def lineup(side):
    """선발 11명 [포지션 번호, 선수 번호, 강화]. 교체 명단(28번)은 빼요."""
    picked = [[p.get("spPosition"), p.get("spId"), p.get("spGrade")] for p in side.get("player") or []
              if type(p.get("spPosition")) is int and 0 <= p["spPosition"] < 28]
    ok = len(picked) == 11 and len({p[0] for p in picked}) == 11 and all(type(v) is int for p in picked for v in p)
    return sorted(picked) if ok else None


def targets(rows, team_top=TEAM_TOP, overall=OVERALL_TOP):
    teams, out = {}, []
    for row in rows:
        rank, name, team, count = row[0], row[1], row[7], row[8]
        n = teams.get(team, 0)
        if rank <= overall or team and count >= 8 and n < team_top:
            out.append(name)
        if team and count >= 8:
            teams[team] = n + 1
    return out


def collect_lineups(session, names, state, limit, pause=.4, now=None, matchtype=52, minutes=35):
    now = now or dt.datetime.now(KST)
    items, seen = state.setdefault("items", {}), state.setdefault("seen", {})
    queue = sorted(names, key=lambda n: (items.get(n) or {}).get("got", ""))[:limit]
    done = failed = 0
    deadline = time.monotonic() + minutes * 60
    for name in queue:
        if time.monotonic() > deadline:  # 작업 제한 시간에 걸려 모두 잃지 않게, 모은 데까지 저장해요
            print(f"[manager-rankers] {minutes}분이 지나 {done}명에서 마쳐요", flush=True)
            break
        try:
            found = get(session, API + "/summary", nickname=name, matchtype=matchtype, limit=2, lite=1)
            data = found.json() if found is not None else {}
            time.sleep(pause)
            ids, ouid = [m for m in data.get("matches") or [] if isinstance(m, str)][:2], data.get("ouid")
            mine = None
            if ids and ouid:
                for match in get(session, API + "/matches", ids=",".join(ids)).json():
                    if not match or match.get("matchType") != matchtype:
                        continue
                    for side in match.get("matchInfo") or []:
                        players = lineup(side)
                        if not players:
                            continue
                        if side.get("ouid") == ouid:
                            mine = mine or {"at": match.get("matchDate"), "p": players}
                        else:
                            seen[hashlib.sha256(str(side.get("ouid")).encode()).hexdigest()[:10]] = {"at": match.get("matchDate"), "p": players}
                time.sleep(pause)
            old = items.get(name) or {}
            items[name] = {**(mine or {k: v for k, v in old.items() if k in ("at", "p")}), "got": now.isoformat(timespec="minutes")}
            done += 1
        except Stop:
            print(f"[manager-rankers] 한도에 걸려 {done}명에서 멈춤", flush=True)
            break
        except (requests.RequestException, ValueError, TypeError, AttributeError) as error:
            failed += 1
            print(f"[manager-rankers] 건너뜀: {type(error).__name__}", flush=True)
            if failed >= 25 and failed > done:
                break
    return done


def prune(state, names, now=None):
    now = now or dt.datetime.now(KST)
    edge = (now.astimezone(dt.timezone.utc) - dt.timedelta(days=KEEP_DAYS)).strftime("%Y-%m-%dT%H:%M:%S")
    keep = set(names)
    state["items"] = {n: v for n, v in state.get("items", {}).items() if n in keep}
    recent = [(k, v) for k, v in state.get("seen", {}).items() if str(v.get("at") or "") >= edge]
    state["seen"] = dict(sorted(recent, key=lambda x: x[1]["at"], reverse=True)[:SEEN_MAX])


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), "utf-8")
    temporary.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("data"))
    parser.add_argument("--limit", type=int, default=500)
    parser.add_argument("--pages", type=int, default=MAX_PAGES)
    parser.add_argument("--minutes", type=float, default=35)
    parser.add_argument("--mode", choices=["both", *MODES], default="both")
    args = parser.parse_args()
    for mode in MODES if args.mode == "both" else [args.mode]:
        run(mode, args)


def run(mode, args):
    rt, matchtype, prefix = MODES[mode]
    folder = args.data / "manager"
    rank_path, lineup_path = folder / f"{prefix}ranks.json", folder / f"{prefix}lineups.json"
    state = json.loads(lineup_path.read_text("utf-8")) if lineup_path.exists() else {}
    with requests.Session() as session:
        session.headers["User-Agent"] = "Mozilla/5.0 (compatible; fifagosu-manager-rankers/1.0; +https://fifagosu.com)"
        ranks = collect_ranks(session, args.pages, rt=rt)
        previous = json.loads(rank_path.read_text("utf-8")) if rank_path.exists() else {"rows": []}
        if len(ranks["rows"]) < max(20, len(previous["rows"]) // 2):
            print(f"::warning::[manager-rankers] {mode} 랭킹을 충분히 받지 못해 이전 자료를 그대로 둬요")
            return
        write(rank_path, ranks)
        names = targets(ranks["rows"])
        done = collect_lineups(session, names, state, args.limit, matchtype=matchtype, minutes=args.minutes)
    prune(state, names)
    state["updated"] = dt.datetime.now(KST).isoformat(timespec="seconds")
    write(lineup_path, state)
    have = sum(1 for v in state["items"].values() if v.get("p"))
    print(f"[manager-rankers] {mode} 랭킹 {len(ranks['rows'])}명 · 대상 {len(names)}명 · 이번 {done}명 · 선발 {have}명 · 상대 팀 {len(state['seen'])}개")


if __name__ == "__main__":
    main()
