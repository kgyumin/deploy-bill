# 배포 전 청구서 (Deploy Bill)

**AI가 꼽은 '저렴한 웹호스팅' 1위는 카페24(167.4) — 정작 이 공모전 상위 작품 주소는 Vercel이다.**
월 방문·페이지 무게·DB·스토리지·팀원·환율·카드 수수료·부가세 10%·초과 요금을 넣으면, GenRank.com이 꼽은 호스팅과 '무료' 정적 플랫폼의 **실제 월 청구액**과 **그 호스팅에서 내가 직접 해야 할 보안 12항목 수**가 같이 바뀝니다.

> 상태: **공개 배포** — 라이브 https://kgyumin.github.io/deploy-bill/ · 소스 https://github.com/kgyumin/deploy-bill (Astro 5 정적 SSG · 54쪽 · 플랜 55개 · 단위테스트 20개 통과 · `npm run build` 검증 PASS)
> 소스는 `main` 브랜치, GitHub Pages가 서빙하는 정적 산출물은 `gh-pages` 브랜치에 있습니다. GitHub Actions 워크플로 파일은 `.github/workflows-template/`에 템플릿으로 두었습니다(`.github/workflows/`에 그대로 복사하면 사용 가능 — 공개 저장소에 푸시하는 토큰에 `workflows` 권한이 없어 그 경로에는 올리지 못했습니다).
> GenRank.com 데이터 표기: 모든 데이터 화면에 **"출처: GenRank.com" 원문 링크 + 측정 주(2026-52주 · 2026-12-20 측정 · 방법론 v7.2)** 를 붙였습니다.

---

## 1. 무엇을 계산하나

| 기능 | 주소 | 내용 |
|---|---|---|
| 메인 계산기 | `/` | 기본 시나리오(월 방문 5만·2MB = 97.7GB·DB 없음·1인)가 미리 계산된 전표 + 실시간 계산기 |
| 내 조건 계산기 | `/calc/` | 방문(로그 슬라이더)·페이지 MB·스토리지·DB·팀원·카드 수수료·첫 결제/갱신가·부가세 10%·설치비. 조건은 localStorage 저장 |
| 호스팅 20곳 | `/host/`, `/host/{id}/` | GenRank 순위 + 공개 요금표(19곳 전체 확인 + Cafe24 최저가만) + 기본 시나리오 청구액 + 직접 할 보안 항목 + 주의점 |
| GenRank 질문 5개 | `/q/`, `/q/{slug}/` | 순위 10곳·AI 6곳 답변(가중치·1순위·언급·인용 출처)·9주 추이·질문별 요금 연결 |
| 카테고리 허브 | `/c/services-hosting/` | 상위 20+5곳, AI별 언급 수, 9주 추이, 인용 출처 |
| 상황별 시나리오 | `/stack/{contest-demo,static-blog,api-db-sideproject,small-shop,team-service}/` | 5가지 순간의 월 청구액 |
| 트래픽 구간 | `/traffic/{10gb,100gb,1tb}/` | 트래픽이 늘 때 무료 한도가 어디서 끝나는지 |
| 1:1 비교 | `/vs/`, `/vs/{6쌍}/` | 조건별 승자 + 트래픽이 늘 때 우열이 뒤집히는 지점 |
| 보안 12항목 | `/ops/` | 인터랙티브 체크 + 남은 리스크 요약(높음/중간, 가중치) |
| 측정 스냅샷 | `/week/2026-52/` | 2026-52주 고정 스냅샷(과거 주 비교용) |
| 출처·방법 | `/sources/`, `/method/` | 요금표 URL·확인일·환율·계산 가정·하지 않는 것 |
| 상태 화면 | `/states/{empty,slow,error,stale}/` | 빈 결과·느림·API 오류(429/Retry-After)·스테일 스냅샷 안내 |
| 404 | `/404.html` | noindex |

합계: **정적 HTML 54쪽** + 동적 OG PNG 54장 (`/og/{slug}.png`, 빌드 시 satori+sharp 생성) + `sitemap-index.xml` + `robots.txt`.

---

## 2. 실행·빌드

Node 22 기준 (Astro 5.18 · TypeScript).

