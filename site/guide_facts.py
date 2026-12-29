"""Collected figures shown on the guide and diagnosis pages. Missing data leaves its section out."""
import json
from collections import Counter, defaultdict
from pathlib import Path
from statistics import median

from meta_lab import formation

GROUPS = [("ST", "스트라이커"), ("W", "윙어"), ("AM", "공격형 미드필더"), ("WM", "측면 미드필더"),
          ("CM", "중앙 미드필더"), ("DM", "수비형 미드필더"), ("FB", "풀백"), ("CB", "센터백"), ("GK", "골키퍼")]
POSITIONS = ("ST", "CF", "CAM", "CM", "CDM", "LB", "CB", "RB", "GK")
HIGH_OVR = 120
MIN_MATCHES = 100
MIN_CARDS = 100
MIN_RATING = 30


def _load(path):
    try:
        return json.loads(Path(path).read_text("utf-8"))
    except (OSError, ValueError):
        return {}


def won(n):
    n = int(n)
    if n >= 10**8:
        value = n / 10**8
        return (f"{value:,.0f}" if value >= 100 else f"{value:.1f}".rstrip("0").rstrip(".")) + "억"
    if n >= 10**4:
        return f"{n / 10**4:,.0f}만"
    return f"{n:,}"


def match_facts(data, mode):
    rows = [m for m in (_load(data / "meta-lab-samples.json").get("matches") or {}).values() if m.get("mode") == mode]
    if len(rows) < MIN_MATCHES:
        return None
    wins, goals, shots = Counter(), [], [0, 0, 0, 0, 0]
    dribble = [0, 0]
    for match in rows:
        for side in match["sides"]:
            if side.get("win") and side.get("positions"):
                wins[formation(side["positions"])] += 1
            if side.get("goals") and side.get("distance"):
                goals.append(sum(side["goals"]))
                outside, inside, outside_goals = side["distance"]
                shots[0] += outside
                shots[1] += inside
                shots[2] += outside_goals
                shots[3] += side["goals"][0]
                shots[4] += 1
            if side.get("dribble"):
                dribble[0] += side["dribble"][0]
                dribble[1] += side["dribble"][1]
    total = sum(wins.values())
    if not total or not shots[0] or not shots[1]:
        return None
    return {"matches": len(rows), "from": min(m["day"] for m in rows), "to": max(m["day"] for m in rows),
            "wins": total, "formations": [(k, n, n / total * 100) for k, n in wins.most_common(5)],
            "goals": sum(goals) / len(goals), "shots": (shots[0] + shots[1]) / shots[4],
            "inShare": shots[1] / (shots[0] + shots[1]) * 100,
            "inRate": shots[3] / shots[1] * 100, "outRate": shots[2] / shots[0] * 100,
            "dribble": dribble[1] / dribble[0] * 100 if dribble[0] else None}


def rating_facts(data):
    source = _load(data / "rating.json")
    result = {"date": str(source.get("updated", ""))[:10]}
    for mode in ("50", "52"):
        groups = (source.get(mode) or {}).get("groups") or {}
        # Only the champions-and-above basis, never the widened fallback.
        result[mode] = {key: groups[key] for key, _ in GROUPS
                        if groups.get(key, {}).get("n", 0) >= MIN_RATING and groups[key].get("basis") == "≤900"}
    result["rows"] = [(name, result["50"].get(key), result["52"].get(key)) for key, name in GROUPS
                      if key in result["50"] or key in result["52"]]
    return result if result["rows"] else None


def season_names(data):
    return {s["seasonId"]: s["className"] for s in (_load(data / "meta" / "seasonid.json") or [])}


