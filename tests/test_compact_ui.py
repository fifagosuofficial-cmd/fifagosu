from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_mobile_navigation_is_balanced_and_trade_is_promoted():
    base = (ROOT / "site/templates/base.html").read_text("utf-8")
    index = (ROOT / "site/templates/index.html").read_text("utf-8")
    css = (ROOT / "site/assets/css/main.css").read_text("utf-8")
    for html in (base, index):
        nav = html[html.index('<nav class="menu"'):]
        # 2026-12 one-row header: 소식▾ · 시세▾ · 강화·팩▾ · AI 스쿼드 · 메타 연구소 · 전적 진단 · 게시판 · 킥킥
        assert nav.index(">소식<") < nav.index(">시세<") < nav.index("선수 거래소") < nav.index(">강화·팩<") < nav.index(">AI 스쿼드<") < nav.index("전적 진단") < nav.index(">게시판<")
    assert ".fg-nav-shell nav.menu{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))" in css
    assert ".nav-sim-label::after" in css


def test_ai_squad_is_one_page_with_pitch_left_and_details_right():
    html = (ROOT / "site/templates/squad.html").read_text("utf-8")
    css = (ROOT / "site/assets/css/squad.css").read_text("utf-8")
    js = (ROOT / "site/assets/js/squad.js").read_text("utf-8")
    assert '추천 기준 안내</summary>' not in html
    assert 'sq-role-settings' in html and 'id="sqRoleCM"' in html
    assert 'id="sqStyleHelp"' not in html and 'id="sqBudgetText"' in html
    assert 'id="sqLoading"' in html and 'id="sqLoadingProgress"' in html
    assert ".sq-board{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(0,1fr)" in css and "@media(max-width:600px)" in css
    assert html.index('class="sq-stage"') < html.index('id="sqPitch"') < html.index('class="sq-side') < html.index('data-ad-slot="squad-1"')
    for panel in ("List", "Use", "Rankers", "Bonus", "Build", "Stats"):
        assert f'id="sqPanel{panel}"' in html
    for wage in ("sqPayGK", "sqPayFB"):
        assert f'id="{wage}"' in js or f'"{wage}"' in js
    # 경기장은 한 화면에 들어오는 작은 선수 표시만, 조작은 선수를 눌러 여는 창에서
    assert 'class="sq-field"' in html and '<dialog id="sqSheet"' in html
    assert ".sq-field{display:flex" in css and 'class="sq-token" data-open=' in js
    for tool in ("data-swap", "data-lock", "data-remove", "data-grade-slot"):
        assert js.index("function fillSheet") < js.index(tool + '="') < js.index("function openSheet")


def test_diagnosis_report_is_one_responsive_container():
    html = (ROOT / "site/templates/index.html").read_text("utf-8")
    css = (ROOT / "site/assets/css/main.css").read_text("utf-8")
    shell = html.index('id="dReportShell"')
    summary = html.index('id="dSum"')
    report = html.index('id="dReport"')
    assert shell < summary < report
    assert ".diag-report-shell .dsum" in css
    assert ".diag-report-shell .dr-insights" in css


def test_home_market_explains_percent_and_absolute_delta_rule():
    html = (ROOT / "site/templates/index.html").read_text("utf-8")
    js = (ROOT / "site/assets/js/app.js").read_text("utf-8")
    assert "종합 순위만 변동률 3% 이상·절대 변동액 상위 20%·관측 3회 이상" in html
    assert "전체 시즌·전체 강화 카드의 실제 시세 변동 기준" in html
    assert 'data-market-grade' in html and 'data-market-season' in html
    assert 'data-market-sort="impact"' in html and 'data-market-sort="pct"' in html
    assert 'data-market-sort="delta"' in html and "TOP 100 더보기" in html
    assert "b.dataset.grade||1" in js or "row.dataset.grade||1" in js
    assert "사용 10경기" not in html


def test_market_detail_is_lazy_and_new_seasons_are_rehydrated():
    html = (ROOT / "site/templates/index.html").read_text("utf-8")
    js = (ROOT / "site/assets/js/app.js").read_text("utf-8")
    css = (ROOT / "site/assets/css/main.css").read_text("utf-8")
    assert 'id="v-market"' in html and 'data-limit="100"' in html
    assert "fetch(`/market-data/${day}.json`)" in js
    assert "if(detail&&!root.closest('main').hidden&&!started)" in js
    # The default TOP 100 is already in the HTML, so the full candidate list waits for a filter.
    assert "if(readyInHTML()){syncControls();updateLinks()}else render()" in js
    assert "hydrateSeasonBadges();" in js
    assert "s.seasonImg||''" in js
    assert ".market-dashboard .mk-panel{display:grid;grid-template-columns:repeat(2" in css
    assert "@media(max-width:760px)" in css


