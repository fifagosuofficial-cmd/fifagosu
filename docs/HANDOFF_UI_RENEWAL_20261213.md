# 피파고수 UI 리뉴얼 인계 (2026-12-13)

> 이 문서는 작업 중단 또는 컨텍스트 부족 시 Claude Code가 즉시 이어받을 수 있도록 수시로 갱신한다.

## 사용자 목표

- 기존 기능·데이터·URL·광고·브랜드 요소를 유지하면서 전체 사이트 UI/UX를 리뉴얼한다.
- 첨부 시안의 레이아웃·정보 밀도·전문 스포츠 포털 분위기를 참고하되, 시안의 로고/색상/예시 데이터는 사용하지 않는다.
- 실제 브랜드 로고와 시그니처 컬러를 유지한다.
- 미리보기 배포와 실제 브라우저 검증까지 수행한 뒤 사용자 승인을 기다린다.
- 사용자 승인 전 `main` 운영 배포는 금지한다.

## 안전 상태

- 원격 저장소: `https://github.com/fifagosuofficial-cmd/fifagosu.git`
- 작업 worktree: `C:\Users\hanky\.codex\worktrees\ui-renewal-20261213\fifagosu`
- 작업 브랜치: `feature/ui-renewal-20261213`
- 작업 시작 기준 `origin/main`: `f4a99abe7d81a594a80294012f76056c0af7e2f7`
- 기존 백업 브랜치: `backup/pre-ui-renewal-20261213`
- 백업 브랜치 커밋: `f4a99abe7d81a594a80294012f76056c0af7e2f7` (작업 시작 시 `main`과 정확히 일치 확인)
- 기존 `renewal`: `953e01651ca482cdc3d4d6a4245aa7ecfbcc3976`; `main`의 조상이며 고유 커밋 0개, `main`보다 262개 뒤.
- 최신 정상 `main` GitHub Actions 배포 실행: `48990626376` (`crawl-and-deploy`, success)
- 해당 Cloudflare Pages 배포 URL: `https://fedd9cef.fifagosu.pages.dev`
- 운영 사이트: `https://fifagosu.com`
- 운영 화면을 PC/모바일 브라우저에서 사전 확인했다.
- 기존 다른 체크아웃 `C:\Users\hanky\Documents\Codex\2026-12-12\1-github-fifagosuofficial-cmd-fifagosu-top\work\fifagosu`에는 사용자 미커밋 변경(`functions/api/boost.js`, `tests/test_material_engine.cjs`)이 있어 절대 건드리지 않는다.

## 브랜드 확인

- 공식 로고 파일: `site/brand/logo-v2-light.svg`, `site/brand/logo-v2-dark.svg`
- 로고 핵심 색: 라임 `#78F321`, 잉크 `#101820`
- 로고, 파비콘, PWA 아이콘, 회원 등급 아이콘은 변경하지 않는다.

## 변경 전 기준 테스트

- Node 문법 검사 및 Node 테스트: 123 PASS, 0 FAIL.
- Python: 122 PASS, 1 FAIL.
- Python 실패는 `tests/test_calendar_lab.py::test_meta_lab_readability_structure`가 Windows 기본 `cp949`로 UTF-8 템플릿을 읽어 생기는 `UnicodeDecodeError`. 최신 운영 커밋 자체의 로컬 Windows 환경 문제이며 같은 커밋의 GitHub Actions `test`는 성공했다.
- 로컬 재검증 시 `$env:PYTHONUTF8='1'; python -m pytest -q tests`로 실행하면 인코딩 차이를 제거할 수 있다.

## 미리보기 배포 주의

- `.github/workflows/crawl.yml`은 `main`, `renewal` 푸시에만 반응한다.
- Cloudflare Pages 분기명은 `main`이면 운영, 그 외 허용 브랜치는 `renewal` 미리보기로 배포한다.
- 기능 브랜치에서 구현·테스트·커밋 후, 사용자 승인 전에는 `main`에 절대 반영하지 않는다.
- 기존 `renewal`에는 고유 커밋이 없으므로 최종 작업 커밋으로 안전하게 fast-forward 가능한지 다시 확인한 뒤 미리보기 배포에 사용한다.

## 현재 진행 상태

