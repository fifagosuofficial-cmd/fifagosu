
"""Fetch aggregate acquired-trait rankings used by Nexon's public coach helper."""
import time

import requests

SOURCE = "https://fconline.nexon.com/datacenter/coachhelper"
ENDPOINT = "https://fconline.nexon.com/datacenter/CoachHelperRecommendCoachList"
POSITIONS = {"ST": 25, "CF": 21, "LW": 27, "RW": 23, "CAM": 18, "CM": 14, "CDM": 10,
             "LM": 16, "RM": 12, "LB": 7, "CB": 5, "RB": 3, "GK": 0}
GRADES = (5, 8, 11)


def normalize(payload):
    stamp = payload.get("updatedate")
    if not isinstance(stamp, str) or not stamp:
        raise ValueError("Missing source update date")
    grades = {}
    for grade in GRADES:
        rows = []
        for row in payload[f"TraitList_{grade}"][:5]:
            ratio = row.get("ratio")
            if isinstance(ratio, (int, float)) and 0 <= ratio <= 1 and row.get("name"):
                rows.append({"label": row["name"], "ratio": ratio, "count": row.get("count"),
                             "description": row.get("desc") or ""})
        grades[str(grade)] = rows
    return {"updated": stamp, "grades": grades}


def refresh(prior=None):
    positions = dict(prior or {})
    with requests.Session() as client:
        client.headers.update({"User-Agent": "Mozilla/5.0 (compatible; fifagosu/1.0; +https://fifagosu.com)"})
        client.get(SOURCE, timeout=8).raise_for_status()
        token = client.cookies.get("_dpvmTldhsfkdls_xhfptm")
        if not token:
            raise ValueError("Coach helper session unavailable")
        client.headers.update({"Referer": SOURCE, "X-Requested-With": "XMLHttpRequest"})
        for label, position in POSITIONS.items():
            try:
                response = client.post(ENDPOINT, data={"n4PositionNo": position,
                                                       "__RequestVerificationToken": token}, timeout=6)
                if response.status_code in (403, 429):
                    break
                response.raise_for_status()
                positions[label] = normalize(response.json())
            except (requests.RequestException, ValueError, KeyError, TypeError):
                print(f"[meta-traits] {label}: previous snapshot retained")
            time.sleep(0.3)
    return positions
