"""Verify real collected public data in initial HTML, without contacting production."""
import json
import sys
from pathlib import Path
from bs4 import BeautifulSoup

root = Path(sys.argv[1])
def doc(path):
    return BeautifulSoup((root / path).read_text(encoding="utf-8"), "html.parser")

market = doc("market/index.html")
dashboard = market.select_one("#v-market [data-market-dashboard]")
manifest = json.loads((root / "market-data/1.json").read_text(encoding="utf-8"))
assert manifest["ready"], "No valid market comparison in the collection snapshot"
items = [x for part in manifest["parts"]
         for x in json.loads((root / "market-data" / part).read_text(encoding="utf-8"))]
fallback = bool(items) and not any(x.get("impact") is not None for x in items)
assert dashboard["data-initial-sort"] == ("pct" if fallback else "impact")
assert dashboard["data-initial-from"] == manifest["prev"]
assert dashboard["data-initial-to"] == manifest["date"]
assert int(dashboard["data-initial-days"]) == manifest["actualDays"]
for direction, sign in (("up",1),("down",-1)):
    ordered = sorted((x for x in items if x["d"]*sign>0 and (fallback or x.get("impact") is not None)),
                     key=lambda x:x["rp" if fallback else "ri"])
    expected, counts = [], {}
    for x in ordered:
        if not fallback and counts.get(x["id"],0)>=2:
            continue
        counts[x["id"]] = counts.get(x["id"],0)+1
        expected.append((x["id"],x["g"],x["n"]))
        if len(expected)==100:
            break
    actual = [(int(row["data-card"]),int(row["data-grade"]),row.select_one(".mk-nm b").get_text())
              for row in dashboard.select(f'[data-market-list="{direction}"] tr')]
    assert actual == expected, (direction,len(actual),len(expected))
    print("MARKET", direction, len(actual), "exact rank/name/grade matches", manifest["prev"], manifest["date"])
lab = doc("meta-lab/index.html")
payload = json.loads(lab.select_one("#lab-data").get_text())
mode = payload["modes"]["50"]
assert f'{mode["current"]["matches"]:,}경기' in lab.select_one("#lab-facts").get_text()
finish = mode["finish"]
rows = [x for x in finish["rows"] if x["shots"]>=payload["finishMinimum"]] if finish["matches"]>=payload["minimum"] else []
if not rows and finish["beforeMatches"]>=payload["minimum"]:
    rows = [x for x in finish["before"] if x["shots"]>=payload["finishMinimum"]]
rows.sort(key=lambda x:(-x["goals"]/x["shots"],-x["shots"]))
actual = lab.select("#attack-trends .finish-table tbody tr")
assert len(actual)==len(rows)
for node, row in zip(actual,rows):
    assert node.select_one("th .lab-ranked-name span:last-child").get_text()==row["label"]
    cells = node.select("td")
    assert cells[1].get_text(strip=True)==f'{row["shots"]:,}'
    assert cells[2].get_text(strip=True)==f'{row["goals"]:,}'
print("META LAB", mode["current"]["matches"], "matches;", len(actual), "shot rows")
events = doc("events/index.html")
payload = json.loads(events.select_one("#event-data").get_text())
assert events.select("#calendar-grid .calendar-day")
for node in events.select("#event-agenda li a"):
    assert any(node["href"]==row["url"] for row in payload["items"])
print("EVENTS", len(events.select("#event-agenda li")), "agenda rows")
print("PASS: initial HTML from the real collection snapshot")
