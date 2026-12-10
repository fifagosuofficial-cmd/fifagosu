
"""Retain only the fields needed for aggregate META LAB charts."""
import datetime as dt
import hashlib
import json
from collections import Counter
from pathlib import Path

KST = dt.timezone(dt.timedelta(hours=9))
MODES = ("50", "52")
MIN_MATCHES = 10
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
        day = (when if when.tzinfo else when.replace(tzinfo=dt.timezone.utc)).astimezone(KST).date()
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
        for player in side.get("player") or []:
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
        rows.append({"positions": positions, "cards": [lineup[p][0] for p in positions],
                     "win": result == "승", "goals": goals})
    key = hashlib.sha256(f"{mode}:{match['matchId']}".encode()).hexdigest()[:32]
    return key, {"day": day.isoformat(), "mode": mode, "sides": rows}


def save_samples(data, fresh, now=None, snapshots=None):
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
    tmp.write_text(json.dumps({"matches": samples, "updated": updated, "rank": {**old.get("rank", {}), **(snapshots or {})}}, separators=(",", ":")), "utf-8")
    tmp.replace(path)
    print(f"[meta-lab] retained {len(samples)} completed matches")


def formation(positions):
    lines = (range(1, 9), range(9, 12), range(12, 17), range(17, 20), range(20, 28))
    return "-".join(str(n) for line in lines if (n := sum(p in line for p in positions)))


def ranked(counts, total, label=str, limit=8):
    return [{"label": label(key), "value": n, "total": total} for key, n in
            sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:limit]]


def summarize(matches, start, end, card_label, season_label):
    selected = [m for m in matches if str(start) <= m["day"] <= str(end)]
    sides = [s for m in selected for s in m["sides"]]
    valid = [s for s in sides if s["positions"]]
    forms = Counter(formation(s["positions"]) for s in valid)
    wins = Counter(formation(s["positions"]) for s in valid if s["win"])
    cards = Counter(c for s in valid for c in s["cards"])
    seasons = Counter(c // 1_000_000 for s in valid for c in s["cards"])
    goals = Counter()
    goal_teams = 0
    for side in sides:
        if side["goals"] is not None:
            inside, outside = side["goals"]
            goals.update({"박스 안": inside, "박스 밖": outside})
            goal_teams += 1
    return {
        "start": str(start), "end": str(end), "matches": len(selected), "lineups": len(valid),
        "allFormations": forms,
        "formations": [{**row, "wins": wins[row["label"]]} for row in ranked(forms, len(valid))],
        "players": ranked(cards, cards.total(), card_label),
        "seasons": ranked(seasons, seasons.total(), season_label),
        "goals": ranked(goals, goals.total(), limit=2) if goals.total() else [],
        "goalTeams": goal_teams,
    }


def build_payload(data, today):
    raw = read(data / "meta-lab-samples.json", {})
    cards = {row["id"]: row["name"] for row in read(data / "meta/spid.json", [])}
    seasons = {row["seasonId"]: row["className"] for row in read(data / "meta/seasonid.json", [])}

    def season(key):
        return seasons.get(key, f"시즌 {key}")

    def player(key):
        return f"{cards.get(key, f'카드 {key}')} · {season(key // 1_000_000)}"

    def group(matches, start, end):
        return summarize(matches, start, end, player, season)

    # Fully completed KST days. Compare equal-length windows and omit patch day.
    end = today - dt.timedelta(days=1)
    start = end - dt.timedelta(days=6)
    previous = start - dt.timedelta(days=7)
    patch = next((row for row in read(data / "news/patch.json", {}).get("items", [])
                  if row.get("date") and str(today - dt.timedelta(days=21)) <= row["date"] < str(today)
                  and "UPDATE" in row.get("title", "").upper()), None)
    result = {"minimum": MIN_MATCHES, "modes": {}}
    for mode in MODES:
        matches = [row for row in raw.get("matches", {}).values() if row["mode"] == mode]
        current = group(matches, start, end)
        prior = group(matches, previous, start - dt.timedelta(days=1))
        patch_window = None
        if patch:
            day = dt.date.fromisoformat(patch["date"])
            length = min(7, (end - day).days)
            if length >= 1:
                patch_window = {"title": patch["title"], "date": str(day),
                                "before": group(matches, day - dt.timedelta(days=length), day - dt.timedelta(days=1)),
                                "after": group(matches, day + dt.timedelta(days=1), day + dt.timedelta(days=length))}
        result["modes"][mode] = {"updated": raw.get("updated", {}).get(mode), "current": current,
                                 "prior": prior, "patch": patch_window,
                                 "rank": raw.get("rank", {}).get(mode)}
    return result
