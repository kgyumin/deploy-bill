# 배포 전 청구서 (Deploy Bill)

**AI가 꼽은 '저렴한 웹호스팅' 1위는 카페24(167.4) — 정작 이 공모전 상위 작품 주소는 Vercel이다.**
월 방문·페이지 무게·DB·스토리지·팀원·환율·카드 수수료·부가세 10%·초과 요금을 넣으면, GenRank.com이 꼽은 호스팅과 '무료' 정적 플랫폼의 **실제 월 청구액**과 **그 호스팅에서 내가 직접 해야 할 보안 12항목 수**가 같이 바뀝니다.

> 상태: **공개 배포** — 라이브 https://kgyumin.github.io/deploy-bill/ · 소스 https://github.com/kgyumin/deploy-bill (Astro 5 정적 SSG · 정적 HTML 61쪽(색인 대상 60쪽) · 플랜 55개 · 단위테스트 66개 통과 · `npm run build` 검증 PASS)
> 소스는 `main` 브랜치, GitHub Pages가 서빙하는 정적 산출물은 `gh-pages` 브랜치에 있습니다. GitHub Actions 워크플로 파일은 `.github/workflows-template/`에 템플릿으로 두었습니다(`.github/workflows/`에 그대로 복사하면 사용 가능 — 공개 저장소에 푸시하는 토큰에 `workflows` 권한이 없어 그 경로에는 올리지 못했습니다).
> GenRank.com 데이터 표기: 모든 데이터 화면에 **"출처: GenRank.com" 원문 링크 + 측정 주(2026-52주 · 2026-12-20 측정 · 방법론 v7.2)** 를 붙였습니다.

