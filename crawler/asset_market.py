"""Build exact-grade price files for club asset tracking."""
import json


def load(path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def save(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    temporary.replace(path)


def price(value):
    return type(value) is int and 0 < value <= 9007199254740991


def labels(data):
    names = {r["id"]: r["name"] for r in load(data / "meta/spid.json", [])}
    seasons = {r["seasonId"]: r["className"].split(" (")[0] for r in load(data / "meta/seasonid.json", [])}
    return names, seasons


def market_shards(data, out):
    meta = load(data / "market/all_card_history_dates.json", {})
    if meta.get("basis") != "full-list-snapshots" or not meta.get("dates"):
        return
    last = max(meta["dates"])
    names, seasons = labels(data)
    for i in range(200):
        cards = {}
        for card, grades in load(data / f"market/all_card_history/{i}.json", {}).items():
            spid = int(card)
            values = [dict(grades.get(str(g), [])).get(last) for g in range(1, 14)]
            cards[card] = [names.get(spid, card), seasons.get(spid // 1000000, str(spid // 1000000)),
                           *[p if price(p) else None for p in values]]
        save(out / f"{i}.json", {"date": last, "cards": cards})
    save(out / "manifest.json", {"date": last})