```bash
cd projects/deploy-bill
npm ci
npm test          # 계산 엔진 단위 테스트 15개 + 데이터 무결성 테스트 5개 = 20개 (node --experimental-strip-types --test)
npm run dev       # http://localhost:4321
npm run build     # astro build + scripts/verify.mjs (첫 HTML·메타·링크·키 노출 검증)
npm run preview   # http://127.0.0.1:4321  (dist/ 정적 프리뷰)
```

- `npm run build` 마지막에 `scripts/verify.mjs`가 돌면서 페이지 수·sitemap·첫 HTML 핵심 숫자·고유 title/description·og:image 파일·깨진 링크·`grk_` 키 패턴 0건·CSS gradient 0건을 검사합니다. 실패 시 exit 1.
- `scripts/localhost-shim.cjs`는 `/etc/hosts`가 없는 샌드박스에서 Vite가 `localhost` DNS 조회로 죽지 않게 하는 보정입니다(일반 환경에서는 동작 동일). npm 스크립트에 `NODE_OPTIONS="--require ./scripts/localhost-shim.cjs"`로 연결되어 있습니다.
- GitHub Pages(프로젝트 페이지) 배포용 환경변수: `SITE_URL=https://<user>.github.io`, `BASE_PATH=/<repo>`. 기본값은 `site=https://deploy-bill.github.io`, `base=/`(로컬 프리뷰용).
- 외부 서비스·유료 API·UI 라이브러리 없음. 글꼴은 `@fontsource/ibm-plex-sans-kr`·`@fontsource/ibm-plex-mono`(OFL) 자체 호스팅, 외부 이미지 0건.

---

## 3. 데이터 구조와 주간 갱신

```
src/data/
  snapshot-2026-52.json   # GenRank.com 2026-52 스냅샷 (GenRank API v2로 2026-12-26 수집, apiSynced=true, fetchedVia=api-v2)
  current.json            # 현재 스냅샷 포인터 + stale 여부/문구
  hosts.json              # 호스팅 20곳 공개 요금표 (sourceUrl·checkedAt·pricingStatus·plans)
  fx.json                 # 환율 스냅샷 (1 USD=1,338.19원 / 1 EUR=1,428.93원, 2026-12-24 09:02 KST)
  ops-checklist.json      # 보안 12항목 + 유형별 '내 몫'(selfOpsByType) 매핑
```

- **CORS 우회**: GenRank API는 CORS 헤더가 없으므로 브라우저에서 절대 호출하지 않습니다. 데이터는 빌드 시점 JSON 스냅샷(`src/data/`)이고, 화면은 정적 HTML로 렌더됩니다. 클라이언트 JS는 계산과 localStorage만 다룹니다.
- **API 키 노출 0**: `GENRANK_API_KEY`는 `scripts/fetch_genrank.mjs`가 실행될 때 환경변수(또는 로컬 `.env`)에서만 읽습니다. 스크립트는 응답을 필드 화이트리스트로 정규화하고 `authorization/api_key/token/secret` 키와 `grk_` 패턴을 제거합니다. `.env.example` 외에 키 리터럴 0건, `dist/` 전체 `grk_` 0건(verify 자동 검사).
- **주간 갱신**: `.github/workflows-template/weekly-snapshot.yml`(→ `.github/workflows/`에 복사해 사용) — 매주 **월요일 06:30 KST**(`cron: '30 21 * * 0'`, 일요일 00:00 KST 측정 완료 후·일요일 일일 한도 회피) ① `GET /runs`로 새 완료 주차 확인 ② 새 주차가 있으면 질문 5개 등 재수집 ③ `src/data/snapshot-YYYY-WW.json` 저장·`current.json` 갱신 ④ 키 패턴 grep 가드 ⑤ 변경 시 커밋·푸시 ⑥ `npm run build` 검증. 실패하면 이전 스냅샷 유지 + `current.json.stale=true` → 화면 상단 스테일 배지(예시: `/states/stale/`).
- 수동 실행: `GENRANK_API_KEY=grk_... node scripts/fetch_genrank.mjs [--dry-run] [--force] [--out src/data]`. 429를 받으면 `Retry-After`초 대기 후 최대 3회 재시도(즉시 재시도 없음), 요청 간 2초 간격.
- `deploy.yml`은 `main` 푸시 시 `npm test → npm run build → GitHub Pages 배포`, `ci.yml`은 PR 빌드 검증입니다. (현재 공개 배포는 `gh-pages` 브랜치의 정적 산출물로 서빙됩니다.)

