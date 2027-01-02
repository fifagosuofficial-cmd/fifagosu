"""Persistent, synthetic market breadth index; never invent missing price observations."""
from __future__ import annotations

import datetime as dt
import json
import math
import sys
from pathlib import Path

try:
    from .market_rank import MAX_SAFE_INTEGER
except ImportError:  # python crawler/... and site/build.py import path
    from market_rank import MAX_SAFE_INTEGER

BASIS = "fg-breadth-chain-v1"
BASE = 1000.0
RECENT_DAYS = 10        # Longest site comparison is 7 days; the rest absorbs missed scans.
KEEP_VALID = 3          # Ranking needs up to three observations (market_rank.MIN_OBSERVATIONS).

SHARDS = 200
# 거래 드묾: 최근 한 달 동안 가격이 바뀐 날이 10%도 안 되는 카드·강화. 매물이 없다는 뜻은 아니에요.
QUIET_DAYS = 35
QUIET_RATIO = 0.1
# AI 스쿼드 추천용: 가격이 3일에 한 번꼴로는 움직이고 최근 7일 안에도 움직여야 해요.
ACTIVE_RATIO = 0.3
ACTIVE_RECENT = 7
ACTIVE_MIN = 3
RECO_SIDES = {          # 왼쪽·오른쪽을 가리는 포지션 묶음: (오른쪽, 왼쪽)
    "FB": ({"RB", "RWB"}, {"LB", "LWB"}), "WM": ({"RM"}, {"LM"}), "W": ({"RW", "RF"}, {"LW", "LF"}),
}
QUIET_MIN = 14          # 비교할 날이 이보다 적으면(신규 카드) 판단하지 않아요.

# 인기 카드 지수: 랭커가 최근 7일에 3번 이상 쓴 카드의 8강 시세(주간 시장 글에만 써요). FG 지수와 따로 저장해요.
POPULAR_BASIS = "ranker-grade8-trimmed-chain-v1"
POPULAR_GRADE = "8"
POPULAR_USES = 3
POPULAR_MIN = 100       # 표본이 이보다 적은 날은 전날 카드 묶음을 그대로 써요.
POPULAR_COVER = 0.7     # 묶음의 70%가 안 되는 날은 건너뛰고 다음 날과 바로 이어요.
POPULAR_TRIM = 0.1      # 가장 많이 오른 10%와 내린 10%는 빼고 평균 내요.


