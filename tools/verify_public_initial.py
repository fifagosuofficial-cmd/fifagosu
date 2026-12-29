"""Verify real collected public data in initial HTML, without contacting production."""
import json
import sys
from pathlib import Path
from bs4 import BeautifulSoup

root = Path(sys.argv[1])
def doc(path):
    return BeautifulSoup((root / path).read_text(encoding="utf-8"), "html.parser")

for page in ("index.html", "diag.html", "cards.html", "board/index.html", "trade/index.html"):
    html = doc(page)
    assert not html.select("#notice, #fcPreviewHint"), page
    assert "preview/data.js" not in str(html), page
assert not (root / "preview").exists(), "Offline sample data must stay out of deployment builds"
for page in ("board/index.html", "trade/index.html"):
    assert doc(page).select_one('meta[name="robots"]')["content"] == "noindex", page
sitemap = (root / "sitemap.xml").read_text(encoding="utf-8")
assert "/board/</loc>" not in sitemap and "/trade/</loc>" not in sitemap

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


if len(sys.argv) > 2:
    snapshot = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
    for mode, page in (("win","sim/index.html"),("top","sim/return/index.html")):
        entry = snapshot.get(mode)
        initial = doc(page).select_one("#effOut")
        if entry:
            expected = BeautifulSoup(entry["html"], "html.parser").select(".eff-row")
            actual = initial.select(".eff-row")
            assert len(actual)==len(expected)==entry["count"] and len(actual)<=30
            for a,e in zip(actual,expected):
                assert a["data-pick"]==e["data-pick"] and a["data-g"]==e["data-g"]
                assert a.get_text(strip=True)==e.get_text(strip=True)
            assert initial["data-initial-mode"]==mode
            print("ENHANCEMENT", mode, len(actual), "exact verified snapshot rows", snapshot["date"])
        else:
            assert not initial.select(".eff-row")
            print("ENHANCEMENT", mode, "UNAVAILABLE: no verified rows")
    cash = doc("sim/cash/index.html").select_one("#cashOut")
    cash_snapshot = snapshot.get("cash")
    if cash_snapshot:
        assert len(cash.select(".cash-row")) == cash_snapshot["total"]
        assert len(cash.select(".cash-row:not(.off)")) == cash_snapshot["count"]
        if cash_snapshot["mode"] == "reference":
            assert cash["data-reference"] == "1"
            assert all(row.get_text(strip=True) == "-" for row in cash.select(".cr-rank"))
            assert len(cash.select(".cash-row[disabled]")) == cash_snapshot["total"]
            assert doc("sim/cash/index.html").select("#cashReferenceSources a")
        print("CASH", cash_snapshot["mode"], cash_snapshot["count"], "verified calculations")
    else:
        assert not cash.select(".cash-row")
        print("CASH UNAVAILABLE")
    pack = doc("sim/pack/index.html").select_one("#smPShelf")
    pack_snapshot = snapshot.get("pack")
    if pack_snapshot:
        assert len(pack.select(".sim-pack")) == pack_snapshot["total"]
        assert pack.has_attr("data-initial-reference") == (pack_snapshot["mode"] == "reference")
        print("PACK", pack_snapshot["mode"], pack_snapshot["total"], "verified products")
    else:
        assert not pack.select(".sim-pack")
        print("PACK UNAVAILABLE")


if len(sys.argv) > 3:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "site"))
    from build import CARD_STAT_LABELS

    data = Path(sys.argv[3])
    def read(relative):
        return json.loads((data / relative).read_text(encoding="utf-8"))

    index = read("index.json")["c"]
    names = {int(row["id"]): row["name"] for row in read("meta/spid.json")}
    seasons = {row["seasonId"]: row.get("className", "").split(" (")[0]
               for row in read("meta/seasonid.json")}
    from xml.etree import ElementTree
    links = {node.text for node in ElementTree.parse(root / "sitemap.xml").findall(".//{*}loc")}
    cards = doc("cards.html").select("#cRes [data-sp]")
    assert 0 < len(cards) <= 60
    details = 0
    for card in cards:
        cid = int(card["data-sp"])
        text = card.get_text(" ", strip=True)
        assert names[cid] in text and str(index[str(cid)][0]) in text
        if card.name != "a":
            continue
        path = f"cards/{cid}/"
        assert card["href"] == "/" + path
        detail = doc(path + "index.html")
        expected_url = "https://fifagosu.com/" + path
        assert detail.select_one("link[rel=canonical]")["href"] == expected_url
        # 카드 숫자표는 방문자용이라 검색에 올리지 않아요.
        assert expected_url not in links
        assert detail.select_one('meta[name="robots"]')["content"] == "noindex"
        assert names[cid] in detail.h1.get_text() and seasons[cid//1_000_000] in detail.h1.get_text()
        stats = read(f"detail/{cid % 200}.json")[str(cid)]
        market_row = read(f"list/{cid % 200}.json")[str(cid)]
        tables = detail.select(".post-art table")
        assert [
            (row.th.get_text(strip=True), int(row.td.get_text(strip=True)))
            for row in tables[0].select("tbody tr")
        ] == [(label, stats["stats"][key]) for key, label in CARD_STAT_LABELS]
        assert [
            None if row.td.get_text(strip=True) == "미확인" else int(row.td.get_text(strip=True).replace(",", ""))
            for row in tables[1].select("tbody tr")
        ] == [p if isinstance(p, int) and p > 0 else None for p in market_row["price"][:13]]
        assert [node.get_text(strip=True) for node in detail.select(".post-art time")] == [stats["at"], market_row["at"]]
        details += 1
    assert details
    home = doc("index.html")
    market_rows = {key:len(home.select(f'#v-home [data-market-list="{key}"] tr[data-card]')) for key in ("up","down")}
    assert market_rows == {"up":10,"down":10}, market_rows
    assert home.select_one("#v-home [data-fg-index]")
    assert home.select("#v-home .home-notices li a")
    assert home.select('#v-home a[href$="market/"]')
    print("HOME", market_rows, "new cards", len(home.select("#homeNewCards [data-card]")))
    print("CARDS", len(cards), "initial cards;", details, "detail pages matched to their source shards")

guide = doc("guide/grade.html").select("#gGrade tbody tr")
assert len(guide) == 13
assert [row.select("td")[2].get_text(strip=True) for row in guide] == [
    "100%", "81%", "64%", "50%", "26%", "15%", "7%", "5%", "4%", "3%", "2%", "1%", "-"]
for path in (root / "cards").glob("*/index.html"):
    page = doc(path.relative_to(root))
    crumbs = json.loads(page.select_one('script[type="application/ld+json"]').string)
    assert crumbs["itemListElement"][-1]["item"] == page.select_one("link[rel=canonical]")["href"]
    for link in page.select('article a[href^="/cards/"]'):
        assert (root / link["href"].lstrip("/") / "index.html").is_file()
print("SEO: verified enhancement rows, card breadcrumbs and season links")
