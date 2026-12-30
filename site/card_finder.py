"""카드 검색 페이지의 조건 찾기용 작은 파일(assets/finder-data/)을 만들어요.

- base.json: 카드 번호·급여·포지션별 OVR(1강). 조건을 처음 고를 때 받아요.
- g1.json ~ g13.json: 강화 단계별 시세. 고른 단계만 받아요. 음수는 "거래 드묾"이에요(크기가 시세).

줄 순서는 모든 파일이 같고, key(카드 목록의 지문)가 같아야 함께 써요. 새로 수집하는 값은 없어요.
"""
from __future__ import annotations

import hashlib
import json
from collections import Counter
from pathlib import Path

GRADES = 13
SHARDS = 200
MAX_SAFE_INTEGER = 9007199254740991


def _load(path):
    try:
        return json.loads(Path(path).read_text("utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return None


def restricted_seasons(data_dir):
    """거래 제한 시즌은 시세가 있어도 살 수 없어요(build.py의 AI 스쿼드 제외 기준과 같아요)."""
    return {str(s.get("seasonId")) for s in _load(data_dir / "meta/seasonid.json") or []
            if "제한" in str(s.get("className")) or "bound" in str(s.get("className")).lower()}


def _number(value):
    """76400000 → 764e5: 값은 그대로이고 파일만 작아져요."""
    text = str(value)
    digits = text.rstrip("0")
    zeros = len(text) - len(digits)
    return f"{digits}e{zeros}" if zeros > 2 else text


def finder_rows(data_dir):
    """[(카드 번호, 급여, [(포지션, OVR), ...], [시세 13개], 거래 드묾 비트)] — 카드 번호 순서."""
    data_dir = Path(data_dir)
    quiet = {row[0]: row[4] for row in (_load(data_dir / "market/pool.json") or {}).get("items") or [] if len(row) > 4}
    restricted = restricted_seasons(data_dir)
    rows = []
    for shard in range(SHARDS):
        for key, card in (_load(data_dir / "list" / f"{shard}.json") or {}).items():
            if not isinstance(card, dict) or not str(key).isdigit():
                continue
            spid, seen, positions = int(key), set(), []
            for item in card.get("pos") or []:
                if (isinstance(item, list) and len(item) > 1 and isinstance(item[0], str) and item[0] not in seen
                        and type(item[1]) is int and 0 < item[1] < 1000):
                    seen.add(item[0])
                    positions.append((item[0], item[1]))
            if not positions:
                continue
            pay = card.get("pay") if type(card.get("pay")) is int and 0 < card["pay"] <= 100 else 0
            prices = [v if type(v) is int and 0 < v <= MAX_SAFE_INTEGER else 0 for v in (card.get("price") or [])[:GRADES]]
            prices += [0] * (GRADES - len(prices))
            if str(spid // 1000000) in restricted:
                prices = [0] * GRADES   # 0 = 거래 불가: 예산·거래 가능 조건에서 빠져요.
            rows.append((spid, pay, positions, prices, quiet.get(spid, 0)))
    rows.sort(key=lambda row: row[0])
    return rows


def write_finder_files(data_dir, out):
    rows = finder_rows(data_dir)
    target = Path(out) / "assets" / "finder-data"
    target.mkdir(parents=True, exist_ok=True)
    ids = [row[0] for row in rows]
    key = hashlib.sha1(",".join(map(str, ids)).encode()).hexdigest()[:10]
    # 포지션 조합은 표(sets, 많이 쓰는 순)로 빼고, 둘째 포지션부터의 OVR은 첫 포지션과의 차이만 적어요.
    combos = [tuple(name for name, _ in row[2]) for row in rows]
    sets = [combo for combo, _ in Counter(combos).most_common()]
    code = {combo: i for i, combo in enumerate(sets)}
    width = max(map(len, sets), default=0)
    base = {"schema": 1, "key": key, "sets": sets, "ids": [b - a for a, b in zip([0, *ids], ids)],
            "pay": [row[1] for row in rows], "set": [code[combo] for combo in combos],
            "ovr": [row[2][0][1] for row in rows],
            "diff": [[row[2][i][1] - row[2][0][1] if i < len(row[2]) else 0 for row in rows] for i in range(1, width)]}
    (target / "base.json").write_text(json.dumps(base, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for grade in range(GRADES):
        prices = ",".join(("-" if row[4] >> grade & 1 and row[3][grade] else "") + _number(row[3][grade]) for row in rows)
        (target / f"g{grade + 1}.json").write_text(f'{{"key":"{key}","price":[{prices}]}}', encoding="utf-8")
    return len(rows)
