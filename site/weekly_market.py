"""주간 시장 글에 쓰는 숫자를 계산해요. 이미 모은 시세만 읽고, 넥슨에 새로 요청하지 않아요.

여기서는 숫자만 만들고 문장은 site/analysis_weekly.py 가 써요. 시세가 모자란 주는 None 을 돌려줘요.
"""
from __future__ import annotations

import datetime as dt
import math
import statistics
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parents[1] / "crawler")]
from fg_index import (POPULAR_BASIS, POPULAR_GRADE, POPULAR_MIN, POPULAR_TRIM, POPULAR_USES, SHARDS,  # noqa: E402
                      load, quiet, quiet_since, snapshot_dates, valid)

WEEK = 7
MIN_DAYS = 5                    # 일주일에 시세가 이보다 적게 모였으면 글을 내지 않아요.
GRADES = ("1", "3", "5", "8", "10")
MOVER_PRICE = 500_000           # 1만 BP 카드가 2만이 되는 것 같은 움직임은 순위에서 빼요.
MOVERS = 5
FOLLOW = 20                     # 지난주에 가장 많이 오른·내린 카드 수
GROUP_MIN = 10                  # 카드가 이보다 적은 포지션은 숫자를 내지 않아요.
POSITIONS = (("FW", ("ST", "CF")), ("W", ("LW", "RW", "LM", "RM")), ("AM", ("CAM",)), ("CM", ("CM",)), ("DM", ("CDM",)),
             ("FB", ("LB", "RB", "LWB", "RWB")), ("CB", ("CB",)), ("GK", ("GK",)))


def day(value):
    return dt.date.fromisoformat(value)


def back(value, days):
    return (day(value) - dt.timedelta(days=days)).isoformat()


def on_or_before(dates, target, slack=2):
    """target 이거나, 없으면 그 앞 slack 일 안에서 가장 가까운 시세 날짜."""
    near = [d for d in dates if back(target, slack) <= d <= target]
    return near[-1] if near else None


def percent(ratio):
    return round((ratio - 1) * 100, 1)


def trimmed(values):
    values = sorted(values)
    cut = int(len(values) * POPULAR_TRIM)
    kept = values[cut:len(values) - cut]
    return sum(kept) / len(kept)


def chain(prices, dates):
    """인기 카드 지수와 같은 방식(하루 변동의 절사평균을 이어 붙임)으로 만든 흐름. 첫날이 1이에요."""
    out, level = {dates[0]: 1.0}, 0.0
    for a, b in zip(dates, dates[1:]):
        moves = [math.log(rows[b] / rows[a]) for rows in prices if a in rows and b in rows]
        if len(moves) < POPULAR_MIN:
            out, level = {b: 1.0}, 0.0      # 비교할 카드가 모자란 날에서는 잇지 않고 그날부터 다시 시작해요.
            continue
        level += trimmed(moves)
        out[b] = math.exp(level)
    return out


def changes(prices, start, end):
    return {card: rows[end] / rows[start] for card, rows in prices.items() if start in rows and end in rows}


def streak(points):
    """전날과 같은 방향으로 간 비율. 하루 간격으로 이어진 날만 세요."""
    moves = {b["date"]: b["value"] / a["value"] - 1 for a, b in zip(points, points[1:])
             if (day(b["date"]) - day(a["date"])).days == 1}
    result = {}
    for name, sign in (("down", -1), ("up", 1)):
        after = [moves[later] for d, move in moves.items() if move * sign > 0
                 for later in [(day(d) + dt.timedelta(days=1)).isoformat()] if later in moves]
        result[name] = {"hit": sum(move * sign > 0 for move in after), "n": len(after)}
    return result


def names(data):
    seasons, restricted = {}, set()
    for row in load(data / "meta/seasonid.json", []):
        label = str(row.get("className") or "")
        seasons[row.get("seasonId")] = label.split(" (")[0]
        if "제한" in label or "bound" in label.lower():
            restricted.add(row.get("seasonId"))
    return seasons, restricted


