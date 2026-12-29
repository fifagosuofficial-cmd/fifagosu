import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "crawler"))
spec = importlib.util.spec_from_file_location("guide_facts", ROOT / "site/guide_facts.py")
facts = importlib.util.module_from_spec(spec)
spec.loader.exec_module(facts)
GRADES = [(g, g, 50 if g < 13 else None, "") for g in range(1, 14)]


def test_missing_data_leaves_sections_out(tmp_path):
    result = facts.build_facts(tmp_path, GRADES)
    assert all(result[k] is None for k in ("official", "manager", "rating", "grade", "team", "season", "pay", "traits"))
    assert [row[1] for row in result["fees"]] == [40, 32, 28, 20]


def test_grade_prices_skip_untradable_seasons():
    price = [2**g * 10000 for g in range(13)]
    pool = {"date": "2026-12-28", "items": [[1000001, "a", 120, price]] * 100 + [[2000001, "b", 120, [1] * 13]] * 300}
    result = facts.grade_facts(pool, GRADES, {1: "A", 2: "B(제한)"})
    assert result["cards"] == 100 and all(row["step"] == 2 for row in result["rows"][:-1])
    assert facts.grade_facts({"items": pool["items"][:99]}, GRADES, {}) is None


def test_match_facts_count_winning_formations(tmp_path):
    side = {"win": True, "positions": [0, 3, 4, 6, 7, 9, 11, 17, 18, 19, 25], "goals": [2, 1], "distance": [4, 6, 1], "dribble": [10, 5]}
    lose = {**side, "win": False, "goals": [0, 0], "distance": [4, 6, 0]}
    matches = {str(i): {"mode": "50", "day": "2026-12-28", "sides": [side, lose]} for i in range(100)}
    (tmp_path / "meta-lab-samples.json").write_text(json.dumps({"matches": matches}))
    result = facts.match_facts(tmp_path, "50")
    assert result["formations"] == [("4-2-3-1", 100, 100.0)]
    assert result["goals"] == 1.5 and round(result["inRate"], 2) == 16.67 and result["outRate"] == 12.5
