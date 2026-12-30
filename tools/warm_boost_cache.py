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

    Ranking candidates get priority, with a reserved quota for complete
    simulator coverage and previously unattempted conditions.
    """
    # The ranking UI rejects purchases below 1 million BP. Counting every
    # card equally previously made low OVR dominate the first warmup.
    # Keep those conditions for simulator coverage, not ranking priority.
    reps = {}
    attempted = attempted or set()
    for row in pool:
        if not isinstance(row,list) or len(row)<4:
            continue
        spid, _, base_ovr, prices = row[:4]
        quiet = row[4] if len(row) > 4 else 0
        if (type(spid) is not int or not 10**7<=spid<10**9
                or type(base_ovr) is not int or not isinstance(prices,list)):
            continue
        for g in range(1,min(13,len(prices))):
            buy, up = prices[g-1:g+1]
            if type(buy) is not int or type(up) is not int or not 0<buy<=CAP or not 0<up<=CAP:
                continue
            ovr = base_ovr+bonus[g]
            key=(ovr,g)
            if key in checked:
                continue
            margin=.6*up-buy
            roi=max(0,margin/buy)
            life=(50*min(1,math.log1p(roi)/math.log(11))+30*SUCCESS[g]+20*min(1,math.log1p(max(0,margin)/1e8)/math.log1p(1000))) if margin>0 else 0
            rr=.6*(SUCCESS[g]*up+(1-SUCCESS[g])*buy)/buy
            v=reps.setdefault(key,{"item":(spid,g,ovr),"buy":0,"profit":0,"life":0,"rr":0,"count":0})
            # Representative is the highest priced observed target, while
            # the three ranking maxima are tracked independently.
            if buy>v["buy"]:
                v["buy"],v["item"]=buy,(spid,g,ovr)
            # Rankings put rarely traded sale prices last, so they do not lead the warmup either.
            if buy>=1_000_000 and not quiet>>g&1:
                v["count"]+=1
                v["profit"]=max(v["profit"],margin)
                v["life"]=max(v["life"],life)
                v["rr"]=max(v["rr"],rr)
    grade_order=(5,4,6,3,7,2,8,1,9,10,11,12)
    remaining=set(reps)
    result=[]
    def take(keys):
        for k in keys:
            if k in remaining:
                remaining.remove(k)
                result.append(reps[k]["item"])
                return True
        return False
    def rank_key(k,metric):
        v=reps[k]
        return (v[metric],v["profit"],v["buy"],k[0],-grade_order.index(k[1]))
    # 3/4 of each run: ranking-relevant candidates, with explicit absolute
    # profit slots, and a substantial market-value floor for ratio scoring.
    # Other conditions remain reachable in the coverage quota.
    ranking=[k for k,v in reps.items() if v["count"] and v["profit"]>0]
    practical=[k for k in ranking if reps[k]["buy"]>=100_000_000]
    ratio_pool=practical or ranking
    queues={
        "profit":sorted(ranking,key=lambda k:rank_key(k,"profit"),reverse=True),
        "life":sorted(ratio_pool,key=lambda k:rank_key(k,"life"),reverse=True),
        "rr":sorted(ratio_pool,key=lambda k:rank_key(k,"rr"),reverse=True),
    }
    # Favor new conditions within each category, without letting expired
    # low-value conditions outrank genuinely profitable ranking conditions.
    for name,keys in queues.items():
        queues[name]=sorted(keys,key=lambda k:k in attempted)
    coverage=sorted(remaining,key=lambda k:(k in attempted,-reps[k]["count"],-reps[k]["buy"],grade_order.index(k[1]),-k[0]))
    sequence=("profit","life","rr","coverage")
    while remaining and len(result)<limit:
        mode=sequence[len(result)%len(sequence)]
        if not take(coverage if mode=="coverage" else queues[mode]):
            if not take(coverage):
                break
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