def test_market_table_fits_narrow_screens_without_sparkline():
    template = (ROOT / "site/templates/_market.html").read_text("utf-8")
    js = (ROOT / "site/assets/js/app.js").read_text("utf-8")
    css = (ROOT / "site/assets/css/main.css").read_text("utf-8")
    assert 'class="mk-spark"' not in template and 'class="mk-spark"' not in js
    assert 'class="mk-mobile-delta"' in template and 'class="mk-mobile-delta"' in js
    assert '.mk-stock-table{width:100%;min-width:0;' in css
    assert '.mk-stock-table .mk-delta{display:none}' in css
    assert '.mk-stock-table .mk-mobile-delta{display:block;' in css
    assert '.mk-stock-table{min-width:480px}' not in css


def test_diagnosis_nav_has_compact_callout_and_respects_motion_preference():
    css = (ROOT / "site/assets/css/main.css").read_text("utf-8")
    for name in ("base.html", "index.html"):
        html = (ROOT / "site/templates" / name).read_text("utf-8")
        assert 'class="core nav-diag-feature"' in html
        assert '<span class="fg-diag-bubble" aria-hidden="true">내 약점 찾기!</span>' in html
    assert "@keyframes fg-diag-glow" in css
    assert "animation:fg-diag-glow 2.6s ease-in-out infinite" in css
    assert "fg-diag-float" not in css
    glow = css.split("@keyframes fg-diag-glow", 1)[1].split("@media", 1)[0]
    assert "box-shadow:" in glow and "transform:" not in glow
    assert "13px 2px" in glow
    assert "@media(prefers-reduced-motion:reduce)" in css
    assert ".fg-nav-shell nav.menu{padding-top:0!important}" in css
    assert ".fg-nav-shell nav.menu{padding-top:20px}" in css  # desktop callout unchanged
    assert "position:static;transform:none;grid-column:2;grid-row:2" in css


def test_mobile_fee_controls_keep_all_discounts_in_one_row():
    html = (ROOT / "site/templates/index.html").read_text("utf-8")
    css = (ROOT / "site/assets/css/main.css").read_text("utf-8")
    for control in ("smfPc", "smfTop", "smfCoupon", "smfRate"):
        assert html.count(f'id="{control}"') == 1
    assert ".sim-fee-bar{display:grid;grid-template-columns:auto auto minmax(0,1fr) auto" in css
    assert ".sim-fee-bar .sfb-out{width:auto;margin:0" in css


def test_floating_chat_is_shared_and_minimal():
    base = (ROOT / "site/templates/base.html").read_text("utf-8")
    index = (ROOT / "site/templates/index.html").read_text("utf-8")
    partial = (ROOT / "site/templates/_social.html").read_text("utf-8")
    css = (ROOT / "site/assets/css/social.css").read_text("utf-8")
    js = (ROOT / "site/assets/js/social.js").read_text("utf-8")
    build = (ROOT / "site/build.py").read_text("utf-8")
    assert '{% include "_social.html" %}' in base
    assert 'id="fgLiveChat"' not in index and 'fg-chat-shortcut' not in index
    assert 'id="fgChatToggle"' in partial and 'aria-expanded="false"' in partial
    assert 'aria-labelledby="fgChatTitle" hidden' in partial
    assert 'type="checkbox"' not in partial
    assert '피파고수에게 건의하기' in partial
    assert '.fg-floating-chat{position:fixed;right:' in css and 'bottom:max(' in css
    assert 'fg-chat-avatar' in js and 'node("time"' not in js
    assert '/assets/ranks/cat-' in js and 'grade+"강냥"' in js
    assert '최근 200개 대화는 이 브라우저에만 저장됩니다.' not in js
    assert 'return chat&&!document.hidden&&!chat.hidden' in js
    assert 'setChatOpen(chat.hidden)' in js
    assert '_social.html' in build