def grade_facts(pool, bonus, names):
    # Bound ("제한") seasons cannot be traded, so their listed prices would distort the medians.
    cards = [x[3] for x in pool.get("items", []) if x[2] >= HIGH_OVR and len(x[3]) == 13
             and "제한" not in names.get(x[0] // 10**6, "")
             and all(type(v) is int and v > 0 for v in x[3])]
    if len(cards) < MIN_CARDS:
        return None
    rows = []
    for grade, ovr, chance, _ in bonus:
        step = None if grade == 13 else median(c[grade] / c[grade - 1] for c in cards)
        rows.append({"grade": grade, "ovr": ovr, "chance": chance, "tries": 100 / chance if chance else None,
                     "step": step, "raw": median(c[grade - 1] for c in cards), "price": won(median(c[grade - 1] for c in cards))})
    best = max(rows[:-1], key=lambda r: r["step"])
    return {"date": pool.get("date"), "cards": len(cards), "rows": rows, "best": best,
            "waves": [(name, low, won(8 * rows[low - 1]["raw"]), plus)
                      for name, low, plus in (("은빛 물결", 5, 3), ("금빛 물결", 8, 4), ("백금빛 물결", 11, 5))]}


def team_facts(data):
    catalog = _load(data / "teamcolor" / "teamcolors.json").get("items") or []
    ranks = _load(data / "meta-lab-samples.json").get("rank") or {}
    effects = {}
    for item in catalog:
        if item.get("type") in ("club", "nation") and item.get("effects"):
            effects[item["name"]] = item["effects"][-1]
    modes = []
    for mode, label in (("50", "공식경기"), ("52", "감독모드")):
        rank = ranks.get(mode) or {}
        teams = [(t["label"], t["value"], effects[t["label"]]["raw"], effects[t["label"]]["requiredCount"])
                 for t in rank.get("teams", []) if t["label"] in effects and t["value"] >= 2][:4]
        if teams:
            modes.append({"label": label, "date": rank["at"][:10], "total": rank["total"], "teams": teams})
    if not modes:
        return None
    count = Counter(item.get("type") for item in catalog)
    return {"modes": modes, "club": count["club"], "nation": count["nation"], "special": count["special"]}


def season_facts(data, pool):
    usage = _load(data / "market" / "ranker_top_usage.json")
    names = season_names(data)
    total = sum(c["uses"] for c in usage.get("cards", []))
    if not total or not pool.get("items"):
        return None
    uses = Counter()
    for card in usage["cards"]:
        uses[card["id"] // 10**6] += card["uses"]
    cards = defaultdict(list)
    for card in pool["items"]:
        cards[card[0] // 10**6].append(card)
    rows = []
    for sid, n in uses.most_common(8):
        own = cards.get(sid) or []
        prices = [c[3][0] for c in own if c[3] and c[3][0]]
        if own and prices:
            rows.append({"name": names.get(sid, str(sid)).split(" (")[0], "share": n / total * 100, "cards": len(own),
                         "ovr": median(c[2] for c in own), "price": won(median(prices))})
    return {"date": str(usage.get("updated", ""))[:10], "range": usage.get("rankRange"), "top": len(usage["cards"]),
            "rows": rows, "all": len(pool["items"]), "seasons": len(cards)} if rows else None


def pay_facts(data):
    index = _load(data / "index.json")
    pays = defaultdict(list)
    for card in (index.get("c") or {}).values():
        if card[0] and card[2]:
            pays[card[2]].append(card[0])
    rows = [(pay, len(pays[pay]), median(pays[pay]), max(pays[pay])) for pay in range(20, 35, 2) if len(pays[pay]) >= 20]
    return {"date": str(index.get("updated", ""))[:10], "rows": rows} if len(rows) >= 2 else None


def trait_facts(data):
    source = _load(data / "meta-lab-manager-traits.json")
    rows = []
    for pos in POSITIONS:
        row = (source.get("positions") or {}).get(pos) or {}
        if row.get("total", 0) >= 20 and row.get("rows"):
            top = row["rows"][0]
            rows.append((pos, top["label"], top["count"], row["total"]))
    return {"date": str(source.get("updated", ""))[:10], "rows": rows} if rows else None


def build_facts(data, grades):
    data = Path(data)
    pool = _load(data / "market" / "pool.json")
    return {"official": match_facts(data, "50"), "manager": match_facts(data, "52"), "rating": rating_facts(data),
            "grade": grade_facts(pool, grades, season_names(data)) if pool else None, "team": team_facts(data),
            "season": season_facts(data, pool) if pool else None, "pay": pay_facts(data), "traits": trait_facts(data),
            # Same base rate and discounts as the sale calculator (sim.js feeRate).
            "fees": [(label, 40 * (100 - cut) / 100, won(10**8 * (1 - 40 * (100 - cut) / 10000)))
                     for label, cut in (("감면 없음", 0), ("TOP CLASS", 20), ("PC방", 30), ("PC방 + TOP CLASS", 50))]}