### 쓴 GenRank API 경로 (v2, `https://www.genrank.com/api/v2`, language=ko)

| 경로 | 쓰임 | 현재 상태 |
|---|---|---|
| `GET /runs?language=ko&weeks=8` | 최신 완료 주차(에디션) 확인 | 구현 · 2026-12-26 호출(HTTP 200) |
| `GET /methodology?language=ko`, `GET /models?language=ko` | 방법론 버전·AI 6곳 패널(가중치) | 구현 · 2026-12-26 호출 |
| `GET /categories/services-hosting?language=ko` | 카테고리 이름·질문·브랜드 수 | 구현 · 2026-12-26 호출 |
| `GET /categories/services-hosting/questions?language=ko&limit=100` | 질문별 우선순위 점수(rank.score) | 구현 · 2026-12-26 호출 |
| `GET /categories/services-hosting/rankings?language=ko&limit=100` | 카테고리 순위·점수 | 구현 · 2026-12-26 호출 |
| `GET /categories/services-hosting/history?language=ko&weeks=9&top=15` | 9주 카테고리 순위 추이 | 구현 · 2026-12-26 호출 |
| `GET /categories/services-hosting/matrix?language=ko&limit=50` | AI 서비스별 언급 수(최근 4주) | 구현 · 2026-12-26 호출 |
| `GET /categories/services-hosting/citations?language=ko&limit=20&urls=3` | 카테고리 답변 인용 출처 | 구현 · 2026-12-26 호출 |
| `GET /questions/{slug}/results?language=ko` ×5 | 질문별 AI 답변·엔티티·인용 | 구현 · 2026-12-26 호출 (`hosting-best-general-2`, `hosting-best-general-3`, `web-hosting-providers-ko`, `hosting-choose-general`, `hosting-best-general`) |
| `GET /questions/{slug}/history?language=ko&weeks=9` ×5 | 질문 주별·모델별 언급·순위 → 질문 점수·신뢰구간·주별 추이 계산 | 구현 · 2026-12-26 호출 |
| `GET /entities/{id}/overview?language=ko` | 브랜드별 개요(선택 확장) | 미호출(설계만) — 스냅샷의 브랜드 페이지 링크로 대체 |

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

**가격 미수집(화면에 `스냅샷 예시 / API 연동 예정` 표기)은 0곳** — 2026-12-25에 IONOS·AWS·GCP·Azure·NCP·Render·Railway·Fly.io 8곳을 공식 요금표에서 직접 확인해 채웠습니다. 공식 페이지에 명시되지 않은 항목은 추측하지 않고 각 플랜 `overage.note`·`notes`에 “페이지에 표기 없음/확인 필요”로 남겼습니다(예: EC2 등 AWS 종량제 세부 단가, GCP 서울 리전 단가, IONOS 설치비 표기 없음, Cafe24 상세 사양).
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
- API 응답 원문(response_text) 기반의 "무료 한도·환율·VAT 언급률" 통계는 아직 넣지 않았고, 화면에는 질문별 순위·언급 수·AI 6곳 답변의 브랜드 언급·인용 출처만 사용합니다.

---

## 6. 심사 항목 ↔ 화면/코드 대응표

