
"""Retain only the fields needed for aggregate META LAB charts."""
import datetime as dt
import hashlib
import json
from collections import Counter
from pathlib import Path

KST = dt.timezone(dt.timedelta(hours=9))
MODES = ("50", "52")
MIN_MATCHES = 10
MIN_FINISH_ATTEMPTS = 30
# 12/10 gameplay balance took effect after scheduled maintenance.
# https://fconline.nexon.com/news/notice/view?n4ArticleSN=6412
BALANCE_AT = dt.datetime(2026, 12, 10, 13, tzinfo=KST)
BALANCE_URL = "https://fconline.nexon.com/news/notice/view?n4ArticleSN=6412"
FINISH_TYPES = {1: "일반 슛", 2: "감아차기", 3: "헤더", 6: "낮은 슛", 7: "발리"}
GOAL_TYPES = {
    1: "일반 슛", 2: "감아차기", 3: "헤더", 4: "칩슛", 5: "플레어 슛",
    6: "낮은 슛", 7: "발리", 8: "프리킥", 9: "페널티킥",
    10: "무회전 슛", 11: "바이시클 킥", 12: "슈퍼 슛",
}
POSITIONS = "GK SW RWB RB RCB CB LCB LB LWB RDM CDM LDM RM RCM CM LCM LM RAM CAM LAM RF CF LF RW RS ST LS LW".split()


def read(path, default):
    try:
        return json.loads(path.read_text("utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def compact_match(match, mode):
    if str(match.get("matchType")) != mode or not match.get("matchId"):
        return None
    try:
        when = dt.datetime.fromisoformat(match["matchDate"])
        when = (when if when.tzinfo else when.replace(tzinfo=dt.timezone.utc)).astimezone(KST)
        day = when.date()
    except (KeyError, TypeError, ValueError):
        return None
    sides = match.get("matchInfo") or []
    if len(sides) != 2:
        return None

    rows = []
    for side in sides:
        detail = side.get("matchDetail") or {}
        result = detail.get("matchResult")
        if detail.get("matchEndType") != 0 or result not in ("승", "무", "패"):
            return None
        lineup = {}
        dribbles = []
        for player in side.get("player") or []:
            stats = player.get("status") or {}
            tries, success = stats.get("dribbleTry"), stats.get("dribbleSuccess")
            if type(tries) is int and type(success) is int and 0 <= success <= tries:
                dribbles.append((tries, success))
            pos, card = player.get("spPosition"), player.get("spId")
            if type(pos) is int and 0 <= pos < len(POSITIONS) and type(card) is int and card > 0:
                lineup.setdefault(pos, []).append(card)
        positions = sorted(lineup) if len(lineup) == 11 and 0 in lineup and all(
            len(cards) == 1 for cards in lineup.values()
        ) else []
        shoot = side.get("shoot") or {}
        goals = [shoot.get(key) for key in ("goalInPenalty", "goalOutPenalty")]
        if not all(type(n) is int and n >= 0 for n in goals):
            goals = None
        goal_types = Counter()
        finishing = {}
        for shot in side.get("shootDetail") or []:
            goal_time, shot_type, outcome = shot.get("goalTime"), shot.get("type"), shot.get("result")
            if type(goal_time) is not int or not 0 <= goal_time < (4 << 24) or outcome not in (1, 2, 3):
                continue
            if outcome == 3:
                goal_types[str(shot_type) if shot_type in GOAL_TYPES else "0"] += 1
            in_box = shot.get("inPenalty")
            if shot_type in FINISH_TYPES and type(in_box) is bool:
                zone = "박스 안" if in_box else "박스 밖"
                entry = finishing.setdefault(f"{zone} {FINISH_TYPES[shot_type]}", [0, 0])
                entry[0] += 1
                entry[1] += outcome == 3
        outside, inside, outside_goals = (shoot.get(key) for key in
                                           ("shootOutPenalty", "shootInPenalty", "goalOutPenalty"))
        distance = [outside, inside, outside_goals] if (
            all(type(n) is int and n >= 0 for n in (outside, inside, outside_goals)) and outside_goals <= outside
        ) else None
        dribble = [sum(pair[0] for pair in dribbles), sum(pair[1] for pair in dribbles)] if len(dribbles) >= 11 else None
        rows.append({"goalTypes": goal_types, "positions": positions, "win": result == "승",
                     "goals": goals, "distance": distance, "dribble": dribble, "finishing": finishing})
    key = hashlib.sha256(f"{mode}:{match['matchId']}".encode()).hexdigest()[:32]
    return key, {"day": day.isoformat(), "played": when.isoformat(), "mode": mode, "sides": rows}


def save_samples(data, fresh, now=None, snapshots=None, traits=None, official=None):
    data = Path(data)
    path = data / "meta-lab-samples.json"
    now = now or dt.datetime.now(KST)
    old = read(path, {})
    samples = {**old.get("matches", {}), **fresh}
    cutoff = now.date() - dt.timedelta(days=27)
    samples = {key: row for key, row in samples.items() if str(cutoff) <= row["day"] <= str(now.date())}
    updated = {**old.get("updated", {})}
    for row in fresh.values():
        if str(cutoff) <= row["day"] <= str(now.date()):
            updated[row["mode"]] = now.isoformat(timespec="seconds")
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps({"version": 4, "matches": samples, "updated": updated, "rank": {**old.get("rank", {}), **(snapshots or {})}, "traits": traits or old.get("traits", {}), "official": official or old.get("official", {})}, separators=(",", ":")), "utf-8")
    tmp.replace(path)
    print(f"[meta-lab] retained {len(samples)} completed matches")


def formation(positions):
    lines = (range(1, 9), range(9, 12), range(12, 17), range(17, 20), range(20, 28))
    return "-".join(str(n) for line in lines if (n := sum(p in line for p in positions)))


def ranked(counts, total, label=str, limit=8):
    return [{"label": label(key), "value": n, "total": total} for key, n in
            sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:limit]]


