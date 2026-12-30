"""카드 창 '시세' 탭의 30일 가격 그래프 데이터를 만들어요.

이미 모아 둔 market/all_card_history 만 읽어요(넥슨 요청 없음). 결과는 배포 폴더의
``data/price-graph/{카드 번호 % 400}.json`` 이고, 화면은 카드 한 장이 든 묶음 하나만 받아요.

  {"d": ["2026-11-30", ...],              30일 전부터 마지막 수집일까지, 전체 수집이 끝난 날
   "c": {"카드 번호": [1강, 2강, ..., 13강]}}  그래프가 하나라도 있는 카드만

강화 칸 하나는
- 배열: 날짜 순서대로 가격 코드. 0은 "앞 날과 같음", -1은 "그날 시세 없음"이고 끝의 0은 적지 않아요.
  가격 코드 = (유효숫자 3자리) + 1000 × (뒤에 붙는 0의 개수). 예: 1,230만 → 5123
- 1: 거래가 드물어 그래프 없음(사이트의 "거래 드묾"과 같은 함수 fg_index.quiet 의 결과 그대로)
- 0: 기록이 적거나 없음. 나온 지 얼마 안 돼 드묾을 판단할 수 없고 가격도 그대로인 카드를 포함해요

전체 카드 목록이나 묶음 목록 파일은 만들지 않아요.
"""
from __future__ import annotations

import datetime as dt
import json
import shutil
from pathlib import Path

from fg_index import QUIET_MIN, SHARDS, load, quiet, quiet_since, snapshot_dates, valid

FILES = SHARDS * 2      # 한 파일이 압축 약 12KB. 읽는 묶음(200개)의 배수여야 한 번에 하나씩 나눌 수 있어요.
DAYS = 31               # 시세 표의 30일 변동이 비교하는 30일 전 가격까지 담아요.
GRADES = 13
MIN_POINTS = 5          # 기록이 이보다 적은 새 카드는 그래프 없이 표만 보여 줘요.
FEW, STILL = 0, 1


def price_code(value):
    """유효숫자 3자리 코드. app.js 의 pdec 과 같은 규칙이에요."""
    zeros = len(str(value)) - 3
    if zeros <= 0:
        return value
    head = (value + 5 * 10 ** (zeros - 1)) // 10 ** zeros
    return zeros * 1000 + head if head < 1000 else (zeros + 1) * 1000 + 100


def encode(codes):
    """하루 한 칸. 앞 날과 같으면 0, 시세가 없으면 -1. 끝에 남는 0은 지워요."""
    out, last = [], None
    for code in codes:
        out.append(0 if code == last else code)
        last = code
    while out and out[-1] == 0:
        out.pop()
    return out


def grade_entry(rows, place, since, cache):
    codes = [-1] * len(place)
    for day, value in rows:
        at = place.get(day)
        if at is not None and valid(value):
            code = cache.get(value)
            if code is None:
                code = cache[value] = price_code(value)
            codes[at] = code
    seen = [code for code in codes if code > 0]
    if len(seen) < MIN_POINTS:
        return FEW
    if quiet(rows, since):
        return STILL
    return FEW if len(set(seen)) == 1 and len(seen) <= QUIET_MIN else encode(codes)


def build(data, out):
    """묶음 파일을 쓰고 그래프가 있는 카드 수를 돌려줘요. 기록이 부족하면 아무것도 쓰지 않아요."""
    data, out = Path(data), Path(out)
    dates = snapshot_dates(data)
    if not dates:
        return 0
    first = (dt.date.fromisoformat(dates[-1]) - dt.timedelta(days=DAYS - 1)).isoformat()
    days = [day for day in dates if day >= first]
    if len(days) < MIN_POINTS:
        return 0
    place = {day: at for at, day in enumerate(days)}
    since, cache, total = quiet_since(dates), {}, 0
    out.mkdir(parents=True, exist_ok=True)
    for shard in range(SHARDS):
        files = {number: {} for number in range(shard, FILES, SHARDS)}
        for card, grades in load(data / "market/all_card_history" / f"{shard}.json", {}).items():
            row = [grade_entry(grades.get(str(grade)) or [], place, since, cache) for grade in range(1, GRADES + 1)]
            if any(type(entry) is list for entry in row):
                files[int(card) % FILES][card] = row
                total += 1
        for number, cards in files.items():
            (out / f"{number}.json").write_text(json.dumps({"d": days, "c": cards}, separators=(",", ":")), "utf-8")
    return total


def publish(data, out, enabled=True):
    """그래프를 화면에 켤지 돌려줘요. 끄거나 실패하면 파일을 남기지 않고, 배포는 계속돼요."""
    out = Path(out)
    shutil.rmtree(out, ignore_errors=True)
    if not enabled:
        return False
    try:
        total = build(data, out)
    except Exception as error:  # noqa: BLE001 — 그래프 때문에 매일 배포가 멈추면 안 돼요.
        print("::warning::PRICE GRAPH skipped:", error.__class__.__name__, str(error)[:180])
        total = 0
    if not total:
        shutil.rmtree(out, ignore_errors=True)
    print(f"시세 그래프: 카드 {total:,}장")
    return total > 0
