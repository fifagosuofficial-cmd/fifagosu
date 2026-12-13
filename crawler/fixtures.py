"""주요 리그 경기 일정 — ESPN 공개 스코어보드(키 없음)에서 받아 홈 '경기 일정' 패널용으로 정리.

  python crawler/fixtures.py            # data/fixtures.json 저장 (어제~모레, 한국 시간)

사이트 빌드(site/build.py)도 같은 함수를 불러 빌드 때마다 최신 일정을 넣어요.
요청 실패·형식 변경 시 예외를 던지지 않고 받은 것만 돌려줘요.
"""
from __future__ import annotations

import datetime as dt
import json
import sys
import time
from pathlib import Path

KST = dt.timezone(dt.timedelta(hours=9))
BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer/{code}/scoreboard"

# (ESPN 코드, 칩 키, 칩 이름, 리그 정식 이름)
LEAGUES = [
    ("eng.1", "EPL", "EPL", "프리미어리그"),
    ("esp.1", "LL", "라리가", "라리가"),
    ("ger.1", "BL", "분데스", "분데스리가"),
    ("ita.1", "SA", "세리에A", "세리에 A"),
    ("fra.1", "L1", "리그1", "리그 1"),
    ("uefa.champions", "UCL", "UCL", "UEFA 챔피언스리그"),
    ("uefa.europa", "UEL", "UEL", "UEFA 유로파리그"),
    ("uefa.europa.conf", "UECL", "UECL", "UEFA 컨퍼런스리그"),
    ("kor.1", "K", "K리그", "K리그1"),
]

