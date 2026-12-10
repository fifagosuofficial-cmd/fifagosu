
"""Collect FC Online's public event schedule and explicit reward deadlines."""
import datetime as dt
import re
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

SOURCE = "https://fconline.nexon.com/news/events/list"
KST = dt.timezone(dt.timedelta(hours=9))
DATE = r"(?:(\d{4})[.-])?(\d{1,2})[.-](\d{1,2})(?:\s*\([월화수목금토일]\))?"
REWARD = re.compile(r"(?:보상\s*(?:수령|받기)\s*(?:기간|기한|마감))\s*[:：]?\s*([^|<]{0,100}?)[~∼]\s*" + DATE + r"(?:\s+(\d{1,2}:\d{2}))?")
PARTICIPATION = re.compile(r"(?:이벤트|참여)\s*기간\s*[:：]?\s*" + DATE + r"[^|<~∼]{0,45}[~∼]\s*" + DATE + r"(?:\s+(\d{1,2}:\d{2}))?")


def official_url(href):
    if not href:
        return None
    u = urlsplit(urljoin(SOURCE, href))
    if u.scheme != "https" or not u.hostname or not (
        u.hostname == "nexon.com" or u.hostname.endswith(".nexon.com")
    ) or u.username or u.password or u.netloc != u.hostname:
        return None
    query = urlencode([(k, v) for k, v in parse_qsl(u.query) if not k.lower().startswith("utm_")])
    return urlunsplit((u.scheme, u.netloc, u.path, query, ""))


def category(title, url):
    if "PC방" in title or "피시방" in title:
        return "pc"
    if urlsplit(url).hostname == "shop.fconline.nexon.com" or re.search("상점|프로모션", title):
        return "shop"
    if re.search("출석|접속|플레이|미션|챌린지", title):
        return "play"
    return "other"


def parse_list(html):
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(html, "html.parser")
    result = []
    for a in soup.select(".content.event .list_wrap .tr a"):
        title = a.select_one(".subject .txt") or a.select_one(".subject")
        schedule = a.select_one(".date")
        state = a.select_one(".state")
        url = official_url(a.get("href", ""))
        if not (title and schedule and url):
            continue
        dates = re.findall(r"\d{4}-\d{2}-\d{2}", schedule.get_text())
        if not dates:
            continue
        start = dt.date.fromisoformat(dates[0])
        end = dt.date.fromisoformat(dates[1]) if len(dates) > 1 else None
        if end and end < start:
            continue
        title = title.get_text(" ", strip=True)
        result.append({"title": title, "url": url, "start": str(start), "end": str(end) if end else None,
                       "closed": bool(state and "종료" in state.get_text()),
                       "type": category(title, url)})
    return result


def date_near(parts, anchor):
    year, month, day = parts
    month, day = int(month), int(day)
    if year:
        return dt.date(int(year), month, day)
    candidates = []
    for y in range(anchor.year - 1, anchor.year + 2):
        try:
            candidates.append(dt.date(y, month, day))
        except ValueError:
            continue
    return min(candidates, key=lambda day: abs(day - anchor))


def detail_dates(html, event):
    """Use only dates explicitly labelled on the official event page."""
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(html, "html.parser")
    meta = soup.select_one('meta[name="description"]')
    alt = [img["alt"] for img in soup.select("main img[alt], .event img[alt], #event img[alt]")]
    source = " | ".join(([meta.get("content", "")] if meta else []) + alt)
    reward = REWARD.search(source)
    if not reward:
        return {}
    anchor = dt.date.fromisoformat(event["end"] or event["start"])
    try:
        day = date_near(reward.groups()[1:4], anchor)
        start = dt.date.fromisoformat(event["start"])
        if not start <= day <= anchor + dt.timedelta(days=90):
            return {}
        clock = dt.time.fromisoformat(reward.group(5)) if reward.group(5) else None
        result = {"reward": str(day), "rewardTime": str(clock)[:5] if clock else None}
        period = PARTICIPATION.search(source[:reward.start()])
        if period:
            first = date_near(period.groups()[:3], start)
            last = date_near(period.groups()[3:6], first)
            if first == start and start <= last <= day:
                clock = dt.time.fromisoformat(period.group(7)) if period.group(7) else None
                result.update(end=str(last), endTime=str(clock)[:5] if clock else None)
        return result
    except ValueError:
        return {}


def collect(http, previous, now=None):
    now = now or dt.datetime.now(KST)
    recent = now.date() - dt.timedelta(days=92)
    items = {}
    for page in range(1, 5):
        parsed = parse_list(http.get(f"{SOURCE}?n4PageNo={page}"))
        if not parsed and page == 1:
            raise ValueError("official event page did not contain schedules")
        fresh = [row for row in parsed if row["url"] not in items]
        items.update((row["url"], row) for row in fresh)
        if not fresh or all(row["end"] and row["end"] < str(recent) for row in fresh):
            break

    old = {row["url"]: row for row in previous.get("items", [])}
    requests_left = 16
    for row in items.values():
        last = old.get(row["url"], {})
        signature = [row["start"], row["end"]]
        row["listed"] = signature
        checked = last.get("checked")
        same_schedule = last.get("listed") == signature
        if same_schedule:
            row.update({key: last[key] for key in ("checked", "reward", "rewardTime", "end", "endTime") if key in last})
        expires = now.date() - dt.timedelta(days=1)
        if requests_left and (not row["closed"] or (signature[1] and signature[1] >= str(now.date()))) and (
            not same_schedule or not checked or checked < str(expires)
        ):
            requests_left -= 1
            try:
                fields = detail_dates(http.get(row["url"]), {**row, "end": signature[1]})
            except Exception as error:
                print("[calendar] event detail unavailable:", type(error).__name__)
                continue
            row.update(end=signature[1], checked=str(now.date()))
            for key in ("reward", "rewardTime", "endTime"):
                row.pop(key, None)
            row.update(fields)

    for url, row in old.items():
        if url not in items and row["end"] and max(row["end"], row.get("reward") or "") >= str(recent):
            items[url] = row
    return {"source": SOURCE, "updated": now.isoformat(timespec="seconds"), "items": [
        row for row in items.values() if row["end"] is None or max(row["end"], row.get("reward") or "") >= str(recent)
    ]}