def test_mobile_nav_keeps_primary_links_without_extra_callout_row():
    import re
    css = (ROOT / "site/assets/css/main.css").read_text("utf-8")
    welcome = (ROOT / "site/assets/css/welcome.css").read_text("utf-8")
    for name in ("base.html", "index.html"):
        html = (ROOT / "site/templates" / name).read_text("utf-8")
        menu = re.search(r'<nav class="menu"[^>]*>(.*?)</nav>', html, re.S).group(1)
        assert len(re.findall(r'<a\s', menu)) == 18  # 4 top-level links + 14 inside (press is behind SHOW_PRESS) the 소식/시세/강화·팩/AI 스쿼드 dropdowns
        assert "내 약점 찾기!" in menu and 'class="nav-fun"' in menu
    assert "gap:2px;margin-top:2px;padding:0 0 4px!important" in css
    assert "min-height:30px;height:30px;box-sizing:border-box" in css
    assert "grid-template-rows:auto auto;justify-content:center;align-content:center" in css
    assert ".fg-nav-shell nav.menu .fg-diag-bubble::after{display:none}" in css
    assert "width:100%;min-width:0;margin:2px 0 0" in welcome


def test_mypage_compact_profile_and_existing_actions():
    html = (ROOT / "site/templates/community.html").read_text("utf-8")
    css = (ROOT / "site/assets/css/community.css").read_text("utf-8")
    js = (ROOT / "site/assets/js/community.js").read_text("utf-8")
    assert '<details id="fcProfileSettings"' in html
    assert '<details class="fc-my-contact">' in html
    for key in ("fcProfileForm", "fcLogout", "fcWithdraw", "fcAdminLink", "fcMineTabs", "fcMineBody", "fgMyContactRows"):
        assert html.count('id="'+key+'"') == 1
    assert 'role="progressbar"' in js and "다음 등급까지" in js
    assert 'fcProfileSettings").open=true' in js
    assert 'fc-my-count' in js
    assert '.fg-community[data-screen="mypage"] #fcMineTabs{display:grid' in css
    assert 'grid-template-columns:repeat(6,minmax(0,1fr))' in css


def test_point_gift_and_member_management_ui():
    html = (ROOT / "site/templates/community.html").read_text("utf-8")
    js = (ROOT / "site/assets/js/community.js").read_text("utf-8")
    for key in ("fcGiftOpen","fcGiftDialog","fcGiftForm","fcPointHistory","fcMemberDialog"):
        assert 'id="'+key+'"' in html
    for value in ("points/gift","points/history","admin/member-detail","admin/member-search","admin/points","포인트 선물하기"):
        assert value in js or value in html
    for path in ("site/assets/js/community.js","site/assets/js/welcome.js","site/assets/js/minigames.js","fun/index.html"):
        import re
        assert not re.search(r"\bXP\b",(ROOT/path).read_text("utf-8")), path


def test_board_has_no_duplicate_account_link():
    html = (ROOT / "site/templates/community.html").read_text("utf-8")
    base = (ROOT / "site/templates/base.html").read_text("utf-8")
    js = (ROOT / "site/assets/js/community.js").read_text("utf-8")
    assert '{% if view=="admin" %}<a id="fcAccountLink"' in html
    assert 'if($("fcAccountLink"))$("fcAccountLink").innerHTML' in js
    assert 'fg-account-icon' in base and '/mypage/' in base


def test_board_view_count_stays_visible_on_mobile():
    html = (ROOT / "site/templates/community.html").read_text("utf-8")
    css = (ROOT / "site/assets/css/community.css").read_text("utf-8")
    js = (ROOT / "site/assets/js/community.js").read_text("utf-8")
    assert '<th scope="col">날짜</th><th scope="col">조회</th><th scope="col">추천</th>' in html
    assert 'fc-count fc-views' in js and 'count(x.views)' in js
    assert '.fc-board-table .fc-col-views{width:0}' not in css
    assert '.fc-board-table td:nth-child(5){display:none}' not in css
    assert '.fc-board-table .fc-col-views{width:32px}' in css


def test_mobile_board_two_line_layout_and_desktop_table():
    html = (ROOT / "site/templates/community.html").read_text("utf-8")
    css = (ROOT / "site/assets/css/community.css").read_text("utf-8")
    js = (ROOT / "site/assets/js/community.js").read_text("utf-8")
    assert 'id="fcMobileWrite"' in html
    assert '.fc-mobile-meta,.fc-mobile-tag,.fc-mobile-board-tools{display:none}' in css
    assert '.fc-board-table .fc-title-cell{display:block;width:100%' in css
    assert 'function boardMobileMeta(x,type)' in js and 'boardMobileMeta(x,type)' in js
    assert 'fc-mobile-views' in js and 'fc-mobile-author' in js
    assert 'fc-mobile-notice' in js and 'fc-mobile-hot' in js
    assert 'boardMobileTime' in js and 'syncMobileWrite' in js
    assert '순추천' not in html

