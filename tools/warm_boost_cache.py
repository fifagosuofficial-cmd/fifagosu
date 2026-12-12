"""Warm the shared current-OVR/grade material cache through production.

One official result is reused by every player with the same current enhanced
OVR and grade. The production endpoint still verifies the target OVR, gauge,
and cheapest mixed combination before writing D1.
"""
import argparse
import json
import math
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

BASE = "https://fifagosu.com"
SUCCESS = [0, 1, .81, .64, .50, .26, .15, .07, .05, .04, .03, .02, .01]
CAP = 9007199254740991

def read_json(path):
    req = urllib.request.Request(BASE + path, headers={"User-Agent": "FIFAGOSU-cache-maintenance/1.0", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.load(r)

def candidates(pool, checked, tick, bonus, limit=24, attempted=None):
    """Return distinct uncached OVR/stage conditions from the full market.

    Player profitability must not decide cache coverage: the same shared plan
    is also used by the simulator and by future market-price changes.
    """
    representatives = {}
    demand = {}
    attempted = attempted or set()
    for row in pool:
        if not isinstance(row, list) or len(row) < 4:
            continue
        spid, _, base_ovr, prices = row[:4]
        if (not isinstance(spid, int) or not 10**7 <= spid < 10**9
                or not isinstance(base_ovr, int) or not isinstance(prices, list)):
            continue
        for grade in range(1, min(13, len(prices))):
            buy, up = prices[grade-1:grade+1]
            if type(buy) is not int or type(up) is not int or not 0 < buy <= CAP or not 0 < up <= CAP:
                continue
            target_ovr = base_ovr + bonus[grade]
            key = (target_ovr, grade)
            if key in checked:
                continue
            demand[key] = demand.get(key, 0) + 1
            band = min(6, max(0, int(math.log10(buy))-6))
            margin = .6 * up - buy
            roi = margin / buy
            rr = (.6*(SUCCESS[grade]*up+(1-SUCCESS[grade])*buy))/buy
            life = 50*min(1,math.log1p(max(0,roi))/math.log(11))+30*SUCCESS[grade]+20*min(1,math.log1p(max(0,margin)/1e8)/math.log1p(1000))
            score = max(life, min(100, rr*25))
            priority=(score, band, buy, spid)
            old=representatives.get(key)
            if old is None or priority > old[0]:
                representatives[key]=(priority,(spid,grade,target_ovr))
    grade_order={g:i for i,g in enumerate((5,4,6,3,7,2,8,1,9,10,11,12))}
    missing=[value[1] for key,value in representatives.items() if key not in checked]
    # Start with commonly traded target OVRs, not rare high-OVR extremes.
    # Interleave popular stages so one stage cannot monopolize a whole run.
    buckets = {}
    for item in missing:
        buckets.setdefault(item[1], []).append(item)
    for g, rows in buckets.items():
        # Prioritize never-attempted conditions, then alternate common
        # OVRs and high-potential conditions to avoid low-OVR starvation.
        def key(x):
            return (x[2],g)
        fresh = [x for x in rows if key(x) not in attempted]
        retry = [x for x in rows if key(x) in attempted]
        rows[:] = []
        for group in (fresh, retry):
            common = sorted(group, key=lambda x: (-demand[key(x)],-representatives[key(x)][0][0],-x[2],x[0]))
            value = sorted(group, key=lambda x: (-representatives[key(x)][0][0],-representatives[key(x)][0][2],-demand[key(x)],x[0]))
            emitted = set()
            for i in range(len(group)):
                for item in (common[i],value[i]):
                    if key(item) not in emitted:
                        rows.append(item)
                        emitted.add(key(item))
    ordered = sorted(buckets, key=lambda g: grade_order.get(g,99))
    result = []
    while ordered and len(result) < limit:
        next_order = []
        for g in ordered:
            if len(result) >= limit:
                break
            result.append(buckets[g].pop(0))
            if buckets[g]:
                next_order.append(g)
        ordered = next_order
    return result

def coverage_keys(rows):
    """Accept new coverage rows and ignore a short-lived legacy CDN response."""
    return {(x["targetOvr"], x["grade"]) for x in rows
            if isinstance(x, dict) and type(x.get("targetOvr")) is int
            and type(x.get("grade")) is int}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--limit",type=int,default=24)
    args=p.parse_args()
    limit=max(1,min(48,args.limit))
    pool=read_json("/data/market/pool.json").get("items",[])
    bonus=read_json("/data/rules/grade_bonus.json").get("bonus",[])
    if len(bonus) < 14 or not all(type(x) is int for x in bonus[:14]):
        raise RuntimeError("Grade bonus data unavailable")
    cache=read_json("/api/boost?cached=1&coverage=1&v=4&policy=2")
    if "checked" not in cache:
        raise RuntimeError("Production coverage endpoint not ready; skip warmup")
    checked=coverage_keys(cache["checked"])
    tick=int(datetime.now(timezone.utc).timestamp()//600)
    attempted=coverage_keys(cache.get("attempted",[]))
    work=candidates(pool,checked,tick,bonus,limit,attempted)
    print(f"Fresh checked: {len(checked)}, selected: {len(work)}",flush=True)
    for i,(spid,g,target_ovr) in enumerate(work):
        if i: time.sleep(8)
        try:
            data=read_json(f"/api/boost?spid={spid}&grade={g}&ovr={target_ovr}&v=4&policy=2")
            print(f"OVR {target_ovr}:{g}: {'calculated' if data.get('plan') else data.get('reason','unconfirmed')}",flush=True)
        except urllib.error.HTTPError as exc:
            print(f"Stopped on HTTP {exc.code}; production gate respected",flush=True)
            break
        except (OSError, ValueError) as exc:
            print(f"Stopped on connection/format failure: {type(exc).__name__}",flush=True)
            break

if __name__ == "__main__":
    main()