# 자주 나오는 팀만 한글로. 없으면 ESPN 짧은 이름 그대로.
TEAM_KO = {
    # EPL
    "Arsenal": "아스널", "Aston Villa": "애스턴 빌라", "Bournemouth": "본머스", "AFC Bournemouth": "본머스",
    "Brentford": "브렌트퍼드", "Brighton": "브라이턴", "Brighton & Hove Albion": "브라이턴", "Burnley": "번리",
    "Chelsea": "첼시", "Crystal Palace": "크리스털 팰리스", "Everton": "에버턴", "Fulham": "풀럼",
    "Leeds": "리즈", "Leeds United": "리즈", "Liverpool": "리버풀", "Man City": "맨시티", "Manchester City": "맨시티",
    "Man United": "맨유", "Manchester United": "맨유", "Newcastle": "뉴캐슬", "Newcastle United": "뉴캐슬",
    "Nottm Forest": "노팅엄", "Nottingham Forest": "노팅엄", "Sunderland": "선덜랜드", "Tottenham": "토트넘",
    "Tottenham Hotspur": "토트넘", "West Ham": "웨스트햄", "West Ham United": "웨스트햄", "Wolves": "울버햄튼",
    "Wolverhampton Wanderers": "울버햄튼", "Coventry City": "코번트리", "Coventry": "코번트리",
    "Ipswich": "입스위치", "Ipswich Town": "입스위치", "Leicester": "레스터", "Leicester City": "레스터",
    "Southampton": "사우샘프턴",
    # 라리가
    "Real Madrid": "레알 마드리드", "Barcelona": "바르셀로나", "Atletico Madrid": "AT 마드리드",
    "Atlético Madrid": "AT 마드리드", "Athletic Club": "빌바오", "Real Sociedad": "레알 소시에다드",
    "Villarreal": "비야레알", "Real Betis": "레알 베티스", "Sevilla": "세비야", "Valencia": "발렌시아",
    "Girona": "지로나", "Celta Vigo": "셀타 비고", "Osasuna": "오사수나", "Mallorca": "마요르카",
    "Getafe": "헤타페", "Rayo Vallecano": "라요 바예카노", "Espanyol": "에스파뇰", "Alavés": "알라베스",
    "Alaves": "알라베스", "Elche": "엘체", "Levante": "레반테", "Real Oviedo": "오비에도",
    "Málaga": "말라가", "Malaga": "말라가", "Racing": "라싱", "Racing Santander": "라싱", "Deportivo La Coruña": "데포르티보", "Cádiz": "카디스",
    # 분데스리가
    "Bayern Munich": "바이에른 뮌헨", "Borussia Dortmund": "도르트문트", "Dortmund": "도르트문트",
    "Bayer Leverkusen": "레버쿠젠", "Leverkusen": "레버쿠젠", "RB Leipzig": "라이프치히",
    "Eintracht Frankfurt": "프랑크푸르트", "VfB Stuttgart": "슈투트가르트", "Stuttgart": "슈투트가르트",
    "SC Freiburg": "프라이부르크", "Freiburg": "프라이부르크", "Wolfsburg": "볼프스부르크",
    "VfL Wolfsburg": "볼프스부르크", "Borussia Mönchengladbach": "묀헨글라트바흐", "Mainz": "마인츠",
    "Union Berlin": "우니온 베를린", "Werder Bremen": "베르더 브레멘", "Hoffenheim": "호펜하임",
    "TSG Hoffenheim": "호펜하임", "FC Augsburg": "아우크스부르크", "Augsburg": "아우크스부르크",
    "Hamburg SV": "함부르크", "Hamburg": "함부르크", "FC Cologne": "쾰른", "St. Pauli": "장크트파울리",
    "Heidenheim": "하이덴하임",
    # 세리에 A
    "Internazionale": "인테르", "Inter Milan": "인테르", "AC Milan": "AC 밀란", "Juventus": "유벤투스",
    "Napoli": "나폴리", "Roma": "AS 로마", "AS Roma": "AS 로마", "Lazio": "라치오", "Atalanta": "아탈란타",
    "Fiorentina": "피오렌티나", "Bologna": "볼로냐", "Torino": "토리노", "Como": "코모", "Genoa": "제노아",
    "Udinese": "우디네세", "Cagliari": "칼리아리", "Lecce": "레체", "Parma": "파르마", "Sassuolo": "사수올로",
    "Hellas Verona": "베로나", "Verona": "베로나", "Pisa": "피사", "Cremonese": "크레모네세",
    # 리그 1
    "Paris Saint-Germain": "PSG", "PSG": "PSG", "Marseille": "마르세유", "Monaco": "모나코", "AS Monaco": "모나코",
    "Lille": "릴", "Lyon": "리옹", "Nice": "니스", "Lens": "랑스", "Rennes": "렌", "Stade Rennais": "렌",
    "Strasbourg": "스트라스부르", "Nantes": "낭트", "Toulouse": "툴루즈", "Brest": "브레스트",
    "Auxerre": "오세르", "Angers": "앙제", "Le Havre": "르아브르", "Lorient": "로리앙", "Metz": "메스",
    "Paris FC": "파리 FC", "Le Havre AC": "르아브르", "Troyes": "트루아", "Le Mans": "르망", "Saint-Etienne": "생테티엔",
    # 유럽대항전 단골
    "Benfica": "벤피카", "Porto": "포르투", "FC Porto": "포르투", "Sporting CP": "스포르팅", "PSV": "PSV",
    "PSV Eindhoven": "PSV", "Ajax": "아약스", "Feyenoord": "페예노르트", "Celtic": "셀틱", "Rangers": "레인저스",
    "Galatasaray": "갈라타사라이", "Fenerbahce": "페네르바체", "Club Brugge": "클뤼프 브뤼허",
    "Red Bull Salzburg": "잘츠부르크", "Shakhtar Donetsk": "샤흐타르", "Olympiacos": "올림피아코스",
    "Slavia Prague": "슬라비아 프라하", "Copenhagen": "코펜하겐", "FC Copenhagen": "코펜하겐",
    # K리그1
    "Ulsan HD": "울산", "Ulsan Hyundai": "울산", "Jeonbuk Hyundai Motors": "전북", "Jeonbuk": "전북",
    "Pohang Steelers": "포항", "FC Seoul": "서울", "Seoul": "서울", "Suwon FC": "수원FC", "Suwon": "수원FC",
    "Gangwon FC": "강원", "Gangwon": "강원", "Gwangju FC": "광주", "Gwangju": "광주", "Daegu FC": "대구",
    "Daegu": "대구", "Daejeon Hana Citizen": "대전", "Daejeon": "대전", "Jeju United": "제주", "Jeju SK": "제주",
    "Gimcheon Sangmu": "김천", "Gimcheon": "김천", "FC Anyang": "안양", "Anyang": "안양",
    "Incheon United": "인천", "Suwon Samsung Bluewings": "수원 삼성",
}


