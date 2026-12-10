
"""Public rank snapshot and active seed accounts for the existing match sampler."""
import datetime as dt
import re
from collections import Counter

import requests
from bs4 import BeautifulSoup

from meta_lab import KST, ranked

SOURCE = "https://fconline.nexon.com/datacenter/rank_inner"
RANK_MODES = {"50": "1vs1", "52": "manager"}


def parse_rank(html):
    soup = BeautifulSoup(html, "html.parser")
    root = soup.select_one(".datacenter_rank_list")
    stamp = re.search(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}", soup.get_text(" ", strip=True))
    if not root or not stamp:
        raise ValueError("official rank snapshot unavailable")
    teams = Counter()
    formations = Counter()
    seeds = []
    for row in root.select(".tbody .tr")[:20]:
        name = row.select_one(".rank_coach .name")
        if not name or not name.get_text(strip=True):
            continue
        seeds.append(name.get_text(strip=True))
        team = row.select_one(".team_color .inner")
        form = row.select_one(".td.formation")
        if team:
            label = re.sub(r"\s*\(\d+명\)\s*$", "", team.get_text(" ", strip=True)).strip()
            if label and label != "-":
                teams[label] += 1
        if form and re.fullmatch(r"\d(?:-\d){2,4}", form.get_text(strip=True)):
            formations[form.get_text(strip=True)] += 1
    if not seeds:
        raise ValueError("no official rank rows")
    stamp = dt.datetime.fromisoformat(stamp.group()).replace(tzinfo=KST)
    return {"at": stamp.isoformat(), "total": len(seeds), "teams": ranked(teams, teams.total()),
            "formations": ranked(formations, formations.total())}, seeds[::2]


def fetch_rank(mode):
    response = requests.get(SOURCE, params={"n4seasonno": "", "rt": RANK_MODES[mode]}, timeout=12)
    response.raise_for_status()
    return parse_rank(response.text)
