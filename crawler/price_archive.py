#!/usr/bin/env python3
"""전체 카드 시세를 날짜별 압축 파일로 오래 보관해요 (price-history 브랜치).

  python crawler/price_archive.py data            # GitHub Actions: GH_TOKEN, GITHUB_REPOSITORY 사용
  python crawler/price_archive.py data --remote /path/to/repo.git

사이트용 data 브랜치에는 최근 45일만 두고, 지나간 날짜는 여기에서 찾아요.

  YYYY/MM/YYYY-MM-DD.csv.xz    spid,g1,...,g13  (1~13강 시세, BP, 유효숫자 3자리, 빈칸은 시세 없음)

하루 약 0.7MB, 1년 약 270MB라서 공개 저장소의 무료 범위 안이에요.
- 이미 저장한 날짜는 고치거나 지우지 않고, 빠진 날짜만 채워요. 실패한 날은 다음 실행이 채워요.
- 넥슨에 새로 요청하지 않아요. 이미 받은 market/all_card_history 를 옮겨 적기만 해요.
- 사이트에는 배포하지 않아요.
"""
from __future__ import annotations

import argparse
import json
import lzma
import os
import subprocess
import sys
import tempfile
from pathlib import Path

BRANCH = "price-history"
SHARDS = 200
GRADES = range(1, 14)
HEADER = "spid," + ",".join(f"g{grade}" for grade in GRADES) + "\n"
README = """# 피파고수 시세 보관소

FC온라인 전체 카드의 1~13강 시세를 하루에 파일 하나로 보관해요. `crawler/price_archive.py` 가 매일 자동으로 채워요.

- 위치: `YYYY/MM/YYYY-MM-DD.csv.xz`
- 열: `spid`(카드 번호), `g1`~`g13`(강화 단계별 시세, BP). 빈칸은 그날 시세가 없던 단계예요.
- 시세는 유효숫자 3자리로 반올림한 값이에요.
- 읽기: `pandas.read_csv("2026-12-29.csv.xz")`
"""


def load(path, default):
    try:
        return json.loads(Path(path).read_text("utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def day_path(day):
    return f"{day[:4]}/{day[5:7]}/{day}.csv.xz"


def snapshot_dates(data):
    """완료된 전체 스캔 날짜와 그날의 카드 수."""
    meta = load(Path(data) / "market" / "all_card_history_dates.json", {})
    if meta.get("basis") != "full-list-snapshots":
        return {}
    dates = meta.get("dates") or []
    counts = meta.get("counts") or []
    return {day: (counts[i] if i < len(counts) else 0) for i, day in enumerate(dates)}


def build_days(data, days):
    """{날짜: 압축한 CSV}. 카드 목록을 샤드 하나씩만 읽어요."""
    lines = {day: [] for day in days}
    for shard in range(SHARDS):
        source = load(Path(data) / "market" / "all_card_history" / f"{shard}.json", {})
        for card, grades in source.items():
            found = {}
            for grade in GRADES:
                for day, price in grades.get(str(grade)) or []:
                    if day in lines and price:
                        found.setdefault(day, [""] * len(GRADES))[grade - 1] = str(price)
            for day, prices in found.items():
                lines[day].append((int(card), f"{card},{','.join(prices)}\n"))
    out = {}
    for day in days:
        rows = sorted(lines.pop(day))
        if rows:
            text = HEADER + "".join(line for _, line in rows)
            out[day] = (len(rows), lzma.compress(text.encode("ascii"), preset=9))
    return out


def git(*args, cwd=None, check=True):
    done = subprocess.run(["git", *args], cwd=cwd, text=True, capture_output=True)
    if check and done.returncode:
        # 주소에 토큰이 들어 있으므로 명령 전체는 출력하지 않아요.
        raise RuntimeError(f"git {args[0]} failed: {done.stderr.strip()[-300:]}")
    return done.stdout.strip() if check else done


def open_branch(remote, branch, folder):
    """기존 파일은 내려받지 않고 목록만 가져와요. 저장된 파일 이름 집합을 돌려줘요."""
    if git("ls-remote", "--heads", remote, branch):
        git("clone", "-q", "--depth=1", "--filter=blob:none", "--no-checkout",
            "--single-branch", "-b", branch, remote, str(folder))
        git("read-tree", "HEAD", cwd=folder)
        names = set(git("ls-files", cwd=folder).splitlines())
    else:
        folder.mkdir()
        git("init", "-q", "-b", branch, cwd=folder)
        git("remote", "add", "origin", remote, cwd=folder)
        names = set()
    git("config", "user.name", "fifagosu-bot", cwd=folder)
    git("config", "user.email", "fifagosu-bot@users.noreply.github.com", cwd=folder)
    return names


def archive(data, remote, branch=BRANCH, tries=3):
    dates = snapshot_dates(data)
    if not dates:
        print("보관할 전체 스냅샷이 아직 없어요")
        return []
    built = {}
    for attempt in range(1, tries + 1):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp) / "repo"
            names = open_branch(remote, branch, folder)
            missing = [day for day in sorted(dates) if day_path(day) not in names]
            if not missing:
                print(f"시세 보관: 새 날짜 없음 (저장된 날짜 {sum(n.endswith('.csv.xz') for n in names)}일)")
                return []
            wanted = [day for day in missing if day not in built]
            if wanted:
                built.update(build_days(data, wanted))
            empty = [day for day in missing if day not in built]
            if empty:
                raise RuntimeError(f"시세가 비어 있는 날짜: {', '.join(empty)}")
            files = {day_path(day): built[day][1] for day in missing}
            if "README.md" not in names:
                files["README.md"] = README.encode("utf-8")
            for name, content in files.items():
                target = folder / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(content)
            git("add", "--", *files, cwd=folder)
            label = missing[0] if len(missing) == 1 else f"{missing[0]} ~ {missing[-1]} ({len(missing)} days)"
            git("commit", "-q", "-m", f"prices {label}", cwd=folder)
            # 강제로 덮어쓰지 않아요. 그 사이 다른 실행이 저장했다면 새로 받아 다시 시도해요.
            pushed = git("push", "-q", "origin", f"HEAD:refs/heads/{branch}", cwd=folder, check=False)
            if pushed.returncode == 0:
                size = sum(len(content) for content in files.values()) / 1e6
                for day in missing:
                    print(f"  {day}: 카드 {built[day][0]}장, {len(built[day][1]) / 1e6:.2f}MB")
                print(f"시세 보관: {len(missing)}일 추가, {size:.1f}MB")
                return missing
            print(f"저장 재시도 {attempt}/{tries}: {pushed.stderr.strip()[-200:]}")
    raise RuntimeError("시세 보관 브랜치에 저장하지 못했어요")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("data", nargs="?", default="data")
    parser.add_argument("--remote")
    parser.add_argument("--branch", default=BRANCH)
    args = parser.parse_args(argv)
    remote = args.remote or (f"https://x-access-token:{os.environ['GH_TOKEN']}"
                             f"@github.com/{os.environ['GITHUB_REPOSITORY']}.git")
    archive(args.data, remote, args.branch)
    return 0


if __name__ == "__main__":
    sys.exit(main())
