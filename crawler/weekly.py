"""Weekly reports from the existing official-match collector and full market snapshots."""
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from pathlib import Path
import json

KST = timezone(timedelta(hours=9))
MIN_MATCHES = 20
MIN_ROW = 5
# Public 1v1 daily leaderboard starters; can be supplemented with RATING_SEEDS.
OFFICIAL_SEEDS = ("dong3959", "Vixii486", "맨유더비맨", "카리나")
POSITIONS = "GK SW RWB RB RCB CB LCB LB LWB RDM CDM LDM RM RCM CM LCM LM RAM CAM LAM RF CF LF RW RS ST LS LW".split()


def load(path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def save(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    temporary.replace(path)


def price(value):
    return type(value) is int and 0 < value <= 9007199254740991


def labels(data):
    names = {r["id"]: r["name"] for r in load(data / "meta/spid.json", [])}
    seasons = {r["seasonId"]: r["className"].split(" (")[0] for r in load(data / "meta/seasonid.json", [])}
    return names, seasons


def market_shards(data, out):
    meta = load(data / "market/all_card_history_dates.json", {})
    if meta.get("basis") != "full-list-snapshots" or not meta.get("dates"):
        return
    last = max(meta["dates"])
    names, seasons = labels(data)
    for i in range(200):
        cards = {}
        for card, grades in load(data / f"market/all_card_history/{i}.json", {}).items():
            spid = int(card)
            values = [dict(grades.get(str(g), [])).get(last) for g in range(1, 14)]
            cards[card] = [names.get(spid, card), seasons.get(spid // 1000000, str(spid // 1000000)),
                           *[p if price(p) else None for p in values]]
        save(out / f"{i}.json", {"date": last, "cards": cards})
    save(out / "manifest.json", {"date": last})


def clean_match(match):
    try:
        timestamp = datetime.fromisoformat(match["matchDate"].replace("Z", "+00:00"))
        day = (timestamp if timestamp.tzinfo else timestamp.replace(tzinfo=KST)).astimezone(KST).date()
    except (KeyError, TypeError, ValueError):
        return None
    sides = []
    for side in match.get("matchInfo") or []:
        detail = side.get("matchDetail") or {}
        if detail.get("matchEndType") != 0 or detail.get("matchResult") not in ("승", "무", "패"):
            break
        lineup = []
        for player in side.get("player") or []:
            pos, spid, grade = (player.get(k) for k in ("spPosition", "spId", "spGrade"))
            if type(pos) is int and 0 <= pos < len(POSITIONS):
                if type(spid) is not int or spid <= 0:
                    continue
                lineup.append([pos, spid, grade if type(grade) is int and 1 <= grade <= 13 else None])
        if len(lineup) == 11 and len({r[1] for r in lineup}) == 11:
            sides.append(lineup)
        else:
            sides.append(None)
    if len(sides) != 2:
        return None
    return {"date": day.isoformat(), "lineups": sides}


def daily_totals():
    return {"dedup": [], "lineups": 0, "positions": {}, "grades": {}}


def count_match(day, match, key):
    day["dedup"].append(key)
    for lineup in match["lineups"]:
        if lineup is None:
            continue
        day["lineups"] += 1
        for pos, card, grade in lineup:
            counts = day["positions"].setdefault(POSITIONS[pos], {})
            card = str(card)
            counts[card] = counts.get(card, 0) + 1
            if grade is not None:
                grade = str(grade)
                day["grades"][grade] = day["grades"].get(grade, 0) + 1


def combine_days(stored, matches, first, last):
    days = {day: counts for day, counts in stored.items() if first <= day <= last}
    seen = {key for row in days.values() for key in row["dedup"]}
    for key, match in matches.items():
        day = match["date"]
        if first <= day <= last and key not in seen:
            count_match(days.setdefault(day, daily_totals()), match, key)
            seen.add(key)
    return days


def record(data, matches, today=None):
    today = today or datetime.now(KST).date()
    path = data / "weekly-samples.json"
    cache = load(path, {})
    cutoff = (today - timedelta(days=20)).isoformat()
    # Persist daily marginal counts only. Fingerprints are never associated with lineups.
    stored = combine_days(cache.get("daily", {}), matches, cutoff, today.isoformat())
    save(path, {"daily": stored})


def match_key(match_id):
    return sha256(match_id.encode()).hexdigest()


def last_week(today):
    monday = today - timedelta(days=today.weekday())
    return monday - timedelta(days=7), monday - timedelta(days=1)


def summarize(daily, start, end, names, seasons):
    week = [counts for day, counts in daily.items() if start <= day <= end]
    matches = sum(len(day["dedup"]) for day in week)
    lineups = sum(day["lineups"] for day in week)
    by_position, grades, all_players = defaultdict(Counter), Counter(), Counter()
    for day in week:
        grades.update({int(grade): n for grade, n in day["grades"].items()})
        for position, counts in day["positions"].items():
            by_position[position].update({int(card): n for card, n in counts.items()})
    for counts in by_position.values():
        all_players.update(counts)

    def ranked(counts, limit=5, denominator=None):
        if matches < MIN_MATCHES:
            return []
        denominator = denominator or sum(counts.values())
        return [{"name": names.get(card, str(card)), "season": seasons.get(card // 1000000, ""),
                 "n": n, "pct": round(100 * n / denominator, 1)}
                for card, n in sorted(counts.items(), key=lambda x: (-x[1], x[0]))[:limit] if n >= MIN_ROW]

    return {"matches": matches, "lineups": lineups, "gradesKnown": sum(grades.values()),
            "popular": ranked(all_players, 10, lineups),
            "positions": [{"position": pos, "n": sum(by_position[pos].values()), "cards": ranked(by_position[pos], 3)}
                          for pos in POSITIONS if ranked(by_position[pos], 3)],
            "grades": [{"grade": g, "n": n, "pct": round(100 * n / sum(grades.values()), 1)}
                       for g, n in sorted(grades.items()) if matches >= MIN_MATCHES and n >= MIN_ROW]}


def weekly_market(data, start, end, names, seasons):
    baseline = (date.fromisoformat(start) - timedelta(days=1)).isoformat()
    fg = load(data / "market/fg_index.json", {})
    points = {p["date"]: p for p in fg.get("points", [])}
    a, b = points.get(baseline), points.get(end)
    index = {"pct": round((b["value"] / a["value"] - 1) * 100, 2),
             "from": baseline, "to": end, "value": round(b["value"], 2)} if a and b else None
    meta = load(data / "market/all_card_history_dates.json", {})
    up, down, n = [], [], 0
    if meta.get("basis") == "full-list-snapshots" and {baseline, end} <= set(meta.get("dates", [])):
        for i in range(200):
            for spid, grades in load(data / f"market/all_card_history/{i}.json", {}).items():
                values = dict(grades.get("1", []))
                old, new = values.get(baseline), values.get(end)
                if price(old) and price(new):
                    n += 1
                    change = (new - old) / old * 100
                    if change:
                        (up if change > 0 else down).append((change, int(spid)))
    def movers(items, rising):
        items.sort(key=lambda x: (-x[0] if rising else x[0], x[1]))
        return [{"name": names.get(card, str(card)), "season": seasons.get(card // 1000000, ""),
                 "pct": round(delta, 2)} for delta, card in items[:5]] if n >= 30 else []
    return {"index": index, "marketPairs": n, "up": movers(up, True), "down": movers(down, False)}


def publish(data, today=None):
    today = today or datetime.now(KST).date()
    first, last = last_week(today)
    start, end = first.isoformat(), last.isoformat()
    target = data / f"weekly/{start}.json"
    if target.exists():
        return
    names, seasons = labels(data)
    samples = load(data / "weekly-samples.json", {}).get("daily", {})
    report = summarize(samples, start, end, names, seasons)
    prior = load(data / f"weekly/{first - timedelta(days=7)}.json", {})
    old_share = {row["grade"]: row["pct"] for row in prior.get("grades", [])}
    for grade in report["grades"]:
        previous = old_share.get(grade["grade"])
        if previous is not None:
            grade["change"] = round(grade["pct"] - previous, 1)
    report.update(weekly_market(data, start, end, names, seasons))
    save(target, {"start": start, "end": end, **report})


def backfill(data):
    """One bounded pass over older public official results for the first edition."""
    from os import environ
    from urllib.parse import urlencode
    from rating import Api

    today = datetime.now(KST).date()
    if (data / f"weekly/{last_week(today)[0]}.json").exists():
        return
    api = Api(max_details=160)
    seeds = dict.fromkeys((*OFFICIAL_SEEDS, *environ.get("RATING_SEEDS", "").split(",")))
    seen, collected = set(), {}
    for nick in list(seeds)[:4]:
        if not nick.strip() or not (ouid := api.ouid(nick.strip())):
            continue
        ids = api.get("/fconline/v1/user/match?" + urlencode(
            {"ouid": ouid, "matchtype": 50, "offset": 10, "limit": 40}))
        pending = [mid for mid in ids if mid not in seen]
        seen.update(pending)
        for match in api.match_details(pending, 40):
            if match.get("matchId") and (cleaned := clean_match(match)):
                collected[match_key(str(match["matchId"]))] = cleaned
    record(data, collected, today)
    print(f"Weekly backfill collected {len(collected)} valid official matches.")


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("data", type=Path)
    parser.add_argument("--backfill", action="store_true")
    args = parser.parse_args()
    if args.backfill:
        backfill(args.data)
    publish(args.data)
