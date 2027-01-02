#!/usr/bin/env python3
"""
피파고수 사이트 빌드 — site/ 소스 → dist/ (배포 폴더)

  python site/build.py --data data --out dist     (저장소 루트에서)

- 주소는 site/config.json 의 SITE_URL 한 곳에서만 관리해요(canonical·sitemap·OG·robots 모두 여기서 생성).
- data/ 는 읽기 전용으로 쓰되, 기존 언론 RSS 요약 제거 마이그레이션은 feed.json에 저장해요.
- functions/·data/ 를 dist/ 로 복사하는 건 워크플로가 해요.
- 파일 수가 MAX_FILES(18,000)를 넘으면 빌드 실패(Cloudflare Pages 사이트당 20,000개 한도 보호).
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import sys
from pathlib import Path
from html import escape
from urllib.parse import urlsplit
from xml.etree import ElementTree

from jinja2 import Environment, FileSystemLoader, StrictUndefined

SITE = Path(__file__).resolve().parent
ROOT = SITE.parent
KST = dt.timezone(dt.timedelta(hours=9))
sys.path[:0] = [str(ROOT / "crawler"), str(SITE)]
from market_rank import MAX_SAFE_INTEGER, merge_market_moves, rank_market_moves  # noqa: E402
from news_classify import clean_news_items  # noqa: E402
from asset_market import market_shards  # noqa: E402
from event_calendar import category as calendar_category, official_url as official_event_url  # noqa: E402
from meta_lab import build_payload as build_lab_payload  # noqa: E402
from fg_index import build_index, load_recent  # noqa: E402
from guide_facts import build_facts  # noqa: E402
from card_finder import write_finder_files  # noqa: E402
from analysis_posts import published  # noqa: E402
from analysis_weekly import load_weekly  # noqa: E402
import fixtures as fixtures_mod  # noqa: E402
import price_graph  # noqa: E402

# 고정 페이지: (출력 파일, 템플릿, 경로, 제목, 설명, sitemap 포함 여부, 추가 값)
MAIN_T = "index.html"
VIEW_PAGES = [
    ("sim/index.html", "/sim/", "sim", "FC온라인 강화장사 계산기 — 재료비·강화 손익 순위 | 피파고수",
     "예산에 맞춰 강화할 선수를 찾고, 강화 단계별 성공 확률과 재료비, 판매 수수료를 반영한 성공 시 순이익을 비교하세요."),
    ("trade/index.html", "/trade/", "trade", "FC온라인 선수 거래소 — 팝니다·삽니다 희망가 게시판 | 피파고수",
     "FC온라인 선수 카드를 팔고 싶은 가격, 사고 싶은 가격을 올리고 피파고수 시세와 비교해 보세요."),
    ("market/index.html", "/market/", "market", "FC온라인 시세 급등락 TOP 100 | 피파고수",
     "실제 수집 시세로 계산한 FC온라인(옛 피파온라인4) 급등·급락 TOP 100을 기간·강화·시즌·등락률·BP 변동액별로 확인하세요."),
    ("index.html", "/", "home", "피파고수 — FC온라인 전적 진단·전체 카드 검색",
     "FC온라인(옛 피파온라인4) 공식경기·감독모드 최근 30~100경기로 약점을 진단하고, 모든 시즌 선수 카드를 검색하세요. "
  "강화별 시세·능력치, AI 스쿼드, 강화·현질 효율까지."),
    ("diag.html", "/diag", "diag", "FC온라인 전적검색·전적 진단 — 선수별 기록과 스쿼드 분석 | 피파고수",
     "FC온라인(옛 피파온라인4) 구단주 닉네임으로 최근 공식경기·감독모드 전적을 검색하세요. 승률과 선수별 평점, 득점·실점 패턴, 상대 팀컬러별 성적을 비교해 내 스쿼드의 약점을 찾을 수 있어요."),
    ("cards.html", "/cards", "cards", "FC온라인 선수 카드 검색 — OVR·능력치·강화별 시세 | 피파고수",
     "FC온라인(옛 피파온라인4) 전체 시즌 선수 카드를 검색하고 OVR, 세부 능력치 34개, 1~13강 강화별 시세를 확인하세요."),
    ("guide/index.html", "/guide/", "guide", "FC온라인 게임 가이드 — 등급·감독모드·강화·팀컬러 | 피파고수",
     "FC온라인 공식경기 등급, 감독모드, 강화, 팀컬러, 시즌, 급여·이적시장 규칙을 정리했어요."),
]
# Genuine standalone calculators; the default efficiency ranking remains /sim/.
SIM_PAGES = [
    ("return", "top", "FC온라인 강화 회수율 TOP", "성공·실패 확률, 시세와 재료비로 강화 회수율을 비교하세요."),
    ("enhance", "enh", "FC온라인 강화 시뮬레이터", "선수와 강화 단계를 선택하고 재료비, 성공 확률과 예상 손익을 확인하세요."),
    ("pack", "pack", "FC온라인 팩 오픈 시뮬레이터", "판매 중인 팩의 공개 확률표와 예상 선수 가치로 팩 열기를 체험하세요."),
    ("cash", "cash", "FC온라인 현질 효율 계산기", "상점 상품의 기대 BP와 1,000 FC당 기대 실수령액을 비교하세요."),
]
GUIDE_PAGES = [
    ("official", "FC온라인 공식경기 등급 정리 — 승급 점수·시즌 보상", "유망주부터 슈퍼 챔피언스까지 FC온라인 공식경기 등급과 승급 점수, 시즌 규칙을 정리했어요."),
    ("manager", "FC온라인 감독모드 공략 — 전술·선수 고르기", "FC온라인 감독모드 상위권 전술 경향, 포지션별 신체 기준, 순위 보상을 정리했어요."),
    ("grade", "FC온라인 강화 정리 — 단계별 OVR 상승·성공 확률", "FC온라인 1~13강 강화 단계별 OVR 상승값, 성공 확률, 카드 색을 정리했어요."),
    ("tc", "FC온라인 팀컬러 정리 — 소속·특성·강화 팀컬러", "FC온라인 클럽·국가 팀컬러, 특성 팀컬러, 강화 팀컬러(물결) 조건과 보너스를 정리했어요."),
    ("season", "FC온라인 시즌과 선수 카드 — spid·시즌 배지", "같은 선수도 시즌마다 다른 카드인 이유와 선수 고유 ID(spid), 시즌 이미지를 설명해요."),
    ("market", "FC온라인 급여·이적시장 — 급여 상한·판매 수수료 구조", "FC온라인 급여가 무엇이고 어떻게 맞추는지, 이적시장 거래와 판매 수수료가 어떻게 계산되는지 설명해요."),
]
PAGES = [
    ("events/index.html", "events.html", "/events/", "FC온라인 이벤트 캘린더 | 피파고수",
     "넥슨 공식 이벤트 참여 기간과 보상 수령 마감을 월간 달력으로 확인하세요.", True),
    ("meta-lab/index.html", "meta-lab.html", "/meta-lab/", "FC온라인 META LAB 메타 연구소 | 피파고수",
     "실제 FC온라인 경기 표본과 공식 데이터센터로 보는 포메이션, 팀컬러, 선수 사용률.", True),
    ("board/index.html", "community.html", "/board/", "FC온라인 게시판 | 피파고수", "스쿼드 평가, 선수 후기, 자유게시판", False),
    ("mypage/index.html", "community.html", "/mypage/", "마이페이지 | 피파고수", "회원 전용 개인 보관함", False),
    ("admin/index.html", "community.html", "/admin/", "관리자 | 피파고수", "운영 관리", False),
    ("squad/index.html", "squad.html", "/squad/", "FC온라인 AI 스쿼드 추천 — 예산·급여 맞춤 | 피파고수",
     "보유 BP와 급여, 팀컬러, 포메이션에 맞춘 선수 조합을 자동으로 추천해요.", True),
    ("managers/index.html", "managers.html", "/managers/", "FC온라인 구단주 랭킹 — 랭커 스쿼드·구단가치 | 피파고수",
     "감독모드와 공식경기 상위 1만 명을 구단주명과 팀컬러로 찾고, 구단가치와 랭커가 쓰는 선발 11명을 확인하세요.", True),
    ("patch/index.html", "patch.html", "/patch/", "FC온라인 패치노트 — 업데이트·밸런스·개선 내역 | 피파고수",
     "FC온라인 공식 업데이트·패치·밸런스 조정 공지를 날짜순으로 모아 핵심만 요약했어요. 매일 자동 갱신.", False),
    ("news/index.html", "news.html", "/news/", "FC온라인 소식 — 공지·점검·업데이트·이벤트 | 피파고수",
     "넥슨 FC온라인 공식 공지·점검·업데이트·이벤트를 핵심만 요약해 하루 4번 모아 보여줘요.", False),
    ("press/index.html", "news.html", "/press/", "축구 뉴스 — 해외축구·국내축구·FC온라인 기사 | 피파고수",
     "EPL·라리가 등 해외축구와 K리그 국내축구, FC온라인 관련 기사 제목과 원문 링크를 모아요.", False),
    ("about.html", "pages/about.html", "/about", "피파고수 소개", "피파고수가 어떤 사이트인지, 데이터는 어디서 오는지 소개해요.", True),
    ("privacy.html", "pages/privacy.html", "/privacy", "개인정보처리방침 — 피파고수", "피파고수의 개인정보 처리 방침이에요.", True),
    ("terms.html", "pages/terms.html", "/terms", "이용약관 — 피파고수", "피파고수 이용약관이에요.", True),
    ("contact.html", "pages/contact.html", "/contact", "문의 — 피파고수", "피파고수에 의견·오류 제보를 보내는 방법이에요.", True),
    ("404.html", "404.html", "/404", "페이지를 찾을 수 없어요 — 피파고수", "요청한 페이지가 없어요.", False),
]
# 그대로 복사하는 폴더(저장소 루트 기준 → dist 기준)
COPY = [("site/assets", "assets"), ("site/brand", "site/brand"), ("fun", "fun")]


OFFICIAL = {"notice", "check", "update", "event"}
PATCH_RE = re.compile(r"업데이트|패치|밸런스|개선|변경|ROSTER|CLASS|오류 수정|수정 사항")
CATS = [("notice", "공지"), ("check", "점검"), ("update", "업데이트"), ("event", "이벤트"),
        ("fcgame", "FC온라인 기사"), ("world", "해외축구"), ("korea", "국내축구")]
PRESS = {"fcgame", "world", "korea"}


def valid_press_url(value):
    """Only link to ordinary HTTP(S) publisher URLs."""
    if not isinstance(value, str) or not value or any(c.isspace() or ord(c) < 32 for c in value):
        return False
    try:
        parsed = urlsplit(value)
        return parsed.scheme in ("http", "https") and bool(parsed.hostname) and parsed.username is None and parsed.password is None
    except ValueError:
        return False


def load_news(data_dir, today):
    """Read the general news and dedicated update feeds for page rendering."""
    feed = _load(data_dir / "news" / "feed.json") or {}
    patch = _load(data_dir / "news" / "patch.json") or {"updated": "", "items": []}
    feed_items = feed.get("items") or []
    if not feed_items and not patch.get("items"):
        return None
    ev = (_load(data_dir / "news" / "events.json") or {}).get("items", [])
    items = [x for x in clean_news_items(feed_items) if x["cat"] not in PRESS or valid_press_url(x.get("url"))]
    if items != feed_items:
        print(f"news cleanup: {len(feed_items)} -> {len(items)}")
        feed["items"] = items
        feed_path = data_dir / "news" / "feed.json"
        tmp = feed_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(feed, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        tmp.replace(feed_path)
    official = [x for x in items if x["cat"] in OFFICIAL and x["cat"] != "update"]
    updates = [x for x in items if x["cat"] == "update"]
    press = [x for x in items if x["cat"] in PRESS]
    check = next((x for x in official if x["cat"] == "check"), None)
    if check:
        t = check["title"]
        state = "done" if re.search(r"완료|조기 오픈|종료", t) else "plan"
        short = re.sub(r"^\([^)]*\)\s*", "", t)
        check = {**check, "state": state, "state_label": "완료" if state == "done" else "예정", "short": short}
    events = []
    for e in ev:
        if e["end"] < today:
            continue
        try:
            s_, e_, t_ = (dt.date.fromisoformat(x) for x in (e["start"], e["end"], today))
            pct = max(4, min(100, round((t_ - s_).days / max(1, (e_ - s_).days) * 100)))
        except ValueError:
            pct = 50
        events.append({**e, "pct": pct})
    events.sort(key=lambda e: e["end"])
    timeline = sorted(official + updates[:1], key=lambda x: x.get("date") or "", reverse=True)
    world = [x for x in press if x["cat"] == "world"]
    # Older updates can roll out of the general news feed but remain in patch.json.
    patch_by_url = {x["url"]: x for x in items
                    if x["cat"] == "update" or (x["cat"] in ("notice", "check") and PATCH_RE.search(x["title"]))}
    for row in patch.get("items") or []:
        url = row.get("url")
        if not valid_press_url(url):
            continue
        host = urlsplit(url).hostname or ""
        if host != "fconline.nexon.com" and not host.endswith(".fconline.nexon.com"):
            continue
        previous = patch_by_url.get(url, {})
        patch_by_url[url] = {
            **previous, "cat": "update", "label": "업데이트", "source": "FC온라인 공식",
            "title": row["title"], "url": url, "date": row["date"],
            "summary": row.get("summary") or previous.get("summary", []),
        }
    patches = sorted(patch_by_url.values(), key=lambda x: x.get("date") or "", reverse=True)
    return {"updated": feed.get("updated", ""), "official": timeline[:8], "press": press[:7], "world": world[:8], "patches": patches, "events": events, "patch": patch,
            "check": check, "upd": updates[0] if updates else None,
            "all_official": sorted(official + updates, key=lambda x: x.get("date") or "", reverse=True)[:150],
            "all_press": press[:150],
            "board": sorted(items, key=lambda x: x.get("date") or "", reverse=True),
            "boards": {k: sorted([x for x in items if (x["cat"] in PRESS) == (k == "press")], key=lambda x: x.get("date") or "", reverse=True)
                       for k in ("official", "press")},
            "cats": [(c, l) for c, l in CATS if any(x["cat"] == c for x in items)],
            "kcats": {k: sorted([(c, l) for c, l in CATS if (c in PRESS) == (k == "press") and any(x["cat"] == c for x in items)],
                                key=lambda t: ["world", "korea", "fcgame"].index(t[0]) if t[0] in PRESS else 0)
                      for k in ("official", "press")},
            "counts": {c: sum(1 for x in items if x["cat"] == c) for c, _ in CATS}}


def load_fixtures(data_dir, today):
    """홈 '경기 일정' 초기값(선택). 방문자 브라우저가 ESPN에서 직접 받으므로 빌드 때는 data/fixtures.json만 읽어요.
    (GitHub Actions 서버는 ESPN이 403으로 막아요. FG_FIXTURES_LIVE=1 이면 빌드 때도 시도.)"""
    if os.environ.get("FG_FIXTURES_LIVE") == "1":
        try:
            data = fixtures_mod.collect(dt.date.fromisoformat(today))
            if data["matches"] or len(data["failed"]) < len(fixtures_mod.LEAGUES):
                print(f"경기 일정: {len(data['matches'])}경기 · 실패 리그 {data['failed'] or '없음'}")
                return data
        except Exception as e:  # noqa: BLE001 - 일정이 없어도 사이트는 빌드
            print(f"경기 일정 수집 실패: {e}", file=sys.stderr)
    data = _load(data_dir / "fixtures.json")
    data = data if data and data.get("leagues") else None
    # K리그는 ESPN에 없어 공식 사이트에서 받아요(배포 서버 또는 FG_KLEAGUE=1 일 때만).
    if os.environ.get("FG_KLEAGUE", "1" if os.environ.get("GITHUB_ACTIONS") == "true" else "0") == "1":
        try:
            day = dt.date.fromisoformat(today)
            first = day - dt.timedelta(days=day.weekday() + 7)
            last = day + dt.timedelta(days=21 - day.weekday() + 6)
            rows = fixtures_mod.collect_kleague(first, last)
            if rows is not None:
                print(f"K리그 일정: {len(rows)}경기")
                data = dict(data or {})
                data["kleague"] = rows
                data["kleagueRange"] = [first.isoformat(), last.isoformat()]
        except Exception as e:  # noqa: BLE001 - 일정이 없어도 사이트는 빌드
            print(f"K리그 일정 수집 실패: {e}", file=sys.stderr)
    return data


def _load(p):
    try:
        return json.loads(Path(p).read_text("utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return None




CARD_STAT_LABELS = [["sprintspeed","속력"],["acceleration","가속력"],["finishing","골 결정력"],["shotpower","슛 파워"],["longshots","중거리 슛"],["positioning","위치 선정"],["volleys","발리슛"],["penalties","페널티 킥"],["shortpassing","짧은 패스"],["vision","시야"],["crossing","크로스"],["longpassing","긴 패스"],["freekick","프리킥"],["curve","커브"],["dribbling","드리블"],["ballcontrol","볼 컨트롤"],["agility","민첩성"],["balance","밸런스"],["reactions","반응 속도"],["marking","대인 수비"],["standingtackle","태클"],["interceptions","가로채기"],["heading","헤더"],["slidingtackle","슬라이딩 태클"],["strength","몸싸움"],["stamina","스태미너"],["aggression","적극성"],["jumping","점프"],["composure","침착성"],["gkdiving","GK 다이빙"],["gkhandling","GK 핸들링"],["gkkicking","GK 킥"],["gkreflexes","GK 반응속도"],["gkpositioning","GK 위치 선정"]]

def previously_published_cards(path, site_url, limit=200):
    """Keep known public URLs when the default catalog changes order."""
    if not path:
        return []
    previous = Path(path)
    if previous.stat().st_size > 2_000_000:
        raise ValueError("Previous sitemap exceeds the supported size")
    addresses = ElementTree.parse(previous).findall(".//{*}loc")
    detail_route = re.compile(re.escape(site_url) + r"/cards/([1-9][0-9]{0,11})/")
    ids = {}
    for address in addresses:
        match = detail_route.fullmatch(address.text or "")
        if match:
            ids[int(match[1])] = None
    return list(ids)[:limit]


def guide_grades():
    """Read the calculator's numeric constants without evaluating JavaScript."""
    source = (SITE / "assets/js/app.js").read_text(encoding="utf-8")
    def values(key, length):
        match = re.search(r"const\s+" + key + r"\s*=\s*(\[[0-9,\s.]+\])", source)
        result = json.loads(match[1]) if match else []
        if len(result) != length or any(type(v) not in (int, float) for v in result):
            raise ValueError("Check calculator constants: " + key)
        return result
    bonus = values("GRADE_BONUS", 14)
    chance = values("GRADE_SUCCESS", 13)
    return [(g, bonus[g], chance[g] if g < 13 else None,
             "백금카" if g >= 11 else "금카" if g >= 8 else "은카" if g >= 5 else "동카" if g >= 2 else "1카")
            for g in range(1, 14)]