| 심사 항목(각 10점) | 화면 | 코드·파일 |
|---|---|---|
| **독창성** — 감점 4형식(순위 대시보드·AI 추천 점검 리포트·AI별 비교·챗봇) 아님, 입력마다 결과가 다름, "이런 것도 되는구나" | 첫 화면에 ① 닷홈 무료 15GB는 월 7,680회에서 끝 ② 같은 0원인데 한도 초과 때 다름(GitHub Pages 차단·Vercel 사용 제한·Cloudflare 무제한) ③ AI 1위 카페24 vs 실제 배포 Vercel 27위 | `src/pages/index.astro` 발견 섹션, `src/lib/settle.ts` |
| **데이터의 새 쓰임** — 다른 데이터(가격·환율·VAT·영업일 대신 보안 노동) 결합, 핵심 결과가 GenRank 응답에서, 서비스 아니면 모르는 사실 | 카테고리·질문 순위·언급 수·9주 추이·인용 출처를 스냅샷에서 렌더, 호스팅 후보가 GenRank 순위에서 나옴. 가격×환율×부가세×보안 항목 수 결합 | `src/data/snapshot-2026-52.json`, `src/lib/catalog.ts` |
| **사용자와 문제** — 한 순간·한 줄·설명 없이 첫 화면에서 사용·다시 찾아올 이유 | "공모전 마감 전날 밤, 정적 데모 주소를 올리기 전" / 첫 화면 기본 시나리오 자동 계산 / 조건 저장(localStorage)·주간 스냅샷·상태 화면·`/week/2026-52/` | `index.astro`, `src/scripts/calc.ts` |
| **핵심 기능** — 실제 데이터로 의미 있는 결과, 입력에 따라 달라짐, 바로 할 일이 화면에서 이어짐 | 계산기 입력 → 55개 플랜 청구액·보안 항목 수 실시간 갱신 → 질문 5개 복사·보안 체크리스트·내 조건 저장·GenRank 원문으로 이어짐 | `src/scripts/calc.ts`, `src/components/Calculator.astro` |
| **디자인과 만듦새** — 금지 AI 디자인 0, 서비스 전용 문구, 모바일 완성도 | 전표(영수증) 테마: 종이 #f4f1e8·먹색·입금 초록 하나, IBM Plex Sans KR/Mono, tabular-nums, 도장 "무료 한도 내". 보라·파랑 그라데이션 0(verify가 CSS `gradient(` 0건 검사), 이모지 0, 색 띠 카드 0, 카드 격자 0, 유리 효과 0 | `src/styles/global.css`, `scripts/verify.mjs` |
| **검색 노출** — noindex 없음, 첫 HTML에 내용, 페이지별 title·description·og:image, 브랜드/카테고리/질문별 주소 | 54쪽 전부 SSG(첫 HTML에 금액·순위·표 포함), 고유 title 54/54·description 54/54·OG PNG 54장·canonical·hreflang, `sitemap-index.xml`(54 URL)·`robots.txt` Allow, JSON-LD(WebApplication·FAQPage·BreadcrumbList·Dataset) | `src/layouts/Base.astro`, `src/pages/og/[slug].png.ts`, `src/lib/seo.ts`, `scripts/verify.mjs` |
| **GenRank.com 연결** — 데이터 옆 원문 링크·측정 주·저장·주간 갱신 | 모든 수치 옆 `출처: GenRank.com` 링크 + "2026-52주 · 2026-12-20 측정 · 방법론 v7.2", 질문·브랜드·카테고리 원문 `/q/`·`/e/`·`/c/` 링크, `snapshot-2026-52.json` 저장, `fetch_genrank.mjs`+Actions 주간 갱신, 스테일 배지 | `src/layouts/Base.astro`, `src/lib/catalog.ts`, `scripts/fetch_genrank.mjs`, `.github/workflows-template/weekly-snapshot.yml` |
| **안정성** — 키 비노출, 빈 결과·느림·오류 안내, README | 키는 스크립트 환경변수만·화이트리스트·grep 가드, 상태 4종 `/states/*`, README(이 문서) | `scripts/fetch_genrank.mjs`, `src/pages/states/[mode].astro`, `scripts/verify.mjs` |
| **확산(인기상)** | 공개 저장소 https://github.com/kgyumin/deploy-bill · 라이브 https://kgyumin.github.io/deploy-bill/ (영상·소개 글은 예정) | — |

---

## 7. 검증 결과 (2026-12-25 로컬)

### `npm run build` (Astro build + verify) — PASS
- 정적 HTML **54쪽**, `dist/og/*.png` **54장**, sitemap URL **54개**, `robots.txt` Allow + Sitemap
- 첫 HTML(JS 없이) 핵심 문자열 25개 페이지 확인: 기존 17개 페이지 + 이번에 채운 8곳(`host/ionos`·`host/aws`·`host/gcp`·`host/azure`·`host/ncp`·`host/render`·`host/railway`·`host/flyio`) — `Lightsail $3.5`, `0.13`, `e2-micro $6.11`, `Static Web Apps`, `13.14`, `13,000원`, `85,120원`, `750`, `0.15`, `$5`, `0.05`, `2.19`, `0.04` 등
- 고유 `<title>` 54/54, 고유 `description` 54/54, `og:image` 누락 0·파일 누락 0, canonical 누락 0, JSON-LD 없는 페이지 0
- noindex는 `404.html`만 · 이모지 문자 0 · 깨진 내부 링크 0 · 깨진 정적 자산 0
- `grk_` 키 패턴 0 · API 키 리터럴 0 · CSS `gradient(` 0 · HTML 인라인 gradient 0 · 외부 이미지 `<img>` 0