def finishing_rows(matches):
    totals = {}
    for match in matches:
        for side in match["sides"]:
            for label, (shots, goals) in side.get("finishing", {}).items():
                row = totals.setdefault(label, {"label": label, "shots": 0, "goals": 0})
                row["shots"] += shots
                row["goals"] += goals
    return sorted(totals.values(), key=lambda row: (-row["goals"], -row["shots"], row["label"]))


def official_windows(rows, today):
    rows = [row for row in rows if row["day"] < str(today)]
    if not rows:
        return None
    patch_day = BALANCE_AT.date()
    min_day = patch_day + dt.timedelta(days=1)
    after = [row for row in rows if row["day"] >= str(min_day)]
    recent = dt.date.fromisoformat(rows[-1]["day"]) - patch_day <= dt.timedelta(days=14) and today >= patch_day
    if recent:
        rows = after or [row for row in rows if row["day"] < str(patch_day)]
        if not rows:
            return None
    end = dt.date.fromisoformat(rows[-1]["day"])
    start = end - dt.timedelta(days=6)

    def summarize_days(first, last):
        days = [row for row in rows if str(first) <= row["day"] <= str(last)]
        if not days:
            return None
        rates = {}
        for key in ("inside", "outside", "heading"):
            shots = sum(row[key][0] * row["count"] for row in days)
            goals = sum(row[key][1] * row["count"] for row in days)
            rates[key] = round(goals / shots * 100, 1) if shots else None
        return {"start": days[0]["day"], "end": days[-1]["day"], "days": len(days),
                "records": sum(row["count"] for row in days), "rates": rates}

    return {"current": summarize_days(start, end),
            "prior": summarize_days(start - dt.timedelta(days=7), start - dt.timedelta(days=1)),
            "phase": ("after" if after else "before") if recent else None}


def attack(sides):
    distance = [s["distance"] for s in sides if s.get("distance") is not None]
    dribble = [s["dribble"] for s in sides if s.get("dribble") is not None]
    outside = sum(row[0] for row in distance)
    return {
        "distanceTeams": len(distance), "dribbleTeams": len(dribble),
        "outside": outside, "shots": outside + sum(row[1] for row in distance),
        "outsideGoals": sum(row[2] for row in distance),
        "dribbles": sum(row[0] for row in dribble), "dribbleSuccess": sum(row[1] for row in dribble),
    }


