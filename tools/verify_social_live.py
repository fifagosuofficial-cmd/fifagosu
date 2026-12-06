"""Read-only smoke test of the deployed chat and feedback interface."""
import base64, hashlib, json, os, ssl, time, urllib.request, urllib.error
from http.client import HTTPSConnection

HOST = "fifagosu.com"
def request(path, accept="*/*"):
    return urllib.request.Request("https://" + HOST + path, headers={
        "User-Agent":"FIFAGOSU-deploy-smoke/1.0", "Cache-Control":"no-cache",
        "Accept":accept
    })

def get(path):
    with urllib.request.urlopen(request(path), timeout=15) as res:
        return res.read().decode("utf-8")
def verify():
    stamp = str(time.time_ns())
    for path in ("/", "/board/", "/diag", "/fun/"):
        html = get(path + "?fgverify=" + stamp)
        assert html.count('id="fgChatToggle"') == 1, path
        assert 'aria-labelledby="fgChatTitle" hidden' in html, path
        assert '피파고수에게 건의하기' in html, path
        assert 'name="consent"' not in html.split('id="fgContactDialog"',1)[1].split("</dialog>",1)[0], path
        if path == "/board/":
            assert 'id="fcAccountLink"' not in html
            assert 'class="fg-account-icon"' in html
            print("Public board duplicate account link removed")
        print("Public UI OK:", path)
    diag = get("/diag?fgverify=" + stamp)
    assert 'id="dStyleDialog"' in diag
    assert '<details id="dQuick" class="dquick-menu">' in diag
    assert 'id="dFavCount"' in diag and '<div class="dquick" id="dQuick"' not in diag
    app = get("/assets/js/app.js?fgverify=" + stamp)
    assert "function dPlayStyle(" in app and "나의 플레이스타일" in app and "diag-owner-tiers" in app
    css = get("/assets/css/main.css?fgverify=" + stamp)
    assert ".diag-tier-row" in css and ".dr-style-open" in css
    assert ".dquick-menu:not([open])>.dquick-popover{display:none}" in css
    assert "countEl.hidden=n===0" in app
    print("Public compact favorites menu OK")
    print("Public diagnosis layout and playstyle assets OK")
    assert "function dTimingEvidence(" in app and "function dTimingAdvice(" in app and "function dRateGap(" in app
    assert "뚜렷하게 반복되는 약점은 확인되지 않았어요" in app
    print("Public evidence-based diagnosis advice OK")
    assert "function dCoachWeak(" in app and "지금 <b>${streak}연패" in app and "개선 점검" not in app[app.index("function dAdvice("):app.index("function dRenderTip(")]
    print("Public conversational coach advice OK")
    welcome = get("/assets/css/welcome.css?fgverify=" + stamp)
    assert "min-height:30px;height:30px;box-sizing:border-box" in css
    assert ".fg-nav-shell nav.menu{padding-top:0!important}" in css
    assert "position:static;transform:none;grid-column:2;grid-row:2" in css
    assert "width:100%;min-width:0;margin:2px 0 0" in welcome
    print("Public compact mobile navigation OK")
    my = get("/mypage/?fgverify=" + stamp)
    mycss = get("/assets/css/community.css?fgverify=" + stamp)
    myjs = get("/assets/js/community.js?fgverify=" + stamp)
    assert '<details id="fcProfileSettings"' in my and '<details class="fc-my-contact">' in my
    assert '.fg-community[data-screen="mypage"] #fcMineTabs{display:grid' in mycss
    assert "fc-my-count" in myjs and "다음 등급까지" in myjs
    assert 'id="fcSignIn" type="button" disabled' in my and "function syncSignIn()" in myjs
    me = json.loads(get("/api/community/me"))
    assert me.get("enabled") is True and me.get("member") is None, "Guest member API not ready"
    print("Public consent controls and guest member API OK")
    print("Public compact mypage assets OK")
    home = get("/?fgverify=" + stamp)
    assert 'data-fg-install-version="3"' in home, "Homepage does not contain the current install script marker"
    install = get("/assets/js/install.js?fgverify=" + stamp)
    assert "beforeinstallprompt" in install and "p.prompt()" in install and 'register("/sw.js"' in install, "Native install handler missing"
    assert "self.clients.claim()" in get("/sw.js?fgverify=" + stamp), "Root service worker unavailable"
    manifest = json.loads(get("/assets/manifest.webmanifest"))
    assert manifest.get("display") == "standalone"
    from struct import unpack
    for icon in manifest["icons"]:
        path = icon["src"]
        print("Checking PWA icon:", path, flush=True)
        # Use the same known-working request headers as the HTML and API checks.
        # Validate the actual manifest URL (no bypass or skipped failures).
        try:
            with urllib.request.urlopen(request(path, "image/png,image/*;q=0.9,*/*;q=0.8"), timeout=15) as res:
                raw = res.read(24)
                assert res.headers.get_content_type() == "image/png", (path, res.headers.get_content_type())
                assert len(raw) == 24 and raw[:8] == bytes.fromhex("89504e470d0a1a0a") and raw[12:16] == b"IHDR", path
                assert unpack(">II", raw[16:24]) == tuple(map(int, icon["sizes"].split("x"))), path
                print("Public PWA icon OK:", path, icon["sizes"], flush=True)
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"PWA icon {path}: HTTP {e.code}, content-type={e.headers.get('Content-Type')}, cf-ray={e.headers.get('CF-Ray')}") from e
    print("Public install controls, manifest and icons OK")
    board = get("/board/?fgverify=" + stamp)
    assert '<th scope="col">날짜</th><th scope="col">조회</th><th scope="col">추천</th>' in board
    assert ".fc-board-table .fc-col-views{width:32px}" in mycss
    assert ".fc-board-table td:nth-child(5){display:none}" not in mycss
    assert "fc-count fc-views" in myjs
    print("Public board view counts visible OK")
    assert 'id="fcMobileWrite"' in board and "순추천" not in board
    assert "function boardMobileMeta(x,type)" in myjs and "fc-mobile-views" in myjs
    assert ".fc-board-table .fc-title-cell{display:block;width:100%" in mycss
    print("Public mobile two-line board layout OK")
    assert "width:calc(100% + 16px);max-width:none;margin-inline:-8px;padding-inline:0" in mycss
    assert "fc-detail-nav fc-detail-top" in myjs and "fc-detail-share" in myjs and "추천 <strong>" in myjs
    print("Public compact board article and full-width mobile layout OK")
    market = get("/market/?fgverify=" + stamp).split('id="v-market"', 1)[1].split("</main>", 1)[0]
    assert "실제 수집 가격 이력으로 전체 유효 후보군을 계산합니다." not in market
    assert 'class="mk-detail-meta"' not in market and 'class="fgix-help mk-detail-help"' in market
    assert market.count("<h2 data-market-title>") == 2 and "data-market-fallback" in market
    assert ".market-dashboard[data-detail] .mk-detail-help" in css
    print("Public compact market TOP 100 layout OK")
    assert 'id="fcGiftDialog"' in my and 'id="fcPointHistory"' in my
    assert "points/gift" in myjs and "admin/member-detail" in myjs and "admin/points" in myjs
    assert "포인트" in myjs and " XP" not in myjs
    fun = get("/fun/?fgverify=" + stamp)
    games = get("/assets/js/minigames.js?fgverify=" + stamp)
    assert "포인트 획득 기회!" in fun and "보유 포인트" in games
    try:
        get("/api/community/points/history")
        raise AssertionError("Guest point history is accessible")
    except urllib.error.HTTPError as e:
        assert e.code == 401, e.code
    print("Public points gift and member management assets OK")
    # Verify the real illustration bytes served by Cloudflare, not just source code.
    mascot_files = {
        "gosunyang-cinematic-scenes.webp": "a5bf395c293929167a2aac6f6a60964068445aa457c129a8ef3d3a1318c85700",
        "gosunyang-health-scenes.webp": "a93478628e0120340a5b9a1a5c77d0a157ed935f1394777fa7513df3f6261cd3",
        "gosunyang-art.webp": "e80536c366ca41babb2809491504f6babb10449ea71122ab269672cbd6e8ee0f",
        "gosunyang-pixel.webp": "9bebdbee5744d14f4ba3f4597ce9227ac0e6af7c7c6a065c1d441306c673d36d",
    }
    for name, expected_sha in mascot_files.items():
        asset = "/assets/mascot/" + name + "?v=original-1"
        with urllib.request.urlopen(request(asset, "image/webp"), timeout=20) as res:
            raw = res.read()
            assert res.headers.get_content_type() == "image/webp", asset
            assert raw[:4] == b"RIFF" and raw[8:12] == b"WEBP", asset
            assert hashlib.sha256(raw).hexdigest() == expected_sha, asset
        print("Public original mascot artwork checksum OK:", name, flush=True)
    mascot = get("/assets/js/gosunyang.js?fgverify=" + stamp)
    assert "gosunyang-art.webp" in mascot and "gosunyang-health-scenes.webp" in mascot and "뚜렷한 유형 없음" in mascot and "function profile(" in mascot and "gosunyang-cinematic-scenes.webp" in mascot and "function heroScene(" in mascot
    assert "무림 수련형" not in mascot and "무공" not in mascot
    assert "gosunyang-pixel.webp" in games and "function person(" not in games
    assert "내 스쿼드 분석 결과표" in app and "FGMascot.ready" in app
    assert "gosunyang-cutouts.png" in mascot and "expressionTiles" in mascot
    with urllib.request.urlopen(request("/assets/mascot/gosunyang-cutouts.png", "image/png"), timeout=15) as response:
        assert response.read(8) == bytes.fromhex("89504e470d0a1a0a")
    assert "minigames.js?v=10" in fun
    print("Public original mascot report and both game sprite assets OK", flush=True)
    try:
        ads = get("/ads.txt?fgverify=" + stamp)
        print("Public ads.txt publisher entry:", "present" if "google.com, pub-2025317658537963, DIRECT" in ads else "missing")
        home = get("/?fgverify=" + stamp)
        print("Public AdSense publisher marker:", "present" if "ca-pub-2025317658537963" in home else "not in HTML")
    except Exception as e:
        print("AdSense public verification unavailable:", type(e).__name__)
    js = get("/assets/js/social.js?fgverify=" + stamp)
    assert "setChatOpen(chat.hidden)" in js and 'node("time"' not in js
    state = json.loads(get("/api/community/live-chat"))
    assert state.get("version") == 2 and state.get("canWrite") is False, state
    key = base64.b64encode(os.urandom(16)).decode()
    conn = HTTPSConnection(HOST, timeout=15, context=ssl.create_default_context())
    try:
        conn.request("GET", "/api/community/live-chat/socket-v2", headers={"Origin":"https://" + HOST,"Connection":"Upgrade","Upgrade":"websocket","Sec-WebSocket-Version":"13","Sec-WebSocket-Key":key})
        res = conn.getresponse()
        assert res.status == 101, res.status
        expected = base64.b64encode(hashlib.sha1((key+"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
        assert res.getheader("Sec-WebSocket-Accept") == expected
        print("Public WebSocket handshake OK (101)")
    finally:
        conn.close()
for attempt in range(5):
    try:
        verify()
        break
    except Exception as e:
        print("Smoke attempt", attempt+1, type(e).__name__, str(e)[:200], flush=True)
        if attempt == 4:
            raise
        time.sleep(5)