**v7 교차 발견(2026-12-29)** — 공개 요금표(`src/data/hosts.json`)의 **월 $0 표기 15개 플랜**(13개 사업자)을 기본 조건(월 5만 회 × 2MB = 97.7GB)에 넣으면 실제 0원은 **9개**, 나머지 **6개는 1,653~20,766원**의 청구서가 나옵니다(Render Static·Web Free 20,766원 · GCP Always Free 17,329원 · NCP Micro-g1 8,543원 · 닷홈 무료 5,455원 · Fly.io Free 1,653원). **무료 한도가 끝나는 첫 지점 TOP 3**는 GCP Always Free **512회**(1GB) → Render **2,560회**(5GB) → 닷홈 무료 **7,680회**(15GB)이고, 100GB 3곳(GitHub Pages·Vercel Hobby·Azure Static Web Apps Free)은 **51,200회**에서 차단됩니다. **갱신 반전**은 IONOS Plus **$1→$14 = 14.00배**(1,494→20,918원), Hostinger Unlimited 4.26배·Premium 3.68배, NCP Micro-g1 첫 1년 0원→월 13,000원. 조건 없는 0원 4곳 중 공개 약관에 상업·기간 제한 표기가 없는 곳은 **Cloudflare Pages Free 1곳**(GitHub Pages 상업 거래·SaaS 금지 · Vercel Hobby 비상업 중심 · Azure F1 SLA 없음·프로덕션 미지원). 전수 표는 [`/free-traps/`](https://kgyumin.github.io/deploy-bill/free-traps/).

## 스크린샷 — 실제 화면 (v7 로컬 빌드 · Playwright Chromium · `screens/`)

| 모바일 390×844 — 첫 화면 | 모바일 390×844 — 저장함·차액 비교 |
|---|---|
| ![모바일 390×844 첫 화면 — 전표·다시 오는 이유 바·프리셋](screens/mobile-390-home.png) | ![모바일 390×844 내 조건·청구서 저장함 — 닷홈 무료 5,455원 → 바이럴 11,901원 차액 +6,446원](screens/mobile-390-saved.png) |
| **모바일 390×844 — 무료 함정 전수 표** | **모바일 390×844 — 반전 지수** |
| ![모바일 390×844 무료 함정 — 월 $0 표기 15개 플랜 전수 표](screens/mobile-390-traps.png) | ![모바일 390×844 반전 지수 — AI 순위 vs 월 청구액 순위](screens/mobile-390-reversal.png) |

| 데스크톱 1440×900 — 첫 화면 | 데스크톱 1440×900 — 1:1 비교 (`/vs/vercel-vs-cloudflare-pages/`) |
|---|---|
| ![데스크톱 1440×900 첫 화면 — 전표·다시 오는 이유 바·프리셋·슬라이더](screens/desktop-1440-home.png) | ![데스크톱 1440×900 1:1 비교 화면](screens/desktop-1440-compare.png) |
| **데스크톱 1440×900 — 무료 함정** | **데스크톱 1440×900 — 저장함** |
| ![데스크톱 1440×900 무료 함정 페이지](screens/desktop-1440-traps.png) | ![데스크톱 1440×900 저장함 — 차액 +6,446원](screens/desktop-1440-saved.png) |

전체 390×844 갤러리 15장 + 320·430 대조 2장은 [`docs/screens/`](docs/screens/)·[`public/screens/`](public/screens/), 웹 갤러리는 [`/design/`](https://kgyumin.github.io/deploy-bill/design/). 캡처·실측 스크립트는 `scripts/measure.py`(Playwright Chromium, Python).

## 3줄 로컬 실행·검증 (Node 22)

```bash
git clone https://github.com/kgyumin/deploy-bill.git && cd deploy-bill && npm install
npm test                                  # 단위 테스트 66/66 통과
npm run build                             # astro build → meta-table → verify PASS (정적 HTML 61쪽)
npm run dev                               # http://localhost:4321 (빌드 산출물 미리보기: npm run preview → http://127.0.0.1:4321)
```

| 명령 (`package.json` 실제 스크립트) | 하는 일 | 기대 결과 |
|---|---|---|
| `npm install` (또는 `npm ci`) | 의존성 설치 — Astro 5.18 · satori · sharp · @fontsource IBM Plex | — |
| `npm test` | `node --experimental-strip-types --test tests/*.test.ts` | 66/66 통과 |
| `npm run build` | `astro build && node scripts/meta-table.mjs && node scripts/verify.mjs` | `결과: PASS` (HTML 61쪽 · OG 61장 · 깨진 링크 0) |
| `npm run dev` | `astro dev` (샌드박스용 `scripts/localhost-shim.cjs` 포함) | http://localhost:4321 |
| `npm run preview` | `astro preview --host 127.0.0.1 --port 4321` | 빌드 산출물 미리보기 |
| `npm run snapshot` | `node scripts/fetch_genrank.mjs` (`GENRANK_API_KEY` 필요) | GenRank API v2 스냅샷 갱신 |

## 디자인 실측 한눈에 (v7 · Playwright Chromium · `src/data/design-metrics.json`)

| 항목 | 실제 확인값 | 근거 파일 |
|---|---|---|
| 테마 팔레트 | 종이 `--paper #f4f1e8` · 먹색 `--ink #1a1d1c`(대비 15.04:1) · 보조 `--ink-2 #454b47`(7.91:1) · 입금 초록 `--deposit #0f6b4f`(5.75:1) · 도장 `--stamp #8c2f1f`(7.32:1) — 그라데이션 0 | `src/styles/global.css`, `/design/` |
| 활자 | IBM Plex Sans KR · IBM Plex Mono 자체 호스팅(OFL) · 제목 `clamp(26px,6vw,40px)` · 전표 금액 `clamp(34px,9vw,56px)` tabular-nums · 본문 16px · 각주 12px | `/design/` |
| 최소 글꼴 / 터치 대상 | 최소 글꼴 **11px** · 44px 미만 터치 대상 **0개**(버튼·링크·입력·체크 라벨 기준, 6개 폭) | `scripts/measure.py` |
| 가로 넘침 | 6개 폭(320·360·390·412·430·1440px) × 60쪽 = **360회 측정 전부 0회** | `src/data/design-metrics.json` |
| 콘솔·페이지 오류 | **0건** (위 360회 페이지 로드) | `src/data/design-metrics.json` |
| 첫 화면 위치 (v7) | 390×844 — 전표 375–629px · 다시 오는 이유 635–676px · 첫 프리셋 줄 778–822px(뷰포트 844 안) / 1440×900 — 전표 359–600px · 다시 오는 이유 606–637px · 슬라이더 843–887px(900 안) | `scripts/measure.py` 실측 출력 |
| 금지 AI 디자인 | gradient 0 · 이모지 0 · backdrop-filter 0 · 입체 그림자 0 · 4px 초과 radius 0 · 외부 이미지 0 | `verify.mjs` + `/design/` 빌드 타임 검사 |
| 스크린샷 | 390×844 **15장** + 320·430 대조 2장 + 데스크톱 1440×900 4장(`screens/`) | `screens/`, `docs/screens/`, `/design/` |

**v7 업그레이드(2026-12-29)** — v6 재심사 58.9/80 이후: ① **무료 함정 교차 분석 `/free-traps/`** — 월 $0 표기 15개 플랜 전수 표(무료가 끝나는 지점·기본/바이럴 청구액·공식 조건)·갱신가 반전 9개·팀원 5명 좌석 반전(51/55)·요청 수 명시 4개·AI 답변 30편 대조. 첫 화면 「v7 무료 함정」 카드 3종 추가. ② **첫 화면 「다시 오는 이유」 바** — 전표 바로 아래에 저장함·분기 점검 `.ics`·주간 변동 링크 3개. ③ **README 최상단 시각 자료** — 실제 캡처 8장(`screens/`)·디자인 실측 표·3줄 로컬 실행·검증 안내. ④ **`/design/` 갤러리 15장** · 첫 화면 실측 좌표를 `design-metrics.json`에 기록.

**v6 업그레이드(2026-12-28)** — v5 재심사 60.6/80 이후: ① **내 조건·청구서 저장함 + 이전 저장본과 차액 비교**(`localStorage`, 새로고침·재방문 뒤에도 유지, 저장 시각 표시·삭제·조건 불러오기, 최대 10개) — 플랜을 고르고 저장하면 조건이 바뀔 때마다 같은 플랜의 월 청구액 차액(예: 닷홈 무료 5,455원 → 바이럴 11,901원, +6,446원)을 보여 줍니다. ② **분기별 요금 점검 리마인더 `.ics`** — 가장 최근 저장본(없으면 지금 조건)의 조건·예상 금액을 메모에 담아 브라우저에서 바로 생성(서버·이메일 수집 0). ③ **첫 화면에 대상·시점 명시** — "첫 사이드 프로젝트·가게 홈페이지를 무료 호스팅에 올리기 전날, 1인 개발자·예비 창업자의 청구서" + 「바이럴 스트레스 테스트」 정체성(발견 카드·전용 링크). ④ **첫 화면 실측 보드 순서** — GenRank API v2 주간 순위 변동·반전 지수 먼저, AI 답변 30편 키워드 집계는 참고 블록으로. ⑤ **README 상단·데이터 섹션에 GenRank API v2 호출 경로 표 + `Authorization: Bearer` 직접 명시**.

**v4 업그레이드(2026-12-26)** — v3 재심사 59.5/80(+5.2) 피드백 반영: ① **첫 화면(`/`)에 실측 보드 직접 노출** — 「AI 답변 30편 해부」 4단 깔때기(`'무료'` 19/30 → GB 8/30 → 초과기준 2/30 → 운영보안 1/30) + 실제 AI 근거 인용 2개(100자 이내) + 「주간 순위 변동 2026-51→52」 미니 보드(닷홈 18→8 (+10) · Oracle Cloud 20→15 (+5) · Gabia 3→10 (-7) · Vercel 6→밖 + 매주 월 07:00 `.ics`) + 「반전 지수」 요약 바(GitHub Pages +47 · Vercel +19 vs Gabia −17 · Cafe24 −8) ② **README·`/sources/`에 GenRank API v2 실제 호출 경로와 인증 헤더 표기**(`Authorization: Bearer <GENRANK_API_KEY>`, 키 값 없음) ③ **시연 영상 v3**(`downloads/deploy_bill_demo_60s_v3.mp4` — 로컬 v4 화면으로 다시 촬영, 60초 1080p, 자체 합성 BGM·무내레이션).

**v3 업그레이드(2026-12-26)** — GenRank 1차 심사 54.3/80 이후: ① **AI 답변 30편 해부 `/audit/`** (원문 30편 키워드 카운트 — `'무료'` 19편 · `'무료'+GB` 8편 · `GB+초과기준` 2편 · 운영 보안 1편) ② **모바일 실측 증거 패키지 + 상태 체험 `/design/`** (스크린샷 13장 · 320~1440px 가로 넘침 0 · 최소 글꼴 11px · 터치 대상 44px) ③ **다음 동작 키트 `/kit/`** (보안 헤더 설정 4종 복사·다운로드 · `.md` 결재 보고서 · 공유 카드 PNG 1080×1350 · 조건 공유 URL) ④ **주간 변동 보드 `/weekly/`** (9주 추이에서 전주 대비 급등·급락 · 지난 방문 스냅샷 · `.ics` 2종) ⑤ **반전 지수 `/reversal/`** + **바이럴 폭탄 청구서 `/traffic/viral-100k/`**.

## 한눈에

- **v7 교차 발견 1줄**: 공개 요금표에 월 $0로 적힌 15개 플랜 중 기본 조건(97.7GB)에서 실제 0원은 9개, 6개는 1,653~20,766원 — 무료 한도가 끝나는 첫 지점은 GCP Always Free 512회(1GB) → Render 2,560회(5GB) → 닷홈 무료 7,680회(15GB), 갱신은 IONOS Plus 14.00배($1→$14, 1,494→20,918원). 출처: GenRank.com(순위) · 공개 요금표 2026-12-24~25 확인.
- **실제 데이터 발견 1줄**: GenRank API v2 응답 원문 30편 중 AI는 19편에서 '무료'라 했지만 같은 답변에 GB 숫자까지 말한 답변은 8편, '넘으면' 기준은 2편, 운영 보안 항목은 1편뿐 — 같은 주 순위는 닷홈 18→8위(+10) 급등, AI 순위와 내 조건 청구액의 반전 지수는 GitHub Pages +47 · Gabia −17이 가장 큽니다 (2026-52주 · 2026-12-20 측정 · 방법론 v7.2 · 출처: GenRank.com).
- **라이브**: https://kgyumin.github.io/deploy-bill/ · **소스**: https://github.com/kgyumin/deploy-bill

### GenRank API v2 호출 경로 (README 상단 요약 — `scripts/fetch_genrank.mjs`가 실제로 부르는 것)

- **Base URL**: `https://www.genrank.com/api/v2` · `GET` 읽기 전용 · 모든 요청에 `language=ko` 자동 부착
- **인증 헤더**: **`Authorization: Bearer <GENRANK_API_KEY>`** (`X-API-Key` 헤더는 쓰지 않습니다. 키 값은 저장소·화면·문서 어디에도 없고 실행 시 환경변수 또는 로컬 `.env`·GitHub Actions Secret에서만 읽습니다) · `Accept: application/json` · 요청 간 2초 간격, `429`를 받으면 `Retry-After`초 대기 후 최대 3회 재시도
- **수집 결과**: 2026-12-26 실행해 2026-52 스냅샷을 API v2 응답으로 받았습니다(`meta.fetchedVia="api-v2"`, `apiSynced=true`, 호출 19회 모두 HTTP 200). 같은 경로 표는 사이트 [`/sources/`](https://kgyumin.github.io/deploy-bill/sources/)에도 있습니다.

| # | 실제 호출 경로 (`GET https://www.genrank.com/api/v2` + …) | 쓰임 |
|---|---|---|
| 1 | `/runs?weeks=8&language=ko` | 완료된 최신 측정 주차 확인(2026-52) |
| 2 | `/methodology?language=ko` | 방법론 버전(v7.2) |
| 3 | `/models?language=ko` | AI 패널 6곳(가중치·이름) |
| 4 | `/categories/services-hosting?language=ko` | 카테고리 이름·질문·브랜드 수 |
| 5 | `/categories/services-hosting/questions?limit=100&language=ko` | 질문 5개 우선순위 점수 |
| 6 | `/categories/services-hosting/rankings?limit=100&language=ko` | 카테고리 순위·점수·이전 주 순위 |
| 7 | `/categories/services-hosting/history?weeks=9&top=15&language=ko` | 9주 카테고리 순위 추이 → 주간 변동 보드·반전 지수 |
| 8 | `/categories/services-hosting/matrix?limit=50&language=ko` | AI 서비스별 언급 수(최근 4주) |
| 9 | `/categories/services-hosting/citations?limit=20&urls=3&language=ko` | 카테고리 답변이 인용한 출처 |
| 10 | `/questions/{slug}/results?language=ko` ×5 | 질문별 AI 답변 원문 → `answerAudit` 파생 카운트·≤100자 인용 |
| 11 | `/questions/{slug}/history?weeks=9&language=ko` ×5 | 질문 주별·모델별 언급·순위 → 질문 점수·95% 신뢰구간 |

질문 slug 5개: `hosting-best-general-2` · `hosting-best-general-3` · `web-hosting-providers-ko` · `hosting-choose-general` · `hosting-best-general`. 전체 요청·응답 표와 주간 갱신 절차는 아래 「3. 데이터 구조와 주간 갱신」에 있습니다.

### 라이브 경로

| 경로 | 화면 |
|---|---|
| [`/`](https://kgyumin.github.io/deploy-bill/) | 첫 화면 — 히어로(누가·언제: 첫 배포 전날 1인 개발자·예비 창업자) → **월 청구액 전표·「다시 오는 이유」 바(저장함·분기 점검 .ics·주간 변동)·빠른 프리셋(바이럴 하루 5만 명)·계산기** → **v7 무료 함정** 교차 발견 3종 + 청구액 격차 → 실측 보드(GenRank API v2 주간 변동·반전 지수 → AI 답변 30편 해부 참고) → 발견 00~04 |
| [`/free-traps/`](https://kgyumin.github.io/deploy-bill/free-traps/) | **v7 무료 함정 전수 표** — 월 $0 표기 15개 플랜(기본 0원 9·유료 6) · 무료 한도가 끝나는 지점 11개(TOP 3: 512·2,560·7,680회) · 팀원 5명 좌석 반전 51/55 · 요청 수 명시 4개 · 갱신가 반전 9개(IONOS Plus 14.00배) · AI 답변 30편 대조 |
| [`/calc/`](https://kgyumin.github.io/deploy-bill/calc/) | 내 조건 계산기 — 조건 `localStorage` 자동 저장 · **내 조건·청구서 저장함(이전 저장본과 차액 비교·삭제·조건 불러오기)** · **분기별 요금 점검 `.ics`** |
| [`/audit/`](https://kgyumin.github.io/deploy-bill/audit/) | AI 답변 30편 해부 — 19/30 → 8/30 → 2/30 → 1/30 · 질문×지표 표 · 100자 이내 근거 인용 9개 · 규칙과 한계 |
| [`/weekly/`](https://kgyumin.github.io/deploy-bill/weekly/) | 주간 순위 변동 2026-51→52 · 질문별 변동 · 지난 방문 비교 · `.ics` 2종 |
| [`/reversal/`](https://kgyumin.github.io/deploy-bill/reversal/) | 반전 지수 — AI 순위 vs 내 조건 월 청구액 순위 |
| [`/kit/`](https://kgyumin.github.io/deploy-bill/kit/) | 다음 동작 키트 — 보안 헤더 4종 · `.md` 결재 보고서 · 공유 카드 PNG · 조건 URL |
| [`/traffic/viral-100k/`](https://kgyumin.github.io/deploy-bill/traffic/viral-100k/) | 바이럴 하루 5만 명 — 무료 3곳 차단 · Cloudflare Pages 0원 · 이 사이트 97.7% 자기참조 |
| [`/sources/`](https://kgyumin.github.io/deploy-bill/sources/) | 출처·기준일 + **GenRank API v2 호출 경로 표**(`Authorization: Bearer`, 키 값 없음) |
| [`/design/`](https://kgyumin.github.io/deploy-bill/design/) | 모바일 실측 — 390×844 스크린샷 15장(저장함·차액 비교·v7 무료 함정 포함) · 320~1440px 가로 넘침 0 · 최소 글꼴 11px · 44px 터치 대상 · 전 페이지 메타 표 |

### 실행 · 테스트 (Node 22 · 3줄 실행은 위 참고)

```bash
npm test          # 66/66 통과 — 계산 15 · 호스팅 5 · 답변 해부 7 · 주간 6 · 반전 4 · 키트 4 · 첫 화면 실측 8 · 저장함·차액 비교·.ics 7 · 무료 함정·v7 교차 10
SITE_URL=https://kgyumin.github.io BASE_PATH=/deploy-bill npm run build   # astro build → meta-table → verify PASS
BASE_PATH=/deploy-bill python3 scripts/measure.py   # Playwright 실측 + screens/·design 갤러리 + downloads/deploy_bill_v7_*.png
```

- 390×844 갤러리 15장 + 320·430 대조 2장: [`docs/screens/`](docs/screens/)·[`public/screens/`](public/screens/) · 웹 갤러리 [`/design/`](https://kgyumin.github.io/deploy-bill/design/) · README 대표 8장: [`screens/`](screens/).
- `npm run build`를 로컬 기본값(`site=https://deploy-bill.github.io`, `base=/`)으로 실행해도 그대로 PASS합니다. GitHub Pages용은 `SITE_URL=https://kgyumin.github.io BASE_PATH=/deploy-bill`을 붙입니다. 캡처·실측 스크립트 `scripts/measure.py`는 Playwright Chromium(Python)이 필요합니다.

---

## 1. 무엇을 계산하나

| 기능 | 주소 | 내용 |
|---|---|---|
| 메인 계산기 | `/` | 기본 시나리오(월 방문 5만·2MB = 97.7GB·DB 없음·1인)가 미리 계산된 전표 + 실시간 계산기 |
| 내 조건 계산기 | `/calc/` | 방문(로그 슬라이더)·페이지 MB·스토리지·DB·팀원·카드 수수료·첫 결제/갱신가·부가세 10%·설치비. 조건은 localStorage 저장 |
| **내 조건·청구서 저장함 (v6)** | `/`, `/calc/` | `localStorage`에 조건+고른 플랜의 월 청구액 스냅샷 저장(최대 10개·저장 시각·삭제·조건 불러오기). 직전 저장본과 차액 비교(예: 닷홈 무료 5,455원 → 바이럴 11,901원 +6,446원) · **분기별 요금 점검 `.ics`**(저장 조건·예상 금액을 메모에 담은 캘린더 파일을 브라우저에서 생성, 이메일·연락처 수집 0) |
| 호스팅 20곳 | `/host/`, `/host/{id}/` | GenRank 순위 + 공개 요금표(19곳 전체 확인 + Cafe24 최저가만) + 기본 시나리오 청구액 + 직접 할 보안 항목 + 주의점 |
| GenRank 질문 5개 | `/q/`, `/q/{slug}/` | 순위 10곳·AI 6곳 답변(가중치·1순위·언급·인용 출처)·9주 추이·질문별 요금 연결 |
| 카테고리 허브 | `/c/services-hosting/` | 상위 20+5곳, AI별 언급 수, 9주 추이, 인용 출처 |
| 상황별 시나리오 | `/stack/{contest-demo,static-blog,api-db-sideproject,small-shop,team-service}/` | 5가지 순간의 월 청구액 |
| 트래픽 구간 | `/traffic/{10gb,100gb,1tb}/` | 트래픽이 늘 때 무료 한도가 어디서 끝나는지 |
| 1:1 비교 | `/vs/`, `/vs/{6쌍}/` | 조건별 승자 + 트래픽이 늘 때 우열이 뒤집히는 지점 |
| 보안 12항목 | `/ops/` | 인터랙티브 체크 + 남은 리스크 요약(높음/중간, 가중치) |
| 측정 스냅샷 | `/week/2026-52/` | 2026-52주 고정 스냅샷(과거 주 비교용) |
| 출처·방법 | `/sources/`, `/method/` | 요금표 URL·확인일·환율·계산 가정·하지 않는 것 |
| 상태 화면 | `/states/{empty,slow,error,stale}/` | 빈 결과·느림·API 오류(429/Retry-After)·스테일 스냅샷 안내 (+ 계산기 화면 인라인 상태 체험 토글) |
| **AI 답변 30편 해부** | `/audit/` | GenRank API v2 질문 5개 응답 원문 30편을 빌드 타임에 키워드로 센 파생 카운트(`'무료'` 19 · `'무료'+GB` 8 · `GB+초과기준` 2 · 운영 보안 1) · 질문×지표 표 · ≤100자 근거 인용 카드 · 규칙·한계(문맥 미검증, '블로그' 오탐 방지, Vercel 0/30의 범위 명시) |
| **디자인·모바일 실측** | `/design/` | 팔레트 토큰과 WCAG 대비비 · 활자 스케일 · 컴포넌트 해부 · 390×844 스크린샷 갤러리 · 320·360·390·412·430·1440px 실측 표(가로 넘침 0·최소 글꼴 11px·44px 터치 대상 0·콘솔 오류 0) · 흔한 AI 디자인 금지 6요소 0건 · 전 페이지 메타 표(빌드 자동 생성) |
| **다음 동작 키트** | `/kit/`, `/kit/files/*` | `vercel.json` · `_headers`(Netlify·Cloudflare Pages) · `netlify.toml` · `nginx-security-headers.conf` 복사·파일 다운로드 + GitHub Pages 헤더 제약·대안 · `.md` 결재 보고서(기본 정적 `/reports/deploy-bill-default.md` + 계산기에서 현재 조건 생성) · 공유 카드 PNG 1080×1350(Canvas) · 조건 공유 URL `?v=…` |
| **주간 변동 보드** | `/weekly/` | 스냅샷 9주 추이에서 2026-51→2026-52 변동(닷홈 18→8위 +10 · Oracle Cloud 20→15위 +5 · Vercel '저렴한 클라우드 서버' 6→밖) · 질문 5개별 변동 · 청구 맥락 · 지난 방문 스냅샷(localStorage) 대비 배지 · 캘린더 `.ics` 2종(`/downloads/genrank-weekly-reminder.ics`·`monthly-limit-check.ics`) |
| **반전 지수** | `/reversal/` | AI 카테고리 순위 − 본 사이트 20곳 중 월 청구액 순위: GitHub Pages +47 · Railway +37 · Fly.io +26 · Netlify +23 · Vercel +19 · Cloudflare +14 ↔ Gabia −17 · GCP −13 · Hostinger −10 · Cafe24 −8 (바이럴 조건 나란히) |
| **바이럴 폭탄 청구서** | `/traffic/viral-100k/` | 바이럴 하루 5만 명(월 10만 방문·195.3GB): 무료 차단 3곳(Azure Static Web Apps Free·GitHub Pages·Vercel Hobby) vs Cloudflare Pages 0원 vs 닷홈 무료 11,901원 · 자기참조 훅 "이 사이트도 GitHub Pages Free 위, 기본 조건 97.7% — 이 사이트가 먼저 차단되는 쪽" |
| **v7 무료 함정** | `/free-traps/` | 월 $0 표기 15개 플랜 전수 표(기본 조건 실제 0원 9개·유료 6개=1,653~20,766원) · 무료 한도가 끝나는 지점 11개(GCP 512회→Render 2,560회→닷홈 7,680회 · 100GB 3곳 51,200회 차단) · 팀원 5명 51/55 좌석 초과 · 요청 수 명시 4개 · 갱신가 반전 9개(IONOS Plus 14.00배) · AI 답변 30편 vs 공개 요금표 대조 |
| 404 | `/404.html` | noindex |

합계: **정적 HTML 61쪽**(색인 대상 60쪽 + 404) + 동적 OG PNG 61장 (`/og/{slug}.png`, 빌드 시 satori+sharp 생성) + `sitemap-index.xml`(60 URL) + `robots.txt` + 정적 산출물(`/reports/deploy-bill-default.md`, `/kit/files/*` 4종, `/downloads/*.ics` 2종, `/screens/*.png` 17장(390×844 15장 + 대조 2장), `/pages-meta.json`).

---

## 2. 실행·빌드

Node 22 기준 (Astro 5.18 · TypeScript).

```bash
cd projects/deploy-bill
npm ci
npm test          # 계산 엔진 15 + 호스팅 데이터 5 + 답변 해부 7 + 주간 변동 6 + 반전 지수 4 + 키트 4 + 첫 화면 실측 8 + 저장함·차액 비교·.ics 7 + 무료 함정·v7 교차 10 = 66개 (node --experimental-strip-types --test)
npm run dev       # http://localhost:4321
npm run build     # astro build → scripts/meta-table.mjs(/design/ 전 페이지 메타 표) → scripts/verify.mjs
npm run preview   # http://127.0.0.1:4321  (dist/ 정적 프리뷰)

# 모바일·데스크톱 실측 + 스크린샷 (Playwright Chromium · Python)
BASE_PATH=/deploy-bill python3 scripts/measure.py   # → src/data/design-metrics.json · public/screens/ · docs/screens/ · screens/ · downloads/deploy_bill_v7_*.png (v6 저장함 실동작 + v7 확인 포함)
```

- `npm run build` 마지막에 `scripts/verify.mjs`가 돌면서 페이지 수·sitemap·첫 HTML 핵심 숫자·고유 title/description·og:image 파일·깨진 링크·`grk_` 키 패턴 0건·CSS gradient 0건을 검사합니다. 실패 시 exit 1.
- `scripts/localhost-shim.cjs`는 `/etc/hosts`가 없는 샌드박스에서 Vite가 `localhost` DNS 조회로 죽지 않게 하는 보정입니다(일반 환경에서는 동작 동일). npm 스크립트에 `NODE_OPTIONS="--require ./scripts/localhost-shim.cjs"`로 연결되어 있습니다.
- GitHub Pages(프로젝트 페이지) 배포용 환경변수: `SITE_URL=https://<user>.github.io`, `BASE_PATH=/<repo>`. 기본값은 `site=https://deploy-bill.github.io`, `base=/`(로컬 프리뷰용).
- 외부 서비스·유료 API·UI 라이브러리 없음. 글꼴은 `@fontsource/ibm-plex-sans-kr`·`@fontsource/ibm-plex-mono`(OFL) 자체 호스팅, 외부 이미지 0건.

---

## 3. 데이터 구조와 주간 갱신

```
src/data/
  snapshot-2026-52.json   # GenRank.com 2026-52 스냅샷 (GenRank API v2로 2026-12-26 수집, apiSynced=true, fetchedVia=api-v2) + answerAudit(응답 원문 30편 파생 카운트·≤100자 인용만, 원문 미저장)
  current.json            # 현재 스냅샷 포인터 + stale 여부/문구
  hosts.json              # 호스팅 20곳 공개 요금표 (sourceUrl·checkedAt·pricingStatus·plans)
  fx.json                 # 환율 스냅샷 (1 USD=1,338.19원 / 1 EUR=1,428.93원, 2026-12-24 09:02 KST)
  ops-checklist.json      # 보안 12항목 + 유형별 '내 몫'(selfOpsByType) 매핑
```

- **CORS 우회**: GenRank API는 CORS 헤더가 없으므로 브라우저에서 절대 호출하지 않습니다. 데이터는 빌드 시점 JSON 스냅샷(`src/data/`)이고, 화면은 정적 HTML로 렌더됩니다. 클라이언트 JS는 계산과 localStorage만 다룹니다.
- **답변 해부(answerAudit)**: `scripts/fetch_genrank.mjs`가 `/questions/{slug}/results`의 응답 원문(`response_text`) 30편을 수집 시점에 `scripts/audit-rules.mjs` 규칙으로 세어 파생 카운트(`metrics`·`subKeywords`·`perQuestion`)와 100자 이내 근거 인용(`evidence`)만 스냅샷에 넣습니다. 원문 전체는 저장·커밋·배포하지 않습니다. 규칙은 `tests/audit.test.ts`로 고정(무료 19 · 무료+GB 8 · GB+초과기준 2 · 운영보안 1 · Vercel 본문 0 · GitHub Pages 1 · Cloudflare Pages 3).
- **API 키 노출 0**: `GENRANK_API_KEY`는 `scripts/fetch_genrank.mjs`가 실행될 때 환경변수(또는 로컬 `.env`)에서만 읽습니다. 스크립트는 응답을 필드 화이트리스트로 정규화하고 `authorization/api_key/token/secret` 키와 `grk_` 패턴을 제거합니다. `.env.example` 외에 키 리터럴 0건, `dist/` 전체 `grk_` 0건(verify 자동 검사).
- **주간 갱신**: `.github/workflows-template/weekly-snapshot.yml`(→ `.github/workflows/`에 복사해 사용) — 매주 **월요일 06:30 KST**(`cron: '30 21 * * 0'`, 일요일 00:00 KST 측정 완료 후·일요일 일일 한도 회피) ① `GET /runs`로 새 완료 주차 확인 ② 새 주차가 있으면 질문 5개 등 재수집 ③ `src/data/snapshot-YYYY-WW.json` 저장·`current.json` 갱신 ④ 키 패턴 grep 가드 ⑤ 변경 시 커밋·푸시 ⑥ `npm run build` 검증. 실패하면 이전 스냅샷 유지 + `current.json.stale=true` → 화면 상단 스테일 배지(예시: `/states/stale/`).
- 수동 실행: `GENRANK_API_KEY=grk_... node scripts/fetch_genrank.mjs [--dry-run] [--force] [--out src/data]`. 429를 받으면 `Retry-After`초 대기 후 최대 3회 재시도(즉시 재시도 없음), 요청 간 2초 간격.
- `deploy.yml`은 `main` 푸시 시 `npm test → npm run build → GitHub Pages 배포`, `ci.yml`은 PR 빌드 검증입니다. (현재 공개 배포는 `gh-pages` 브랜치의 정적 산출물로 서빙됩니다.)

### 쓴 GenRank API 경로 — `scripts/fetch_genrank.mjs` 코드에서 직접 확인 (API v2)

**요청 형식 (스크립트의 `apiGet` 함수 기준)**

| 항목 | 실제 값 |
|---|---|
| Base URL | `https://www.genrank.com/api/v2` |
| 메서드 | `GET` (읽기 전용) |
| **인증 헤더** | **`Authorization: Bearer <GENRANK_API_KEY>`** — 스크립트에 `X-API-Key` 헤더는 없습니다. 키 값은 여기·저장소·화면 어디에도 적지 않고 환경변수(또는 로컬 `.env`, GitHub Actions Secret)에서만 읽습니다 |
| 공통 헤더 | `Accept: application/json` · `User-Agent: deploy-bill-snapshot/0.1 (+https://www.genrank.com/ko-kr/contest)` |
| 공통 쿼리 | 모든 요청 URL 끝에 `language=ko` 자동 부착 (`?`가 있으면 `&language=ko`) |
| 속도 제한 | 요청 사이 2초 간격 · `429`를 받으면 `Retry-After`초 대기 후 최대 3회 재시도(응답 헤더가 없으면 30초×시도 횟수) |
| 비밀값 처리 | 응답에서 `authorization`·`api_key`·`token`·`secret` 키 제거, `grk_…` 문자열 `[redacted]` 치환 후 저장 |

**실제로 호출하는 경로 전부 (2026-12-26 2026-52 스냅샷 수집, 19회 호출 모두 HTTP 200)**

| 실제 요청 URL 패턴 | 파라미터 | 쓰임 |
|---|---|---|
| `GET https://www.genrank.com/api/v2/runs?weeks=8&language=ko` | `weeks=8` | 완료된 최신 측정 주차(`week_start`) 확인 → 에디션 라벨(2026-52) |
| `GET https://www.genrank.com/api/v2/methodology?language=ko` | — | 현재 방법론 버전(v7.2) |
| `GET https://www.genrank.com/api/v2/models?language=ko` | — | AI 패널 6곳(가중치·이름) |
| `GET https://www.genrank.com/api/v2/categories/services-hosting?language=ko` | — | 카테고리 이름·질문·브랜드 수 |
| `GET https://www.genrank.com/api/v2/categories/services-hosting/questions?limit=100&language=ko` | `limit=100` | 질문 5개 우선순위 점수(`rank.score`) |
| `GET https://www.genrank.com/api/v2/categories/services-hosting/rankings?limit=100&language=ko` | `limit=100` | 카테고리 순위·점수·이전 주 순위 |
| `GET https://www.genrank.com/api/v2/categories/services-hosting/history?weeks=9&top=15&language=ko` | `weeks=9`, `top=15` | 9주 카테고리 순위 추이 → 주간 변동 보드·반전 지수 |
| `GET https://www.genrank.com/api/v2/categories/services-hosting/matrix?limit=50&language=ko` | `limit=50` | AI 서비스별 언급 수(최근 4주) |
| `GET https://www.genrank.com/api/v2/categories/services-hosting/citations?limit=20&urls=3&language=ko` | `limit=20`, `urls=3` | 카테고리 답변이 인용한 출처 |
| `GET https://www.genrank.com/api/v2/questions/{slug}/results?language=ko` ×5 | 질문 slug 5개 | 질문별 AI 답변 원문 → `answerAudit` 파생 카운트·≤100자 인용 |
| `GET https://www.genrank.com/api/v2/questions/{slug}/history?weeks=9&language=ko` ×5 | 질문 slug 5개, `weeks=9` | 질문 주별·모델별 언급·순위 → 질문 점수·95% 신뢰구간·주별 추이 |

질문 slug 5개: `hosting-best-general-2` · `hosting-best-general-3` · `web-hosting-providers-ko` · `hosting-choose-general` · `hosting-best-general`. `/entities/{id}/overview`는 설계 메모에만 있고 이 스크립트가 호출하지 않습니다(브랜드 페이지는 스냅샷의 원문 링크로 대체). 같은 경로·인증 헤더 표는 사이트 [`/sources/`](https://kgyumin.github.io/deploy-bill/sources/)에도 있습니다.

> 2026-12-26 `GENRANK_API_KEY`로 `scripts/fetch_genrank.mjs --force`를 실행해 2026-52 스냅샷을 **GenRank API v2 응답으로 다시 받았습니다**(`meta.fetchedVia="api-v2"`, `apiSynced=true`, API 호출 19회 모두 HTTP 200). 화면 상단의 "공개 페이지 스냅샷" 안내는 자동으로 사라집니다. 질문 점수·95% 신뢰구간·질문 주별 순위는 API가 파생값을 주지 않아, 질문별 history의 주별·모델별 언급·순위에 GenRank 공개 방법론 산식(S = [1/(1+log10 r)] × w × 100, CI = 1.96 × sqrt(Σ w² s² / n) × 100)을 적용해 계산합니다 — 카테고리 순위·9주 카테고리 추이·AI 서비스별 언급 수·카테고리 인용 출처·질문 상위 10곳(점수·언급 수·신뢰구간)은 공개 페이지 수집본과 값이 일치함을 확인했습니다.

---

## 4. 데이터 출처 (GenRank 스냅샷 2026-12-24 · 호스팅 요금 확인일 2026-12-24~25)

### GenRank.com (2026-52 · 2026-12-20 측정 · 방법론 v7.2)
- 카테고리: https://www.genrank.com/ko-kr/c/services-hosting · 에디션 고정: `/ko-kr/w/2026-52/c/services-hosting`
- 질문: `/ko-kr/q/hosting-best-general-2`, `/hosting-best-general-3`, `/web-hosting-providers-ko`, `/hosting-choose-general`, `/hosting-best-general`
- 브랜드 원문 예: `/ko-kr/e/cafe24`, `/ko-kr/e/hostinger-2`, `/ko-kr/e/vercel-2`
- 이용약관에 따라 지수 전체를 재배포하지 않고 질문 5개·상위 브랜드·파생 계산 결과만 게시합니다.

### 호스팅 공개 요금표 (`src/data/hosts.json`, `pricingStatus=verified` 19곳 + `partial` 1곳(Cafe24) + `unverified` 0곳 — 확인일 2026-12-24~25)

| 호스팅 | 확인한 공개 가격 | 출처 URL |
|---|---|---|
| Vercel | Hobby $0 (100GB·CDN 100만) / Pro $20·월(정가 $25) · FDT $0.15/GB | vercel.com/pricing · vercel.com/docs/pricing/networking |
| Netlify | Free $0(300크레딧) / Personal $9(1,000크레딧) / Pro $20(3,000크레딧) | netlify.com/pricing |
| Cloudflare Pages | 정적 자산 요청 무료·무제한 / Workers Paid $5·월(1,000만 요청+$0.30/M) | developers.cloudflare.com/pages/functions/pricing · /workers/platform/pricing |
| GitHub Pages | 무료 · 월 100GB 소프트 한도 · 1GB 사이트 · 상업 거래/SaaS 금지 | docs.github.com/…/github-pages-limits |
| Cafe24 | 뉴아우토반 호스팅 450원/월~ (상세 사양 미수집 = partial) | hosting.cafe24.com |
| Hostinger | Premium $2.99(갱신 $10.99) / Unlimited $3.99→$16.99 / Pro $7.99→$25.99 (48개월 선불) | hostinger.com/pricing |
| Dothome | 무료 0원(500MB·15GB) / 1.5G 900원 / 5G 4,500원 / 10G 9,000원 / 무제한 27,000원 · 트래픽 50GB당 3,000원 | dothome.co.kr/web/product/price.php |
| Gabia | 베이직 4,950원(30GB) / 스탠더드 16,500원(180GB) / 베이직 무제한 10,450원 / 프리미엄 무제한 55,000원 · 설치비 11,000원 | webhosting.gabia.com/service |
| Vultr | Cloud Compute Burst $2.50/월~ | vultr.com/pricing/compute |
| DigitalOcean | Basic 512MiB $4 / 1GiB $6 / 2GiB $12 (500GB/1TB/2TB 전송) | digitalocean.com/pricing/droplets |
| Oracle Cloud | Always Free: AMD 마이크로 2대 + Ampere A1 2 OCPU·12GB (1,500 OCPUh·9,000GBh/월) | docs.oracle.com/…/Always_Free_Resources.htm |
| Hetzner | Cloud Regular €5.49/월~ (VAT 별도) | hetzner.com/cloud |
| **IONOS** | Essential $4(갱신 $8) / Starter $6(→$10) / Plus $1(→$14) / Ultimate $10(→$18) · 1년 약정 · 트래픽 무제한 표기 · NVMe 100~500GB | ionos.com/hosting/web-hosting |
| **AWS** | Free plan $0(신규 6개월·최대 $200 크레딧) · Lightsail IPv6 전용 512MB $3.50 / 512MB $5 / 1GB $7 / 2GB $12 (1·2·3TB) · 초과 $0.13/GB(서울)·$0.09/GB(미국) | aws.amazon.com/lightsail/pricing · aws.amazon.com/free |
| **GCP** | Always Free e2-micro $0(미국 3개 리전·30GB 디스크·아웃바운드 1GB/월) · e2-micro 유료 $6.11/월(us-central1, $0.008376428/h) · 이그레스 $0.12~$0.19/GiB(Premium) / Standard 200GiB 무료 후 $0.085/GiB | cloud.google.com/free/docs/free-cloud-features · cloud.google.com/vpc/network-pricing |
| **Azure** | Static Web Apps Free $0(100GB·0.5GB·도메인 2) / Standard $9·앱 · App Service F1 Free $0 / B1 $13.14 · 아웃바운드 100GB/월 무료 후 아시아 $0.12/GB | azure.microsoft.com/…/app-service/static · /app-service/linux · /bandwidth |
| **NCP** | Micro-g1 13,000원/월(첫 1년 무료·1 vCPU·1GB·50GB) / Compact-g1 26,000원 / Standard-g2 85,120원 · 아웃바운드 20GB 무료 후 100원/GB · Public IP 4,032원/월 별도 (VAT 별도) | ncloud.com/product/compute/server |
| **Render** | Static Site·Web Service Free $0(750 인스턴스 시간·15분 슬립) / 컴퓨트 $7(512MB)·$25(2GB) / 대역폭 Hobby 5GB 포함 후 $0.15/GB / Pro 워크스페이스 $25(팀 좌석 무제한) | render.com/pricing · render.com/docs/free |
| **Railway** | Free $0(월 $5 크레딧) / Hobby $5 최소 사용 / Pro $20 최소 사용(좌석 무제한) · Egress $0.05/GB · 메모리 $10/GB·월 · CPU $20/vCPU·월 | railway.com/pricing |
| **Fly.io** | Free $0(개인 조직·월 $5 사용량) / Developer $0(실비) / Team $250($150 사용량 포함) · shared-cpu-1x 256MB $2.19·512MB $3.69 / 1GB $6.70 · 아웃바운드 $0.04/GB(아시아)·$0.02/GB(북미·유럽) | fly.io/docs/about/pricing |

**가격 미수집(unverified)은 0곳** — 2026-12-25에 IONOS·AWS·GCP·Azure·NCP·Render·Railway·Fly.io 8곳을 공식 요금표에서 직접 확인해 채웠습니다. 화면(호스팅 목록·출처 페이지)의 잔존 문구 `스냅샷 예시 / API 연동 예정`은 `가격 미수집`으로 정리했고 `verify.mjs`가 잔존 0건을 검사합니다. 공식 페이지에 명시되지 않은 항목은 추측하지 않고 각 플랜 `overage.note`·`notes`에 “페이지에 표기 없음/확인 필요”로 남겼습니다(예: EC2 등 AWS 종량제 세부 단가, GCP 서울 리전 단가, IONOS 설치비 표기 없음, Cafe24 상세 사양).
- 사용량 크레딧 기반 플랜(Railway Free/Hobby/Pro, Fly.io Free/Team)의 `included.bandwidthGB`는 공식 “포함 GB”가 아니라 **크레딧을 아웃바운드 단가로 환산한 간이 기준**입니다(예: Railway $5 ÷ $0.05 = 100GB, Fly.io ($5−$2.19) ÷ $0.04 ≈ 70GB). 각 플랜 note에 환산식을 적어 두었습니다.

### 기타
- 환율: ExchangeRate-API open endpoint (`open.er-api.com/v6/latest/USD`, 2026-12-24 00:02 UTC = 09:02 KST) — 1 USD=1,338.19원, 1 EUR=1,428.93원
- 보안 12항목: 운영 보안 실무 기준 — 로그 보관 서버 TLS·상호 인증서·방화벽·보관 기간 정책, 의존성 전수 조사, 운영 배포 승인 통제·자동 롤백, 보안 체계 재구축, 개인정보 가림·수집 최소화

---

## 5. 계산 가정과 한계 (`src/lib/settle.ts`)

1. **월 대역폭** = 월 방문자 수 × 페이지당 전송량(MB) ÷ 1024 (1GB=1024MB).
2. **월 요금(원화)** = 요금 × 환율 × (1 + 카드 해외이용 수수료 ÷ 100). 국내 KRW 결제는 환율·수수료 없음. 해외 수수료 0/1.5/2.0% 선택(기본 1.5%).
3. **초과 요금** = max(0, 대역폭 − 포함 한도) × 초과 단가 × 환율. 초과 단가가 공개된 플랜만 계산합니다.
   - 소프트/차단형(GitHub Pages 100GB, Vercel Hobby 100GB, Netlify Free 300크레딧): 한도 초과 시 "한도 초과 — 이 플랜 안에선 못 버팀" 플래그, 금액은 0원으로 두지 않고 적합 후보에서 제외(정렬 시 뒤로).
   - 초과 단가 미공개(Gabia 베이직·DigitalOcean·Vultr 등): 금액을 지어내지 않고 "초과 단가 미공개" 플래그만 붙입니다.
4. **첫 달 설치비**(닷홈 5,000원·가비아 11,000원)는 토글(기본 포함)로 한 번 더하고, **부가세 10%**는 (월 요금+초과+설치비)에 곱해 더합니다(토글 가능).
5. **가격 기준**: 첫 결제(프로모션)와 갱신가 전환. Hostinger 48개월 선불가 vs 갱신가, Vercel Pro $20 vs 정가 $25.
6. **직접 해야 할 보안 항목 수**: 정적/관리형 PaaS 9개, 국내 공유호스팅 10개, VPS·클라우드 12개. 항목 정의는 `src/data/ops-checklist.json`, 유형 매핑은 `SELF_OPS_BY_TYPE`(settle.ts)과 `selfOpsByType`(JSON)이 동일합니다.
7. **정렬**: 적합 플랜 먼저, 월 청구액 오름차순. 같은 금액이면 ① 포함 트래픽·초과 단가가 공개된 쪽 → ② 트래픽 무제한(unmetered) → ③ 플랜 id 순.
8. **단위 테스트** `tests/settle.test.ts` (15개) + `tests/hosts.test.ts` (5개, 호스팅 20곳 요금 데이터 무결성) = **20개**: 97.66GB 대역폭, USD 환율·카드 수수료, 닷홈 무료 4,959원+부가세 496원=5,455원, Vercel Pro 27,165+2,717=29,882원, 설치비 첫 달/다음 달(6,490원 vs 990원), Hostinger 갱신가 3배 이상, 무료 한도 끝나는 방문 수(7,680회·51,200회), DB/좌석/스토리지 플래그, 초과 단가 미공개, 부가세 토글, 유형별 보안 항목 수, 정렬, 동액 시 트래픽 무제한 우선, 트래픽 증가 시 우열 역전, hosts.json 무결성(20곳·55플랜·미수집 0곳·공식 도메인 출처·핵심 요금 값).

**한계(정직하게 표시)**
- 공개 요금표는 실제 계약·우대(영세·중소)·프로모션·환율·세금에 따라 달라집니다. 환율·부가세·카드 수수료 계산은 세무·회계 자문이 아닙니다.
- 포함 트래픽이 공개되지 않은 플랜(Netlify 크레딧, Oracle 아웃바운드, Cafe24 사양, Vultr·Hetzner 포함량, Gabia 초과 단가, AWS Free plan)은 기본 요금만 반영하고 "포함 트래픽 미공개" 플래그를 띄웁니다.
- Railway·Fly.io의 사용량 크레딧 플랜은 크레딧을 아웃바운드 단가로 환산한 간이 기준(100% 아웃바운드 사용 가정)입니다 — 실제로는 메모리·CPU·볼륨·Machine 비용이 같은 크레딧에서 함께 차감됩니다.
- GenRank 순위 점수는 돈 계산에 직접 들어가지 않습니다. 순위는 후보를 고르는 입구이고 결과물은 청구액·보안 항목 수입니다.
- **답변 해부 카운트의 한계**: `/audit/`의 숫자는 응답 원문 30편에 키워드 정규식(`무료|free`, GB 숫자, `한도|초과|트래픽|limit|overage|bandwidth`, `방화벽|firewall|패치|2FA|MFA|모니터링|monitoring|로그 보관|롤백|rollback` 등)을 적용한 단순 카운트입니다. 문맥을 읽지 않으며 부정문도 잡힐 수 있습니다('블로그'의 '로그'는 먼저 지워 오탐 방지). **'Vercel 본문 0/30'은 이번 주 응답 원문 문자열 기준**이며 "AI가 Vercel을 안 부른다"는 뜻이 아닙니다 — GenRank 질문 페이지의 4주 집계에서는 '저렴한 클라우드 서버' 질문에 Vercel 9위·카테고리 27위입니다.
- **반전 지수·청구액 순위의 범위**: 청구액 순위는 이 사이트가 요금을 확인한 호스팅 20곳 중 '가장 싼 적합 플랜' 기준(같은 금액은 호스팅 이름 순), GenRank 카테고리 50위 밖은 51로 셉니다. Cafe24 495원은 '최저가만 확인' 플랜이라 상세 사양이 확인되면 순위가 바뀔 수 있습니다.
- **무료 함정(/free-traps/) 계산의 범위**: '무료 한도가 끝나는 지점'은 기본 페이지 무게 2MB 기준의 월 방문 수(포함 GB×1024÷2)이고, 포함 트래픽이 공개되지 않은 플랜(Netlify 300크레딧·Oracle·AWS Free plan)과 정적 무제한(Cloudflare Pages)은 순위에서 뺐습니다. '조건 없는 0원 4곳'의 약관 판정은 각 호스팅 공식 요금·약관 페이지에서 2026-12-24~25에 확인해 hosts.json notes·cautions에 적어 둔 문장만 근거로 했으며, 약관 원문 전체를 법률 검토한 것은 아닙니다. 팀원 5명·요청 수는 계산 엔진의 seats·requestsPerMonth 값 기준입니다.

---

## 6. 심사 항목 ↔ 화면/코드 대응표

| 심사 항목(각 10점) | 화면 | 코드·파일 |
|---|---|---|
| **독창성** — 감점 4형식(순위 대시보드·AI 추천 점검 리포트·AI별 비교·챗봇) 아님, 입력마다 결과가 다름, "이런 것도 되는구나" | **v7 무료 함정 교차 발견**: 공개 요금표 월 $0 표기 15개 중 기본 조건 0원 9개·유료 6개(1,653~20,766원) · 무료 한도 첫 지점 GCP 512회→Render 2,560회→닷홈 7,680회 · 갱신 IONOS Plus 14.00배 · 팀원 5명 51/55 좌석 초과 · AI 답변 30편 대조(`/free-traps/`) + **v4 첫 화면 실측 보드**: AI 답변 30편 해부 4단 깔때기(19→8→2→1) + 근거 인용 2개 · 주간 순위 변동 미니 보드 · 반전 지수 요약 바(GitHub Pages +47·Vercel +19 vs Gabia −17·Cafe24 −8) → 발견 00~04 · 조건 공유 URL `?v=…` | `src/pages/index.astro`, `src/pages/free-traps.astro`, `src/lib/free-traps.ts`, `src/lib/home-proof.ts`, `src/pages/audit.astro`, `src/pages/reversal.astro`, `src/pages/traffic/[slug].astro`, `src/lib/settle.ts` |
| **데이터의 새 쓰임** — 다른 데이터(가격·환율·VAT·영업일 대신 보안 노동) 결합, 핵심 결과가 GenRank 응답에서, 서비스 아니면 모르는 사실 | **v7 교차 분석 `/free-traps/`**: GenRank API v2 응답 30편의 '무료' 19편·갱신 13편·정적 무료 4곳 본문 언급(Cloudflare Pages 3·GitHub Pages 1·Vercel 0)을 공개 요금표 15개 플랜의 한도·초과단가·갱신가와 대조 → 무료가 끝나는 지점·갱신 배수·약관 조건 · **첫 화면(`/`)** 에 `answerAudit` 4수·근거 인용 2개·주간 변동·반전 지수 직접 노출 · 가격×환율×부가세×보안 항목 수 결합 | `src/data/snapshot-2026-52.json`(answerAudit), `src/data/hosts.json`, `src/lib/free-traps.ts`, `scripts/audit-rules.mjs`, `src/lib/home-proof.ts`, `src/lib/weekly.ts`, `src/lib/reversal.ts`, `src/lib/catalog.ts` |
| **사용자와 문제** — 한 순간·한 줄·설명 없이 첫 화면에서 사용·다시 찾아올 이유 | "첫 사이드 프로젝트·가게 홈페이지를 무료 호스팅에 올리기 전날, 1인 개발자·예비 창업자의 청구서" / **첫 화면 전표 바로 아래 「다시 오는 이유」 바** — 내 조건·청구서 저장함(재방문 차액 비교) · 분기별 요금 점검 `.ics` · 주간 요금 변동(매주 월 `.ics`) 링크 3개 / **첫 화면 주간 변동 미니 보드 + 매주 월 07:00 `.ics`** / **주간 변동 보드 `/weekly/`** · **지난 방문 스냅샷 대비 배지**(localStorage) · **캘린더 `.ics` 2종** · 상태 화면·`/week/2026-52/` | `index.astro`, `src/components/Calculator.astro`, `src/scripts/calc.ts`, `src/scripts/weekly.ts`, `src/pages/weekly.astro`, `public/downloads/*.ics` |
| **핵심 기능** — 실제 데이터로 의미 있는 결과, 입력에 따라 달라짐, 바로 할 일이 화면에서 이어짐 | 계산기 입력 → 55개 플랜 실시간 갱신 → **다음 동작 키트 `/kit/`**: 보안 헤더 설정 4종(`vercel.json`·`_headers`·`netlify.toml`·`nginx-security-headers.conf`) 복사·다운로드(GitHub Pages 제약 명시) · `.md` 결재 보고서 복사·다운로드(현재 조건·상위 5플랜·남은 보안 리스크) · **공유 카드 PNG 1080×1350** · **조건 공유 URL `?v=…`** 복사·복원 | `src/scripts/calc.ts`, `src/components/Calculator.astro`, `src/lib/report.ts`, `src/lib/kit-snippets.ts`, `src/pages/kit.astro`, `src/pages/reports/deploy-bill-default.md.ts`, `src/pages/kit/files/[file].ts` |
| **디자인과 만듦새** — 금지 AI 디자인 0, 서비스 전용 문구, 모바일 완성도 | 전표(영수증) 테마: 종이 #f4f1e8·먹색·입금 초록 하나, IBM Plex Sans KR/Mono 자체 호스팅, tabular-nums, 도장 "무료 한도 내"·"무료 한도 97.7% 소진". **README 최상단 실제 캡처 8장(`screens/` — 모바일 390×844 4장·데스크톱 1440×900 4장) + 디자인 실측 표 + 3줄 로컬 실행 안내** · **`/design/` 실측 증거 페이지**: 스크린샷 15장(v6 저장함·v7 무료 함정 포함) · 폭별 실측 표(320·360·390·412·430·1440 × 60쪽=360회) · 팔레트 대비비 · 금지 AI 디자인 6요소 0건 · `.revisit-bar`·`.trap-table` 컴포넌트 | `src/styles/global.css`, `src/pages/design.astro`, `src/data/design-metrics.json`, `screens/`, `README.md`, `scripts/measure.py`, `scripts/verify.mjs` |
| **검색 노출** — noindex 없음, 첫 HTML에 내용, 페이지별 title·description·og:image, 브랜드/카테고리/질문별 주소 | 61쪽 전부 SSG(첫 HTML에 금액·순위·표 포함), 고유 title 61/61·description 61/61·OG PNG 61장·canonical·hreflang, `sitemap-index.xml`(60 URL)·`robots.txt` Allow, JSON-LD(WebApplication·FAQPage·BreadcrumbList·Dataset), **전 페이지 메타 표** `/design/`(`scripts/meta-table.mjs`가 빌드 후 자동 생성, 60쪽) | `src/layouts/Base.astro`, `src/pages/og/[slug].png.ts`, `src/lib/seo.ts`, `scripts/meta-table.mjs`, `scripts/verify.mjs` |
| **GenRank.com 연결** — 데이터 옆 원문 링크·측정 주·저장·주간 갱신 | 모든 수치 옆 `출처: GenRank.com` 링크 + "2026-52주 · 2026-12-20 측정 · 방법론 v7.2", 질문·브랜드·카테고리 원문 `/q/`·`/e/`·`/c/` 링크, 질문 페이지마다 **AI 답변 해부 배지**, `snapshot-2026-52.json` 저장(answerAudit 포함), `fetch_genrank.mjs`+Actions 주간 갱신, 스테일 배지 | `src/layouts/Base.astro`, `src/lib/catalog.ts`, `src/pages/q/[slug].astro`, `scripts/fetch_genrank.mjs`, `.github/workflows-template/weekly-snapshot.yml` |
| **안정성** — 키 비노출, 빈 결과·느림·오류 안내, README | 키는 스크립트 환경변수만·화이트리스트·grep 가드, 상태 4종 `/states/*` + 계산기 인라인 상태 체험 토글, **README 최상단 3줄 로컬 실행·검증(`git clone`→`npm install`→`npm test`→`npm run build`→`npm run dev`) + 디자인 실측 표 + 실제 스크린샷 8장**, 테스트 66/66·verify PASS | `scripts/fetch_genrank.mjs`, `src/pages/states/[mode].astro`, `src/components/Calculator.astro`, `src/scripts/calc.ts`, `scripts/verify.mjs`, `README.md` |
| **확산(인기상)** | 공개 저장소 https://github.com/kgyumin/deploy-bill · 라이브 https://kgyumin.github.io/deploy-bill/ · 공유 카드 PNG(1080×1350)·조건 공유 URL·스크린샷 · **시연 영상 v3** `downloads/deploy_bill_demo_60s_v3.mp4`(60.7초·1920×1080·25fps·자체 합성 BGM·무내레이션·개인정보 0) · 16컷 컨택트시트 `downloads/deploy_bill_demo_v3_contactsheet.jpg` (YouTube 업로드·제출은 아직) | — |

---

## 7. 검증 결과 (2026-12-29 로컬 · v7)

### `npm run build` (Astro build → meta-table → verify) — PASS
- 정적 HTML **61쪽**(색인 대상 60쪽 + 404), `dist/og/*.png` **61장**, sitemap-0.xml **60 URL**, `robots.txt` Allow + Sitemap
- 첫 HTML(JS 없이) 핵심 문자열 34개 항목(32쪽) 확인 — 신규 `/free-traps/`(`무료 함정`·`월 $0 표기 15개`·`실제 0원`·`512회`·`2,560회`·`7,680회`·`14.00배`·`20,766원`·`17,329원`·`8,543원`·`5,455원`·`1,653원`·`51/55`·`19/8/2/13`) · `/`에는 첫 화면 실측 보드·v7 무료 함정 문자열(`다시 오는 이유`·`무료 함정`·`월 $0 표기 15개`·`512회`·`14.0배`·`/free-traps/`) · `/sources/`에는 `Authorization: Bearer`·`X-API-Key`·`/categories/services-hosting/history?weeks=9&top=15`·`/questions/{slug}/results`·`language=ko`
- 고유 `<title>` 61/61, 고유 `description` 61/61, `og:image` 누락 0·파일 누락 0, canonical 누락 0, JSON-LD 없는 페이지 0, noindex는 `404.html`만
- 이모지 0 · 깨진 내부 링크 0 · 깨진 정적 자산 0 · `grk_` 키 0 · API 키 리터럴 0 · CSS `gradient(` 0 · HTML 인라인 gradient 0 · 외부 이미지 `<img>` 0
- 잔존 문구 `스냅샷 예시 / API 연동 예정` 0건 · 산출물 확인(`/reports/deploy-bill-default.md`, `/kit/files/*` 4종, `/downloads/*.ics` 2종, `/pages-meta.json` 60쪽, `screens/*.png` 17장)
- `answerAudit` 가드: totalAnswers 30 · 핵심 4수(19·8·2·1) · 근거 인용 9개 모두 ≤100자(최대 100자) · `response_text` 원문 키 없음

### 단위 테스트 — 66/66 통과
`npm test` (Node 22 `--experimental-strip-types --test`) — 계산 엔진 15 + 호스팅 데이터 5 + **답변 해부 7** + **주간 변동 6** + **반전 지수 4** + **키트 4** + **첫 화면 실측 8** + **v6 저장함·차액 비교·.ics 7** + **v7 무료 함정·교차 10**(`tests/free-traps.test.ts`: 월 $0 표기 15개 중 실제 0원 9개·유료 6개(20,766/17,329/8,543/5,455/1,653원) · 조건 없는 0원 4곳 중 약관 제한 3곳·제한 없는 1곳(Cloudflare Pages) · 무료 한도 TOP 3(512·2,560·7,680회)·cliffs 11개 · 바이럴 195.3GB 3곳 차단·청구액 · 갱신 9개(IONOS Plus 14.00배 1,494→20,918원·Hostinger 4.26/3.68/3.25배·NCP 0→13,000원) · 팀원 5명 51/55 좌석 초과·좌석 무제한 4개·최저 29,882원 · 요청 수 명시 4개 · AI 답변 30편 대조(무료 19·갱신 13·Cloudflare Pages 본문 3·GitHub Pages 1·Vercel 0·카테고리 17/27/50위 밖) · 공식 조건 라벨 15+4개의 hosts.json 원문 포함 검사 · UI·OG·verify 배선 · README 최상단 스크린샷 8장 파일 존재·디자인 실측 표·3줄 실행)

### 브라우저 실측 (Playwright Chromium, 로컬 `dist/` 프리뷰 · `scripts/measure.py`)
- **60개 페이지 × 6개 폭(320·360·390·412·430·1440px) = 360회 측정**: 가로 넘침 **0회** · 최소 글꼴 **11px** · 44px 미만 터치 대상 **0개**(전 폭) · 콘솔 오류 **0** · 페이지 오류 **0** — v7 `/free-traps/`·첫 화면 「다시 오는 이유」 바·무료 함정 교차 카드 포함
- **v7 확인 PASS**: 첫 화면 `.revisit-bar` 링크 3개(내 조건·청구서 저장함 / 분기별 요금 점검 .ics / 주간 요금 변동) · `/free-traps/` 전수 표 **15행**·무료 한도 표 **11행** · 첫 프리셋 줄 390×844 `778–822px` · 1440×900 `718–762px` (뷰포트 안)
- **v6 저장함 실동작 검증 PASS (390×844, 유지)**: `/calc/`에서 `localStorage` 초기화 → 플랜 선택 `dothome-free` → 「이 조건·청구서 저장」(5,455원, 첫 저장본) → 빠른 프리셋 「바이럴 하루 5만 명」 → 비교 문장에 `+6,446원`·`무료 한도 초과 0곳 → 3곳` → 두 번째 저장(11,901원, `직전 저장본 대비 +6,446원`) → **새로고침 뒤에도 저장본 2개 유지** → 「분기별 요금 점검 .ics」 다운로드(`deploy-bill-quarterly-reminder.ics` 1,018자(UTF-8 1,328B)) → 1개 삭제 → 모두 삭제 → 콘솔 오류 0
- **첫 화면 실측 위치 (v7)**: 390×844 — 히어로 241–365px · 전표 375–629px · 다시 오는 이유 635–676px · 계산기 머리 697–749px · 첫 프리셋 줄 778–822px(완전 노출) · 슬라이더 955px~ / 1440×900 — 전표 359–600px · 다시 오는 이유 606–637px · 프리셋 718–762px · 슬라이더 843–887px(뷰포트 900 이내). 좌표는 `src/data/design-metrics.json` `firstScreen`에 기록
- **인터랙션(유지)**: 계산기 인라인 상태 토글 4종 · 모바일 원장 접기(8행↔55행) · 조건 URL 복원 · `.md` 보고서 다운로드 · 공유 카드 PNG 다운로드 · 지난 방문 배지 · `/weekly/` 지난 방문 패널 · `/kit/` 탭 전환·복사 · `/audit/` 근거 카드 9개 · `/design/` 메타 표 60행
- 질문 5개 복사 버튼 · 체크박스·세그먼트·내비·행 링크·원장 호스트 링크(모바일 44×44) · `.revisit-bar` 인라인 문장 링크 등 주요 조작 요소 최소 44px(인라인 문장 링크는 실측 제외 기준)

### 스크린샷 — 저장소 포함 (`screens/` 8장 · `docs/screens/`·`public/screens/` 15장 + 대조 2장, `/design/` 갤러리)
- README 대표 8장(`screens/`): `mobile-390-home.png` · `mobile-390-saved.png` · `mobile-390-reversal.png` · `mobile-390-traps.png` · `desktop-1440-home.png` · `desktop-1440-compare.png` · `desktop-1440-traps.png` · `desktop-1440-saved.png`(전부 v7 빌드 Playwright 캡처)
- 390×844 갤러리: `mobile-390-home.png` · `mobile-390-home-full.png`(전체) · `mobile-390-discovery.png` · `mobile-390-calc.png` · `mobile-390-ledger.png` · `mobile-390-ops.png` · `mobile-390-audit.png` · `mobile-390-weekly.png` · `mobile-390-reversal.png` · **`mobile-390-traps.png`**(v7 무료 함정) · `mobile-390-kit.png` · `mobile-390-viral.png` · `mobile-390-sources.png` · `mobile-390-design.png` · **`mobile-390-saved.png`**(v6 저장함 — 차액 +6,446원)
- 폭 대조: `mobile-320-home.png` · `mobile-430-home.png`
- 검증용 390×844·1440×900 주요 페이지: `downloads/deploy_bill_v7_{m390,d1440}_{audit,kit,weekly,reversal,design,viral,traps,home}.png` · `downloads/deploy_bill_v7_m390_saved.png` · `downloads/deploy_bill_v7_d1440_saved.png` · `downloads/deploy_bill_v7_d1440_compare.png` · `.ics` 표본 `downloads/deploy_bill_v7_quarterly_reminder_sample.ics`
- 시연 영상 v3(유지): `downloads/deploy_bill_demo_60s_v3.mp4` — 60.68초 · 1920×1080 · 25fps · 자체 합성 BGM(무내레이션) · 16컷 컨택트시트 `downloads/deploy_bill_demo_v3_contactsheet.jpg`

---

## 8. 키 비노출 검증법

```bash
# 1) 소스·데이터에 키 패턴이 없는지
grep -rnE "grk_[A-Za-z0-9]{6,}" src scripts public README.md || echo "0건"
# 2) 빌드 산출물 검사 (verify.mjs가 자동 수행)
npm run build
# 3) 클라이언트 번들에 키·API 호출이 없는지
grep -rn "genrank.com/api" dist/_astro || echo "0건"
```

- `.env`는 `.gitignore`에 포함. GitHub Actions에서는 `GENRANK_API_KEY` Secret만 사용.
- `fetch_genrank.mjs`는 응답에서 `authorization|api_key|token|secret` 키를 제거하고 `grk_` 문자열을 `[redacted]`로 치환한 뒤 저장합니다.
- 클라이언트는 GenRank API를 호출하지 않습니다(CORS 헤더 없음). 모든 데이터는 빌드 타임 JSON입니다.

---

## 9. 남은 일 (다음 단계)

1. (완료 2026-12-26) GenRank API 키를 볼트에 저장하고 `GENRANK_API_KEY` 주입으로 `scripts/fetch_genrank.mjs --force` 실행 → API v2 스냅샷(`apiSynced=true`) 재수집·재배포
2. (남음·사용자) GitHub 저장소 Actions Secret `GENRANK_API_KEY` 등록 + `.github/workflows-template/weekly-snapshot.yml`을 `.github/workflows/`에 복사하면 주간 자동 갱신 활성화(토큰의 `workflows` 권한 필요)
3. (완료) GitHub Pages 배포 — 소스 `main` · 정적 산출물 `gh-pages` 브랜치, `npm run build` 검증 유지
4. (완료 2026-12-26) 시연 영상 v3 — `downloads/deploy_bill_demo_60s_v3.mp4`(로컬 v4 화면 기준 60.7초·무내레이션 BGM+자막·개인정보 0) · YouTube 업로드·GenRank 재제출은 별도 승인 후
5. (완료 2026-12-25) 가격 미수집 8곳(IONOS·AWS·GCP·Azure·NCP·Render·Railway·Fly.io)을 공식 요금표에서 확인해 `hosts.json`에 반영 — 미수집 0곳. 남은 것: Cafe24 상세 플랜 사양 보강(현재 최저가만 확인), AWS EC2 등 종량제 세부 단가·GCP 서울 리전 단가 추가 확인
6. (남음·로컬만 완료) v4 업그레이드 — 첫 화면 실측 보드 · README·`/sources/` API 경로 표 · 시연 영상 v3. `main` 로컬 커밋까지만 하고 GitHub 푸시·`gh-pages` 배포·GenRank 재제출·시트 수정은 하지 않았습니다. 다음 주(2027-01) 스냅샷을 받으면 `answerAudit`·`weekly`(`2026-52→2027-01`) 표가 자동으로 새 주 기준으로 바뀝니다.
6. (남음·승인 필요) GitHub 푸시(`main`→`gh-pages` 배포) · YouTube 업로드(`deploy_bill_demo_60s_v3.mp4`) · GenRank 재제출
7. (남음·로컬만 완료 2026-12-28) v6 업그레이드 — 내 조건·청구서 저장함·차액 비교 · 분기별 요금 점검 `.ics` · 첫 화면 대상·시점 문장 · README 상단 API 경로 표. 로컬 커밋까지만 했고 GitHub 푸시·`gh-pages` 배포·GenRank 재제출은 하지 않았습니다.
8. (남음·로컬만 완료 2026-12-29) v7 업그레이드 — 무료 함정 교차 분석 `/free-traps/` · 첫 화면 「다시 오는 이유」 바 · README 최상단 캡처 8장·디자인 실측 표·3줄 로컬 실행. 로컬 커밋까지만 했고 GitHub 푸시·`gh-pages` 배포·GenRank 재제출은 하지 않았습니다.

---

## 10. 출처 표기·면책

- 이 사이트는 GenRank.com의 보증이나 공식 발언이 아닙니다. AI 추천 순위는 언급 빈도이며 품질·판매 순위가 아닙니다.
- 모든 데이터 화면에 "출처: GenRank.com"과 측정 주(2026-52주 · 2026-12-20 측정 · 방법론 v7.2)를 표기했습니다.
- 호스팅 요금은 공개 요금표(확인일 2026-12-24~25) 기준이며 실제 계약 조건·프로모션·환율·세금에 따라 달라집니다. 환율·부가세·해외 카드 수수료 계산은 참고용이며 세무·회계 자문이 아닙니다.
- GenRank.com 지수 전체 또는 상당 부분을 재배포하지 않습니다(질문 5개·상위 브랜드·파생 계산 결과만 게시).