def test_board_article_compact_header_and_mobile_full_width():
    css = (ROOT / "site/assets/css/community.css").read_text("utf-8")
    js = (ROOT / "site/assets/js/community.js").read_text("utf-8")
    assert 'width:calc(100% + 16px);max-width:none;margin-inline:-8px;padding-inline:0' in css
    assert 'body[data-view="board"] .fc-reading>.fc-heading{display:none}' in css
    assert 'class="fc-detail-top"' not in js or 'fc-detail-nav fc-detail-top' in js
    for token in ('fc-detail-author','fcDetailViews','추천 <strong>','댓글 <strong>','fc-detail-date','fc-detail-share','data-action","share"','esc(p.body)'):
        assert token in js
    assert 'new URL("/board/?id="+selected,location.origin)' in js
    assert 'window.matchMedia("(max-width:700px)").matches?88:132' in js


def test_market_detail_removes_repeated_explanation_and_retains_help():
    html = (ROOT / "site/templates/index.html").read_text("utf-8")
    js = (ROOT / "site/assets/js/app.js").read_text("utf-8")
    market = html.split('id="v-market"', 1)[1].split('</main>', 1)[0]
    assert '실제 수집 가격 이력으로 전체 유효 후보군을 계산합니다.' not in market
    assert 'class="mk-detail-meta"' not in market
    assert 'class="fgix-help mk-detail-help"' in market
    assert 'class="mk-help-source"' in market and 'data-market-status' in market
    assert market.count('<h2 data-market-title>') == 2
    assert 'data-market-fallback' in market and 'notice.hidden=false' in js
    assert "root.querySelectorAll('[data-market-title]')" in js


def test_portal_home_uses_editorial_layout_and_live_board():
    html = (ROOT / "site/templates/index.html").read_text("utf-8")
    base = (ROOT / "site/templates/base.html").read_text("utf-8")
    css = (ROOT / "site/assets/css/renewal.css").read_text("utf-8")
    js = (ROOT / "site/assets/js/app.js").read_text("utf-8")
    home = html.split('id="v-home"', 1)[1].split('</main>', 1)[0]
    assert 'home-ticker' not in home and home.index('data-fg-index') < home.index('portal-news') < home.index('home-notices') < home.index('data-fixtures') < home.index('data-market-dashboard') < home.index('portal-board-grid')
    assert 'data-portal-posts="popular"' in home and 'data-portal-posts="all"' in home
    assert 'fg-portal-search' in base and 'assets/css/renewal.css' in base
    assert '--fg-brand-lime: #78f321' in css and '.home-dashboard {' in css
    assert '/api/community/posts?category=' in js


def test_home_new_card_chips_open_shared_player_modal():
    html = (ROOT / "site/templates/index.html").read_text("utf-8")
    js = (ROOT / "site/assets/js/app.js").read_text("utf-8")
    section = html.split('<section class="mk-new"', 1)[1].split('</section>', 1)[0]
    assert 'data-new-cards' in section and 'data-card="{{ x.id }}"' in section
    assert 'aria-haspopup="dialog"' in section
    handler = js.split("document.querySelectorAll('[data-new-cards]')", 1)[1].split('/* FG INDEX', 1)[0]
    assert "button[data-card]" in handler and "openCard(id)" in handler
    assert "Number.isSafeInteger(id)" in handler

def test_renewal_second_pass_home_and_ad_slots():
    html = (ROOT / "site/templates/index.html").read_text("utf-8")
    css = (ROOT / "site/assets/css/renewal.css").read_text("utf-8")
    js = (ROOT / "site/assets/js/app.js").read_text("utf-8")
    import json
    cfg = json.loads((ROOT / "site/config.json").read_text("utf-8"))
    home = html.split('id="v-home"', 1)[1].split('</main>', 1)[0]
    assert '--fg-primary: #155C37' in css
    assert 'home-news-thumb' not in home
    assert "k in ('3m','6m','1y')" in home
    assert 'fgIndexRange(points,period).partial' in js
    assert 'data-ad-slot="home-top"' in home and 'data-ad-slot="home-1"' in home
    assert 'home-top' in cfg["ads"]["slots"]

