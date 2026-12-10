
"""Identify observed gold traits in recent ranked manager squads."""
import argparse
import datetime as dt
import json
import re
import time
from collections import Counter, defaultdict
from pathlib import Path

import requests
from bs4 import BeautifulSoup

from meta_lab import KST, POSITIONS

BASE = "https://fconline.nexon.com"
API = "https://fifagosu.com/api"
SOURCE = BASE + "/datacenter/rank?rt=manager"
TIERS = {800: "슈퍼챔피언스", 900: "챔피언스"}
SUPER_CAP = 20
CHAMPION_CAP = 40
PAGE_SIZE = 20
BANDS = 4
TEAM_SLOTS = [(kind, slot) for kind in (1, 0) for slot in range(3)]
# Gold acquired-slot IDs from the official Squad Maker's trait list.
GOLD = {
    50: "아크로바틱 피니셔", 51: "크로스 포쳐", 52: "라인 브레이커",
    53: "와일드 태클러", 54: "체이서", 55: "2개의 심장", 56: "파이터",
    57: "GK 빠른 반응", 59: "커맨더", 60: "GK 공중볼 장악", 62: "블로커",
    63: "스피드스터", 64: "타이탄", 65: "트릭스터", 66: "레이저 슈터",
    67: "프레데터", 68: "GK 데드아이",
}
POSITION_GROUPS = {
    "RS": "ST", "LS": "ST", "RF": "CF", "LF": "CF",
    "RCB": "CB", "LCB": "CB", "SW": "CB", "LWB": "LB", "RWB": "RB",
    "RDM": "CDM", "LDM": "CDM", "RCM": "CM", "LCM": "CM",
    "RAM": "CAM", "LAM": "CAM",
}
AGE = dt.timedelta(days=7)


class StopCollection(Exception):
    """Stop on a rate limit or a challenge page."""


def get_json(session, method, url, **kwargs):
    response = session.request(method, url, timeout=7, allow_redirects=False, **kwargs)
    if response.status_code in (301, 302, 403, 429) or response.headers.get("cf-mitigated") == "challenge":
        raise StopCollection(str(response.status_code))
    response.raise_for_status()
    return response.json()


def rank_page(session, division, page):
    query = {"rt": "manager", "n4seasonno": 0, "n4pageno": page, "tier_s": division, "tier_e": division}
    response = session.get(BASE + "/datacenter/rank_inner", params=query, timeout=10)
    if response.status_code in (403, 429):
        raise StopCollection(str(response.status_code))
    response.raise_for_status()
    population = re.search(r"([\d,]+)명의 구단주님", response.text)
    doc = BeautifulSoup(response.text, "html.parser")
    rows = [(node.get_text(strip=True), node["data-sn"])
            for node in doc.select(".datacenter_rank_list .tbody .rank_coach .name[data-sn]")]
    return (int(population.group(1).replace(",", "")) if population else None), rows


