
"""Official top-10,000 daily FC Online aggregates for the lab's broad comparison."""
import datetime as dt
import math
from pathlib import Path

import requests

from meta_lab import KST, MODES, read

SOURCE = "https://fconline.nexon.com/datacenter/dailyrecord"
ENDPOINT = "https://fconline.nexon.com/Datacenter/GetMatchRecord"
FIELDS = {
    "inside": ("avgshootinpenalty", "avggoalinpenalty"),
    "outside": ("avgshootoutpenalty", "avggoaloutpenalty"),
    "heading": ("avgshootheading", "avggoalheading"),
}


def normalize(payload):
    rows = []
    for index, stamp in enumerate(payload["date"]):
        count = payload["count"][index]
        if type(count) is not int or count <= 0:
            continue
        day = dt.date.fromisoformat(stamp[:10])
        row = {}
        for key, fields in FIELDS.items():
            shots, goals = (payload[field][index] for field in fields)
            if all(type(x) in (float, int) and math.isfinite(x) for x in (shots, goals)) and 0 <= goals <= shots:
                row[key] = [shots, goals]
        if len(row) == len(FIELDS):
            rows.append({"day": str(day), "count": count, **row})
    return rows


def refresh(previous):
    target = dt.datetime.now(KST).date() - dt.timedelta(days=1)
    result = dict(previous)
    for mode in MODES:
        try:
            response = requests.get(ENDPOINT, params={
                "strDate": target.strftime("%Y.%m.%d"), "n1Type": mode,
                "n4StartRanking": 1, "n4EndRanking": 10000,
            }, headers={"Referer": SOURCE, "X-Requested-With": "XMLHttpRequest"}, timeout=10)
            response.raise_for_status()
            if rows := normalize(response.json()):
                result[mode] = rows
        except (requests.RequestException, ValueError, TypeError, KeyError, IndexError) as error:
            print(f"[meta-daily] {mode}: {type(error).__name__}")
    return result

if __name__ == "__main__":
    import json

    path = Path("data/news/meta-lab-daily.json")
    result = refresh(read(path, {}))
    if result:
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps(result, separators=(",", ":")), "utf-8")
        temporary.replace(path)
        print(f"[meta-daily] refreshed {len(result)} modes")