def team_name(team: dict) -> str:
    for key in ("displayName", "shortDisplayName", "name"):
        v = team.get(key)
        if v and v in TEAM_KO:
            return TEAM_KO[v]
    return team.get("shortDisplayName") or team.get("displayName") or team.get("abbreviation") or "?"


def parse_events(payload: dict, league_key: str) -> list[dict]:
    """ESPN scoreboard JSON → 경기 목록. 시간은 한국 시간."""
    out = []
    for ev in (payload or {}).get("events") or []:
        try:
            when = dt.datetime.fromisoformat(ev["date"].replace("Z", "+00:00")).astimezone(KST)
            comp = (ev.get("competitions") or [{}])[0]
            sides = {c.get("homeAway"): c for c in comp.get("competitors") or []}
            home, away = sides["home"], sides["away"]
        except (KeyError, ValueError, TypeError, IndexError):
            continue
        st = ((ev.get("status") or {}).get("type") or {})
        state = st.get("state") or "pre"
        if st.get("completed"):
            state = "post"
        canceled = (st.get("name") or "").upper() in ("STATUS_POSTPONED", "STATUS_CANCELED", "STATUS_ABANDONED")
        row = {
            "id": str(ev.get("id") or ""),
            "league": league_key,
            "date": when.strftime("%Y-%m-%d"),
            "time": when.strftime("%H:%M"),
            "home": team_name(home.get("team") or {}),
            "away": team_name(away.get("team") or {}),
            "state": "off" if canceled else state,
        }
        if state in ("in", "post") and not canceled:
            row["score"] = f"{home.get('score', '0')} - {away.get('score', '0')}"
        out.append(row)
    return out


def collect(today: dt.date | None = None, days_before: int = 1, days_after: int = 2, get=None, timeout: float = 6.0, budget: float = 90.0) -> dict:
    """어제~모레 경기. get(url, params) 를 넘기면 테스트에서 네트워크 없이 돌릴 수 있어요."""
    today = today or dt.datetime.now(KST).date()
    # ESPN 날짜는 미국 동부 기준이라 앞뒤로 하루씩 넉넉히 받고 한국 날짜로 거른다.
    start, end = today - dt.timedelta(days=days_before + 1), today + dt.timedelta(days=days_after + 1)
    if get is None:
        import requests

        session = requests.Session()
        session.headers["User-Agent"] = "fifagosu-fixtures/1.0 (+https://fifagosu.com)"

        def get(url, params):
            r = session.get(url, params=params, timeout=timeout)
            r.raise_for_status()
            return r.json()

    keep = {(today + dt.timedelta(days=d)).isoformat() for d in range(-days_before, days_after + 1)}
    days = [start + dt.timedelta(days=i) for i in range((end - start).days + 1)]
    matches, failed = [], []
    deadline = time.monotonic() + budget
    for code, key, _chip, _name in LEAGUES:
        errors = 0
        for day in days:
            if time.monotonic() > deadline:
                errors += 1
                break
            try:
                payload = get(BASE.format(code=code), {"dates": f"{day:%Y%m%d}"})
            except Exception as e:  # noqa: BLE001 - 하루·리그 하나 실패해도 나머지는 표시
                errors += 1
                print(f"fixtures {key} {day}: {e}", file=sys.stderr)
                if errors >= 2:
                    break
                continue
            matches += [m for m in parse_events(payload, key) if m["date"] in keep]
        if errors:
            failed.append(key)
    seen, uniq = set(), []
    for m in sorted(matches, key=lambda m: (m["date"], m["time"], m["league"])):
        if (m["league"], m["id"]) in seen:
            continue
        seen.add((m["league"], m["id"]))
        uniq.append(m)
    return {
        "updated": dt.datetime.now(KST).isoformat(timespec="minutes"),
        "today": today.isoformat(),
        "dates": sorted(keep),
        "leagues": [{"key": k, "chip": c, "name": n} for _code, k, c, n in LEAGUES],
        "failed": failed,
        "matches": uniq,
    }


