"""매주 금요일 나가는 "이번 주 시장" 글. AI 없이 weekly_market.py 의 숫자로만 써요.

  python site/analysis_weekly.py data              # 수집 작업이 매일 불러요. 금요일(늦으면 토요일)에만 글을 만들어요.
  python site/analysis_weekly.py data --friday 2026-12-18 --out /tmp/weekly   # 지난 날짜로 미리보기

- 한 번 나간 글은 바뀌지 않아요: 완성된 글을 data/analysis-weekly/날짜.json 에 저장하고, 사이트는 그 파일만 읽어요.
- 시세가 모자란 주(7일 중 5일 미만)에는 글을 내지 않아요.
- 구성 네 가지를 돌려 쓰고, 문장은 오름·내림·제자리와 그 주의 숫자에 따라 달라져요.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
from html import escape
from pathlib import Path

SITE = Path(__file__).resolve().parent
sys.path[:0] = [str(SITE)]

from analysis_posts import TONES, pick, table  # noqa: E402
from charts import diffs, lines  # noqa: E402

KST = dt.timezone(dt.timedelta(hours=9))
FIRST = dt.date(2027, 1, 22)            # 예약 글이 1월 16일에 끝나고 난 첫 금요일
FOLDER = "analysis-weekly"
LATE_DAYS = 1                           # 금요일 수집이 실패하면 토요일 수집 때까지만 다시 시도해요.
FLAT = 3                                # 인기 카드 지수가 3% 안에서 움직이면 제자리로 봐요.
THUMBS = {"up": ("weekly-up-1", "weekly-up-2", "weekly-up-3"), "down": ("weekly-down-1", "weekly-down-2", "weekly-down-3"),
          "flat": ("weekly-flat-1", "weekly-flat-2")}
POSITION = {"FW": "스트라이커", "W": "측면 공격수", "AM": "공격형 미드필더", "CM": "중앙 미드필더", "DM": "수비형 미드필더",
            "FB": "풀백", "CB": "센터백", "GK": "골키퍼"}
ORDER = ("첫째", "둘째", "셋째", "넷째", "다섯째")
COUNT = ("", "한", "두", "세", "네", "다섯")
DAY = "월화수목금토일"


# ---- 숫자와 말
def bp(value):
    if value >= 100_000_000:
        man = value % 100_000_000 // 10_000
        return f"{value // 100_000_000:,}억" + (f" {man:,}만" if man else "")
    return f"{(value + 5_000) // 10_000:,}만" if value >= 100_000 else f"{value:,}"


def size(x):
    x = abs(x)
    return f"{x:.0f}%" if x >= 10 else f"{x:.1f}".removesuffix(".0") + "%"


def signed(x):
    return size(x) if round(x, 1) == 0 else ("+" if x > 0 else "-") + size(x)


def moved(x, end="어요"):
    """'18% 내렸어요' 처럼. 1%가 안 되면 거의 그대로."""
    if abs(x) < 1:
        return "거의 그대로였" + end
    return f"{size(x)} {'올랐' if x > 0 else '내렸'}{end}"


def josa(word, pair):
    """받침에 맞는 조사. pair 는 '이/가' 처럼 받침 있을 때/없을 때 순서."""
    with_final, without = pair.split("/")
    final = (ord(word[-1]) - 0xAC00) % 28 if "가" <= word[-1] <= "힣" else 0
    return word + (without if not final or (with_final == "으로" and final == 8) else with_final)


def date(value):
    d = dt.date.fromisoformat(value)
    return f"{d.month}월 {d.day}일"


def weekday(value):
    return DAY[dt.date.fromisoformat(value).weekday()] + "요일"


def week_name(friday):
    d = dt.date.fromisoformat(friday)
    return f"{d.month}월 {ORDER[(d.day - 1) // 7]} 주"


def tone_of(change):
    return "flat" if abs(change) < FLAT else "up" if change > 0 else "down"


def ticks(values):
    low, high = min(0, *values), max(0, *values)
    step = next(s for s in (1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000) if (high - low) / s <= 4)
    first, last = int(low // step), int(-(-high // step))
    return [n * step for n in range(first, max(last, first + 1) + 1)]


def card(m):
    return escape(f"{m['name']} {m['season']}")


def ratio_text(m):
    r = m["to"] / m["from"]
    if r >= 2:
        return f"{'두' if r < 3 else '세' if r < 4 else int(r)} 배 {'넘게 ' if r % 1 else ''}올랐어요".replace(f"{int(r)} 배", f"{int(r)}배")
    if r <= .5:
        return "3분의 1 아래로 내려왔어요" if r <= 1 / 3 else "절반 아래로 내려왔어요"
    return moved(m["change"])


def ratio_cell(m):
    r = m["to"] / m["from"]
    return f"{r:.1f}배" if r >= 2 else signed(m["change"])


class Writer:
    """한 주의 숫자(f)를 읽어 문단을 만들어요. n 은 몇 번째 글인지(구성·문장 순서를 정해요)."""

    def __init__(self, f, n):
        self.f, self.n, self.state = f, n, tone_of(f["change"])
        self.week = week_name(f["friday"])
        places = sorted((p for p in f["positions"] if p["key"] != "GK"), key=lambda p: p["change"])
        self.low, self.high = (places[0], places[-1]) if places else (None, None)
        self.keeper = next((p for p in f["positions"] if p["key"] == "GK"), None)
        self.fallers = [m for m in f["movers"] if m["change"] < 0]
        self.risers = [m for m in f["movers"] if m["change"] > 0]
        rule = f["rule"]
        self.rule_few = any(rule[k]["n"] < 8 for k in ("down", "up"))
        self.rule_ok = not self.rule_few and all(rule[k]["hit"] >= .6 * rule[k]["n"] for k in ("down", "up"))
        marks = {g: row for g, row in f["grades"].items() if g != "10"}
        self.deep = min(marks, key=lambda g: marks[g]["fromHigh"]) if marks else None
        self.shallow = max(marks, key=lambda g: marks[g]["fromHigh"]) if marks else None

    def say(self, *options, shift=0):
        return options[(self.n + shift) % len(options)]

    # ---- 첫 문단
    def intro(self):
        f = self.f
        span = f"{date(f['from'])}부터 {date(f['to'])}까지"
        if self.state == "flat":
            opening = self.say("겉으로는 조용한 한 주였어요.", "인기 카드 값이 이번 주에는 제자리에 머물렀어요.", "한 주를 통째로 보면 달라진 게 거의 없어요.")
            core = (f"랭커가 많이 쓰는 카드의 8강 시세는 {span} <b>{signed(f['change'])}</b>로 거의 그대로예요. "
                    f"그런데 한 장씩 보면 {f['up']}장이 오르고 {f['down']}장이 내렸어요.")
        elif self.state == "down":
            opening = "인기 카드 값이 조금 내려왔어요." if f["change"] > -8 else self.say("카드를 사려고 기다린 사람에게는 나쁘지 않은 한 주였어요.", "인기 카드 값이 한 단계 내려왔어요.", "일주일 전에 산 카드라면 지금 값이 아쉬울 수 있어요.")
            core = (f"랭커가 많이 쓰는 카드의 8강 시세가 {span} <b>{size(f['change'])} 내렸어요</b>. "
                    f"{f['cards']}장 중 {f['down']}장이 내렸고 오른 카드는 {f['up']}장이에요.")
        else:
            opening = "인기 카드 값이 조금 올랐어요." if f["change"] < 8 else self.say("살 카드를 미뤄 둔 사람에게는 아쉬운 한 주였어요.", "인기 카드 값이 한 단계 올라갔어요.", "지난주에 본 가격을 떠올리고 들어가면 놀랄 수 있어요.")
            core = (f"랭커가 많이 쓰는 카드의 8강 시세가 {span} <b>{size(f['change'])} 올랐어요</b>. "
                    f"{f['cards']}장 중 {f['up']}장이 올랐고 내린 카드는 {f['down']}장이에요.")
        month = {"low": " 최근 한 달 중 가장 낮은 값이에요.", "high": " 최근 한 달 중 가장 높은 값이에요."}.get(f["month"], "")
        return f"<p>{opening} {core}{month}</p>"

    # ---- 하루하루 흐름
    def flow(self):
        f = self.f
        moves = f["moves"]
        big = max(moves, key=lambda m: abs(m["change"]))
        same = [m for m in moves if m["change"] * f["change"] > 0]
        focused = self.state != "flat" and big in same and abs(big["change"]) >= .45 * abs(f["change"])
        gap = (dt.date.fromisoformat(big["date"]) - dt.date.fromisoformat(big["from"])).days
        when = f"{date(big['date'])}({weekday(big['date'])})"
        if self.state == "flat":
            head = self.say("오른 날과 내린 날이 서로 지웠다", "하루하루는 조용하지 않았다") if abs(big["change"]) >= 2 else "하루 변동도 작았다"
        else:
            word = "올랐다" if self.state == "up" else "내렸다"
            head = f"{weekday(big['date'])} 하루에 크게 {word}" if focused and gap == 1 else f"며칠에 걸쳐 나눠서 {word}"
        jump = f"{gap}일 사이에" if gap > 1 else "하루 만에"
        text = f"가장 크게 움직인 날은 {when}이에요. {jump} {moved(big['change'])}."
        if self.state != "flat":
            word = "오른" if self.state == "up" else "내린"
            text += (f" 시세를 비교한 {len(moves)}번 모두 {'올랐' if self.state == 'up' else '내렸'}어요." if len(same) == len(moves)
                     else f" 시세를 비교한 {len(moves)}번 중 {word} 날은 {len(same)}번이에요.")
            against = [m for m in moves if m["change"] * f["change"] < 0 and abs(m["change"]) >= 1]
            if against:
                m = max(against, key=lambda m: abs(m["change"]))
                text += f" 반대로 {weekday(m['date'])}에는 {moved(m['change'])}."
        values = [v for _, v in f["line"]]
        chart = lines(f"인기 카드 8강 시세: {date(f['from'])}을 0%로", [d[5:].replace("-", ".") for d, _ in f["line"]],
                      [("인기 카드", values)], ticks(values), base=0, unit="%")
        extra = ""
        if f["fg"] is not None:
            if f["fg"] * f["change"] < 0 and min(abs(f["fg"]), abs(f["change"])) >= 1:
                extra = f"<p>같은 기간 FG 지수는 {moved(f['fg'])}. " + self.say(
                    "FG 지수는 모든 카드를 똑같이 한 장으로 세기 때문에, 잘 안 쓰는 카드가 많이 움직이면 인기 카드와 반대로 가요. 살 카드가 정해졌다면 그 카드의 시세 그래프를 보세요.",
                    "전체 시장과 랭커 카드가 반대로 움직인 주예요. 살 카드의 방향은 카드 창의 시세 그래프에서 봐야 해요.",
                    "잘 안 쓰는 카드까지 모두 세는 지수라서 인기 카드와 방향이 달랐어요.") + "</p>"
            else:
                extra = "<p>" + self.say(f"전체 카드를 한 장씩 세는 FG 지수도 같은 기간 {moved(f['fg'])}." if abs(f["fg"]) >= 1 else f"전체 카드를 한 장씩 세는 FG 지수는 {moved(f['fg'])}.",
                                         f"랭커 카드 밖까지 넓혀 본 FG 지수는 {moved(f['fg'])}.") + "</p>"
        return f"<h2>{head}</h2>\n{chart}\n<p>{text}</p>\n{extra}"

    # ---- 강화 단계
    def grades(self, as_lines=False):
        rows = self.f["grades"]
        if len(rows) < 3:
            return ""
        low, high = min(rows, key=lambda g: rows[g]["change"]), max(rows, key=lambda g: rows[g]["change"])
        a, b = rows[low]["change"], rows[high]["change"]
        if a <= -1 and b >= 1:
            head = f"{high}강은 오르고 {low}강은 내렸다"
        elif b - a < 5:
            head = "강화 단계별 차이는 작았다"
        else:
            head = f"{low}강이 가장 많이 내렸다" if a < 0 and abs(a) >= abs(b) else f"{high}강이 가장 많이 올랐다"
        if as_lines:
            shown = [g for g in ("1", "8", "11") if g in rows]
            days = [d for d, _ in rows[shown[0]]["line"] if all(d in dict(rows[g]["line"]) for g in shown)]
            series = [(f"{g}강", [dict(rows[g]["line"])[d] for d in days]) for g in shown]
            chart = lines(f"강화 단계별 시세: {date(self.f['from'])}을 0%로", [d[5:].replace("-", ".") for d in days], series,
                          ticks([v for _, vals in series for v in vals]), base=0, unit="%")
        else:
            chart = diffs("랭커 카드의 강화 단계별 일주일 변화", [(f"{g}강", rows[g]["change"]) for g in rows], note="단위는 %예요. 오른쪽은 오름, 왼쪽은 내림이에요.")
        text = f"{low}강은 {moved(a, '고')} {high}강은 {moved(b)}." if b - a >= 5 else f"가장 많이 벌어진 {low}강과 {high}강의 차이가 {b - a:.1f}%포인트예요."
        if b - a >= 5:
            text += " " + self.say("같은 선수라도 단계마다 가격이 따로 움직인다는 뜻이에요.", "선수만 보고 비싸졌다, 싸졌다를 말하기 어려운 이유예요.",
                                   "살 단계를 먼저 정하고 그 단계의 가격을 봐야 해요.")
        deep, shallow = rows.get(self.deep), rows.get(self.shallow)
        if deep and shallow and shallow["fromHigh"] - deep["fromHigh"] >= 5:
            text += f" 최근 한 달 고점과 비교하면 {self.deep}강이 {size(deep['fromHigh'])} 낮아서 차이가 가장 크고, "
            text += f"{self.shallow}강은 " + ("지금이 고점이에요." if shallow["fromHigh"] > -1 else f"{size(shallow['fromHigh'])}만 낮아요.")
        return f"<h2>{head}</h2>\n{chart}\n<p>{text}</p>"

    # ---- 포지션
    def places(self, as_chart=False):
        rows = sorted(self.f["positions"], key=lambda p: p["change"], reverse=self.f["change"] > 0)
        if len(rows) < 4:
            return ""
        lead, tail = (self.high, self.low) if self.f["change"] > 0 else (self.low, self.high)
        spread = abs(lead["change"] - tail["change"])
        name, other = POSITION[lead["key"]], POSITION[tail["key"]]
        up = lead["change"] > 0
        if spread < 4:
            head, text = "포지션별로는 비슷하게 움직였다", f"{josa(name, '과/와')} {other}의 차이가 {spread:.1f}%포인트라 어느 한 자리가 따로 움직였다고 보기 어려워요."
        else:
            head = f"가장 많이 {'오른' if up else '내린'} 자리는 {name}"
            still = self.keeper and abs(self.keeper["change"]) < 1 and self.state != "flat"
            text = f"{josa(name, '이/가')} {moved(lead['change'])}. "
            text += (f"반대로 {josa(other, '과/와')} 골키퍼는 거의 그대로였어요." if still and abs(tail["change"]) < 1
                     else f"반대로 {josa(other, '은/는')} {moved(tail['change'])}." if abs(tail["change"]) < 1 or tail["change"] * lead["change"] < 0
                     else f"필드 선수 중 가장 덜 {'오른' if up else '내린'} {other}도 {moved(tail['change'])}.")
            if still and abs(tail["change"]) >= 1:
                text += " 골키퍼는 거의 움직이지 않았어요."
        if as_chart:
            body = diffs("포지션별 일주일 변화 (8강)", [(POSITION[p["key"]], p["change"]) for p in rows], note="단위는 %예요. 카드마다 계산한 변화의 중간값이에요.")
        else:
            past = all(p["prev"] is not None for p in rows)
            body = table(["포지션", "카드 수"] + (["지난주"] if past else []) + ["이번 주"],
                         [[POSITION[p["key"]], f"{p['cards']}장"] + ([signed(p["prev"])] if past else []) + [f"<b>{signed(p['change'])}</b>" if p is rows[0] else signed(p["change"])] for p in rows])
        return f"<h2>{head}</h2>\n{body}\n<p>{text}</p>"

    # ---- 많이 움직인 카드
    def cards(self):
        rows = self.f["movers"]
        if len(rows) < 3:
            return ""
        count = COUNT[len(rows)]
        ups, downs = len(self.risers), len(self.fallers)
        split = f"{count} 장 모두 {'올랐' if ups else '내렸'}어요." if not ups or not downs else f"{COUNT[ups]} 장은 오르고 {COUNT[downs]} 장은 내렸어요."
        lead = self.say(f"공식경기 1~1,000위가 많이 쓴 카드 중에서 8강 가격이 가장 크게 움직인 {count} 장이에요.",
                        f"랭커가 많이 쓴 카드에서 일주일 변동이 큰 순서로 {count} 장을 뽑았어요.",
                        f"공식경기 1,000위 안에서 자주 보이는 카드 중 8강 값이 가장 많이 달라진 {count} 장이에요.")
        body = table(["카드", "실전 OVR", "1주 전", "지금", "변화"], [[card(m), str(m["ovr"] + 27), bp(m["from"]), bp(m["to"]), f"<b>{ratio_cell(m)}</b>"] for m in rows])
        notes = "".join(f"<li><b>{card(m)}</b>: 일주일 만에 {bp(m['from'])}에서 {bp(m['to'])}으로 {ratio_text(m)}. 급여는 {m['pay']}, 랭커 사용은 {m['uses']}회예요.</li>"
                        for m in [group[0] for group in (self.risers, self.fallers) if group] or rows[:1])
        head = self.say("가장 크게 움직인 랭커 카드", "가격표가 바뀐 카드들", "이번 주에 다시 봐야 할 카드")
        return f"<h2>{head}</h2>\n<p>{lead} {split}</p>\n{body}\n<ul>{notes}</ul>"

    # ---- 지난주 급등 카드의 뒷이야기
    def after(self):
        follow = self.f["follow"]
        if not follow:
            return ""
        r, d, n = follow["risers"], follow["fallers"], follow["risers"]["n"]
        head = "지난주 급등한 카드는 대부분 내려왔다" if r["down"] >= .6 * n else "지난주 급등한 카드가 더 올랐다" if r["up"] >= .6 * n else "지난주 급등한 카드는 반반으로 갈렸다"
        share = round(self.f["down"] / self.f["cards"] * 100)
        text = (f"지난주에 가장 많이 오른 {n}장을 따라가 봤어요. 이번 주에는 {r['down']}장이 내리고 {r['up']}장이 더 올랐어요. "
                f"{n}장의 변화 중간값은 {signed(r['now'])}예요. 인기 카드 전체에서 내린 카드는 {share}%였어요.")
        text += f"</p>\n<p>반대로 지난주에 가장 많이 내린 {n}장은 {d['up']}장이 오르고 {d['down']}장이 더 내렸어요."
        return f"<h2>{head}</h2>\n<p>{text}</p>"

    # ---- 지난주와 비교
    def compare(self):
        f = self.f
        if f["prev"] is None:
            return ""
        now, prev, before = f["change"], f["prev"], tone_of(f["prev"])
        if self.state == "flat":
            head = "지난주도 이번 주도 제자리" if before == "flat" else f"지난주의 {'오름세' if before == 'up' else '내림세'}가 멈췄다"
            text = f"지난주는 {signed(prev)}, 이번 주는 {signed(now)}예요."
        elif before == self.state:
            word = "올랐" if now > 0 else "내렸"
            head = f"{f['run']}주째 {'오름세' if now > 0 else '내림세'}" if f["run"] >= 2 else f"지난주에 이어 또 {word}다"
            text = f"지난주에도 {size(prev)} {word}어요. 이번 주 폭은 {size(now)}라 " + ("비슷한 속도예요." if abs(abs(now) - abs(prev)) < 2 else "지난주보다 커졌어요." if abs(now) > abs(prev) else "지난주보다 줄었어요.")
        elif before == "flat":
            head = "지난주와 달리 방향이 생겼다"
            text = f"지난주는 {signed(prev)}로 제자리였는데 이번 주는 {moved(now)}."
        else:
            head = "지난주와 방향이 반대로 바뀌었다"
            text = f"지난주에는 {moved(prev, '는데')} 이번 주에는 {moved(now)}."
            text += (" 지난주에 오른 만큼을 거의 되돌렸어요." if now < 0 else " 지난주에 내린 만큼을 거의 되찾았어요.") if .8 <= abs(now) / abs(prev) <= 1.25 else ""
        rows = [["인기 카드 (8강)", signed(prev), f"<b>{signed(now)}</b>"]]
        rows += [[f"랭커 카드 {g}강", signed(f["grades"][g]["prev"]), signed(f["grades"][g]["change"])] for g in ("1", "11") if g in f["grades"] and f["grades"][g]["prev"] is not None]
        if f["fg"] is not None and f["fgPrev"] is not None:
            rows.append(["FG 지수 (전체 카드)", signed(f["fgPrev"]), signed(f["fg"])])
        text += f" 랭커 카드 8강의 중간 가격은 일주일 사이 {bp(f['price'][0])}에서 {josa(bp(f['price'][1]), '이/가')} 됐어요." if (f["price"][1] - f["price"][0]) * now > 0 and self.state != "flat" else ""
        return f"<h2>{head}</h2>\n{table(['구분', '지난주', '이번 주'], rows)}\n<p>{text}</p>"

    # ---- 추천
    def day_rule(self):
        rule, last = self.f["rule"], self.f["moves"][-1]
        why = (f"최근 45일 동안 인기 카드 시세가 내린 다음 날은 {rule['down']['n']}번 중 {rule['down']['hit']}번 또 내렸고, "
               f"오른 다음 날은 {rule['up']['n']}번 중 {rule['up']['hit']}번 더 올랐어요.")
        near = (f"<b>이번 {weekday(last['date'])}</b>: 전날보다 {moved(last['change'])}. " +
                ("급하지 않은 카드는 하루만 미루세요." if last["change"] < 0 else "꼭 필요한 카드라면 더 기다리지 마세요.")) if abs(last["change"]) >= 1 and self.rule_ok and (dt.date.fromisoformat(last["date"]) - dt.date.fromisoformat(last["from"])).days == 1 else ""
        return why, near

    def advice(self, kind):
        f, rows = self.f, self.f["grades"]
        why, near = self.day_rule()
        rule_item = ("<b>사는 날</b>: 인기 카드가 내린 날은 하루 미루고, 오른 날은 바로 사세요. 왜 그런지는 <a href=\"/analysis/weekday-price\">요일별 시세 글</a>에 있어요."
                     if self.rule_ok or self.rule_few else "<b>사는 날</b>: 최근에는 전날 방향이 다음 날까지 잘 이어지지 않았어요. 날짜를 고르느라 기다릴 필요는 없어요.")
        look = "<b>보는 곳</b>: 카드 창 시세 탭의 그래프나 내 카드 시세판에서 전날보다 올랐는지 보세요. 이 규칙을 확인한 과정은 <a href=\"/analysis/weekday-price\">요일별 시세 글</a>에 있어요."
        fall = f"<b>내린 카드</b>: {card(self.fallers[0])} 8강이 {bp(self.fallers[0]['to'])}까지 내려왔어요. 사기 전에 <a href=\"/market/\">시세</a>에서 아직 내리는 중인지 확인하세요." if self.fallers else ""
        rise = f"<b>오른 카드</b>: {card(self.risers[0])} 8강은 일주일 전보다 {bp(self.risers[0]['to'] - self.risers[0]['from'])} 비싸요. 급하지 않다면 <a href=\"/cards\">카드 검색</a>에서 비슷한 OVR의 다른 카드를 먼저 비교하세요." if self.risers else ""
        deep, shallow = rows.get(self.deep), rows.get(self.shallow)
        stage = ""
        if deep and shallow and shallow["fromHigh"] - deep["fromHigh"] >= 8:
            gap = "지금이 한 달 고점이에요" if shallow["fromHigh"] > -1 else f"{size(shallow['fromHigh'])}만 낮아요"
            stage = f"<b>강화 단계</b>: {self.deep}강은 한 달 고점보다 {size(deep['fromHigh'])} 낮고 {self.shallow}강은 {gap}. 아직 단계를 못 정했다면 {self.deep}강부터 비교하세요."
        follow = f["follow"]
        chase = follow and follow["risers"]["down"] >= .6 * follow["risers"]["n"]
        caveat = self.say("지난 일주일을 정리한 숫자예요. 다음 주 가격은 누구도 알 수 없어요.", "카드마다 움직임이 달라요. 사기 전에 그 카드의 시세 그래프를 한 번 더 보세요.",
                          "여러 카드를 묶어 본 결과라 한 장만 놓고 보면 다를 수 있어요.")
        if kind == "chase" and chase:
            r = follow["risers"]
            return pick("지난주에 급등한 카드는 쫓아 사지 않는 걸 추천해요.",
                        f"지난주에 가장 많이 오른 {r['n']}장 중 {r['down']}장이 이번 주에 내렸어요. 지난주 끝에 따라 샀다면 대부분 지금 더 싸게 살 수 있는 카드예요.",
                        [x for x in (rise, fall, near or rule_item) if x], caveat)
        if kind == "stage" and stage and deep["change"] < 0:
            return pick(f"같은 선수라면 {self.deep}강 가격부터 보는 걸 추천해요.",
                        f"{self.deep}강은 최근 한 달 고점보다 {size(deep['fromHigh'])} 낮은데 {self.shallow}강은 {gap}. 더 내릴지는 알 수 없지만, 적어도 가장 비쌀 때 사는 일은 피할 수 있어요.",
                        [x for x in (near or rule_item, fall, rise) if x], caveat)
        if self.rule_ok:
            return pick(self.say("인기 카드가 내린 날은 하루 미루고, 오른 날은 바로 사는 걸 추천해요.", "살 날을 고를 때는 요일보다 전날 방향을 보는 걸 추천해요.",
                                 "어제보다 내린 카드는 하루 넘기고, 오른 카드는 미루지 않는 걸 추천해요."),
                        why, [x for x in (near or look, stage, fall, rise) if x][:3], caveat)
        return pick("날짜를 고르기보다 카드를 고르는 걸 추천해요.", why + (" 비교할 날이 아직 적어서 기다리는 쪽이 이득인지는 말하기 어려워요." if self.rule_few else
                    " 방향이 뚜렷하게 이어지지 않아서 하루 이틀 기다려도 이득이 크지 않았어요."),
                    [x for x in (stage, fall, rise) if x], caveat)

    # ---- 글 한 편
    def post(self):
        f, week, change = self.f, self.week, size(self.f["change"])
        verb = {"up": "올랐다", "down": "내렸다", "flat": "제자리"}[self.state]
        market = f"인기 카드 {change} {verb}" if self.state != "flat" else "인기 카드는 제자리"
        lead = self.high if f["change"] > 0 else self.low
        plan = self.n % 4
        if plan == 1 and len(f["movers"]) < 3 or plan == 2 and len(f["grades"]) < 3 or plan == 3 and f["prev"] is None:
            plan = 0
        if plan == 0:
            title = f"{week} 시장 — {market}"
            desc = f"랭커가 많이 쓰는 카드 {f['cards']}장의 8강 시세는 일주일 사이 {moved(f['change'])}. " + (
                f"가장 크게 움직인 자리는 {josa(POSITION[lead['key']], '이었어요/였어요')}." if lead and abs(lead["change"]) >= FLAT else "포지션별 차이와 크게 움직인 카드도 확인했어요.")
            parts = [self.flow(), self.places(), self.cards(), self.compare(), self.advice("day")]
        elif plan == 1:
            m = f["movers"][0]
            title = f"{week}, {m['name']} {m['season']} 8강이 {bp(m['from'])}에서 {bp(m['to'])}으로"
            desc = f"인기 카드 전체는 일주일 사이 {moved(f['change'])}. 가장 크게 움직인 카드와, 지난주에 급등한 카드가 이번 주에 어떻게 됐는지 따라가 봤어요."
            parts = [self.cards(), self.after(), self.flow(), self.compare(), self.advice("chase")]
        elif plan == 2:
            rows = f["grades"]
            low, high = min(rows, key=lambda g: rows[g]["change"]), max(rows, key=lambda g: rows[g]["change"])
            a, b = rows[low]["change"], rows[high]["change"]
            title = f"{week} 강화별 시세 — " + (f"{high}강은 {signed(b) if abs(b) >= 1 else '그대로'}, {low}강은 {signed(a) if abs(a) >= 1 else '그대로'}" if b - a >= 5 else "단계별 차이가 거의 없었다")
            desc = f"같은 랭커 카드인데 {low}강은 {moved(a, '고')} {high}강은 {moved(b)}. 1강, 8강, 11강의 흐름을 나눠 보고 한 달 고점과 비교했어요."
            parts = [self.grades(as_lines=True), self.cards(), self.places(as_chart=True), self.compare(), self.advice("stage")]
        else:
            title = f"지난주 {signed(f['prev'])}, 이번 주 {signed(f['change'])} — {week} 인기 카드 시세"
            desc = f"인기 카드 {f['cards']}장의 2주 흐름을 나란히 놓고 봤어요. " + (f"이번 주에 가장 크게 움직인 자리는 {josa(POSITION[lead['key']], '이었어요/였어요')}." if lead and abs(lead["change"]) >= FLAT else "강화 단계 중 어디가 달라졌는지도 확인했어요.")
            parts = [self.compare(), self.places(as_chart=True), self.grades(), self.cards(), self.advice("day")]
        span = f"{f['from'].replace('-', '.')} ~ {f['to'][5:].replace('-', '.')}"
        missing = f"({'·'.join(d[5:].replace('-', '.') for d in f['missing'])} 제외)" if f["missing"] else ""
        basis = (f"{span} {'' if missing else '매일 '}수집한 시세{missing} · 랭커가 최근 7일에 3번 이상 쓴 카드 중 8강 시세가 있는 {f['cards']}장 · 인기 카드와 강화별 수치는 하루 변동에서 "
                 "가장 많이 오르고 내린 10%씩을 뺀 평균을 이은 값, 포지션별 수치는 중간값 · 거래가 드문 카드 제외 · 실전 OVR은 8강에 적응도 5, 소속 팀컬러, 금빛 물결을 더한 값(1강 OVR +27)")
        thumbs = THUMBS[self.state]
        body = "\n".join(x for x in (self.intro(), *parts) if x)
        if f["span"] != 7:          # 일부만 모인 날을 피해 하루 이틀 앞을 썼으면 실제 날수로 말해요.
            desc, body = (x.replace("일주일", f"{f['span']}일").replace("1주 전", f"{f['span']}일 전") for x in (desc, body))
        return {"cat": "시세", "title": title, "desc": desc, "basis": basis, "thumb": thumbs[self.n % len(thumbs)], "body": body}


def write_post(facts, n, published):
    return {"version": 1, "slug": "weekly-" + facts["friday"].replace("-", ""), "date": published, **Writer(facts, n).post(), "facts": facts}


# ---- 저장과 읽기
def due_friday(today):
    """오늘 만들어야 할 글의 금요일. 없으면 None."""
    friday = today - dt.timedelta(days=(today.weekday() - 4) % 7)
    return friday if friday >= FIRST and (today - friday).days <= LATE_DAYS else None


def publish(data, today):
    friday = due_friday(today)
    if not friday:
        return "오늘은 주간 글이 나가는 날이 아니에요."
    target = Path(data) / FOLDER / f"{friday}.json"
    if target.exists():
        return f"{friday} 글은 이미 나갔어요. 그대로 둬요."
    import weekly_market        # 글을 만들 때만 필요해요. 사이트 빌드는 저장된 글만 읽어요.
    facts, reason = weekly_market.compute(data, friday.isoformat())
    if not facts:
        return f"::warning title=주간 시장 글::{friday} 글을 쉬어요. {reason}"
    post = write_post(facts, (friday - FIRST).days // 7, today.isoformat())
    target.parent.mkdir(parents=True, exist_ok=True)
    temp = target.with_suffix(".tmp")
    temp.write_text(json.dumps(post, ensure_ascii=False, separators=(",", ":")), "utf-8")
    temp.replace(target)
    return f"주간 글을 만들었어요: {post['title']}"


def load_weekly(data, today):
    """저장된 주간 글을 사이트 글 형식으로. 깨진 파일은 건너뛰어 배포를 막지 않아요."""
    out = []
    for path in sorted((Path(data) / FOLDER).glob("*.json")):
        try:
            post = json.loads(path.read_text("utf-8"))
            texts = [post[k] for k in ("title", "desc", "basis", "body", "date", "thumb")]
            if (post["version"] != 1 or not re.fullmatch(r"weekly-\d{8}", post["slug"]) or post["cat"] not in TONES
                    or not all(isinstance(x, str) and x for x in texts) or post["thumb"] not in sum(THUMBS.values(), ())):
                raise ValueError("형식이 달라요")
            dt.date.fromisoformat(post["date"])
        except (OSError, ValueError, KeyError, TypeError) as error:
            print(f"::warning::주간 글 {path.name} 건너뜀: {error.__class__.__name__}")
            continue
        if post["date"] <= today:
            image = f"/assets/img/analysis/{post['thumb']}"
            out.append({**{k: post[k] for k in ("slug", "cat", "date", "title", "desc", "basis", "body")},
                        "tone": TONES[post["cat"]], "thumb": image + ".webp", "image": image + ".jpg"})
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("data", nargs="?", default="data")
    ap.add_argument("--today")
    ap.add_argument("--friday", help="이 날짜 글을 미리보기로 만들어요(저장 위치는 --out)")
    ap.add_argument("--plan", type=int, default=0, help="미리보기에서 쓸 구성 번호")
    ap.add_argument("--out")
    a = ap.parse_args(argv)
    if a.friday:
        import weekly_market
        facts, reason = weekly_market.compute(a.data, a.friday)
        if not facts:
            print(reason)
            return 1
        post = write_post(facts, a.plan, a.friday)
        folder = Path(a.out or ".") / FOLDER
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"{a.friday}.json").write_text(json.dumps(post, ensure_ascii=False), "utf-8")
        print(post["title"])
        return 0
    today = dt.date.fromisoformat(a.today) if a.today else dt.datetime.now(KST).date()
    print(publish(a.data, today))
    return 0


if __name__ == "__main__":
    sys.exit(main())