def compute(data, friday):
    """friday(YYYY-MM-DD)에 나갈 글의 숫자. 시세가 모자라면 (None, 이유)."""
    data = Path(data)
    dates = [d for d in snapshot_dates(data) if d <= friday]
    if not dates or dates[-1] < back(friday, 1):
        return None, "금요일이나 목요일 시세가 없어요"
    # 카드가 일부만 모인 날에는 인기 카드 지수가 없어요. 그런 날은 빼고, 지수가 있는 가장 가까운 앞날을 써요.
    index = load(data / "market/popular_index.json", {})
    level = {p["date"]: p["value"] for p in index.get("points", [])} if index.get("basis") == POPULAR_BASIS else {}
    dates = [d for d in dates if d in level]
    end = on_or_before(dates, friday)
    if not end:
        return None, "이번 주 후반에 인기 카드 지수가 없어요"
    observed = [d for d in dates if back(friday, WEEK) < d <= friday]
    if len(observed) < MIN_DAYS:
        return None, f"이번 주 시세가 {len(observed)}일뿐이에요"
    start = on_or_before(dates, back(end, WEEK))
    if not start:
        return None, "일주일 전 시세가 없어요"
    before = on_or_before(dates, back(start, WEEK))
    points = [p for p in index["points"] if p["date"] in dates and p["date"] <= end]

    used = {str(row["id"]): row.get("uses") or 0 for row in load(data / "market/ranker_usage.json", {}).get("cards") or []}
    basket = [card for card, uses in used.items() if uses >= POPULAR_USES]
    top = {str(row["id"]): row.get("uses") or 0 for row in load(data / "market/ranker_top_usage.json", {}).get("cards") or []} or used
    info = load(data / "index.json", {}).get("c", {})
    seasons, restricted = names(data)
    since = quiet_since(dates)
    prices, listed = {}, {}
    for shard in range(SHARDS):
        ids = [card for card in {*basket, *top} if int(card) % SHARDS == shard]
        history = load(data / "market/all_card_history" / f"{shard}.json", {}) if ids else {}
        cards = load(data / "list" / f"{shard}.json", {}) if ids else {}
        for card in ids:
            # 거래 드묾(한 달 내내 가격이 거의 그대로인) 카드·강화는 처음부터 빼요.
            prices[card] = {grade: {d: v for d, v in rows if d <= end and valid(v)}
                            for grade, rows in history.get(card, {}).items()
                            if grade in GRADES and not quiet([row for row in rows if row[0] <= end], since)}
            listed[card] = cards.get(card) or {}

    def grade_prices(grade, cards=basket):
        return {card: prices[card][grade] for card in cards if grade in prices[card]}

    five = grade_prices(POPULAR_GRADE)
    week = changes(five, start, end)
    if len(week) < POPULAR_MIN:
        return None, f"비교할 인기 카드가 {len(week)}장뿐이에요"
    last = changes(five, before, start) if before else {}

    month = [d for d in dates if d >= back(end, 30)]
    grades = {}
    for grade in GRADES:
        # 5강은 홈 그래프와 같은 인기 카드 지수를 그대로 써요.
        line = {d: level[d] for d in month if d in level} if grade == POPULAR_GRADE else chain(list(grade_prices(grade).values()), month)
        if start in line and end in line:
            grades[grade] = {"change": percent(line[end] / line[start]),
                             "prev": percent(line[start] / line[before]) if before and before in line else None,
                             "fromHigh": percent(line[end] / max(line.values())),
                             "line": [[d, percent(v / line[start])] for d, v in line.items() if d >= start]}

    positions = []
    for key, members in POSITIONS:
        group = [ratio for card, ratio in week.items() if (info.get(card) or [None, None])[1] in members]
        past = [ratio for card, ratio in last.items() if (info.get(card) or [None, None])[1] in members]
        if len(group) >= GROUP_MIN:
            positions.append({"key": key, "cards": len(group), "change": percent(statistics.median(group)),
                              "prev": percent(statistics.median(past)) if len(past) >= GROUP_MIN else None})

    movers = []
    for card, ratio in changes(grade_prices(POPULAR_GRADE, top), start, end).items():
        row, now, then = info.get(card) or [], prices[card][POPULAR_GRADE][end], prices[card][POPULAR_GRADE][start]
        season = int(card) // 1_000_000
        if min(now, then) < MOVER_PRICE or season in restricted or not listed[card].get("name") or len(row) < 3 or ratio == 1:
            continue
        movers.append({"id": int(card), "name": listed[card]["name"], "season": seasons.get(season) or str(season),
                       "pos": row[1], "ovr": row[0], "pay": row[2], "uses": top[card],
                       "from": then, "to": now, "change": percent(ratio)})
    movers.sort(key=lambda m: (-abs(math.log(m["to"] / m["from"])), m["id"]))

    follow = None
    ranked = sorted((card for card in last if card in week and five[card][before] >= MOVER_PRICE), key=lambda c: (last[c], c))
    if len(ranked) >= FOLLOW * 3:
        follow = {name: {"n": FOLLOW, "up": sum(week[c] > 1 for c in group), "down": sum(week[c] < 1 for c in group),
                         "past": percent(statistics.median(last[c] for c in group)), "now": percent(statistics.median(week[c] for c in group))}
                  for name, group in (("risers", ranked[-FOLLOW:]), ("fallers", ranked[:FOLLOW]))}

    fg = {p["date"]: p["value"] for p in load(data / "market/fg_index.json", {}).get("points", [])}
    shown = [p for p in points if start <= p["date"] <= end]
    days = [{"date": b["date"], "from": a["date"], "change": percent(b["value"] / a["value"])} for a, b in zip(shown, shown[1:])]
    recent = [p["value"] for p in points if p["date"] >= back(end, 30)]
    run, stop = 0, end                      # 같은 방향으로 몇 주째인지
    sign = 1 if level[end] >= level[start] else -1
    while True:
        earlier = on_or_before([p["date"] for p in points], back(stop, WEEK))
        if not earlier or (level[stop] / level[earlier] - 1) * sign < .01:
            break
        run, stop = run + 1, earlier
    return {
        "friday": friday, "from": start, "to": end, "days": len(observed),
        "span": (day(end) - day(start)).days,
        "missing": [d for d in (back(end, n) for n in range((day(end) - day(start)).days - 1, 0, -1)) if d not in dates],
        "cards": len(week), "up": sum(r > 1 for r in week.values()), "down": sum(r < 1 for r in week.values()),
        "price": [int(statistics.median(five[c][start] for c in week)), int(statistics.median(five[c][end] for c in week))],
        "change": percent(level[end] / level[start]),
        "prev": percent(level[start] / level[before]) if before and before in level else None,
        "line": [[p["date"], percent(p["value"] / level[start])] for p in points if p["date"] >= (before or start)],
        "moves": days, "run": run,
        "month": "low" if level[end] <= min(recent) else "high" if level[end] >= max(recent) else "",
        "fg": percent(fg[end] / fg[start]) if start in fg and end in fg else None,
        "fgPrev": percent(fg[start] / fg[before]) if before in fg and start in fg else None,
        "grades": grades, "positions": positions, "movers": movers[:MOVERS], "follow": follow,
        "rule": streak([p for p in points if p["date"] >= back(end, 45)]),
    }, ""