def rankers(session, division, now):
    population, first = rank_page(session, division, 1)
    if division == 800 or not population or population <= len(first):
        return population, first[:SUPER_CAP]
    pages = (population + PAGE_SIZE - 1) // PAGE_SIZE
    bands = min(BANDS, pages)
    candidates = []
    for band in range(bands):
        start = band * pages // bands
        length = (band + 1) * pages // bands - start
        page = 1 + start + now.date().toordinal() % length
        _, rows = rank_page(session, division, page) if page != 1 else (population, first)
        limit = min(len(rows), CHAMPION_CAP // bands)
        candidates.extend(rows[i * len(rows) // limit] for i in range(limit))
    return population, candidates


def latest_side(matches, ouid, division, now):
    for match in matches:
        if match is None or match.get("matchType") != 52:
            continue
        try:
            played = dt.datetime.fromisoformat(match["matchDate"])
            if played.tzinfo is None:
                played = played.replace(tzinfo=dt.timezone.utc)
        except (KeyError, TypeError, ValueError):
            continue
        if not now - AGE <= played <= now:
            continue
        for side in match.get("matchInfo") or []:
            if side.get("ouid") != ouid or (side.get("matchDetail") or {}).get("matchEndType") != 0:
                continue
            # Use the most recent completed match. The rank-list filter alone does not certify the match division.
            return side if side.get("division") == division else None
    return None


def starting_lineup(side):
    rows = {}
    for player in side.get("player") or []:
        position = player.get("spPosition")
        if type(position) is not int or not 0 <= position < len(POSITIONS):
            continue
        key = (player.get("spId"), player.get("spGrade"))
        if any(type(value) is not int for value in key) or key in rows:
            return {}
        rows[key] = position
    return rows if len(rows) == 11 and len(set(rows.values())) == 11 and 0 in rows.values() else {}


def matching_slot(payload, lineup):
    if payload.get("ResultCode") != 1:
        return None
    players = ((payload.get("ResultData") or {}).get("Squadinfo") or {}).get("players")
    if not isinstance(players, list):
        return None
    starters = [player for player in players if player.get("state") == 1]
    if Counter((player.get("spid"), player.get("buildUp")) for player in starters) != Counter(lineup.keys()):
        return None
    return starters


def gold_selections(starters, lineup):
    rows = []
    for player in starters:
        slots = player.get("traits")
        if not isinstance(slots, list) or len(slots) != 3:
            continue
        first, second, _ = slots
        code = first if first in GOLD and second not in GOLD else second
        if code not in GOLD or first in GOLD and second in GOLD:
            continue
        raw_position = POSITIONS[lineup[(player["spid"], player["buildUp"])]]
        rows.append((POSITION_GROUPS.get(raw_position, raw_position), GOLD[code]))
    return rows


def collect_ranker(session, nickname, sn, division, now):
    summary = get_json(session, "GET", API + "/summary", params={
        "nickname": nickname, "matchtype": 52, "limit": 3,
    })
    ids = summary.get("matches") or []
    if not ids or not summary.get("ouid"):
        return []
    matches = get_json(session, "GET", API + "/matches", params={"ids": ",".join(ids)})
    side = latest_side(matches, summary["ouid"], division, now)
    lineup = starting_lineup(side) if side else {}
    if not lineup:
        return []
    matched = []
    for kind, slot in TEAM_SLOTS:
        time.sleep(0.32)
        payload = get_json(session, "POST", BASE + "/squadmakerapi/SquadMakerProc", data={
            "strMethod": "getingameinfo", "n1TeamType": kind, "n1TeamPart": slot,
            "n4TeamSeq": 0, "n8TargetNexonSN": sn,
        }, headers={"X-Requested-With": "XMLHttpRequest", "Referer": BASE + "/datacenter/squadmaker"})
        if team := matching_slot(payload, lineup):
            matched.append(team)
            if len(matched) > 1:
                return []
    return gold_selections(matched[0], lineup) if matched else []


def collect(now=None):
    now = now or dt.datetime.now(KST)
    counts = defaultdict(Counter)
    divisions = {str(division): {"checked": 0, "matched": 0} for division in TIERS}
    visited = set()
    with requests.Session() as session:
        session.headers["User-Agent"] = "Mozilla/5.0 (compatible; fifagosu-manager-traits/1.0; +https://fifagosu.com)"
        for division in TIERS:
            cohort = divisions[str(division)]
            population, candidates = rankers(session, division, now)
            cohort["ranked"] = population
            for nickname, sn in candidates:
                if sn in visited:
                    continue
                visited.add(sn)
                cohort["checked"] += 1
                try:
                    selected = collect_ranker(session, nickname, sn, division, now)
                except (requests.RequestException, ValueError, TypeError, KeyError) as error:
                    print(f"[manager-traits] incomplete squad: {type(error).__name__}", flush=True)
                    continue
                if selected:
                    cohort["matched"] += 1
                    for position, trait in selected:
                        counts[position][trait] += 1
            print(f"[manager-traits] {division} checked {cohort['checked']} · matched {cohort['matched']}", flush=True)
    if not all(row["matched"] for row in divisions.values()):
        return None
    positions = {}
    for position, traits in counts.items():
        positions[position] = {"total": traits.total(), "rows": [
            {"label": name, "count": count}
            for name, count in sorted(traits.items(), key=lambda item: (-item[1], item[0]))[:5]
        ]}
    return {"version": 2, "updated": now.isoformat(timespec="seconds"), "divisions": divisions, "positions": positions}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("data/meta-lab-manager-traits.json"))
    path = parser.parse_args().out
    try:
        result = collect()
    except (StopCollection, requests.RequestException) as error:
        print(f"[manager-traits] previous snapshot retained: {type(error).__name__}")
        return
    if not result:
        print("[manager-traits] both divisions need verified observations; previous snapshot retained")
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), "utf-8")
    temporary.replace(path)


if __name__ == "__main__":
    main()