- [x] 첨부 요구사항 확인
- [x] 운영 사이트 사전 브라우저 점검
- [x] 저장소/브랜치/백업/최신 배포 확인
- [x] 별도 worktree 및 기능 브랜치 생성
- [x] 변경 전 기준 테스트
- [x] 디자인 시스템 및 공통 레이아웃 구현 (`site/assets/css/renewal.css`)
- [x] 홈페이지 전면 리뉴얼 (자체 CSS 경기장 배너, 70/30 데이터 레이아웃, 실제 데이터 재배치)
- [x] 전체 서브페이지/마이페이지/관리자 공통 스타일 적용
- [x] 디자인 가이드와 롤백 문서 작성
- [x] 전체 자동 테스트 1차/2차
- [x] 로컬 실브라우저 PC/태블릿/모바일 검증 및 스크린샷
- [x] `renewal` 미리보기 배포
- [x] 미리보기 URL 및 검증 결과 사용자 보고
- [ ] 사용자 운영 배포 승인 대기

## 다음 작업

1. 사용자에게 `https://renewal.fifagosu.pages.dev` 확인과 운영 반영 승인 여부를 묻는다.
2. 명시적 승인 전에는 `main`에 푸시하거나 병합하지 않는다.
3. 승인 후 기능 브랜치를 `main`에 반영하고 운영 Actions 성공 및 실제 도메인을 재검증한다.

## 최종 로컬 검증 결과

- Python: `123 passed`, 실패 0 (`PYTHONUTF8=1`).
- Node 문법 검사 및 Node 테스트: `123 passed`, 실패 0.
- 브라우저 콘솔: 경고·오류 0.
- 문서 가로 넘침: 1920×1080, 1440×900, 1280×720, 768×1024, 430×932, 390×844, 360×800, 844×390 모두 0px.
- 확인 페이지: 홈, 전적 진단, 카드 검색, 강화 시뮬레이터, 게시판, 마이페이지, 관리자.
- 비교 스크린샷은 `C:\Users\hanky\Documents\Codex\2026-12-13\new-chat\outputs`에 저장했다.

## 프리뷰 배포 결과