# ── K리그: ESPN에 없어서 K리그 공식 사이트 일정 API에서 받아요. 시간은 이미 한국 시간. ──
KLEAGUE_URL = "https://www.kleague.com/getScheduleList.do"
KLEAGUE_EMBLEM = "https://www.kleague.com/assets/images/emblem/emblem_{team}.png"


def parse_kleague(payload: dict) -> list[dict]:
    """K리그 getScheduleList.do JSON → 경기 목록 (리그 키 'K')."""
    data = (payload or {}).get("data") or {}
    names = {}
    for c in data.get("clubList") or []:
        if isinstance(c, dict) and c.get("teamId"):
            names[c["teamId"]] = c.get("teamName") or c.get("teamNameShort") or c["teamId"]
    out = []
    for g in data.get("scheduleList") or []:
        try:
            y, m, d = (int(x) for x in str(g["gameDate"]).split("."))
            date = dt.date(y, m, d).isoformat()
            home, away = str(g["homeTeam"]), str(g["awayTeam"])
        except (KeyError, ValueError, TypeError):
            continue
        row = {
            "id": f"{g.get('year', y)}-{g.get('leagueId', 1)}-{g.get('gameId', '')}",
            "league": "K",
            "date": date,
            "time": str(g.get("gameTime") or "")[:5],
            "home": names.get(home) or g.get("homeTeamName") or home,
            "away": names.get(away) or g.get("awayTeamName") or away,
            "hl": KLEAGUE_EMBLEM.format(team=home) if home.isalnum() else "",
            "al": KLEAGUE_EMBLEM.format(team=away) if away.isalnum() else "",
            "state": "pre",
        }
        if str(g.get("endYn") or "").upper() == "Y":
            row["state"] = "post"
            row["score"] = f"{g.get('homeGoal', 0)} - {g.get('awayGoal', 0)}"
        out.append(row)
    return out


def collect_kleague(first: dt.date, last: dt.date, post=None, timeout: float = 8.0) -> list[dict] | None:
    """first~last 사이 K리그1 경기. 전부 실패하면 None. post(url, body) 로 테스트에서 네트워크 없이 돌려요."""
    if post is None:
        import requests

        def post(url, body):
            r = requests.post(url, json=body, timeout=timeout,
                              headers={"User-Agent": "fifagosu-fixtures/1.0 (+https://fifagosu.com)",
                                       "Referer": "https://www.kleague.com/schedule.do"})
            r.raise_for_status()
            return r.json()

    months, cur = [], first.replace(day=1)
    while cur <= last:
        months.append(cur)
        cur = (cur + dt.timedelta(days=32)).replace(day=1)
    rows, ok = [], False
    for mth in months:
        try:
            payload = post(KLEAGUE_URL, {"year": str(mth.year), "leagueId": "1", "month": f"{mth.month:02d}"})
        except Exception as e:  # noqa: BLE001 - 한 달 실패해도 나머지는 표시
            print(f"fixtures K {mth:%Y-%m}: {e}", file=sys.stderr)
            continue
        ok = True
        rows += [r for r in parse_kleague(payload) if first.isoformat() <= r["date"] <= last.isoformat()]
    if not ok:
        return None
    seen, uniq = set(), []
    for r in sorted(rows, key=lambda r: (r["date"], r["time"])):
        if r["id"] not in seen:
            seen.add(r["id"])
            uniq.append(r)
    return uniq


def main(argv=None) -> int:
    out = Path((argv or sys.argv[1:] or ["data"])[0]) / "fixtures.json"
    data = collect()
    if not data["matches"] and len(data["failed"]) == len(LEAGUES):
        print("fixtures: 전부 실패 — 기존 파일 유지", file=sys.stderr)
        return 0
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"fixtures: {len(data['matches'])}경기 저장")
    return 0


if __name__ == "__main__":
    sys.exit(main())
