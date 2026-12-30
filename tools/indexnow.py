"""새로 바뀐 주소를 네이버·빙 등에 알려요(IndexNow). 색인을 보장하지는 않아요.

사용: python tools/indexnow.py dist
사이트맵에서 수정일이 오늘인 주소만 보내요. 실패해도 배포에는 영향이 없게 워크플로에서 continue-on-error로 불러요.
"""
import datetime as dt
import json
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

ENDPOINTS = ("https://searchadvisor.naver.com/indexnow", "https://api.indexnow.org/indexnow")
KST = dt.timezone(dt.timedelta(hours=9))


def changed_urls(sitemap, today):
    rows = re.findall(r"<url><loc>([^<]+)</loc>(?:<lastmod>([^<]+)</lastmod>)?</url>", sitemap)
    return [loc for loc, day in rows if day == today]


def find_key(out):
    keys = [p.stem for p in Path(out).glob("*.txt") if re.fullmatch(r"[0-9a-f]{32}", p.stem)
            and p.read_text("utf-8").strip() == p.stem]
    return keys[0] if len(keys) == 1 else None


def main(out="dist"):
    out = Path(out)
    today = dt.datetime.now(KST).date().isoformat()
    urls, key = changed_urls((out / "sitemap.xml").read_text("utf-8"), today), find_key(out)
    if not urls or not key:
        print("IndexNow: 보낼 주소가 없어요." if key else "IndexNow: 확인용 파일이 없어요.")
        return 0
    host = re.match(r"https://([^/]+)", urls[0]).group(1)
    body = json.dumps({"host": host, "key": key, "keyLocation": f"https://{host}/{key}.txt", "urlList": urls}).encode()
    failed = 0
    for endpoint in ENDPOINTS:
        request = urllib.request.Request(endpoint, data=body, headers={"Content-Type": "application/json; charset=utf-8", "User-Agent": "FIFAGOSU-indexnow/1.0"})
        try:
            with urllib.request.urlopen(request, timeout=15) as res:
                print("IndexNow", endpoint, res.status, len(urls), "개")
        except (urllib.error.URLError, OSError) as e:
            failed += 1
            print("::warning::IndexNow", endpoint, getattr(e, "code", ""), str(e)[:120])
    return 1 if failed == len(ENDPOINTS) else 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:2]))