### 단위 테스트 — 20/20 통과
`npm test` (Node 22 `--experimental-strip-types --test`) — 계산 엔진 15개 + `tests/hosts.test.ts` 5개(호스팅 20곳·플랜 55개·미수집 0곳·공식 도메인 출처·확인일·플랜 무결성·핵심 요금 값·기본 시나리오 계산)

### 브라우저 실측 (Playwright Chromium, 로컬 `dist/` 프리뷰)
- 콘솔 오류 0 · 페이지 오류 0
- **가로 넘침 0px**: 320 / 360 / 390 / 412 / 430px × 13개 대표 페이지(`/`, `/calc/`, `/c/services-hosting/`, `/q/hosting-best-general-2/`, `/host/vercel/`, `/host/dothome/`, `/vs/cafe24-vs-hostinger/`, `/ops/`, `/sources/`, `/method/`, `/week/2026-52/`, `/stack/contest-demo/`, `/traffic/10gb/`) = 65회 + 390/1280px × 9개 호스팅 페이지(`/host/` + 새 8곳) = 18회 → **83회 측정 전부 `scrollWidth == innerWidth`**
- **인터랙션**: `/calc/` 초기 → 55개 플랜 전부 적합, 최저 플랜 Cloudflare Pages Free 0원; 방문 8,000,000회 입력 → 차단형 3곳(GitHub Pages·Vercel Hobby·Azure Static Web Apps Free) "무료 한도 초과"로 탈락, KPI `무료 한도 초과 3곳`·적합 52/55; DB 체크 → 최저 플랜 AWS Free plan(6개월 크레딧, "포함 트래픽 미공개" 표기)로 변경; 새로고침 후 조건 유지(localStorage); 초기화 → 50,000회·Cloudflare Pages Free 0원 복귀; 프리셋(팀 서비스·소규모 쇼핑몰) → 방문·스토리지·DB·팀원 값 반영
- `/ops/`: 2항목 체크 → `2/12`, 남은 리스크 10개(높음 4개, 가중치 24), `/calc/`의 미니 요약에도 반영
- 질문 5개 복사 버튼: 클립보드 차단 시에도 질문 목록 박스를 펴서 직접 복사 안내
- 주요 조작 요소(버튼·입력·체크박스·세그먼트·내비) 최소 44px. 본문 안 인라인 텍스트 링크는 예외(행 전체가 링크인 목록 제외)

### 스크린샷 (로컬 검증 캡처 — 저장소 미포함)
- 메인(데스크톱 1280, 전표+계산기+55플랜 원장 표) — 2026-12-25 v2
- 내 조건 계산기(데스크톱 1280, 55플랜 비교·한도·초과 단가) — 2026-12-25 v2
- 모바일(390×844) 메인 상단·전체·계산기 — 2026-12-25 v2
- 1차분 미리보기: 홈·모바일 홈(상단·전체)·계산기·비교·호스팅·보안 12항목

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
4. 시연 영상(60~90초)·소개 글 — GenRank.com API·출처 표기 포함
5. (완료 2026-12-25) 가격 미수집 8곳(IONOS·AWS·GCP·Azure·NCP·Render·Railway·Fly.io)을 공식 요금표에서 확인해 `hosts.json`에 반영 — 미수집 0곳. 남은 것: Cafe24 상세 플랜 사양 보강(현재 최저가만 확인), AWS EC2 등 종량제 세부 단가·GCP 서울 리전 단가 추가 확인

---

## 10. 출처 표기·면책

- 이 사이트는 GenRank.com의 보증이나 공식 발언이 아닙니다. AI 추천 순위는 언급 빈도이며 품질·판매 순위가 아닙니다.
- 모든 데이터 화면에 "출처: GenRank.com"과 측정 주(2026-52주 · 2026-12-20 측정 · 방법론 v7.2)를 표기했습니다.
- 호스팅 요금은 공개 요금표(확인일 2026-12-24~25) 기준이며 실제 계약 조건·프로모션·환율·세금에 따라 달라집니다. 환율·부가세·해외 카드 수수료 계산은 참고용이며 세무·회계 자문이 아닙니다.
- GenRank.com 지수 전체 또는 상당 부분을 재배포하지 않습니다(질문 5개·상위 브랜드·파생 계산 결과만 게시).