def test_renewal_nav_keeps_accent_and_animated_current_state():
    css = (ROOT / "site/assets/css/renewal.css").read_text("utf-8")
    assert '--fg-menu-accent: #78F321' in css
    assert '--fg-menu-accent: #FFE16A' in css
    assert 'width: 46% !important' in css and 'width: calc(100% - 12px) !important' in css
    assert 'transition: width .22s ease' in css and '[aria-current="page"]' in css
    assert 'header.top .fg-nav-shell nav.menu > a::after { transition: none !important; }' in css


def test_home_portal_premier_league_layout_and_live_links():
    html = (ROOT / "site/templates/index.html").read_text("utf-8")
    css = (ROOT / "site/assets/css/renewal.css").read_text("utf-8")
    build = (ROOT / "site/build.py").read_text("utf-8")
    top = html.split('class="home-dashboard home-dashboard-top home-portal-grid home-pl"', 1)[1].split('data-ad-slot="home-top"', 1)[0]
    assert top.count('data-fg-index') == 1 and top.count('data-fixtures') == 1
    assert 'home-quick-tools' not in html
    assert 'for x in news.world[:8]' in top and 'world[:8]' in build
    assert 'target="_blank"' in top and '{{ x.url|e }}' in top
    assert 'home-news-thumb' not in top
    side = top.split('class="home-rail home-rail-top home-portal-side"', 1)[1]
    assert side.index('portal-login') < side.index('home-notices')
    assert 'data-portal-member' in side and 'data-portal-login' in side and 'href="/mypage/"' in side
    assert 'grid-template-areas: "index news fixtures" "notices notices fixtures"' in css
    assert 'grid-template-areas: "index" "news" "notices" "fixtures"' in css
    assert '#v-home .home-pl .home-login-feature { display: none !important; }' in css
    assert 'fixtures|tojson' in top and 'assets/js/fixtures.js' in html
    assert 'load_fixtures(data_dir, today)' in build


def test_home_portal_preserves_middle_and_both_external_ad_rails():
    import json
    html = (ROOT / "site/templates/index.html").read_text("utf-8")
    base = (ROOT / "site/templates/base.html").read_text("utf-8")
    css = (ROOT / "site/assets/css/renewal.css").read_text("utf-8")
    cfg = json.loads((ROOT / "site/config.json").read_text("utf-8"))
    for slot in ("home-top", "home-1"):
        assert 'data-ad-slot="' + slot + '"' in html
        assert slot in cfg["ads"]["slots"]
    for slot in ("side-left", "side-right"):
        assert 'data-ad-slot="' + slot + '"' in base
        assert slot in cfg["ads"]["slots"]
    assert 'calc(100% - 384px)' in css
    assert 'data-ad-slot="home-market-right"' not in html
    assert 'home-market-right' not in cfg["ads"]["slots"]

def test_home_mobile_layout_prioritizes_account_and_index_without_changing_desktop():
    css = (ROOT / "site/assets/css/renewal.css").read_text("utf-8")
    html = (ROOT / "site/templates/index.html").read_text("utf-8")
    mobile = css.split("/* Mobile-first homepage:", 1)[1]
    assert '@media (max-width: 760px)' in mobile
    assert 'grid-template-areas: "index" "news" "notices"' in mobile
    assert 'grid-template-areas: "news" "notices"' in mobile
    assert 'grid-template-areas: "index news" "notices notices"' in mobile
    assert '.home-portal-side { display: contents; }' in mobile
    assert '.fg-brand-tagline { display: none !important; }' in mobile
    assert 'grid-template-areas: "news index account"' in css
    assert 'for x in news.world[:8]' in html
    assert 'data-portal-login' in html and 'data-fgix-period' in html


def test_mobile_home_hides_duplicate_login_but_retains_header_account_access():
    css = (ROOT / "site/assets/css/renewal.css").read_text("utf-8")
    base = (ROOT / "site/templates/base.html").read_text("utf-8")
    mobile = css.split("/* Mobile-first homepage:", 1)[1]
    assert mobile.count(".home-portal-side > .home-login-feature { display: none !important; }") == 2
    assert 'grid-template-areas: "login' not in mobile
    assert 'body[data-view="home"] header.top > .row { display: flex !important;' in mobile
    assert 'class="fg-account-icon" href="/mypage/"' in base
    assert 'grid-template-areas: "news index account"' in css