def summarize(matches, start, end):
    selected = [m for m in matches if str(start) <= m["day"] <= str(end)]
    sides = [s for m in selected for s in m["sides"]]
    valid = [s for s in sides if s["positions"]]
    forms = Counter(formation(s["positions"]) for s in valid)
    wins = Counter(formation(s["positions"]) for s in valid if s["win"])
    goals, goal_types = Counter(), Counter()
    goal_teams = 0
    for side in sides:
        goal_types.update(side.get("goalTypes") or {})
        if side["goals"] is not None:
            inside, outside = side["goals"]
            goals.update({"박스 안": inside, "박스 밖": outside})
            goal_teams += 1
    return {
        "start": str(start), "end": str(end), "matches": len(selected), "lineups": len(valid),
        "allFormations": forms,
        "formations": [{**row, "wins": wins[row["label"]]} for row in ranked(forms, len(valid))],
        "attack": attack(sides),
        "daily": [{"day": str(day), **attack([s for m in selected if m["day"] == str(day) for s in m["sides"]])}
                  for day in (start + dt.timedelta(days=i) for i in range((end - start).days + 1))],
        "goals": ranked(goals, goals.total(), limit=2) if goals.total() else [],
        "goalTeams": goal_teams,
        "goalTypes": ranked(goal_types, goal_types.total(),
                            lambda key: GOAL_TYPES.get(int(key), "미분류"), limit=6)
        if goal_types.total() else [],
    }


def gold_traits(positions):
    """The official gold acquired-trait list, independent of card upgrade filters."""
    return {
        position: {"updated": snapshot.get("updated"), "rows": [
            {"label": row["label"], "count": row["count"]}
            for row in snapshot.get("grades", {}).get("8", []) if type(row.get("count")) is int and row["count"] > 0
        ]} for position, snapshot in positions.items()
    }


def build_payload(data, today):
    raw = read(data / "meta-lab-samples.json", {})
    manager_traits = read(data / "meta-lab-manager-traits.json", {})
    updated = manager_traits.get("updated", "")
    if not str(today - dt.timedelta(days=7)) <= updated[:10] <= str(today):
        manager_traits = {}
    official = {**raw.get("official", {})}
    for mode, rows in read(data / "news/meta-lab-daily.json", {}).items():
        if rows and (not official.get(mode) or rows[-1]["day"] >= official[mode][-1]["day"]):
            official[mode] = rows
    # Fully completed KST days. Compare equal-length windows and omit patch day.
    end = today - dt.timedelta(days=1)
    start = end - dt.timedelta(days=6)
    previous = start - dt.timedelta(days=7)
    patch = next((row for row in read(data / "news/patch.json", {}).get("items", [])
                  if row.get("date") and str(today - dt.timedelta(days=21)) <= row["date"] < str(today)
                  and "UPDATE" in row.get("title", "").upper()), None)
    result = {"minimum": MIN_MATCHES, "modes": {}, "traits": gold_traits(raw.get("traits", {})), "finishMinimum": MIN_FINISH_ATTEMPTS, "managerTraits": manager_traits}
    for mode in MODES:
        matches = [row for row in raw.get("matches", {}).values() if row["mode"] == mode]
        current = summarize(matches, start, end)
        prior = summarize(matches, previous, start - dt.timedelta(days=1))
        patch_window = None
        if patch:
            day = dt.date.fromisoformat(patch["date"])
            length = min(7, (end - day).days)
            if length >= 1:
                patch_window = {"title": patch["title"], "date": str(day),
                                "before": summarize(matches, day - dt.timedelta(days=length), day - dt.timedelta(days=1)),
                                "after": summarize(matches, day + dt.timedelta(days=1), day + dt.timedelta(days=length))}
        recent_patch = start <= BALANCE_AT.date() <= today
        if recent_patch:
            after = [row for row in matches if row.get("played", "") >= BALANCE_AT.isoformat()
                     and row["day"] <= str(today)]
            before = [row for row in matches if str(start) <= row["day"] < str(BALANCE_AT.date())]
        else:
            after = [row for row in matches if str(start) <= row["day"] <= str(end)]
            before = []
        compared = sum(any(s.get("finishing") for s in row["sides"]) for row in after)
        finish = {"rows": finishing_rows(after), "matches": compared,
                  "patchAt": BALANCE_AT.isoformat() if recent_patch else None,
                  "patchUrl": BALANCE_URL if recent_patch else None, "before": finishing_rows(before),
                  "beforeMatches": sum(any(s.get("finishing") for s in row["sides"]) for row in before)}
        result["modes"][mode] = {"updated": raw.get("updated", {}).get(mode), "current": current,
                                 "prior": prior, "patch": patch_window, "finish": finish,
                                 "official": official_windows(official.get(mode, []), today),
                                 "rank": raw.get("rank", {}).get(mode)}
    return result