def initial_cards(data_dir, limit=60, previous_ids=()):
    """Bounded public catalog from the same index and metadata as the browser."""
    idx = _load(data_dir / "index.json") or {}
    meta = _load(data_dir / "meta" / "spid.json") or []
    seasons = {s["seasonId"]: str(s.get("className") or s["seasonId"]).split(" (")[0]
               for s in (_load(data_dir / "meta" / "seasonid.json") or [])}
    rows = []
    for item in meta:
        cid, name = item.get("id"), item.get("name")
        if not isinstance(cid, int) or cid <= 0 or not isinstance(name, str) or not name:
            continue
        x = idx.get("c", {}).get(str(cid))
        if not isinstance(x, list) or len(x) < 6 or not isinstance(x[0], int) or x[0] <= 0:
            continue
        rows.append(dict(id=cid, name=name, season=seasons.get(cid//1000000, str(cid//1000000)),
                         ovr=x[0], pos=x[1], pay=x[2], price=x[3], detail=False))
    rows.sort(key=lambda x: (-x["ovr"], -x["id"]//1000000, x["name"], x["id"]))
    featured = rows[:limit]
    known = {row["id"]: row for row in rows}
    candidates = dict.fromkeys([*previous_ids, *(row["id"] for row in featured)])
    details = []
    shards = {}
    for cid in candidates:
        row = known.get(cid)
        if not row:
            continue
        for kind in ("list", "detail"):
            key = (kind, cid % 200)
            if key not in shards:
                shards[key] = _load(data_dir / kind / f"{key[1]}.json") or {}
        listing = shards[("list", cid % 200)].get(str(cid)) or {}
        detail = shards[("detail", cid % 200)].get(str(cid)) or {}
        stats = detail.get("stats") or {}
        prices = listing.get("price") or []
        if (detail.get("spid") == cid and listing.get("spid") == cid
            and len(prices) >= 13 and any(isinstance(p, int) and p > 0 for p in prices)
            and all(isinstance(stats.get(k), int) for k, _ in CARD_STAT_LABELS)
            and listing.get("at") and detail.get("at")):
            row.update(detail=True, stats=[(label, stats[k]) for k, label in CARD_STAT_LABELS],
                       prices=[p if isinstance(p, int) and p > 0 else None for p in prices[:13]],
                       price_at=listing["at"], stat_at=detail["at"], positions=detail.get("pos") or [],
                       traits=[t[0] for t in detail.get("traits", []) if isinstance(t, list) and t],
                       foot=detail.get("foot") or {})
            details.append(row)
            if len(details) >= 200:
                break
    return featured, details, len(meta), idx.get("updated") or ""


def enrich_new_cards(data_dir, market, limit=16):
    """Home "새로 나온 카드" tiles: main position, its OVR, and both-foot ratings from the card detail."""
    if not market or not market.get("newCards"):
        return market
    shards = {}
    for card in market["newCards"][:limit]:
        try:
            cid = int(card.get("id"))
        except (TypeError, ValueError):
            continue
        d = shards.setdefault(cid % 200, _load(data_dir / "detail" / f"{cid % 200}.json") or {}).get(str(cid)) or {}
        pos = (d.get("pos") or [[None, None]])[0]
        if pos and pos[0]:
            card["pp"], card["po"] = pos[0], pos[1]
        foot = d.get("foot") or {}
        if foot.get("l") is not None and foot.get("r") is not None:
            card["fl"], card["fr"], card["fm"] = foot["l"], foot["r"], foot.get("main")
    return market


def market_report(market, seasons):
    """Compact daily promotional report; no extra API calls or synthetic prices."""
    m = market or {}
    period = (m.get("periods") or {}).get("1") or {}
    if not period.get("ready"):
        return {"ready": False, "date": period.get("date") or m.get("date")}
    end, start = period["date"], period["prev"]
    points = [p for p in (m.get("fgIndex") or {}).get("points", [])
              if p.get("date") and p["date"] <= end and isinstance(p.get("value"), (int, float)) and p["value"] > 0]
    points.sort(key=lambda p: p["date"])
    index = next((p for p in reversed(points) if p["date"] == end), None)
    previous = next((p for p in reversed(points) if p["date"] == start), None)
    def movers(key):
        return [{"id": x["id"], "name": x.get("n") or str(x["id"]),
                 "season": (seasons.get(x.get("s"), {}).get("className") or str(x.get("s") or "")).split(" (")[0],
                 "grade": x["g"], "price": x["v"], "previous": x["pv"],
                 "pct": round((x["v"] - x["pv"]) / x["pv"] * 100, 2)}
                for x in period.get(key, [])[:3] if x.get("pv", 0) > 0 and x.get("v", 0) > 0]
    sample, up, down = (int(period.get(k) or 0) for k in ("sample", "up", "down"))
    return {"ready": True, "date": end, "previousDate": start, "collectedAt": m.get("collectedAt") if m.get("date") == end else None,
            "sample": sample, "up": up, "down": down, "flat": max(0, sample-up-down),
            "index": index["value"] if index else None,
            "indexChange": round((index["value"]/previous["value"]-1)*100, 2) if index and previous else None,
            "points": [{"date": p["date"], "value": p["value"]} for p in points[-7:]] if index else [],
            "sort": period.get("defaultSort", "pct"), "risers": movers("risers"), "fallers": movers("fallers")}


def arcade_price_pool(data_dir, out):
    pool = _load(data_dir / "market" / "pool.json") or {}
    seasons = {int(s["seasonId"]): str(s.get("className", "")).split(" (")[0] for s in (_load(data_dir / "meta" / "seasonid.json") or []) if "seasonId" in s}
    groups = []
    for grade in (1, 5, 8):
        cards = []
        for row in pool.get("items", []):
            if not isinstance(row, list) or len(row) < 4:
                continue
            card_id, name, _, prices = row[:4]
            try:
                price = prices[grade-1]
                card_id = int(card_id)
                if not isinstance(price, int) or not 0 < price <= 9007199254740991:
                    continue
                cards.append([card_id, seasons.get(card_id//1000000, str(card_id//1000000))+" · "+str(name), price])
            except (IndexError, TypeError, ValueError):
                continue
        cards.sort(key=lambda c: (c[2], c[0]))
        if len(cards) > 240:
            cards = [cards[i*(len(cards)-1)//239] for i in range(240)]
        if len(cards) >= 10:
            groups.append({"grade": grade, "cards": cards})
    p = out / "fun" / "price-pool.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps({"date": pool.get("date",""), "groups": groups}, ensure_ascii=False), encoding="utf-8")


def refresh_popular_market_cards(data_dir, market):
    """Build-time safeguard: always show 1-grade popularity from the full card list."""
    if not market or not market.get("byGrade"):
        return market
    listed = {}
    for shard in range(200):
        listed.update(_load(data_dir / "list" / f"{shard}.json") or {})
    ranked = sorted(
        ((int(card_id), rec) for card_id, rec in listed.items() if int(rec.get("games") or 0) > 0),
        key=lambda item: (-int(item[1].get("games") or 0), item[0]),
    )
    for grade in (1,):
        bucket = market["byGrade"].setdefault(str(grade), {})
        moves = {int(item["id"]): item for kind in ("risers", "fallers") for item in bucket.get(kind, [])}
        popular = []
        for card_id, rec in ranked:
            prices = rec.get("price") or []
            value = prices[grade - 1] if len(prices) >= grade else None
            if not value:
                continue
            pos = (rec.get("pos") or [[None, None]])[0]
            item = {"id": card_id, "n": rec.get("name") or "", "s": card_id // 1_000_000,
                    "o": rec.get("ovr") or (pos[1] if len(pos) > 1 else None), "p": pos[0],
                    "v": value, "u": int(rec.get("games") or 0)}
            item.update({k: v for k, v in moves.get(card_id, {}).items()
                         if k in ("pv", "c", "fromDate", "toDate")})
            popular.append(item)
            if len(popular) == 10:
                break
        bucket["popular"] = popular
    market["popularLabel"] = "상위 랭커 사용 경기 수 TOP 10"
    return market


def market_breadth(up, down, sample, minimum=30):
    """Signed balance of rising and falling eligible card/grade pairs, -100 to +100 points."""
    if sample < minimum:
        return None
    moved = up + down
    score = 100 * (up - down) / moved if moved else 0.0
    # Keep the direction visible even when the difference rounds to zero.
    display = ("+<0.1" if score > 0 else "-<0.1") if 0 < abs(score) < 0.05 else f"{score:+.1f}" if score else "0.0"
    return {"breadth": score, "display": display, "n": moved,
            "up": up, "down": down, "compared": sample,
            "flat": sample - moved}


def market_period_views(data_dir, market):
    """Compare exact endpoints; daily view may use the latest earlier full scan with an explicit actual interval."""
    if not market or not market.get("byGrade"):
        return market
    meta = _load(data_dir / "market" / "all_card_history_dates.json") or {}
    raw_dates = meta.get("dates") or []
    dates = sorted(set(raw_dates)) if meta.get("basis") == "full-list-snapshots" else []
    counts_by_date = {date: count for date, count in zip(raw_dates, meta.get("counts") or [])
                      if type(count) is int and count >= 0}
    end = dates[-1] if dates else market["date"]
    end_day = dt.date.fromisoformat(end)
    grades = list(range(1, 14))
    minimum = market.get("indexMinimum", 30)
    listed = {}
    for shard in range(200):
        listed.update(_load(data_dir / "list" / f"{shard}.json") or {})
    history = load_recent(data_dir, dates)
    new_dates = {}
    for item in ((_load(data_dir / "market" / "new_cards.json") or {}).get("items") or []):
        if item.get("id") is not None:
            new_dates[int(item["id"])] = item.get("d")
    today_new = _load(data_dir / "meta" / "new_today.json") or {}
    if today_new.get("date"):
        for card_id in today_new.get("ids", []):
            new_dates[int(card_id)] = today_new["date"]
    periods, payloads = {}, {}
    for days in (1, 3, 7):
        requested_start = (end_day - dt.timedelta(days=days)).isoformat()
        start = requested_start
        if days == 1 and start not in dates:
            start = max((d for d in dates if d < end), default=requested_start)
        actual_days = (end_day - dt.date.fromisoformat(start)).days
        ready = end in dates and start in dates and start < end
        buckets, period_items, index, index_sample = {}, [], None, 0
        for grade in grades:
            changes, candidates = [], []
            if ready:
                for card_id, rec in listed.items():
                    rows = history.get(str(card_id), {}).get(str(grade), [])
                    prices = dict(rows)
                    first, last = prices.get(start), prices.get(end)
                    if type(first) is not int or type(last) is not int or not (0 < first <= MAX_SAFE_INTEGER and 0 < last <= MAX_SAFE_INTEGER):
                        continue
                    pos = (rec.get("pos") or [[None, None]])[0]
                    price_history = [[date, value] for date, value in rows
                                     if start <= date <= end and type(value) is int
                                     and 0 < value <= MAX_SAFE_INTEGER]
                    item = {"id": int(card_id), "n": rec.get("name") or "", "s": int(card_id)//1000000,
                            "o": rec.get("ovr") or (pos[1] if len(pos)>1 else None), "p": pos[0],
                            "v": last, "pv": first, "c": round((last-first)/first*100,1),
                            "d": last-first, "u": int(rec.get("games") or 0), "g": grade,
                            "fromDate": start, "toDate": end, "h": price_history}
                    changes.append(item)
                    valid_prices = [value for date, value in rows if date <= end and
                                    type(value) is int and 0 < value <= MAX_SAFE_INTEGER]
                    candidates.append({"id": int(card_id), "first": first, "last": last,
                                       "grade": grade,
                                       "games": int(rec.get("games") or 0),
                                       "observations": len(valid_prices), "prices": valid_prices[-3:],
                                       "new_date": new_dates.get(int(card_id)), "item": item})
            ranked_moves = rank_market_moves(candidates, end, None)
            period_items.extend(ranked_moves["items"])
            by_id = {x["id"]: x for x in changes}
            popular = []
            for p in market["byGrade"].get(str(grade), {}).get("popular", []):
                item = {k: v for k, v in p.items() if k not in ("pv","c","fromDate","toDate")}
                if p["id"] in by_id:
                    item.update({k: v for k, v in by_id[p["id"]].items() if k in ("v","pv","c","d","u","fromDate","toDate")})
                popular.append(item)
            buckets[str(grade)] = {**{key: value for key, value in ranked_moves.items()
                                      if key != "items"}, "popular": popular}
            index_sample += ranked_moves["eligible"]
        up = sum(item["d"] > 0 for item in period_items)
        down = sum(item["d"] < 0 for item in period_items)
        index = market_breadth(up, down, index_sample, minimum) if ready else None
        # The per-grade ranker computes the composite score, while these rank
        # numbers are assigned once across every grade so each sort represents
        # the full valid candidate pool before season/grade UI filtering.
        for direction in (1, -1):
            directed = [item for item in period_items if item["d"] * direction > 0]
            orders = {
                "rp": sorted(directed, key=lambda item: (-abs(item["d"]/item["pv"]), -abs(item["d"]),
                                                          -int(item.get("g") or 0), item["id"])),
                "rd": sorted(directed, key=lambda item: (-abs(item["d"]), -abs(item["d"]/item["pv"]),
                                                          -int(item.get("g") or 0), item["id"])),
                "ri": sorted((item for item in directed if item["impact"] is not None),
                             key=lambda item: (-item["impact"], -abs(item["d"]), -abs(item["c"]),
                                               -int(item.get("g") or 0), item["id"])),
            }
            for key, ordered in orders.items():
                for rank, item in enumerate(ordered, 1):
                    item[key] = rank
        integrated = merge_market_moves(buckets, top=10, max_per_card=2)
        default_sort = "impact" if integrated["risers"] or integrated["fallers"] else "pct"
        if default_sort == "pct":
            def fallback(direction):
                ordered = sorted((item for item in period_items if item["d"] * direction > 0),
                                 key=lambda item: (-abs(item["d"]/item["pv"]), -abs(item["d"]),
                                                   -int(item.get("g") or 0), item["id"]))
                return ordered[:10]
            integrated = {**integrated, "risers": fallback(1), "fallers": fallback(-1)}
        periods[str(days)] = {"index": index, "byGrade": buckets,
                              "risers": integrated["risers"],
                              "fallers": integrated["fallers"],
                              "popular": buckets.get("1", {}).get("popular", []),
                              "prev": start, "date": end, "actualDays": actual_days,
                              "dateFallback": ready and start != requested_start,
                              "ready": ready, "sample": index_sample,
                              "historyDays": len([d for d in dates if start<=d<=end]),
                              "required": days+1, "defaultSort": default_sort,
                              "fallback": default_sort == "pct" and bool(period_items),
                              "totalCards": counts_by_date.get(end, len(listed)),
                              "compared": sum(bucket.get("analyzed", 0) for bucket in buckets.values()),
                              "up": up,
                              "down": down}
        payloads[str(days)] = {
            "ready": ready, "date": end, "prev": start,
            "actualDays": actual_days, "dateFallback": ready and start != requested_start,
            "historyDays": periods[str(days)]["historyDays"], "required": days + 1,
            "totalCards": periods[str(days)]["totalCards"], "index": index,
            "defaultSort": default_sort, "fallback": periods[str(days)]["fallback"],
            "items": period_items if ready else [],
        }
    market["fgIndex"] = build_index(data_dir, dates=dates, new_dates=new_dates, minimum=minimum)
    market["periods"] = periods
    market["grades"] = grades
    market["_rankPayloads"] = payloads
    return market



def initial_market_detail(payload):
    """Same unfiltered default ordering and duplicate cap as marketRank in app.js."""
    if not payload:
        return None
    items = payload["items"] if payload["ready"] else []
    fallback = bool(items) and not any(x.get("impact") is not None for x in items)
    sort = "pct" if fallback else "impact"
    rank = "rp" if fallback else "ri"

    def rows(direction):
        ordered = sorted((x for x in items if x["d"] * direction > 0
                          and (fallback or x.get("impact") is not None)),
                         key=lambda x: x[rank])
        counts, result = {}, []
        for item in ordered:
            card = item["id"]
            if not fallback and counts.get(card, 0) >= 2:
                continue
            counts[card] = counts.get(card, 0) + 1
            result.append(item)
            if len(result) == 100:
                break
        return result

    return {**{key: value for key, value in payload.items() if key != "items"},
            "sort": sort, "fallback": fallback, "count": len(items),
            "up": rows(1), "down": rows(-1)}


def initial_lab(data):
    """Initial official-match / ST / goals view; same thresholds as meta-lab.js."""
    mode = data["modes"]["50"]
    current, finish = mode["current"], mode["finish"]
    minimum, threshold = data["minimum"], data["finishMinimum"]
    latest = [row for row in finish["rows"] if row["shots"] >= threshold] if finish["matches"] >= minimum else []
    before = [row for row in finish["before"] if row["shots"] >= threshold] if finish["beforeMatches"] >= minimum else []
    historical = not latest and bool(before)
    rows = before if historical else latest
    by_rate = sorted(rows, key=lambda row: (-row["goals"]/row["shots"], -row["shots"]))
    most_goals = max(rows, key=lambda row: (row["goals"], row["shots"]), default=None)
    window = current["start"][5:].replace("-", ".") + " ~ " + current["end"][5:].replace("-", ".") if current["start"][:4] == current["end"][:4] else current["start"] + " ~ " + current["end"]

    def stamp(value):
        if not value:
            return "수집 기록 없음"
        date = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        if date.tzinfo is None:
            date = date.replace(tzinfo=KST)
        return date.astimezone(KST).strftime("%Y-%m-%d %H:%M KST")

    official = (mode.get("official") or {})
    official_now = official.get("current")
    facts = [("상세 분석 기간 · KST", window), ("피파고수 표본", f'{current["matches"]:,}경기'),
             ("넥슨 데일리차트", f'{official_now["records"]:,}건' if official_now else "집계 없음"),
             ("최근 경기 수집", stamp(mode.get("updated")))]
    traits = data["traits"].get("ST", {})
    return {"facts": facts, "period": current["start"] + " ~ " + current["end"],
            "current": current, "finish": finish, "minimum": minimum, "threshold": threshold,
            "historical": historical, "matches": finish["beforeMatches"] if historical else finish["matches"],
            "rows": by_rate, "most_goals": most_goals, "patch_time": stamp(finish["patchAt"]),
            "official": official, "traits": traits.get("rows", []), "trait_time": stamp(traits["updated"]) if traits.get("updated") else ""}


def initial_calendar(data, today):
    """Default current-month, all-types agenda and grid, without external requests."""
    import calendar as cal
    first = today.replace(day=1)
    last = today.replace(day=cal.monthrange(today.year, today.month)[1])
    today_key, first_key, last_key = map(str, (today, first, last))
    types = {"play": "플레이·출석", "pc": "PC방", "shop": "상점·프로모션", "other": "기타"}
    rows = []
    for item in data.get("items", []):
        if not item.get("start") or not official_event_url(item.get("url", "")):
            continue
        rows.append({**item, "time": item.get("endTime"), "rewardOnly": False})
        if item.get("reward"):
            rows.append({**item, "start": item["reward"], "end": item["reward"],
                         "time": item.get("rewardTime"), "rewardOnly": True})
    def overlaps(row, start, end):
        return row["start"] <= end and (not row.get("end") or row["end"] >= start)
    visible = [row for row in rows if overlaps(row, first_key, last_key)]
    visible.sort(key=lambda row: (("1" + row["end"]) if row.get("end") and row["end"] < today_key
                                 else "0" + (row.get("end") or "9999"), row["title"].casefold()))
    for row in visible:
        due = row.get("end")
        row["left"] = (dt.date.fromisoformat(due)-today).days if due else None
        row["due_month"] = int(due[5:7]) if due else None
        row["due_day"] = int(due[8:10]) if due else None
        row["kind"] = "reward" if row["rewardOnly"] else row.get("type") if row.get("type") in types else "other"
        row["label"] = "보상 수령 마감" if row["rewardOnly"] else types[row["kind"]]
        start = row["start"].replace("-", ".")
        end = due.replace("-", ".") if due else "종료일 미공개"
        duration = start if row["rewardOnly"] or row["start"] == due else start + " ~ " + end
        row["duration"] = duration + (" " + row["time"] if row["time"] else "")
    days = []
    for number in range(1, last.day + 1):
        day = today.replace(day=number)
        key = str(day)
        events = [row for row in rows if overlaps(row, key, key)]
        regular = [row for row in events if not row["rewardOnly"]]
        days.append({"day": number, "date": key, "past": day < today, "today": day == today,
                     "weekday": day.weekday(), "regular": len(regular), "rewards": len(events)-len(regular),
                     "starts": sum(row["start"] == key for row in regular),
                     "ends": sum(row.get("end") == key for row in regular)})
    updated = data.get("updated")
    updated_label = ""
    if updated:
        timestamp = dt.datetime.fromisoformat(updated.replace("Z", "+00:00"))
        if timestamp.tzinfo is None:
            timestamp = timestamp.replace(tzinfo=KST)
        updated_label = timestamp.astimezone(KST).strftime("%Y-%m-%d %H:%M KST")
    return {"year": today.year, "month": today.month, "offset": first.weekday(),
            "days": days, "agenda": visible, "updated": updated_label,
            "count_label": "공식 일정을 아직 불러오지 못했습니다." if not updated else
            f"{len(visible)}건" if visible else "조건에 맞는 일정이 없습니다."}


def squad_catalog(data_dir, out):
    """Build compact, position-specific recommendation catalogs from real snapshots.
    No external calls. Club career is a candidate eligibility, not verified activation.
    """
    positions = "GK CB LB RB CDM CM CAM LM RM LW RW ST CF LWB RWB".split()
    stat_keys = "sprintspeed acceleration finishing shotpower longshots positioning shortpassing vision crossing longpassing dribbling ballcontrol agility balance reactions marking standingtackle interceptions heading strength stamina gkdiving gkhandling gkreflexes gkpositioning jumping curve aggression composure slidingtackle gkkicking volleys penalties freekick".split()
    def norm(x):
        return re.sub(r"[\s·.\-]", "", str(x or "")).casefold()
    raw = _load(data_dir / "teamcolor/teamcolors.json") or {}
    teams = raw if isinstance(raw, list) else raw.get("items", [])
    clubs, nations, club_ids, nation_ids, eligible = {}, {}, {}, {}, {}
    for t in teams:
        kind = t.get("type")
        if kind not in ("club", "nation") or not t.get("name") or not t.get("id"):
            continue
        tid = int(t["id"])
        eligible[tid] = {"id": tid, "name": t["name"], "kind": kind}
        target = clubs if kind == "club" else nations
        for name in [t["name"], *(t.get("aliases") or [])]:
            if norm(name):
                target.setdefault(norm(name), set()).add(tid)
        key = t.get("clubId" if kind == "club" else "nationId")
        if key:
            (club_ids if kind == "club" else nation_ids).setdefault(str(key), set()).add(tid)
    seasons, restricted = {}, set()
    for s in _load(data_dir / "meta/seasonid.json") or []:
        label = str(s.get("className") or "")
        if "제한" in label or "bound" in label.lower():
            restricted.add(str(s.get("seasonId")))
        m = re.fullmatch(r"(.*?)\s*\((.*)\)", label)
        names = [label, m.group(1), m.group(2)] if m else [label]
        seasons[str(s.get("seasonId"))] = set().union(*(clubs.get(norm(x), set()) for x in names))
    # 시즌 단일팀(26UP 등). 공식 시즌 팀컬러가 있으면 그 번호를 쓰고, 없으면 시즌 카드만 모으는 선택지로 둬요.
    def flat(x):
        return re.sub(r"[^0-9a-z가-힣]", "", str(x or "").casefold())
    special = {flat(t.get("name")): t for t in teams if t.get("type") == "special" and t.get("id")
               and min(t.get("requiredCounts") or [0]) >= 8}
    # 'Warriors of Glory'처럼 시즌 이름 그대로 이미 있는 팀컬러는 하나로 합쳐서 두 번 나오지 않게 해요.
    for t in eligible.values():
        if t["kind"] == "club" and len(flat(t["name"])) > 3:
            special.setdefault(flat(t["name"]), t)
    season_team = {}
    for s in _load(data_dir / "meta/seasonid.json") or []:
        sid, label = str(s.get("seasonId")), str(s.get("className") or "").strip()
        if not label or sid in restricted or re.search(r"\bLIVE\b|Premium Live", label):
            continue
        short, _, long = label.partition(" (")
        long = long.rstrip(")").strip()
        found = special.get(flat(long)) or special.get(flat(short))
        tid = int(found["id"]) if found else 9000000 + int(sid)
        name = short if not long or flat(long) == flat(short) else f"{short} ({long})"
        eligible[tid] = {"id": tid, "name": name, "kind": "season", "season": int(sid)}
        season_team[sid] = tid
    # 13비트: (강화 - 1)번째 비트가 켜지면 최근 한 달 가격이 거의 안 바뀐 단계예요.
    quiet = {row[0]: row[4] for row in (_load(data_dir / "market/pool.json") or {}).get("items") or [] if len(row) > 4}
    # 13비트: 가격이 실제로 자주 움직이는 강화. AI 스쿼드는 이 강화만 추천해요. 파일이 없으면 None(거래 드묾만 거름).
    moving = (_load(data_dir / "market/active.json") or {}).get("items")
    by_pos = {p: [] for p in positions}
    cards, counts, spots = {}, {}, {}  # spots: 카드에 적힌 포지션 전부. 교체 창에서 보여 줘요.
    dates = set()
    for shard in range(200):
        listed = _load(data_dir / "list" / f"{shard}.json") or {}
        detail = _load(data_dir / "detail" / f"{shard}.json") or {}
        for key, l in listed.items():
            if not isinstance(l, dict):
                continue
            try:
                spid = int(key)
                pay = int(l.get("pay") or (detail.get(key) or {}).get("pay") or 0)
            except (TypeError, ValueError):
                continue
            if spid <= 0 or str(spid // 1000000) in restricted or not 0 < pay <= 100:
                continue
            prices = [v if type(v) is int and 0 < v <= 9007199254740991 else None for v in (l.get("price") or [])[:13]]
            if not any(prices):
                continue
            d = detail.get(key) or {}
            name = l.get("name") or d.get("name")
            if not name:
                continue
            ids = set(seasons.get(str(spid // 1000000), set()))
            ids |= club_ids.get(str(d.get("teamId")), set()) | nation_ids.get(str(d.get("nationId")), set())
            ids |= nations.get(norm(str(d.get("nation") or "").split(",")[0]), set())
            for club in d.get("clubs") or []:
                if isinstance(club, list) and len(club) > 1:
                    ids |= clubs.get(norm(club[1]), set())
            if str(spid // 1000000) in season_team:
                ids.add(season_team[str(spid // 1000000)])
            for tid in ids:
                counts[tid] = counts.get(tid, 0) + 1
            foot = d.get("foot") or l.get("foot") or {}
            weak = min(foot.get("l") or 0, foot.get("r") or 0) or None
            stats = d.get("stats") or {}
            sv = [stats.get(k) if type(stats.get(k)) is int else None for k in stat_keys]
            at = str(l.get("at") or "")
            if at:
                dates.add(at[:10])
            spots[spid] = " · ".join(dict.fromkeys(p[0] for p in (l.get("pos") or d.get("pos") or []) if isinstance(p, list) and p and p[0] in by_pos))
            cards[spid] = {"name": name, "season": l.get("season") or str(spid // 1000000), "pay": pay, "prices": prices, "teams": ids,
                           "traits": [str(t[0] if isinstance(t, list) and t else t) for t in (d.get("traits") or []) if t],
                           "foot": [foot.get("l"), foot.get("r")] if foot.get("l") and foot.get("r") else None, "stats": dict(zip(stat_keys, sv)),
                           "pos": {p[0]: p[1] for p in reversed(l.get("pos") or d.get("pos") or []) if isinstance(p, list) and len(p) > 1 and type(p[1]) is int}}
            seen = set()
            for p in (l.get("pos") or d.get("pos") or []):
                if not isinstance(p, list) or len(p) < 2 or p[0] not in by_pos or p[0] in seen or type(p[1]) is not int or p[1] <= 0:
                    continue
                seen.add(p[0])
                traits = [str(t[0] if isinstance(t, list) and t else t) for t in (d.get("traits") or []) if t]
                games = l.get("games")
                by_pos[p[0]].append([spid, name, l.get("season") or str(spid // 1000000), pay, p[1], prices, weak, sv, sorted(ids), at, games if type(games) is int and games >= 0 else None, d.get("height"), traits, foot, quiet.get(spid, 0), None if moving is None else moving.get(key, 0)])
    target = out / "assets" / "squad-data"
    target.mkdir(parents=True, exist_ok=True)
    def write(name, value):
        (target / name).write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for pos, rows in by_pos.items():
        write(pos + ".json", rows)
    write("positions.json", spots)
    write("bonuses.json", {"teams": teams, "adaptation": _load(data_dir / "rules/adaptation_bonus.json") or {},
                           "wave": _load(data_dir / "rules/grade_teamcolor.json") or {}})
    # 카드마다 시즌 이미지를 보여 주려고, 목록에 있는 시즌만 골라 주소를 담아요.
    used = {str(r[0] // 1000000) for rows in by_pos.values() for r in rows}
    season_img = {str(s.get("seasonId")): s["seasonImg"] for s in _load(data_dir / "meta/seasonid.json") or []
                  if str(s.get("seasonId")) in used and str(s.get("seasonImg") or "").startswith("https://")}
    write("manifest.json", {"schema": 2, "stats": stat_keys, "seasons": season_img, "popularity": "data-center-card-games", "positions": {p: len(r) for p, r in by_pos.items()},
                           "teams": sorted([{**t, "cards": counts.get(i, 0)} for i,t in eligible.items() if counts.get(i, 0)], key=lambda t: t["name"]),
                           "dateFrom": min(dates) if dates else None, "dateTo": max(dates) if dates else None})
    return cards, {i: t for i, t in eligible.items() if counts.get(i, 0)}


MANAGER_ROLES = ["GK", "CB", "RB", "RB", "CB", "CB", "CB", "LB", "LB", "CDM", "CDM", "CDM", "RM", "CM", "CM", "CM", "LM",
                 "RAM", "CAM", "LAM", "ST", "ST", "ST", "RW", "ST", "ST", "ST", "LW"]
OFFICIAL_ROLES = ["GK", "CB", "RB", "RB", "CB", "CB", "CB", "LB", "LB", "CDM", "CDM", "CDM", "RM", "CM", "CM", "CM", "LM",
                  "CAM", "CAM", "CAM", "CF", "CF", "CF", "RW", "ST", "ST", "ST", "LW"]
MANAGER_TIERS = [50, 100, 300, 1000]  # 선발 11명 가격 합계(억) 구간의 경계


PLAIN_ROLES = ["GK", "CB", "RWB", "RB", "CB", "CB", "CB", "LB", "LWB", "CDM", "CDM", "CDM", "RM", "CM", "CM", "CM", "LM",
               "CAM", "CAM", "CAM", "CF", "CF", "CF", "RW", "ST", "ST", "ST", "LW"]


def slot_formulas():
    """자리별 OVR 계산식. AI 스쿼드와 어긋나지 않게 squad-engine.js 한 곳에서 읽어요."""
    source = (SITE / "assets/js/squad-engine.js").read_text("utf-8")
    block = source[source.index("const SLOT_OVR={") + 15:]
    block = re.sub(r"//[^\n]*", "", block[:block.index("}};") + 2])
    return json.loads(re.sub(r":\.", ":0.", re.sub(r"(\w+):", r'"\1":', block)))


def slot_base(card, index, formulas):
    """그 자리에 세웠을 때의 기본 OVR. 카드에 적힌 포지션이면 그 값, 아니면 계산식. 모르면 None."""
    role = PLAIN_ROLES[index]
    if (card.get("pos") or {}).get(role):
        return card["pos"][role]
    formula = formulas.get({"LB": "FB", "RB": "FB", "LWB": "FB", "RWB": "FB", "LM": "WM", "RM": "WM", "LW": "WG", "RW": "WG"}.get(role, role))
    stats = card.get("stats") or {}
    if not formula or not all(stats.get(k) for k in formula):
        return None
    return int(sum(w * stats[k] for k, w in formula.items()) + .5)


def manager_data(data_dir, out, cards, teams, official=False):
    """감독모드(또는 공식경기) 구단주 랭킹, 팀컬러별 랭커 스쿼드, 팀컬러별 선수 기용 순위. 외부 호출은 없어요."""
    ranks = _load(data_dir / f"manager/{'official-' if official else ''}ranks.json") or {}
    state = _load(data_dir / f"manager/{'official-' if official else ''}lineups.json") or {}
    target = out / "assets" / "managers" / ("official" if official else "")
    formulas = slot_formulas()
    roles = OFFICIAL_ROLES if official else MANAGER_ROLES
    target.mkdir(parents=True, exist_ok=True)

    def write(name, value):
        path = target / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    new_traits = {"아크로바틱 피니셔", "크로스 포쳐", "라인 브레이커", "와일드 태클러", "체이서", "2개의 심장", "파이터", "GK 빠른 반응", "커맨더",
                  "GK 공중볼 장악", "블로커", "스피드스터", "타이탄", "트릭스터", "레이저 슈터", "프레데터", "GK 데드아이"}

    def info(spid):
        c = cards.get(spid)
        return [c["name"], c["season"], c["pay"], [t for t in c["traits"] if t in new_traits], c.get("foot")] if c else None

    def squad(players):
        """[포지션, 선수, 강화, 가격(만)] 11명과 합계. 시세를 모르는 카드가 있으면 합계는 None."""
        rows, total = [], 0
        for pos, spid, grade in players:
            prices = (cards.get(spid) or {}).get("prices") or []
            price = prices[grade - 1] if 0 < grade <= len(prices) else None
            rows.append([pos, spid, grade, price // 10000 if price else None])
            total = total + price if price and total is not None else None
        return rows, total

    names, team_ix, rows, items, shards = [], {}, [], state.get("items") or {}, []
    lined = []
    for r in ranks.get("rows") or []:
        rank, name, value, score, w, d, l, team, count, form = r
        if team not in team_ix:
            team_ix[team] = len(names)
            names.append(team)
        item, shard = items.get(name) or {}, 0
        if item.get("p"):
            players, total = squad(item["p"])
            if not shards or len(shards[-1]["items"]) >= 60:
                shards.append({"cards": {}, "items": {}})
            shards[-1]["items"][name] = {"at": item.get("at"), "total": total // 10000 if total else None,
                                           "p": [[*p, slot_base(cards.get(p[1]) or {}, p[0], formulas)] for p in players]}
            for p in players:
                if info(p[1]):
                    shards[-1]["cards"][p[1]] = info(p[1])
            shard = len(shards)
            lined.append((r, item, players, total))
        rows.append([rank, name, value, score, w, d, l, team_ix[team], count, form, shard])
    for i, s in enumerate(shards, 1):
        write(f"squads/{i}.json", s)
    crest = ranks.get("crests") or {}
    write("ranks.json", {"at": ranks.get("at"), "teams": names, "crests": [crest.get(n, "") for n in names], "rows": rows})

    # 팀컬러별 묶음: 선발 중 8명 이상이 그 팀컬러 카드면 그 팀으로 세요.
    everyone = lined + [(None, v, *squad(v["p"])) for v in (state.get("seen") or {}).values() if v.get("p")]
    by_team = {}
    for r, item, players, total in everyone:
        count = {}
        for p in players:
            for t in (cards.get(p[1]) or {}).get("teams") or ():
                count[t] = count.get(t, 0) + 1
        for t, n in count.items():
            if n >= 8 and t in teams:
                by_team.setdefault(t, []).append((r, item, players, total))
    available = {}
    for t, found in by_team.items():
        use, seats, tiers = {}, {}, [0] * (len(MANAGER_TIERS) + 1)  # seats: 그 자리가 있는 선발 수. 사용률의 분모예요.
        for r, item, players, total in found:
            if total is None:
                continue
            tier = sum(total / 1e8 >= edge for edge in MANAGER_TIERS)
            tiers[tier] += 1
            for role in {roles[p[0]] for p in players}:
                seats[role, tier] = seats.get((role, tier), 0) + 1
            for pos, spid, grade, price in players:
                if t in (cards.get(spid) or {}).get("teams", ()):
                    use.setdefault((roles[pos], spid, tier), []).append(grade)
        ranked = sorted((x for x in found if x[0]), key=lambda x: x[0][0])[:30]
        picks = [[role, spid, tier, len(grades), sorted(grades)[len(grades) // 2]] for (role, spid, tier), grades in use.items()]
        picks.sort(key=lambda x: (x[0], x[2], -x[3], x[1]))
        ids = {p[1] for p in picks} | {p[1] for x in ranked for p in x[2]}
        write(f"team/{t}.json", {"tiers": tiers, "seats": [[*k, n] for k, n in sorted(seats.items())], "use": picks,
              "squads": [{"rank": r[0], "name": r[1], "value": r[2], "form": r[9], "at": item.get("at"),
                          "total": total // 10000 if total else None, "p": players} for r, item, players, total in ranked],
              "cards": {i: info(i)[:4] + [[v // 10000 if v else None for v in cards[i]["prices"]]] for i in ids if info(i)}})
        available[t] = [len(found), len(ranked)]
    write("index.json", {"at": ranks.get("at"), "updated": state.get("updated"), "teams": available})
    return {"ranks": len(rows), "squads": len(lined), "teams": len(available)}


def configure_fun_ads(out, cfg, ver):
    """Adapt the standalone KickKick HTML at build time, preserving its game source."""
    path = out / "fun" / "index.html"
    if not path.is_file():
        return
    html = path.read_text("utf-8")
    def replace_once(old, new):
        nonlocal html
        if html.count(old) != 1:
            raise ValueError("KickKick ad integration marker missing or duplicated: " + old[:80])
        html = html.replace(old, new, 1)
    replace_once('<body>\n<div class="wrap">', '<body data-view="fun">\n<div class="wrap" data-ad-layout="public">\n'
                 '<aside class="fg-ad-rail fg-ad-left" data-ad-slot="fun-left" aria-label="광고" hidden></aside>\n'
                 '<aside class="fg-ad-rail fg-ad-right" data-ad-slot="fun-right" aria-label="광고" hidden></aside>')
    replace_once('<div class="ad" id="adBot" hidden></div>', '<div class="ad" id="adBot" hidden><aside id="funAdCenter" data-ad-slot="fun-center" aria-label="광고" hidden></aside></div>')
    start = html.index("/* =================== 광고 (구글 애드센스)")
    end = html.index("/* =================== 테마", start)
    html = html[:start] + '''/* Shared manual ad loader: no refresh on each quiz question. */
function renderAds(opt={}){
  const center=$('adBot');
  document.querySelector('.wrap').dataset.adScreen='content';
  const show=!!opt.result||!!$('app').querySelector('.hub-hero');
  center.hidden=!show;
  document.dispatchEvent(new Event('fg:ad-layout'));
}
''' + html[end:]
    replace_once("function failView(err){", "function failView(err){\n  $('adBot').hidden=true;document.querySelector('.wrap').dataset.adScreen='error';document.dispatchEvent(new Event('fg:ad-layout'));")
    config = json.dumps(cfg.get("ads", {}), ensure_ascii=True).replace("<", "\\u003c")
    replace_once('  <header class="top">', '  <div class="fg-account-group fg-fun-account" hidden><span class="fg-welcome" hidden><img class="fg-welcome-rank" width="32" height="32" alt=""><span class="fg-welcome-copy"><span class="fg-welcome-message"><b class="fg-welcome-name"></b>님 환영합니다.</span> <span class="fg-welcome-xp"></span></span></span><a class="fg-account-icon" href="/mypage/" aria-label="마이페이지" title="마이페이지"><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 21v-2.2a7.5 7.5 0 0 1 15 0V21z"/></svg></a></div>\n  <header class="top">')
    replace_once("</head>", f'<link rel="stylesheet" href="/assets/css/fun-ads.css?v={ver}">\n'
                 f'<script>window.FG_AD_CONFIG={config};</script>\n'
                 f'<script defer src="/assets/js/ads.js?v={ver}"></script>\n'
                 f'<script defer src="/assets/js/traffic.js?v={ver}"></script>\n'
                 f'<link rel="stylesheet" href="/assets/css/welcome.css?v={ver}">\n'
                 f'<script defer src="/assets/js/welcome.js?v={ver}"></script>\n'
                 f'<link rel="stylesheet" href="/assets/css/social.css?v={ver}">\n'
                 f'<script defer src="/assets/js/social.js?v={ver}"></script>\n'
                 f'<link rel="stylesheet" href="/assets/css/gosunyang.css?v={ver}">\n'
                 f'<script defer src="/assets/js/gosunyang.js?v={ver}"></script>\n</head>')
    social = Environment(loader=FileSystemLoader(SITE / "templates")).get_template("_social.html").render(show_chat=cfg.get("SHOW_CHAT", False))
    replace_once("</body>", social + "\n</body>")
    html = prerender_fun_hub(html)
    path.write_text(html, encoding="utf-8")


# IndexNow(네이버·빙에 새 글을 알리는 방식)의 소유 확인용 공개 값이에요. 비밀번호가 아니에요.
INDEXNOW_KEY = "b7f0c2d94e6a4b1f8d35c9e07a62f41d"


def analysis_feed(posts, site_url):
    """트렌드 리포트 새 글 목록(RSS 2.0). 네이버 서치어드바이저에 제출할 수 있어요."""
    from email.utils import format_datetime
    stamp = lambda d: format_datetime(dt.datetime.fromisoformat(d).replace(tzinfo=KST))
    items = "".join(
        f"<item><title>{escape(p['title'])}</title><link>{site_url}/analysis/{p['slug']}</link>"
        f"<guid isPermaLink=\"true\">{site_url}/analysis/{p['slug']}</guid><category>{escape(p['cat'])}</category>"
        f"<description>{escape(p['desc'])}</description><pubDate>{stamp(p['date'])}</pubDate></item>" for p in posts)
    built = f"<lastBuildDate>{stamp(max(p['date'] for p in posts))}</lastBuildDate>" if posts else ""
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>'
            f"<title>피파고수 트렌드 리포트</title><link>{site_url}/analysis/</link>"
            f'<atom:link href="{site_url}/analysis/feed.xml" rel="self" type="application/rss+xml"/>'
            "<description>FC온라인 시세와 경기 기록을 직접 모아 계산한 글</description><language>ko</language>"
            f"{built}{items}</channel></rss>\n")


def prerender_fun_hub(html):
    """Put the real test list into the initial HTML; route() replaces it with the same hub on load."""
    marker = '<main id="app" aria-live="polite"></main>'
    if html.count(marker) != 1:
        raise ValueError("KickKick app container missing or duplicated")
    order = re.search(r"const HUB_ORDER=\[([^\]]+)\]", html)
    if not order:
        raise ValueError("KickKick hub order missing")
    tiles = []
    for app_id in re.findall(r"'([a-z]+)'", order.group(1)):
        m = re.search(r"id:'" + app_id + r"',title:'([^']+)',desc:'([^']+)'", html)
        if m:
            tiles.append(f'<a class="tile" href="#/{app_id}"><b>{escape(m.group(1))}</b><span>{escape(m.group(2))}</span></a>')
    if len(tiles) < 4:
        raise ValueError("KickKick hub tests could not be read for the initial HTML")
    hub = ('<main id="app" aria-live="polite"><section class="hub-hero"><h1>내가<br>축구선수라면?</h1>'
           f'<p>1분이면 끝나는 축구 심심풀이 {len(tiles)}종. 결과는 인스타 스토리 이미지와 친구에게 보낼 결과 링크로 나와요.</p></section>'
           '<div class="grid" style="margin-top:16px">' + "".join(tiles) + '</div></main>')
    return html.replace(marker, hub, 1)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data")
    ap.add_argument("--out", default="dist")
    ap.add_argument("--sim-initial", help="Optional locally generated verified enhancement snapshot")
    ap.add_argument("--previous-sitemap", help="Previous public sitemap for retaining verified card URLs")
    ap.add_argument("--offline-preview", action="store_true", help="Include sample data in offline preview builds only")
    a = ap.parse_args(argv)
    cfg = json.loads((SITE / "config.json").read_text(encoding="utf-8"))
    site_url = cfg["SITE_URL"].rstrip("/")
    out = (ROOT / a.out) if not Path(a.out).is_absolute() else Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    # Remove obsolete generated calculator page from incremental local builds.
    (out / "calc.html").unlink(missing_ok=True)

    for src, dst in COPY:
        s = ROOT / src
        if s.exists():
            shutil.copytree(s, out / dst, dirs_exist_ok=True)

    if a.offline_preview:
        shutil.copytree(SITE / "preview", out / "preview", dirs_exist_ok=True)
    elif (out / "preview").is_dir():
        shutil.rmtree(out / "preview")

    # Generate raster compatibility icons and share images from the approved logo.
    import runpy
    runpy.run_path(str(SITE / 'brand_assets.py'))['generate'](out / 'site/brand')
    # Do not activate incomplete or incorrect report art.
    pixel_art = out / "assets" / "report" / "football-pixel.webp"
    if pixel_art.is_file():
        from PIL import Image as PixelImage
        import hashlib as PixelHash
        assert PixelHash.sha256(pixel_art.read_bytes()).hexdigest() == "62586471772bbf99585f5282c13b539ccff25ec48d5331863c2abdcc6227bc64", "Unapproved pixel atlas"
        with PixelImage.open(pixel_art) as art:
            assert art.size == (1848,1584) and art.format == "WEBP", "Invalid pixel atlas"
            art.verify()
        # Reports need one scene at a time: cut lossless 264px tiles so visitors skip the 5MB atlas.
        with PixelImage.open(pixel_art) as art:
            for tile in range(42):
                left, top = tile % 7 * 264, tile // 7 * 264
                art.crop((left, top, left + 264, top + 264)).save(
                    pixel_art.with_name(f"scene-{tile}.webp"), "WEBP", lossless=True, method=4)
        report_js = out / "assets" / "js" / "gosunyang.js"
        source = report_js.read_text(encoding="utf-8")
        assert "const pixelEnabled=false;" in source
        report_js.write_text(source.replace("const pixelEnabled=false;", "const pixelEnabled=true;", 1), encoding="utf-8")

    # Dedicated public PWA assets, independent of the historical brand directory.
    pwa_dir = out / "assets" / "pwa"
    pwa_dir.mkdir(parents=True, exist_ok=True)
    from PIL import Image
    for size in (192, 512):
        target = pwa_dir / f"icon-{size}.png"
        shutil.copyfile(out / "site" / "brand" / f"icon-{size}-v2.png", target)
        with Image.open(target) as icon:
            assert icon.format == "PNG" and icon.size == (size, size), target
            icon.verify()


    # 정적 파일이 바뀌면 브라우저 캐시를 새로 받게 하는 버전 값
    h = hashlib.sha1()
    for p in sorted((SITE / "assets").rglob("*")) + sorted((SITE / "preview").rglob("*")) + sorted((SITE / "brand").glob("*.svg")) + [SITE / "brand_assets.py"]:
        if p.is_file():
            h.update(p.read_bytes())
    ver = h.hexdigest()[:8]
    configure_fun_ads(out, cfg, ver)

    env = Environment(loader=FileSystemLoader(SITE / "templates"), undefined=StrictUndefined,
                      autoescape=False, keep_trailing_newline=True)
    data_dir = (ROOT / a.data) if not Path(a.data).is_absolute() else Path(a.data)
    arcade_price_pool(data_dir, out)
    catalog_cards, catalog_teams = squad_catalog(data_dir, out)
    for official in (False, True):
        manager_data(data_dir, out, catalog_cards, catalog_teams, official)
    try:
        write_finder_files(data_dir, out)
    except Exception as e:  # noqa: BLE001 - 조건 찾기 파일이 없어도 나머지 사이트는 배포
        shutil.rmtree(out / "assets" / "finder-data", ignore_errors=True)
        print(f"::warning::카드 찾기 파일을 만들지 못했어요: {type(e).__name__}: {str(e)[:180]}")
    today = dt.datetime.now(KST).strftime("%Y-%m-%d")
    news = load_news(data_dir, today)
    market = refresh_popular_market_cards(data_dir, _load(data_dir / "market" / "summary.json"))
    market = market_period_views(data_dir, market)
    market = enrich_new_cards(data_dir, market)
    if market:
        for days, period in market.get("periods", {}).items():
            ix = period.get("index")
            if ix is not None:
                print(f"시장 방향 지수 {days}일: {ix['display']}점 · 상승 {ix['up']} · 하락 {ix['down']} · 보합 {ix['flat']} · 비교 {ix['compared']}")
    run = _load(data_dir / "run.json") or {}
    # Deployed data freshness, not an external health probe. No secrets or raw user data.
    news_feed = _load(data_dir / "news" / "feed.json") or {}
    manifest = {"built_at": dt.datetime.now(KST).isoformat(timespec="seconds"), "market_at": run.get("at") if market and run.get("date") == market.get("date") else None, "market_date": (market or {}).get("date"), "news_at": news_feed.get("updated"), "material_engine": "official_ovr_v2"}
    (out / "assets" / "ops-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
    if market:
        market["collectedAt"] = run.get("at", "") if run.get("date") == market.get("date") else ""
    market_seasons = {int(s["seasonId"]): s for s in (_load(data_dir / "meta/seasonid.json") or []) if "seasonId" in s}
    market_payloads = market.pop("_rankPayloads", {}) if market else {}
    market_detail = initial_market_detail(market_payloads.get("1"))
    market_data_dir = out / "market-data"
    market_data_dir.mkdir(parents=True, exist_ok=True)
    for days, payload in market_payloads.items():
        # Keep full rankings, but bound each public asset well below Pages' 25 MiB limit.
        items = payload["items"]
        parts = []
        for offset in range(0, len(items), 10000):
            name = f"{days}-{offset // 10000}.json"
            (market_data_dir / name).write_text(
                json.dumps(items[offset:offset + 10000], ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            parts.append(name)
        manifest_payload = {**payload, "items": [], "parts": parts}
        (market_data_dir / f"{days}.json").write_text(
            json.dumps(manifest_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (market_data_dir / "daily-report.json").write_text(json.dumps(market_report(market, market_seasons), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    if market and not market.get("byGrade"):
        market = None
    fixtures = load_fixtures(data_dir, today)
    fx_config = {"leagues": [{"key": k, "chip": c, "name": n, "code": code} for code, k, c, n in fixtures_mod.LEAGUES],
                 "teams": fixtures_mod.TEAM_KO}
    # 크롤링한 언론 기사 노출 스위치. 끄면 홈·메뉴·/press/·기사 이동 페이지가 모두 빠져요.
    show_press = cfg.get("SHOW_PRESS", False)
    # 이용자가 늘 때까지 숨긴 기능. true로 바꾸면 메뉴·화면이 그대로 돌아와요(거래소는 functions/api/trade.js의 OPEN도 같이).
    show_board, show_chat, show_trade = (cfg.get(k, False) for k in ("SHOW_BOARD", "SHOW_CHAT", "SHOW_TRADE"))
    # 카드 창 "시세" 탭의 30일 그래프. 끄면 데이터 파일도 만들지 않아요.
    show_price_graph = price_graph.publish(data_dir, out / "data" / "price-graph", cfg.get("SHOW_PRICE_GRAPH", True))
    view_pages = [p for p in VIEW_PAGES if show_trade or p[2] != "trade"]
    # 예약 글은 공개일부터 나가요. 미리보기 배포만 FG_SHOW_SCHEDULED=1로 전부 보여줘요.
    analysis = published(today, os.environ.get("FG_SHOW_SCHEDULED") == "1")
    # 매주 금요일 자동으로 나가는 시장 글. 수집 작업이 저장해 둔 완성본을 그대로 읽어요.
    analysis = sorted(analysis + load_weekly(data_dir, today), key=lambda p: p["date"], reverse=True)
    common = dict(show_press=show_press, show_board=show_board, show_chat=show_chat, show_trade=show_trade, show_price_graph=show_price_graph, analysis_posts=analysis, news=news, fixtures=fixtures, fx_config=fx_config, market=market, market_seasons=market_seasons, SITE_URL=site_url, ver=ver, cfg=cfg, contact=cfg.get("CONTACT_EMAIL") or "",
                  offline_preview=a.offline_preview,
                  updated=dt.datetime.now(KST).strftime("%Y-%m-%d"), og_title=None, og_description=None, og_image=None)
    sim_initial = _load(Path(a.sim_initial)) if a.sim_initial else None
    now = int(dt.datetime.now(KST).timestamp())
    if not sim_initial or not isinstance(sim_initial.get("generated"), int) or not 0 <= now-sim_initial["generated"] <= 900:
        sim_initial = {}
    pool_date = (_load(data_dir / "market" / "pool.json") or {}).get("date") if sim_initial else None
    if sim_initial.get("date") != pool_date:
        sim_initial = {}
    previous_ids = previously_published_cards(a.previous_sitemap, site_url)
    card_rows, card_details, card_total, card_updated = initial_cards(data_dir, previous_ids=previous_ids)
    # Use only the same validated comparisons shown on the market page.
    changes = {}
    for days in ("1", "7"):
        period = market_payloads.get(days) or {}
        if period.get("ready") and period.get("actualDays") == int(days):
            for item in period["items"]:
                if item["g"] == 1:
                    changes.setdefault(item["id"], []).append(item)
    grade_rows = guide_grades()
    guide_facts = build_facts(data_dir, grade_rows)
    sitemap = []
    titles = json.dumps({v: t for _, _, v, t, _ in view_pages}, ensure_ascii=False)
    url = lambda path: site_url + ("/" if path == "/" else path)

    def render(fname, tpl, path, title, desc, in_map, root="", **extra):
        ctx = dict(common, grade_rows=grade_rows, guide_facts=guide_facts, title=title, description=desc, root=root, canonical=url(extra.pop("canonical", path)),
                   noindex=extra.pop("noindex", not in_map), view=extra.pop("view", ""), guide_only=extra.pop("guide_only", ""),
                   cards_initial=card_rows if path == "/cards" else [], card_total=card_total, card_updated=card_updated,
                   titles=titles, market_detail=market_detail if path == "/market/" else None,
                   sim_initial=sim_initial.get("top" if path == "/sim/return/" else "win") if path in ("/sim/", "/sim/return/") else None,
                   sim_snapshot_date=sim_initial.get("date"),
                   pack_initial=sim_initial.get("pack") if path == "/sim/pack/" else None,
                   cash_initial=sim_initial.get("cash") if path == "/sim/cash/" else None, **extra)
        f = out / fname
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(env.get_template(tpl).render(**ctx), encoding="utf-8")
        if in_map:
            sitemap.append(url(path))

    for fname, path, view, title, desc in view_pages:
        # /guide/는 여섯 가이드를 한 장에 모은 화면이라 각 가이드만 검색에 올려요.
        render(fname, MAIN_T, path, title, desc, view not in ("trade", "guide"), view=view, root="../" if "/" in fname else "")
    for card in card_details:
        card["moves"] = changes.get(card["id"], [])
        card["related"] = [dict(id=other["id"], season=other["season"], name=other["name"]) for other in card_details
                           if other["id"] != card["id"] and other["id"] % 1000000 == card["id"] % 1000000
                           and other["name"] == card["name"]]
        # 수집한 숫자표라 검색에는 안 올려요. 방문자와 내부 링크는 그대로예요.
        cid = card['id']
        from html import escape
        label = escape(card['season'] + ' ' + card['name'])
        render(f'cards/{cid}/index.html', 'card_detail.html', f'/cards/{cid}/',
               f'{label} 능력치·강화별 시세 | 피파고수',
               f'{label} OVR {card["ovr"]}, 급여 {escape(str(card["pay"]))}, {escape(str(card["pos"]))} 포지션의 기본 능력치와 1~13강 수집 시세를 확인하세요.', False,
               root='/', view='cards', card=card)
    # 강화 도구 네 탭은 /sim/과 같은 화면이라 대표 주소를 /sim/ 하나로 모아요.
    for slug, tab, title, desc in SIM_PAGES:
        render(f"sim/{slug}/index.html", MAIN_T, f"/sim/{slug}/", title + " | 피파고수",
               desc, False, view="sim", sim_tab=tab, sim_title=title, root="/", noindex=False, canonical="/sim/")
    for slug, title, desc in GUIDE_PAGES:
        render(f"guide/{slug}.html", MAIN_T, f"/guide/{slug}", title + " | 피파고수", desc, True,
               root="../", view="guide", guide_only="g-" + slug)
    # 공식 소식은 상세 페이지 유지. 언론 기사의 옛 주소는 원문으로만 연결.
    if news:
        from html import escape
        for board in news["boards"].values():
          for i, x in enumerate(board):
            if x["cat"] in PRESS:
                if not show_press:
                    continue
                render(f"news/{x['id']}.html", "press_redirect.html", f"/news/{x['id']}", "기사 원문 이동", "", False, root="../", source_url=x["url"])
                continue
            same = [y for y in board if y["cat"] == x["cat"] and y["id"] != x["id"]][:5]
            post = {**x, "prev": board[i + 1] if i + 1 < len(board) else None,
                    "next": board[i - 1] if i > 0 else None, "related": same}
            press = x["cat"] in PRESS
            desc = x["title"] if press else (" ".join(x.get("summary") or []) or x["title"])
            desc = escape(desc[:150])
            render(f"news/{x['id']}.html", "post.html", f"/news/{x['id']}", f"{escape(x['title'])} | 피파고수 {'뉴스' if press else '소식'}",
                   desc, False, root="../", post=post, active="press" if press else "news",
                   board_url="press/" if press else "news/", board_name="뉴스 게시판" if press else "소식 게시판")
    calendar = _load(data_dir / "news" / "calendar.json")
    if not calendar:
        # Older snapshots only contain bounded participation dates.
        previous = _load(data_dir / "news" / "events.json") or {}
        calendar = {"updated": previous.get("updated"), "items": [
            {**row, "type": calendar_category(row["title"], row["url"])}
            for row in previous.get("items", []) if official_event_url(row["url"])
        ]}
    render("analysis/index.html", "analysis.html", "/analysis/", "트렌드 리포트 — FC온라인 시세·강화·경기 기록 | 피파고수",
           "FC온라인 시세와 경기 기록을 직접 모아 계산한 분석 글이에요. 신규 시즌 가격, 강화 효율, 슛 득점률, 랭커 카드를 다뤄요.",
           True, root="../", active="analysis", posts=analysis)
    for i, post in enumerate(analysis):
        others = analysis[i + 1:] + analysis[:i]
        related = sorted(others, key=lambda p: p["cat"] != post["cat"])[:3]
        render(f"analysis/{post['slug']}.html", "analysis_post.html", f"/analysis/{post['slug']}", f"{post['title']} | 피파고수",
               post["desc"], True, root="../", active="analysis", post=post, related=related, og_image=post["image"])
    for fname, tpl, path, title, desc, in_map in PAGES:
        if path == "/press/" and not show_press:
            shutil.rmtree(out / "press", ignore_errors=True)
            continue
        extra = {}
        if path == "/events/":
            extra["calendar_data"] = calendar
            extra["calendar_initial"] = initial_calendar(calendar, dt.date.fromisoformat(today))
        elif path == "/meta-lab/":
            extra["lab_data"] = build_lab_payload(data_dir, dt.date.fromisoformat(today))
            extra["lab_initial"] = initial_lab(extra["lab_data"])
        elif path == "/managers/":
            extra["ranks"] = _load(out / "assets/managers/ranks.json") or {}
        render(fname, tpl, path, title, desc, in_map, root="/" if fname == "404.html" else ("../" if "/" in fname else ""),
               active=fname.split("/")[0] if fname.startswith(("news/", "press/", "patch/", "events/", "meta-lab/")) else "",
               view=fname.split("/")[0] if fname in ("squad/index.html","managers/index.html","board/index.html","mypage/index.html","admin/index.html") else "",
               bkind="press" if fname.startswith("press/") else "official", **extra)
    market_shards(data_dir, out / "data" / "assets-market")
    if (out / "fun" / "index.html").exists():
        sitemap.append(site_url + "/fun/")
    if not show_trade:
        shutil.rmtree(out / "trade", ignore_errors=True)
    (out / "analysis" / "feed.xml").write_text(analysis_feed(analysis, site_url), encoding="utf-8")
    if INDEXNOW_KEY:
        (out / f"{INDEXNOW_KEY}.txt").write_text(INDEXNOW_KEY, encoding="utf-8")

    ads_client = cfg.get("ads", {}).get("adsense_client", "")
    if ads_client.startswith("ca-pub-") and ads_client[7:].isdigit():
        (out / "ads.txt").write_text(f"google.com, {ads_client[3:]}, DIRECT, f08c47fec0942fa0\n", encoding="utf-8")
    else:
        (out / "ads.txt").unlink(missing_ok=True)
    (out / "robots.txt").write_text(
        "User-agent: *\nDisallow: /api/\n"
        # Public read resources required for normal board and pack/cash rendering.
        # Match exact paths, with or without a query; do not expose sibling routes.
        "Allow: /api/community/posts$\nAllow: /api/community/posts?\n"
        "Allow: /api/community/post$\nAllow: /api/community/post?\n"
        "Allow: /api/prob$\nAllow: /api/prob?\n"
        "Allow: /api/shop$\nAllow: /api/shop?\n"
        "Disallow: /user/\nDisallow: /preview/\nDisallow: /mypage/\nDisallow: /admin/\n\n"
        f"Sitemap: {site_url}/sitemap.xml\n", encoding="utf-8")
    # 실제로 내용이 바뀐 날을 아는 주소에만 수정일을 넣어요. 모르는 주소는 비워 둬요.
    changed = {url(f"/analysis/{p['slug']}"): max(p.get("updated") or "", p["date"]) for p in analysis}
    if analysis:
        changed[url("/analysis/")] = max(changed.values())
    if market and market.get("date"):
        changed.update({url(p): market["date"] for p in ("/", "/market/", "/sim/")})
    lastmod = lambda u: f"<lastmod>{changed[u]}</lastmod>" if u in changed else ""
    urls = "".join(f"<url><loc>{u}</loc>{lastmod(u)}</url>" for u in sitemap)
    (out / "sitemap.xml").write_text(
        f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n',
        encoding="utf-8")
    shutil.copyfile(SITE / "sw.js", out / "sw.js")
    (out / "_headers").write_text("/\n  Cache-Control: no-cache, must-revalidate\n/index.html\n  Cache-Control: no-cache, must-revalidate\n/sw.js\n  Cache-Control: no-cache, must-revalidate\n/assets/manifest.webmanifest\n  Cache-Control: no-cache, must-revalidate\n", encoding="utf-8")
    # 옛 주소 호환: /index.html → /
    (out / "_redirects").write_text("/index.html / 301\n/guide/patch /patch/ 301\n/calc /sim/ 301\n/calc.html /sim/ 301\n"
                                    + ("" if show_press else "/press /analysis/ 302\n/press/* /analysis/ 302\n")
                                    + ("" if show_trade else "/trade /market/ 302\n/trade/* /market/ 302\n"), encoding="utf-8")

    n = sum(1 for p in out.rglob("*") if p.is_file())
    data_dir = ROOT / a.data
    if data_dir.exists() and not (out / "data").exists():
        n += sum(1 for p in data_dir.rglob("*.json"))   # 워크플로가 나중에 복사할 data 파일도 미리 셈
    print(f"빌드 완료: {out} · 파일 {n}개 · ver {ver} · SITE_URL {site_url}")
    if n > cfg.get("MAX_FILES", 18000):
        print(f"파일 수가 상한 {cfg['MAX_FILES']}개를 넘었어요. 배포를 중단해요.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