def test_mobile_shared_header_reserves_logo_space_and_truncates_long_member_name():
    css = (ROOT / "site/assets/css/renewal.css").read_text("utf-8")
    base = (ROOT / "site/templates/base.html").read_text("utf-8")
    welcome = (ROOT / "site/assets/js/welcome.js").read_text("utf-8")
    mobile = css.split("/* Mobile shared header:", 1)[1]
    assert 'grid-template-columns: auto minmax(0, 1fr) !important' in mobile
    assert 'grid-column: 1; grid-row: 1;' in mobile
    assert 'grid-column: 2; grid-row: 1;' in mobile
    assert 'width: 100% !important; max-width: 100% !important; min-width: 0;' in mobile
    assert 'text-overflow: ellipsis; white-space: nowrap' in mobile
    assert '.fg-welcome-suffix' in mobile and 'class="fg-welcome-suffix"' in base
    assert ':has(.fg-welcome:not([hidden])) .fg-account-text' in mobile
    assert 'class="fg-account-icon" href="/mypage/"' in base
    assert 'name.textContent=m.nickname' in welcome
    assert 'welcome.title=m.nickname' in welcome
    assert 'max-width: 42% !important' in mobile


def test_home_market_index_has_clear_korean_display_name():
    html = (ROOT / "site/templates/index.html").read_text("utf-8")
    index = html.split('class="fg-index" data-fg-index', 1)[1].split('</section>', 1)[0]
    assert 'aria-label="FC온라인 시세 동향"' in index
    assert 'FC온라인 시세 동향</h2>' in index
    assert 'FG INDEX' not in index and '피파고수 종합지수' not in index
    assert 'data-fgix-data' in index and 'data-fgix-period' in index and 'data-fgix-chart' in index

def test_approved_compact_mobile_home_preserves_desktop_data_and_links():
    css = (ROOT / "site/assets/css/renewal.css").read_text("utf-8")
    html = (ROOT / "site/templates/index.html").read_text("utf-8")
    compact = css.split("/* Approved compact mobile homepage", 1)[1]
    assert '@media (max-width: 760px)' in compact
    assert 'min-height: 92px; box-sizing: border-box' in compact
    assert '.home-hero-kicker, #v-home .home-hero-copy p { display: none; }' in compact
    assert 'inset: 0 0 0 48%' in compact
    assert 'grid-row: 2; grid-column: 1; font-size: clamp(24px,7vw,29px)' in compact
    assert 'grid-row: 2; grid-column: 2;' in compact
    assert 'height: 84px !important; max-height: 84px !important' in compact
    assert 'white-space: nowrap; overflow: hidden; text-overflow: ellipsis;' in compact
    assert '.home-news-source { display: none; }' in compact
    assert 'class="home-news-source">{{ x.source|e }}' in html
    assert '<time datetime="{{ x.date|e }}">{{ N.date_md(x.date) }}</time>' in html
    assert 'for x in news.world[:8]' in html and 'href="{{ x.url|e }}"' in html
    assert 'data-fgix-reset' in html and 'data-fgix-period' in html
    assert 'grid-template-areas: "news index account"' in css
    assert 'home-ticker' not in html and 'data-fixtures' in html


def test_enhancement_pack_is_separate_from_market_navigation():
    for name in ("base.html", "index.html"):
        html = (ROOT / "site/templates" / name).read_text("utf-8")
        nav = html.split('<nav class="menu"', 1)[1].split("</nav>", 1)[0]
        market = nav.split(">시세<", 1)[1].split("</div></div>", 1)[0]
        enhancement = nav.split(">강화·팩<", 1)[1].split("</div></div>", 1)[0]
        for url in ("/market/", "/trade/", "/cards"):
            assert f'href="{url}"' in market
        for url in ("/sim/", "/sim/enhance/", "/sim/pack/", "/sim/cash/"):
            assert f'href="{url}"' in enhancement
            assert f'href="{url}"' not in market
        assert enhancement.count('aria-current="page"') == 4


def test_card_list_waits_until_a_page_needs_it():
    js = (ROOT / "site/assets/js/app.js").read_text("utf-8")
    assert "\ninitCards();" not in js
    assert "if(['cards','sim','trade'].includes(e.detail))ensureCards()" in js
    assert "if(!cardsReady)ensureCards().then(" in js                 # opening a card
    assert "recoClose();$('dTip').hidden=true;ensureCards();" in js   # running a diagnosis


def test_card_window_sits_above_the_header():
    import re
    css = (ROOT / "site/assets/css/main.css").read_text("utf-8")
    modal = int(re.search(r"\.pm\{position:fixed;inset:0;z-index:(\d+)", css).group(1))
    assert 60 < modal < 10000
