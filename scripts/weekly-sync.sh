#!/usr/bin/env bash
# 매주 새 주차 갱신을 실제로 실행하는 코드 — `npm run sync:genrank:weekly`
# ─────────────────────────────────────────────────────────────────────────────
# 1) GenRank API v2 스냅샷 갱신      node scripts/fetch_genrank.mjs  (npm run sync:genrank)
# 2) 비밀키 가드                       grk_ 패턴이 src/data·public 에 들어갔으면 중단
# 3) 단위 테스트                       npm test
# 4) 정적 빌드 + 검증                  npm run build (astro build → meta-table → verify)
# 5) main 커밋·푸시                    스냅샷이 바뀐 경우에만. --push 를 준 경우에만 원격으로 보낸다.
# 사전 조건: 환경변수 GENRANK_API_KEY (또는 로컬 .env — fetch_genrank.mjs 가 읽는다).
# GitHub Actions 판: .github/workflows/weekly-genrank-sync.yml (cron '0 22 * * 0' = 매주 월 07:00 KST)
#   템플릿 위치: .github/workflows-template/weekly-genrank-sync.yml
#   (GitHub App 에 workflows 권한이 없어 저장소의 .github/workflows/ 로 복사해야 켜진다 — README 「매주 자동 갱신 구조」)
set -euo pipefail
cd "$(dirname "$0")/.."

PUSH=0
for arg in "$@"; do
  case "$arg" in
    --push) PUSH=1 ;;
    *) echo "알 수 없는 인자: $arg (사용법: scripts/weekly-sync.sh [--push])" >&2; exit 2 ;;
  esac
done

echo "[1/5] GenRank API v2 스냅샷 갱신 — npm run sync:genrank"
npm run --silent sync:genrank

echo "[2/5] 비밀키 가드 — grk_ 패턴 0건"
if grep -rE "grk_[A-Za-z0-9]{6,}" src/data public 2>/dev/null; then
  echo "API 키 패턴이 src/data 또는 public 에서 발견됐습니다 — 중단합니다." >&2
  exit 1
fi

echo "[3/5] 단위 테스트 — npm test"
npm test

echo "[4/5] 정적 빌드 + 검증 — npm run build"
SITE_URL="${SITE_URL:-https://kgyumin.github.io}" BASE_PATH="${BASE_PATH:-/deploy-bill}" npm run build

echo "[5/5] 스냅샷 커밋"
git add src/data
if git diff --cached --quiet; then
  echo "스냅샷 변경 없음 — 커밋하지 않습니다."
else
  git commit -m "chore(snapshot): weekly GenRank snapshot $(date -u +%F)"
  if [ "$PUSH" = "1" ]; then
    git push origin HEAD
    echo "main 푸시 완료 — 이어서 gh-pages 배포(워크플로 peaceiris/actions-gh-pages@v4 또는 dist 수동 반영)"
  else
    echo "로컬 커밋만 만들었습니다 — 원격 반영은 --push 를 붙여 다시 실행하거나 git push origin main"
  fi
fi
