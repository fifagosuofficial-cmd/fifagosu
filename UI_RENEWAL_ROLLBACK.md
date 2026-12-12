# UI 리뉴얼 롤백 가이드

## 기준 상태

- 작업 시작 `main`: `f4a99abe7d81a594a80294012f76056c0af7e2f7`
- 보존 백업 브랜치: `backup/pre-ui-renewal-20261213`
- 백업 브랜치 커밋: `f4a99abe7d81a594a80294012f76056c0af7e2f7`
- 작업 브랜치: `feature/ui-renewal-20261213`
- 미리보기 브랜치: `renewal`
- 작업 전 정상 GitHub Actions 실행: `48990626376`
- 작업 전 정상 Cloudflare Pages 배포: `https://fedd9cef.fifagosu.pages.dev`
- 운영 사이트: `https://fifagosu.com`

백업 브랜치를 삭제하거나 강제 갱신하지 않는다.

## 롤백 원칙

- UI 롤백은 Git 소스와 정적 배포만 복구한다.
- D1 데이터베이스를 과거 시점으로 복원하거나 초기화하지 않는다.
- 회원, 포인트, 게시글, 댓글, 관심 선수, 시세, 전적, 통계, 이벤트, 관리자 기록은 그대로 보존한다.
- `git reset --hard`와 강제 푸시 대신 revert 커밋을 사용한다.
- 롤백 커밋 이후 Actions 성공과 실제 운영 화면을 다시 확인한다.

## 1. 사용자 승인 전 미리보기 취소

운영 `main`에는 변경이 없으므로 운영 복구가 필요하지 않다.

1. `feature/ui-renewal-20261213`와 `renewal`의 최종 SHA를 기록한다.
2. 미리보기 검토를 중단한다.
3. 필요하면 `renewal`을 기존 커밋으로 되돌리되, 먼저 원격 상태와 다른 작업자의 고유 커밋이 없는지 확인한다.
4. `main`과 `backup/pre-ui-renewal-20261213`은 변경하지 않는다.

## 2. 운영 반영 직후 Cloudflare 임시 복구

긴급 장애 시 Cloudflare Pages에서 직전 정상 운영 배포를 선택해 롤백한다.

- 기준 배포 URL: `https://fedd9cef.fifagosu.pages.dev`
- 기준 Actions 실행: `48990626376`

Cloudflare 임시 롤백만 하면 다음 `main` 배포에서 리뉴얼 코드가 다시 배포될 수 있다. 반드시 아래 Git 롤백도 함께 수행한다.

## 3. GitHub 소스 롤백

리뉴얼 커밋이 단일 커밋 또는 연속 커밋으로 분리되어 있다는 전제다.

```bash
git fetch origin
git switch main
git pull --ff-only origin main
git revert <UI_RENEWAL_COMMIT>
git push origin main
```

여러 커밋이면 최신 커밋부터 순서대로 revert하거나, 병합 커밋인 경우 저장소 정책에 맞게 해당 병합을 revert한다. 다른 기능 변경까지 함께 되돌리지 않는다.

백업 커밋으로 브랜치를 강제 이동하지 않는다. 백업은 비교와 안전 기준으로만 사용한다.

## 4. 자동 배포 재적용 방지

- revert 커밋이 `main`에 반영되었는지 확인한다.
- Actions의 `crawl-and-deploy`가 revert SHA로 성공했는지 확인한다.
- 운영 HTML/CSS의 asset version이 revert 배포와 일치하는지 확인한다.
- 서비스워커 캐시 때문에 이전 UI가 보이면 기존 `site/sw.js` 정책 안에서 새 배포가 활성화되는지 확인한다. 캐시·PWA 구조를 임의로 삭제하지 않는다.

## 5. 데이터 보존 확인

UI 복구 과정에서 다음 작업을 하지 않는다.

- D1 데이터베이스 삭제·초기화·전체 복원
- 스키마 롤백
- 회원/포인트/게시글/댓글/관심 선수/통계 삭제
- `data` 브랜치 강제 복구
- 운영 API 키·OAuth·AdSense 설정 변경

이번 UI 리뉴얼은 D1 스키마를 변경하지 않는다. 향후 불가피한 DB 변경은 별도 승인·백업·마이그레이션 문서가 필요하다.

## 6. 롤백 후 검증 체크리스트

- [ ] `main` SHA와 revert 커밋 확인
- [ ] `crawl-and-deploy` 성공
- [ ] Cloudflare Pages 운영 배포 성공
- [ ] `https://fifagosu.com` 실제 화면 확인
- [ ] 홈·전적진단·카드검색·강화 효율·AI 스쿼드·메타·커뮤니티 정상
- [ ] Google 로그인과 마이페이지 정상
- [ ] 관리자 권한 차단과 운영 메뉴 정상
- [ ] 광고 슬롯 유지
- [ ] PWA 설치 및 서비스워커 정상
- [ ] 주요 API 응답 정상
- [ ] PC·모바일 세로·모바일 가로 화면 정상
- [ ] 콘솔 오류와 깨진 링크 없음
- [ ] D1 운영 데이터가 그대로 유지됨

## 7. 기록할 최종 값

미리보기와 운영 배포 시 아래 값을 이 문서 또는 릴리스 보고서에 추가한다.

- UI 리뉴얼 최종 커밋 SHA
- 미리보기 Actions 실행 ID와 URL
- Cloudflare 미리보기 배포 URL/ID
- 운영 승인 일시
- 운영 배포 Actions 실행 ID와 URL
- 운영 Cloudflare 배포 URL/ID
- 롤백을 수행했다면 revert 커밋과 사유

## 운영 승인 시점의 추가 기록

- 2026-12-13 사용자 운영 반영 승인. main은 백업 커밋과 일치함을 확인.
- 승인받은 프리뷰: 07e0f1f36fcff80955b1eb43a486db0de46232f5 (Actions 49008956145 성공).
- 원문 뉴스 링크 테스트를 실제 HTML 렌더링 방식으로 강화한 후 전체 테스트를 통과시켜 운영 배포할 것.
- 리뉴얼만 되돌릴 때는 원본 백업 f4a99abe7d81a594a80294012f76056c0af7e2f7 이후 이번 릴리스 최종 SHA까지의 UI 커밋을 확인하고 역순 revert한다. 그 이후의 다른 기능 변경은 보존한다.