- UI 커밋: `594b33cb37a80b4873268a1ef2446a2ab96ac386`
- 기능 브랜치: `feature/ui-renewal-20261213`
- 프리뷰 브랜치: `renewal` (강제 푸시 없이 fast-forward)
- GitHub Actions 테스트: `49001674346`, `49001669959` 모두 success
- GitHub Actions 배포: `49001674447` (`crawl-and-deploy` #374), success
- Cloudflare 고유 URL: `https://082f2190.fifagosu.pages.dev`
- 확인용 별칭 URL: `https://renewal.fifagosu.pages.dev`
- 실제 프리뷰 PC/모바일 화면과 브라우저 콘솔을 재확인했고 오류·경고는 0개였다.
- `main`은 시작 커밋 `f4a99abe7d81a594a80294012f76056c0af7e2f7` 그대로이며 운영 배포하지 않았다.

## 절대 금지

- 사용자 승인 전 `main` 푸시/병합 및 운영 배포.
- D1 스키마/데이터 변경.
- 기존 로고·파비콘·PWA 아이콘·회원 등급 아이콘 변경.
- 기존 API/계산/진단/추천 로직 변경.
- 기존 광고 슬롯 삭제.
- 운영 데이터에 영향을 주는 관리자·포인트·게시글 삭제 테스트.
- 기존 체크아웃의 사용자 미커밋 변경 덮어쓰기.

## 2차 UI 수정 인계 — 2026-12-13

- 사용자 추가 요청: UI 시그니처 컬러 #155C37 (로고 원본 유지), FG INDEX 축소, 장기 기간은 실제 날짜 범위 충족 시 자동 표시, 축구 뉴스 숫자 썸네일 제거 및 상단 이동, 로그인 상단 노출, AdSense 상하/좌우 배치 보존.
- 이전 Codex의 Windows 미커밋 파일에는 접근할 수 없어 원격 기능 브랜치의 1차 결과를 바탕으로 동일 요구사항을 별도 커밋으로 재구현했다. Windows 로컬 변경은 덮어쓰지 말 것.
- 2차 수정 파일: index.html, renewal.css, app.js, test_compact_ui.py, site/config.json, 이 문서 및 디자인 가이드.
- AdSense 광고 단위 ID는 기존처럼 비어 있음. 실제 광고 송출이 아니라 ?ad-preview=1로 슬롯 배치 확인 가능. 상단 home-top, 하단 home-1, 기존 side-left/right 유지.
- 다음 단계: 원격 커밋 확인, GitHub Actions 테스트 결과 확인, renewal fast-forward 후 배포 성공 확인, 실제 PC/모바일 및 광고 미리보기 검수, 사용자 승인 대기. 2차 테스트 및 배포 성공은 아직 이 문서에서 주장하지 않는다.
- main 및 백업 브랜치 변경 금지. 필요 시 1차 프리뷰 커밋 594b33cb37a80b4873268a1ef2446a2ab96ac386으로 UI 프리뷰 복구.

## 3차 UI 수정 인계 — 2026-12-13

- 사용자 스크린샷 피드백 반영: 전적 진단 메뉴의 기존 라임 #78F321 및 킥킥 노랑 #FFE16A 복원. 리뉴얼 CSS가 base.html 메뉴 강조색/밑줄 규칙을 덮어쓴 것이 원인. 기본 밑줄 폭 46%, hover/focus/현재 페이지에서는 넓은 폭으로 전환하며 aria-current 상태 유지. 일반 메뉴에도 hover/현재 페이지 밑줄 적용.
- 홈 상단은 좌측 오늘의 축구 소식 + FC온라인 공지, 우측 로그인 + 좁은 FG INDEX로 재배치. 넓은 빈 공간을 줄이고 하단 이적시장 영역은 전체 폭 사용. 모바일에서는 로그인/지수 먼저, 뉴스/공지 다음. 광고 슬롯과 조건부 장기 지수 기간은 유지.
- 변경 파일: index.html, base.html, renewal.css, test_compact_ui.py, 인계 및 디자인 문서. API/D1/로고 변경 없음.
- 작업 직전 2차 프리뷰 커밋 147301b33b98d488e3d3770557bac35b5eeae611. main 및 원래 백업 브랜치 보존. 3차 테스트 및 프리뷰 배포/실브라우저 검수 결과는 Actions 및 실제 페이지를 확인할 것. 사용자 승인 전 main 반영 금지.

## 4차 UI 수정 인계 — 2026-12-13

- 사용자 피드백: 로그인 칸 축소, FG INDEX를 오늘의 축구 소식과 동일한 상단 높이에 배치. 데스크톱 우측 열 순서를 FG INDEX → 소형 로그인으로 변경했다. 좌측 뉴스·공지와 이적시장 전체 폭 및 기존 광고 슬롯을 유지한다.
- 로그인은 제목/짧은 상태 문구 + 우측 로그인 버튼만 남긴 컴팩트한 카드. 로그인 후 기존 회원명/마이페이지 동적 전환 유지. 중복 마이페이지·게시판 링크는 헤더 및 메뉴에서 이용 가능하다. 모바일은 로그인 카드를 먼저 표시한다.
- 3차 프리뷰 배포 49005395480 success 확인. 4차 변경 직전 커밋 3112ecaaf3da284727ff5075e065146683a64333. 4차 테스트/프리뷰 배포 및 실제 브라우저 검수는 별도 확인 필요. main 및 원래 백업 브랜치 변경 금지.

## 5차 UI 수정 인계 — 2026-12-13

- 4차 프리뷰 배포 49006124396 및 두 테스트 성공 확인. 5차 시작 커밋 90dfea5b110a21f401a0bec13054bae01309e942.
- 사용자 요청: 오늘의 축구 소식은 실제 기사 최대 8개 표시 (기존 4개). 기존 빌드 데이터가 최대 8개를 공급하므로 수집 로직 변경 없음. 원문 링크·텍스트형 뉴스 유지.
- PC/태블릿 가로 레이아웃에서 FG INDEX는 상단 위치와 고유 크기를 유지하고, 그 아래 로그인 카드만 좌측 뉴스·공지 열의 하단에 맞추어 남은 높이를 채운다. 모바일의 기존 컴팩트 로그인 및 표시 순서는 유지한다.
- 변경 파일: index.html, renewal.css, test_compact_ui.py, 인계 및 디자인 문서. main/백업/DB/API 변경 금지. 5차 테스트/배포 성공 및 실제 브라우저 화면은 별도 확인 필요.
