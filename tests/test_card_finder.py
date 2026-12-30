import json

from test_domain_seo import build
import card_finder
from bs4 import BeautifulSoup


def put(data, name, value):
    path = data / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value), encoding="utf-8")


def sample(data):
    prices = [76400000, 85100000, 1234, 14500, 5, 6, 7, 8, 9, 10, 11, 12, 343000000000]
    put(data, "list/0.json", {
        "100004000": {"spid": 100004000, "pay": 32, "pos": [["CF", 124], ["ST", 121], ["CF", 1]], "price": prices},
        "110004000": {"spid": 110004000, "pay": 42, "pos": [["CF", 124]], "price": [14500] * 13},
        "bad": {"pos": [["CF", 1]]}, "100004200": {"pay": 10, "pos": [], "price": [1] * 13}})
    put(data, "list/1.json", {"100004001": {"spid": 100004001, "pay": None, "pos": [["GK", 100]], "price": [None, 0, -3, 500]}})
    put(data, "market/pool.json", {"items": [[100004000, "가", 124, prices, 0b1000000000001]]})
    put(data, "meta/seasonid.json", [{"seasonId": 110, "className": "ICON TM(제한) (ICON The Moment Bound)"}])


def restore(folder):
    """브라우저(finder.js)와 같은 방법으로 되돌려요."""
    base = json.loads((folder / "base.json").read_text("utf-8"))
    ids, last = [], 0
    for step in base["ids"]:
        last += step
        ids.append(last)
    cards = {}
    for i, card in enumerate(ids):
        names = base["sets"][base["set"][i]]
        ovr = [base["ovr"][i] + (base["diff"][n - 1][i] if n else 0) for n in range(len(names))]
        cards[card] = {"pay": base["pay"][i], "pos": list(zip(names, ovr)), "price": []}
    for grade in range(1, 14):
        part = json.loads((folder / f"g{grade}.json").read_text("utf-8"))
        assert part["key"] == base["key"] and len(part["price"]) == len(ids)
        for card, price in zip(ids, part["price"]):
            cards[card]["price"].append(int(price))
    return cards


def test_files_keep_every_value_and_mark_rarely_traded(tmp_path):
    sample(tmp_path)
    assert card_finder.write_finder_files(tmp_path, tmp_path / "out") == 3
    cards = restore(tmp_path / "out/assets/finder-data")
    assert list(cards) == [100004000, 100004001, 110004000]
    assert cards[100004000] == {"pay": 32, "pos": [("CF", 124), ("ST", 121)],
                                "price": [-76400000, 85100000, 1234, 14500, 5, 6, 7, 8, 9, 10, 11, 12, -343000000000]}
    assert cards[100004001] == {"pay": 0, "pos": [("GK", 100)], "price": [0, 0, 0, 500] + [0] * 9}
    # 거래 제한 시즌은 시세가 있어도 살 수 없어서 모든 단계가 0(거래 불가)이에요.
    assert cards[110004000]["price"] == [0] * 13


def test_missing_data_does_not_stop_the_build(tmp_path):
    assert card_finder.write_finder_files(tmp_path / "none", tmp_path / "out") == 0
    assert json.loads((tmp_path / "out/assets/finder-data/g13.json").read_text("utf-8"))["price"] == []
    assert json.loads((tmp_path / "out/assets/finder-data/base.json").read_text("utf-8"))["ids"] == []


def test_broken_input_only_warns_and_the_site_still_builds(tmp_path, monkeypatch, capsys):
    data, out = tmp_path / "data", tmp_path / "dist"
    sample(data)

    def broken(data_dir, target):
        real(data_dir, target)          # 일부 파일을 쓴 뒤 멈춘 상황
        raise ValueError("깨진 파일")

    real = build.write_finder_files
    monkeypatch.setattr(build, "write_finder_files", broken)
    assert build.main(["--data", str(data), "--out", str(out)]) == 0
    assert "::warning::카드 찾기 파일을 만들지 못했어요: ValueError" in capsys.readouterr().out
    assert (out / "cards.html").is_file() and not (out / "assets/finder-data").exists()


def test_build_ships_finder_without_changing_the_first_view(tmp_path):
    data, out = tmp_path / "data", tmp_path / "dist"
    sample(data)
    put(data, "index.json", {"updated": "2026-12-30", "c": {"100004000": [124, "CF", 32, 76400000, 10, 1]}})
    put(data, "meta/spid.json", [{"id": 100004000, "name": "테스트"}])
    assert build.main(["--data", str(data), "--out", str(out)]) == 0
    assert (out / "assets/finder-data/base.json").is_file() and (out / "assets/finder-data/g8.json").is_file()
    page = (out / "cards.html").read_text("utf-8")
    doc = BeautifulSoup(page, "html.parser")
    assert doc.select_one('#cRes [data-sp="100004000"]') and doc.select_one("#cFinder") and doc.select_one("#cChips")
    assert doc.select_one('link[href*="finder.css"]')
    # 데이터와 코드는 필요할 때만 받아요: 문서에는 주소를 적어 두지 않아요.
    assert "finder-data" not in page and "finder.js" not in page
    assert "finder.css" not in (out / "index.html").read_text("utf-8")