def load(path, default):
    try:
        return json.loads(path.read_text("utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def valid(value):
    return type(value) is int and 0 < value <= MAX_SAFE_INTEGER


def recent_cutoff(dates, days=RECENT_DAYS):
    """First day to keep: ``days`` before the newest snapshot, and never later than the one before it."""
    dates = sorted({day for day in dates if day})
    if not dates:
        return ""
    cutoff = (dt.date.fromisoformat(dates[-1]) - dt.timedelta(days=days)).isoformat()
    return min(cutoff, dates[-2]) if len(dates) > 1 else cutoff


def trim(rows, cutoff):
    """Points from ``cutoff`` on, extended back until three valid prices are included."""
    keep = len(rows)
    found = 0
    while keep and (rows[keep - 1][0] >= cutoff or found < KEEP_VALID):
        keep -= 1
        found += valid(rows[keep][1])
    return rows[keep:]


def load_recent(data, dates, days=RECENT_DAYS):
    """``{card: {grade: [(date, price), ...]}}`` limited to the days the site compares.

    Shards are read one at a time, so memory stays flat however long the window is.
    """
    folder = Path(data) / "market" / "all_card_history"
    cutoff = recent_cutoff(dates, days)
    names = {}          # One shared string per date instead of one per price point.
    out = {}
    for shard in range(200):
        for card, grades in load(folder / f"{shard}.json", {}).items():
            out[card] = {grade: [(names.setdefault(day, day), value) for day, value in trim(rows, cutoff)]
                         for grade, rows in grades.items()}
    return out


def snapshot_dates(data):
    meta = load(Path(data) / "market/all_card_history_dates.json", {})
    return sorted(set(meta.get("dates", []))) if meta.get("basis") == "full-list-snapshots" else []


def quiet(rows, since=""):
    """Whether a price changed on under 10% of its observed days. Missed scans are skipped, not counted as still."""
    prices = [value for day, value in rows if day >= since and valid(value)]
    days = len(prices) - 1
    return days >= QUIET_MIN and sum(a != b for a, b in zip(prices, prices[1:])) < QUIET_RATIO * days


def active(rows, since=""):
    """Whether AI squad may recommend this card/grade: a price that really moves, and moved within the last week.
    Stricter than `not quiet`: a card that changed 4 times in 35 days is not marked quiet but is still hard to buy."""
    prices = [value for day, value in rows if day >= since and valid(value)]
    days = len(prices) - 1
    if days < ACTIVE_MIN:
        return days >= 0     # 막 나온 카드는 아직 판단할 수 없어 막지 않아요.
    moved = [a != b for a, b in zip(prices, prices[1:])]
    return sum(moved) >= ACTIVE_RATIO * days and any(moved[-ACTIVE_RECENT:])


def quiet_since(dates):
    return (dt.date.fromisoformat(dates[-1]) - dt.timedelta(days=QUIET_DAYS)).isoformat() if dates else ""


def mark_quiet(data, only_missing=False):
    """Add one 13-bit number per card to market/pool.json: bit (grade - 1) means rarely traded."""
    data = Path(data)
    path = data / "market/pool.json"
    pool = load(path, {})
    dates = snapshot_dates(data)
    if not pool.get("items") or not dates or (
            only_missing and "quiet" in pool and (data / "market/active.json").exists()):
        return None
    since = quiet_since(dates)
    masks, moving = {}, {}
    for shard in range(SHARDS):
        for card, grades in load(data / "market/all_card_history" / f"{shard}.json", {}).items():
            mask = sum(1 << (int(grade) - 1) for grade, rows in grades.items() if quiet(rows, since))
            if mask:
                masks[int(card)] = mask
            live = sum(1 << (int(grade) - 1) for grade, rows in grades.items() if active(rows, since))
            if live:
                moving[card] = live
    pool["items"] = [row[:4] + ([masks[row[0]]] if row[0] in masks else []) for row in pool["items"]]
    pool["quiet"] = {"days": QUIET_DAYS, "ratio": QUIET_RATIO, "minimum": QUIET_MIN}
    write(path, pool)
    write(data / "market/active.json", {"ratio": ACTIVE_RATIO, "recent": ACTIVE_RECENT, "items": moving})
    return len(masks)


def reco_side(group, names):
    """1: the card plays only the right side of this position group, 2: only the left, 0: both or unknown."""
    if group not in RECO_SIDES:
        return 0
    right, left = (bool(names & side) for side in RECO_SIDES[group])
    return 0 if right == left else 1 if right else 2


def mark_reco(data):
    """Add two numbers to every replacement candidate (data/reco): rarely traded grades and playable side.

    Runs before every build, because derive.step_reco rewrites the lists each day without them.
    A row is [*reco["fields"], 13-bit rarely traded mark, side]; trailing zeros are left out.
    """
    data = Path(data)
    masks = {row[0]: row[4] for row in load(data / "market/pool.json", {}).get("items") or [] if len(row) > 4}
    wanted = set().union(*(names for pair in RECO_SIDES.values() for names in pair))
    positions = {}
    for shard in range(SHARDS):
        for card, row in load(data / "list" / f"{shard}.json", {}).items():
            names = {pos[0] for pos in row.get("pos") or [] if pos} & wanted
            if names:
                positions[int(card)] = names
    marked = 0
    for path in sorted((data / "reco").glob("*.json")):
        reco = load(path, {})
        width, group = len(reco.get("fields") or []), reco.get("g")
        if not width:
            continue
        rows = []
        for row in reco.get("items") or []:
            extra = [masks.get(row[0], 0), reco_side(group, positions.get(row[0], set()))]
            while extra and not extra[-1]:
                extra.pop()
            marked += bool(extra)
            rows.append(row[:width] + extra)
        if rows and rows != reco["items"]:
            write(path, {**reco, "items": rows})
    return marked


def new_card_dates(data):
    result = {}
    for item in (load(data / "market/new_cards.json", {}).get("items") or []):
        if item.get("id") is not None:
            result[str(item["id"])] = item.get("d")
    today = load(data / "meta/new_today.json", {})
    if today.get("date"):
        result.update({str(key): today["date"] for key in today.get("ids", [])})
    return result


def build_index(data, history=None, dates=None, listed=None, new_dates=None, minimum=30):
    data = Path(data)
    if dates is None:
        meta = load(data / "market/all_card_history_dates.json", {})
        dates = meta.get("dates", []) if meta.get("basis") == "full-list-snapshots" else []
    dates = sorted(set(dates))
    saved = load(data / "market/fg_index.json", {})
    points = list(saved.get("points", [])) if saved.get("basis") == BASIS else []
    # Published points are immutable; repeated builds never compound the same date twice.
    if points:
        last = points[-1]["date"]
    elif dates:
        last = dates[0]
        points = [{"date": last, "value": BASE, "up": None, "down": None, "sample": None}]
    else:
        return {"basis": BASIS, "points": [], "latestSnapshot": None}
    # If the preceding snapshot is no longer available, don't fabricate a bridge.
    pairs = [(a, b) for a, b in zip(dates, dates[1:]) if b > last]
    if not pairs or pairs[0][0] != last:
        return {"basis": BASIS, "points": points, "latestSnapshot": dates[-1] if dates else None}
    new_dates = new_card_dates(data) if new_dates is None else {str(k): v for k, v in new_dates.items()}
    counts = [[0, 0, 0] for _ in pairs]
    endpoints = [dt.date.fromisoformat(b) for _, b in pairs]
    def scan(rows, eligible):
        for card_id, grade_rows in rows.items():
            if eligible is not None and card_id not in eligible:
                continue
            debut = new_dates.get(str(card_id))
            try:
                debut = dt.date.fromisoformat(debut) if debut else None
            except (TypeError, ValueError):
                debut = None
            allowed = [not debut or not 0 <= (end - debut).days <= 2 for end in endpoints]
            for grade in range(1, 14):
                prices = dict(grade_rows.get(str(grade), []))
                for i, (a, b) in enumerate(pairs):
                    if not allowed[i]:
                        continue
                    first, second = prices.get(a), prices.get(b)
                    if valid(first) and valid(second):
                        counts[i][0] += second > first
                        counts[i][1] += second < first
                        counts[i][2] += 1
    if history is not None:
        scan(history, listed)
    else:
        for shard in range(200):
            scan(load(data / "market/all_card_history" / f"{shard}.json", {}),
                 load(data / "list" / f"{shard}.json", {}))
    for (a, b), (up, down, sample) in zip(pairs, counts):
        if sample < minimum:
            break
        breadth = (up - down) / (up + down) if up + down else 0
        # 100% rising/falling moves this synthetic index by +/-10%, not actual BP returns.
        value = round(points[-1]["value"] * (1 + breadth / 10), 8)
        points.append({"date": b, "value": value, "up": up, "down": down,
                       "sample": sample, "from": a})
    return {"basis": BASIS, "points": points, "latestSnapshot": dates[-1] if dates else None}


def build_popular(data, refresh=False):
    """Chain the grade-8 prices of cards rankers use; published points never change.

    Each step uses the card list saved with the previous point, so a card that became
    popular after its price rose cannot lift the index. Only the very first run fills
    earlier days, with the list known on that day (``backfilledTo``).
    """
    data = Path(data)
    dates = snapshot_dates(data)
    saved = load(data / "market/popular_index.json", {})
    if saved.get("basis") != POPULAR_BASIS:
        saved = {"basis": POPULAR_BASIS, "points": [], "basket": [], "latestSnapshot": None}
    if not dates or (saved["latestSnapshot"] == dates[-1] and not refresh):
        return saved
    usage = load(data / "market/ranker_usage.json", {}).get("cards") or []
    picked = {str(card["id"]) for card in usage if (card.get("uses") or 0) >= POPULAR_USES}
    wanted = picked | set(saved["basket"])
    since = quiet_since(dates)
    prices, still = {}, set()
    for shard in range(SHARDS):
        ids = [card for card in wanted if int(card) % SHARDS == shard]
        rows_by_card = load(data / "market/all_card_history" / f"{shard}.json", {}) if ids else {}
        for card in ids:
            rows = rows_by_card.get(card, {}).get(POPULAR_GRADE, [])
            prices[card] = {day: value for day, value in rows if valid(value)}
            if quiet(rows, since):
                still.add(card)
    picked = sorted(card for card in picked - still if prices[card])
    points, basket = list(saved["points"]), saved["basket"]
    backfilled = saved.get("backfilledTo")
    if not points:
        basket, backfilled = picked, dates[-1]
        first = next((day for day in dates if sum(day in prices[card] for card in basket)
                      >= POPULAR_COVER * len(basket)), None)
        if len(basket) < POPULAR_MIN or not first:
            return saved
        points = [{"date": first, "value": BASE, "sample": None}]
    for day in [day for day in dates if day > points[-1]["date"]]:
        last = points[-1]
        moves = sorted(math.log(prices[card][day] / prices[card][last["date"]]) for card in basket
                       if day in prices[card] and last["date"] in prices[card])
        if len(moves) < POPULAR_COVER * len(basket):
            continue
        cut = int(len(moves) * POPULAR_TRIM)
        kept = moves[cut:len(moves) - cut]
        points.append({"date": day, "value": round(last["value"] * math.exp(sum(kept) / len(kept)), 8),
                       "sample": len(moves), "from": last["date"]})
    return {"basis": POPULAR_BASIS, "points": points, "latestSnapshot": dates[-1], "backfilledTo": backfilled,
            "basket": picked if len(picked) >= POPULAR_MIN else basket}


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), "utf-8")
    tmp.replace(path)


def persist(data):
    data = Path(data)
    result = build_index(data)
    if result["points"]:
        write(data / "market/fg_index.json", result)
    print(f"FG INDEX: {len(result['points'])} actual snapshot points")
    try:
        popular = build_popular(data, refresh=True)
        if popular["points"]:
            write(data / "market/popular_index.json", popular)
        print(f"POPULAR INDEX: {len(popular['points'])} points, {len(popular['basket'])} cards for the next day")
    except Exception as error:  # noqa: BLE001 — the weekly index must never stop the daily save and deploy
        print("::warning::POPULAR INDEX skipped:", error.__class__.__name__, str(error)[:180])


if __name__ == "__main__":
    folder = next((arg for arg in sys.argv[1:] if not arg.startswith("--")), "data")
    if "--mark-quiet" in sys.argv:
        print("QUIET CARDS:", mark_quiet(folder, only_missing=True))
        print("REPLACEMENT CARDS MARKED:", mark_reco(folder))
    else:
        persist(folder)
