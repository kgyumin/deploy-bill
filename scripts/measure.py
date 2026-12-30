#!/usr/bin/env python3
"""
로컬 dist/ 실측 + 스크린샷 캡처 (Playwright Chromium, Python)

- 폭 320·360·390·412·430·1440px × 전체 정적 페이지: 가로 넘침 0·최소 글꼴·44px 미만 터치 대상·콘솔/페이지 오류
- 390×844(모바일) · 1440×900(데스크톱) 주요 페이지 스크린샷 → downloads/deploy_bill_v9_*.png · screens/(README 대표 8장 + 상태 3장)
- v6 저장함 실동작 검증(유지): 저장 2개(닷홈 무료 5,455원 → 바이럴 11,901원) → 새로고침 유지 → 차액 +6,446원 → .ics 내려받기 → 1개 삭제 → 모두 삭제
- v8 확인(유지): 첫 화면 「청구서 부검표」 시나리오 탭 4개 전환(1만 3,322원·5만 20,766원·20만 86,424원·50만 217,741원)·영수증 PNG(1080×1350)·조건 링크·저장함 보관·분기 .ics·교차 부검 3행 GenRank 원문 링크·첫 화면 실측 좌표
- v9 확인: 최상단 AI 과신 지수 13/19 (68%)·오안내 TOP 3·관심 스택(localStorage 북마크 + 다음 주 변동 배지)·
  런타임 상태 4종(라우트 가로채기로 실제 재현): loading 스켈레톤 → 4초 타임아웃 지연 안내 + [다시 시도] → 회복 ok ·
  HTTP 503 실패 안내 + [다시 시도] → 회복 ok · API 빈 결과(editions:[]) 안내 · /host/ 검색어 0곳 빈 결과 + [검색어 지우기]
- /design/ 갤러리용 스크린샷 → public/screens/ · docs/screens/
- 실측 결과 → src/data/design-metrics.json

사용:
  dist 빌드 후:  python3 scripts/measure.py
  (Chromium 시스템 라이브러리가 기본 경로에 없으면 LD_LIBRARY_PATH 로 지정)
  준비물: pip install playwright && playwright install chromium
"""
from __future__ import annotations

import datetime
import functools
import http.server
import json
import os
import shutil
import socketserver
import sys
import threading
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
BASE = os.environ.get("BASE_PATH", "/deploy-bill")
BASE = "/" + BASE.strip("/") if BASE.strip("/") else ""
OUT_SHOTS = ROOT / "public" / "screens"
OUT_DOCS = ROOT / "docs" / "screens"
OUT_README = ROOT / "screens"
OUT_DOWNLOADS = ROOT.parent.parent / "downloads"
METRICS_PATH = ROOT / "src" / "data" / "design-metrics.json"

VIEWPORTS = [
    ("320×800", 320, 800),
    ("360×800", 360, 800),
    ("390×844", 390, 844),
    ("412×915", 412, 915),
    ("430×932", 430, 932),
    ("1440×900", 1440, 900),
]

NEW_PAGES = [
    ("audit", "/audit/"),
    ("kit", "/kit/"),
    ("weekly", "/weekly/"),
    ("reversal", "/reversal/"),
    ("design", "/design/"),
    ("viral", "/traffic/viral-100k/"),
    ("traps", "/free-traps/"),
]

# README 최상단에 바로 렌더링되는 대표 스크린샷(저장소 루트 screens/)
README_SHOTS = {
    "mobile-390-home.png",
    "mobile-390-autopsy-sns.png",
    "mobile-390-cross.png",
    "mobile-390-png.png",
    "desktop-1440-home.png",
    "desktop-1440-autopsy-sns.png",
    "desktop-1440-cross.png",
    "desktop-1440-png.png",
    # v9 — 실제 재현한 런타임 상태(Playwright route 가로채기)
    "mobile-390-state-slow.png",
    "mobile-390-state-error.png",
    "mobile-390-state-empty.png",
    "desktop-1440-state-error.png",
}

MEASURE_JS = r"""
() => {
  const doc = document.documentElement;
  const overflow = doc.scrollWidth > window.innerWidth + 1;

  // 최소 글꼴: 보이는 텍스트 노드를 가진 요소의 computed font-size 최솟값
  let minFont = 999;
  const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'OPTION', 'TITLE']);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const text = (node.nodeValue || '').trim();
    if (!text) continue;
    const el = node.parentElement;
    if (!el || skip.has(el.tagName)) continue;
    const rects = el.getClientRects();
    if (rects.length === 0) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const fs = parseFloat(cs.fontSize);
    if (!Number.isNaN(fs) && fs < minFont) minFont = fs;
  }

  // 44px 미만 터치 대상: 버튼·링크(인라인 문장 링크 제외)·입력·셀렉트·summary·체크박스 라벨
  const small = [];
  const labelOf = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const checkRect = (el, rect, desc) => {
    if (rect.width < 1 || rect.height < 1) return;
    if (rect.height < 43.5 || rect.width < 43.5) {
      small.push({ desc, w: Math.round(rect.width), h: Math.round(rect.height) });
    }
  };
  const controls = Array.from(document.querySelectorAll('a[href], button, input, select, summary, textarea'));
  for (const el of controls) {
    if (el.closest('[hidden]')) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const tag = el.tagName.toLowerCase();
    if (tag === 'input') {
      const type = el.type || 'text';
      if (type === 'hidden') continue;
      if (type === 'radio' || type === 'checkbox') {
        const lab = el.closest('label');
        if (lab) {
          const r = lab.getBoundingClientRect();
          checkRect(el, r, `label(${type}) ${labelOf(lab)}`);
        } else {
          checkRect(el, el.getBoundingClientRect(), `input(${type}) ${labelOf(el)}`);
        }
        continue;
      }
      checkRect(el, el.getBoundingClientRect(), `${tag}(${type}) ${labelOf(el)}`);
      continue;
    }
    if (tag === 'a' && cs.display === 'inline') continue; // 문장 안 인라인 텍스트 링크
    if (tag === 'a') {
      const rect = el.getBoundingClientRect();
      // 화면 밖으로 나가는 숨김 링크(스킵 링크 등) 제외
      if (rect.right < 0 || rect.left > window.innerWidth) continue;
      checkRect(el, rect, `a ${labelOf(el)}`);
      continue;
    }
    const rect = el.getBoundingClientRect();
    if (rect.right < 0 || rect.left > window.innerWidth) continue;
    checkRect(el, rect, `${tag} ${labelOf(el)}`);
  }
  return { overflow, minFont, small: small.slice(0, 30), smallCount: small.length, title: document.title };
}
"""


class Handler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        parsed = urllib.parse.urlparse(path)
        p = urllib.parse.unquote(parsed.path)
        if BASE and p.startswith(BASE):
            p = p[len(BASE):]
        if not p.startswith("/"):
            p = "/" + p
        return super().translate_path(p)

    def log_message(self, *args):
        pass


def start_server():
    handler = functools.partial(Handler, directory=str(DIST))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def list_routes():
    routes = []
    for p in sorted(DIST.rglob("index.html")):
        rel = p.relative_to(DIST).as_posix()
        if rel == "404.html":
            continue
        route = "/" + rel[: -len("index.html")]
        routes.append(route)
    return routes


def png_size(data: bytes) -> tuple[int, int]:
    """PNG IHDR 에서 (width, height) — 외부 라이브러리 없이 확인"""
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "PNG 시그니처 아님"
    w = int.from_bytes(data[16:20], "big")
    h = int.from_bytes(data[20:24], "big")
    return w, h


def main():
    if not DIST.exists():
        print("dist/ 없음 — 먼저 npm run build", file=sys.stderr)
        sys.exit(1)
    from playwright.sync_api import sync_playwright

    httpd, port = start_server()
    origin = f"http://127.0.0.1:{port}"
    base_url = f"{origin}{BASE}/"
    routes = list_routes()
    print(f"dist 서버: {base_url} · 페이지 {len(routes)}개")

    viewport_results = []
    all_small_samples = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ---- 1) 6개 폭 × 전체 페이지: 가로 넘침·최소 글꼴·44px 미만 터치·콘솔 오류 ----
        for label, width, height in VIEWPORTS:
            ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1)
            page = ctx.new_page()
            errors = []

            def on_console(msg):
                if msg.type == "error":
                    errors.append(f"console: {msg.text}")

            def on_pageerror(err):
                errors.append(f"pageerror: {err}")

            page.on("console", on_console)
            page.on("pageerror", on_pageerror)

            overflows = 0
            min_font = 999
            small_max = 0
            small_samples = []
            console_errors = 0
            page_errors = 0
            for route in routes:
                errors.clear()
                page.goto(base_url + route.lstrip("/"), wait_until="load")
                page.wait_for_timeout(30)
                res = page.evaluate(MEASURE_JS)
                if res["overflow"]:
                    overflows += 1
                    print(f"  OVERFLOW {label} {route}")
                if res["minFont"] < min_font:
                    min_font = res["minFont"]
                if res["smallCount"] > small_max:
                    small_max = res["smallCount"]
                    small_samples = res["small"]
                ce = sum(1 for e in errors if e.startswith("console"))
                pe = sum(1 for e in errors if e.startswith("pageerror"))
                console_errors += ce
                page_errors += pe
                if ce or pe:
                    print(f"  ERROR {label} {route}: {errors[:2]}")
            viewport_results.append(
                {
                    "label": label,
                    "width": width,
                    "height": height,
                    "pagesChecked": len(routes),
                    "overflows": overflows,
                    "minFontPx": round(min_font, 1),
                    "smallTargets": small_max,
                    "consoleErrors": console_errors,
                    "pageErrors": page_errors,
                }
            )
            all_small_samples[label] = small_samples
            print(f"{label}: pages={len(routes)} overflow={overflows} minFont={min_font} smallTargets={small_max} consoleErr={console_errors} pageErr={page_errors}")
            ctx.close()

        # ---- 2) 스크린샷 디렉터리 ----
        OUT_SHOTS.mkdir(parents=True, exist_ok=True)
        OUT_DOCS.mkdir(parents=True, exist_ok=True)
        OUT_README.mkdir(parents=True, exist_ok=True)
        OUT_DOWNLOADS.mkdir(parents=True, exist_ok=True)
        shots = []

        def write_shot(data: bytes, filename: str, caption: str, readme: bool = False, wide: bool = False, download_name: str | None = None):
            for d in (OUT_SHOTS, OUT_DOCS):
                (d / filename).write_bytes(data)
            if readme:
                (OUT_README / filename).write_bytes(data)
            if download_name:
                (OUT_DOWNLOADS / download_name).write_bytes(data)
            shots.append({"file": filename, "caption": caption, "wide": wide})
            print(f"  shot {filename} ({len(data)//1024}KB)")

        def goto_home(pg, query: str = ""):
            pg.goto(base_url + query, wait_until="load")
            pg.wait_for_timeout(200)

        # ---- 3) 모바일 390×844 대표 4장(v8) + 갤러리 ----
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, accept_downloads=True)
        mp = mctx.new_page()

        goto_home(mp)
        write_shot(
            mp.screenshot(),
            "mobile-390-home.png",
            "v9 모바일 390×844 · 첫 화면 — AI 말 믿고 올렸다가 터진 청구서 · 시나리오 탭 4개(사이드 오픈 선택) · 부검표(20,766원 폭탄·바로 실행하기)",
            readme=True,
            download_name="deploy_bill_v9_m390_home.png",
        )
        # 시나리오 SNS 떡상 — 탭 1번에 영수증이 바뀐다
        mp.click('[data-autopsy-tab="sns"]')
        mp.wait_for_timeout(250)
        assert mp.locator('[data-autopsy-field="bombAmount"]').inner_text() == "86,424원", "SNS 떡상 탭 → 86,424원"
        write_shot(
            mp.screenshot(),
            "mobile-390-autopsy-sns.png",
            "v9 모바일 390×844 · SNS 떡상(월 20만·390.6GB) 탭 클릭 직후 — Render 86,424원 청구서 폭탄 · 0원 Cloudflare Pages · 차단 3곳·바로 실행하기",
            readme=True,
            download_name="deploy_bill_v9_m390_autopsy_sns.png",
        )
        # 교차 부검 3행 — 섹션 머리로 스크롤한 뷰포트
        mp.evaluate("() => { const el = document.querySelector('.hero-cross'); window.scrollTo({top: el.getBoundingClientRect().top + window.scrollY - 8, behavior: 'instant'}); }")
        mp.wait_for_timeout(150)
        write_shot(
            mp.screenshot(),
            "mobile-390-cross.png",
            "v9 모바일 390×844 · AI 답변 30편 × 실제 요금표 교차 부검(19/30·13/30·3·1·0) — 각 행 옆 GenRank 원문 인라인 링크·2026-12-20 측정",
            readme=True,
            download_name="deploy_bill_v9_m390_cross.png",
        )
        # 영수증 PNG 저장 상태
        with mp.expect_download() as dl_png:
            mp.click("#autopsy-png")
        d_png = dl_png.value
        card_path = OUT_DOWNLOADS / "deploy_bill_v9_autopsy_sns_card.png"
        d_png.save_as(str(card_path))
        card_bytes = card_path.read_bytes()
        cw, ch = png_size(card_bytes)
        assert (cw, ch) == (1080, 1350), f"영수증 PNG 크기 {cw}×{ch}"
        assert d_png.suggested_filename == "deploy-bill-autopsy-sns.png", d_png.suggested_filename
        (OUT_SHOTS / "autopsy-card-sns.png").write_bytes(card_bytes)
        (OUT_DOCS / "autopsy-card-sns.png").write_bytes(card_bytes)
        (OUT_README / "autopsy-card-sns.png").write_bytes(card_bytes)
        shots.append({"file": "autopsy-card-sns.png", "caption": "v9 영수증 PNG 저장 결과(Canvas 1080×1350, 외부 의존 0) — SNS 떡상 · 86,424원 청구서 폭탄 · 소견", "wide": True})
        mp.evaluate("() => { const el = document.querySelector('.autopsy-receipt'); window.scrollTo({top: el.getBoundingClientRect().top + window.scrollY - 8, behavior: 'instant'}); }")
        mp.wait_for_timeout(150)
        assert "deploy-bill-autopsy-sns.png" in mp.locator("#autopsy-feedback").inner_text()
        write_shot(
            mp.screenshot(),
            "mobile-390-png.png",
            "v9 모바일 390×844 · 영수증 PNG 저장 직후 — 1080×1350 PNG 226KB 저장 안내와 바로 실행하기 5버튼(PNG·조건 링크·공식 요금·저장함·분기 .ics)",
            readme=True,
            download_name="deploy_bill_v9_m390_png_state.png",
        )

        # 모바일 갤러리 나머지
        save_gallery_mobile = [
            ("mobile-390-home-full.png", "/", "v9 모바일 390×844 · 홈 전체(v8 부검표·교차 부검·접힘 세부 계산기·무료 함정·실측 보드·FAQ)", True, None),
            ("mobile-390-discovery.png", "/", "v9 모바일 390×844 · '무료 함정' 교차 발견 카드 — 월 $0 표기 15개·한도 종료 TOP3·갱신 14.0배", False, "[aria-labelledby='discovery-title']"),
            ("mobile-390-calc.png", "/calc/", "모바일 390×844 · 계산기 — 전표·프리셋·슬라이더·KPI·상태 체험", False, None),
            ("mobile-390-ledger.png", "/calc/", "모바일 390×844 · 원장 상위 8행 + '전체 55개 플랜 보기' 토글", False, "[data-ledger-wrap]"),
            ("mobile-390-ops.png", "/ops/", "모바일 390×844 · 보안 12항목 체크리스트", False, None),
            ("mobile-390-audit.png", "/audit/", "모바일 390×844 · AI 답변 30편 해부", False, None),
            ("mobile-390-weekly.png", "/weekly/", "모바일 390×844 · 주간 변동 보드", False, None),
            ("mobile-390-reversal.png", "/reversal/", "모바일 390×844 · 반전 지수", False, None),
            ("mobile-390-traps.png", "/free-traps/", "모바일 390×844 · 무료 함정 — 월 $0 표기 15개 플랜 전수 표·GenRank 원문 인라인 링크", False, None),
            ("mobile-390-kit.png", "/kit/", "모바일 390×844 · 다음 동작 키트", False, None),
            ("mobile-390-viral.png", "/traffic/viral-100k/", "모바일 390×844 · 바이럴 폭탄 청구서", False, None),
            ("mobile-390-sources.png", "/sources/", "모바일 390×844 · 출처·기준일 — GenRank API 경로 11종 표", False, None),
            ("mobile-390-design.png", "/design/", "모바일 390×844 · 디자인·실측", False, None),
        ]
        for filename, route, caption, full, clip_sel in save_gallery_mobile:
            mp.goto(base_url + route.lstrip("/"), wait_until="load")
            mp.wait_for_timeout(150)
            if clip_sel:
                el = mp.locator(clip_sel).first
                el.scroll_into_view_if_needed()
                mp.wait_for_timeout(100)
                data = el.screenshot()
            else:
                data = mp.screenshot(full_page=full)
            write_shot(data, filename, caption, wide=full)

        # ---- 3-B) v9 런타임 상태 캡처 — Playwright route 가로채기로 실제 재현 ----
        #   loading 스켈레톤 → 4초 타임아웃(지연) + [다시 시도] → 회복 ok · HTTP 503 실패 + [다시 시도] → 회복 ok
        #   API 빈 결과(editions:[]) · /host/ 검색어 0곳 빈 결과 + [검색어 지우기] · 검색 실동작
        WEEKLY_GLOB = "**/api/weekly-status.json*"
        HOSTS_GLOB = "**/api/hosts-index.json*"
        sctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1)
        sp = sctx.new_page()
        spageerrors = []
        sp.on("pageerror", lambda e: spageerrors.append(str(e)))

        # (a) 요청이 오지 않는다 → 스켈레톤(loading) … 4초 타임아웃 → 지연 안내
        sp.route(WEEKLY_GLOB, lambda route: None)
        sp.goto(base_url, wait_until="load")
        sp.wait_for_selector('[data-freshness][data-state="loading"]', timeout=3000)
        sp.wait_for_timeout(350)
        assert sp.locator("[data-freshness] .sk-fresh").count() == 1, "loading 스켈레톤 막대"
        assert "확인 중" in sp.locator("[data-freshness-copy]").inner_text()
        fresh_el = sp.locator("[data-freshness]")
        fresh_el.scroll_into_view_if_needed()
        sp.wait_for_timeout(80)
        write_shot(fresh_el.screenshot(), "mobile-390-state-loading.png", "v9 상태 ① loading — 주간 신선도 확인 스켈레톤(점선 막대)과 '확인 중…' 안내 (4초 타임아웃 전)", readme=True, download_name="deploy_bill_v9_state_loading.png")
        sp.wait_for_function("document.querySelector('[data-freshness]').dataset.state === 'timeout'", timeout=8000)
        tmo_text = sp.locator("[data-freshness-copy]").inner_text()
        assert "4초를 넘었습니다" in tmo_text and "지연" in tmo_text, tmo_text
        assert "저장된 스냅샷(정적 HTML)" in tmo_text, tmo_text
        assert sp.locator("[data-freshness-retry]").is_visible(), "타임아웃이면 [다시 시도] 버튼"
        assert sp.locator("[data-freshness]").get_attribute("data-attempts") == "2", "타임아웃 재시도 1회 → 시도 2회"
        sp.wait_for_timeout(80)
        write_shot(fresh_el.screenshot(), "mobile-390-state-slow.png", "v9 상태 ② timeout(지연) — 응답이 4초를 넘었습니다 · 시도 2회 · [다시 시도] 버튼 · 저장된 2026-52 스냅샷으로 계속", readme=True, download_name="deploy_bill_v9_state_slow.png")
        # 다시 시도 → 정상 응답으로 회복
        sp.unroute(WEEKLY_GLOB)
        sp.click("[data-freshness-retry]")
        sp.wait_for_function("document.querySelector('[data-freshness]').dataset.state === 'ok'", timeout=5000)
        ok_text = sp.locator("[data-freshness-copy]").inner_text()
        assert "최신 2026-52주 · 2026-12-20 측정" in ok_text and "HTTP 200" in ok_text, ok_text
        assert not sp.locator("[data-freshness-retry]").is_visible(), "정상이면 재시도 버튼 숨김"

        # (b) HTTP 503 → 실패 안내 + [다시 시도] → 회복
        sp.route(WEEKLY_GLOB, lambda route: route.fulfill(status=503, content_type="application/json", body='{"ok":false}'))
        sp.goto(base_url, wait_until="load")
        sp.wait_for_function("document.querySelector('[data-freshness]').dataset.state === 'error'", timeout=8000)
        err_text = sp.locator("[data-freshness-copy]").inner_text()
        assert "실패 — HTTP 503" in err_text and "다시 시도" in err_text, err_text
        assert sp.locator("[data-freshness-retry]").is_visible()
        fresh_el.scroll_into_view_if_needed()
        sp.wait_for_timeout(80)
        write_shot(fresh_el.screenshot(), "mobile-390-state-error.png", "v9 상태 ③ error — 주간 신선도 확인 실패 HTTP 503 · 저장된 스냅샷으로 계속 · [다시 시도] 버튼", readme=True, download_name="deploy_bill_v9_state_error.png")
        sp.unroute(WEEKLY_GLOB)
        sp.click("[data-freshness-retry]")
        sp.wait_for_function("document.querySelector('[data-freshness]').dataset.state === 'ok'", timeout=5000)

        # (c) API 빈 결과 — editions: [] → '빈 결과' 안내
        empty_api = json.dumps({"ok": True, "edition": "2026-52", "measuredAt": "2026-12-20", "methodology": "v7.2", "apiSynced": True, "stale": False, "staleNotice": None, "editions": [], "plans": 55, "hosts": 20, "nextSync": {"label": "매주 월 07:00 KST", "workflow": "weekly-genrank-sync.yml"}})
        sp.route(WEEKLY_GLOB, lambda route: route.fulfill(status=200, content_type="application/json", body=empty_api))
        sp.goto(base_url, wait_until="load")
        sp.wait_for_function("document.querySelector('[data-freshness]').dataset.state === 'empty'", timeout=6000)
        emp_text = sp.locator("[data-freshness-copy]").inner_text()
        assert "빈 결과" in emp_text and "비어 있습니다" in emp_text, emp_text
        assert sp.locator("[data-freshness-retry]").is_visible()
        fresh_el.scroll_into_view_if_needed()
        sp.wait_for_timeout(80)
        write_shot(fresh_el.screenshot(), "mobile-390-state-empty-api.png", "v9 상태 ④ empty(API 빈 결과) — 응답의 editions 가 비었을 때 '빈 결과' 안내 + [다시 불러오기]")
        sp.unroute(WEEKLY_GLOB)

        # (d) /host/ 호스팅 검색·필터 — 요청 지연 → 타임아웃 → 다시 시도 → 검색 → 0곳 빈 결과 → 지우기 → 오류 → 회복
        sp.route(HOSTS_GLOB, lambda route: None)
        sp.goto(base_url + "host/", wait_until="load")
        sp.wait_for_selector('[data-host-filter][data-state="loading"]', timeout=3000)
        sp.wait_for_timeout(300)
        assert sp.locator(".hf-skeleton").count() == 4, "로딩 스켈레톤 4행"
        sp.wait_for_function("document.querySelector('[data-host-filter]').dataset.state === 'timeout'", timeout=8000)
        hf_tmo = sp.locator("[data-host-filter-copy]").inner_text()
        assert "4초를 넘었습니다" in hf_tmo and "아래 전체 표" in hf_tmo, hf_tmo
        assert sp.locator("[data-host-filter-retry]").is_visible()
        sp.unroute(HOSTS_GLOB)
        sp.click("[data-host-filter-retry]")
        sp.wait_for_function("document.querySelector('[data-host-filter]').dataset.state === 'ok'", timeout=5000)
        assert sp.locator("[data-host-row]").count() == 20, "호스팅 20곳 렌더"
        # 검색어 'zzzz' → 0곳 → 빈 결과 + [검색어 지우기]
        sp.fill("[data-host-filter-input]", "zzzz")
        sp.wait_for_timeout(150)
        assert sp.locator("[data-host-filter]").get_attribute("data-filter-state") == "empty"
        hf_empty = sp.locator("[data-host-filter-copy]").inner_text()
        assert "'zzzz'와 맞는 호스팅이 없습니다" in hf_empty and "0곳" in hf_empty, hf_empty
        assert sp.locator("[data-host-filter-reset]").is_visible()
        assert sp.locator("[data-host-row]").count() == 0
        sp.locator("[data-host-filter]").scroll_into_view_if_needed()
        sp.wait_for_timeout(100)
        write_shot(sp.locator("[data-host-filter]").screenshot(), "mobile-390-state-empty.png", "v9 상태 ⑤ 빈 결과 — /host/ 검색어 'zzzz'와 맞는 호스팅 0곳 안내와 [검색어 지우기] 버튼 · 호스팅 20곳 중 0곳", readme=True, download_name="deploy_bill_v9_state_empty.png")
        # 지우기 → 20곳 복귀 · '무료' → 일부 · 'vps' → 일부
        sp.click("[data-host-filter-reset]")
        sp.wait_for_timeout(120)
        assert sp.locator("[data-host-row]").count() == 20
        sp.fill("[data-host-filter-input]", "무료")
        sp.wait_for_timeout(120)
        free_n = int(sp.locator("[data-host-filter]").get_attribute("data-matched"))
        assert 3 <= free_n < 20 and sp.locator("[data-host-row]").count() == free_n, f"'무료' {free_n}곳"
        sp.fill("[data-host-filter-input]", "vps")
        sp.wait_for_timeout(120)
        vps_n = int(sp.locator("[data-host-filter]").get_attribute("data-matched"))
        assert 1 <= vps_n < 20 and sp.locator("[data-host-row]").count() == vps_n, f"'vps' {vps_n}곳"
        # (e) 네트워크 실패 → 오류 안내 + [다시 시도] → 회복
        sp.route(HOSTS_GLOB, lambda route: route.abort())
        sp.goto(base_url + "host/", wait_until="load")
        sp.wait_for_function("document.querySelector('[data-host-filter]').dataset.state === 'error'", timeout=6000)
        hf_err = sp.locator("[data-host-filter-copy]").inner_text()
        assert "호스팅 목록 실패 — 네트워크 오류" in hf_err, hf_err
        assert sp.locator("[data-host-filter-retry]").is_visible()
        sp.unroute(HOSTS_GLOB)
        sp.click("[data-host-filter-retry]")
        sp.wait_for_function("document.querySelector('[data-host-filter]').dataset.state === 'ok'", timeout=5000)
        assert sp.locator("[data-host-row]").count() == 20

        # (f) 관심 스택(북마크) + 다음 주 재방문 변동 배지 — localStorage 실동작
        sp.goto(base_url, wait_until="load")
        sp.evaluate("localStorage.removeItem('deploy-bill:watch:v1')")
        sp.reload(wait_until="load")
        sp.wait_for_function("document.querySelector('[data-freshness]').dataset.state === 'ok'", timeout=5000)
        assert sp.locator("[data-watch-panel]").get_attribute("data-count") == "0"
        assert sp.locator("[data-watch-empty]").is_visible() and sp.locator("[data-watch-list]").is_hidden()
        assert sp.locator("[data-watch-toggle]").count() == 3, "오안내 TOP 3 카드마다 관심 스택 버튼"
        first_watch = sp.locator("[data-watch-toggle]").first
        first_watch.scroll_into_view_if_needed()
        sp.wait_for_timeout(80)
        first_watch.click()
        sp.wait_for_timeout(150)
        watched = json.loads(sp.evaluate("localStorage.getItem('deploy-bill:watch:v1')"))
        assert len(watched) == 1 and watched[0]["planId"] == "render-static-hobby" and watched[0]["totalKrw"] == 20766 and watched[0]["edition"] == "2026-52", watched
        assert first_watch.get_attribute("aria-pressed") == "true"
        assert sp.locator("[data-watch-panel]").get_attribute("data-count") == "1"
        assert sp.locator("[data-watch-item]").count() == 1
        same_badge = sp.locator(".watch-badge").first.inner_text()
        assert "변동 없음" in same_badge and "▲" not in same_badge, same_badge
        assert "관심 스택에 담았습니다" in sp.locator("[data-watch-feedback]").inner_text()
        # 다음 주 재방문 시뮬레이션 — 저장본을 지난주(2026-51) 10,000원으로 바꿔 두고 새로고침
        sp.evaluate("""() => { const k='deploy-bill:watch:v1'; const l=JSON.parse(localStorage.getItem(k)); l[0].edition='2026-51'; l[0].totalKrw=10000; localStorage.setItem(k, JSON.stringify(l)); }""")
        sp.reload(wait_until="load")
        sp.wait_for_function("document.querySelector('[data-watch-panel]').dataset.count === '1'", timeout=5000)
        assert sp.locator("[data-watch-panel]").get_attribute("data-changed") == "1"
        badge_next = sp.locator(".watch-badge").first.inner_text()
        assert "▲ +10,766원 · 새 주차 2026-52" in badge_next, badge_next
        note_next = sp.locator(".watch-note").first.inner_text()
        assert "2026-51 저장 10,000원 → 2026-52 지금 20,766원" in note_next, note_next
        assert sp.locator("[data-watch-item]").first.get_attribute("data-watch-direction") == "up"
        assert "변동 1개 (▲1 ▼0)" in sp.locator("[data-watch-summary]").inner_text(), sp.locator("[data-watch-summary]").inner_text()
        watch_el = sp.locator("[data-watch-panel]")
        watch_el.scroll_into_view_if_needed()
        sp.wait_for_timeout(100)
        write_shot(watch_el.screenshot(), "mobile-390-watch.png", "v9 관심 스택 — 지난주(2026-51) 10,000원으로 담아 둔 Render 카드에 다음 주 재방문 변동 배지 '▲ +10,766원 · 새 주차 2026-52'", readme=True, download_name="deploy_bill_v9_watch.png")
        # 빼기 → 빈 상태
        sp.click("[data-watch-remove]")
        sp.wait_for_timeout(120)
        assert sp.locator("[data-watch-panel]").get_attribute("data-count") == "0"
        assert sp.locator("[data-watch-empty]").is_visible()
        assert json.loads(sp.evaluate("localStorage.getItem('deploy-bill:watch:v1')")) == []
        assert not spageerrors, spageerrors
        print(f"  v9 상태 검증 PASS — loading→timeout(4초·시도2회)→재시도 ok · HTTP 503→재시도 ok · API 빈 결과 · /host/ 스켈레톤→timeout→ok→'zzzz' 0곳→지우기 20곳→'무료' {free_n}곳→'vps' {vps_n}곳→네트워크 오류→재시도 ok · 관심 스택 담기/변동 배지 ▲ +10,766원/빼기, pageerror 0")
        sctx.close()

        # v6 저장함·차액 비교·분기 점검 .ics 실동작 검증 (390×844 · /calc/) — v8에서도 유지
        fctx = browser.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True)
        fp = fctx.new_page()
        ferrors = []
        fp.on("console", lambda m: ferrors.append(f"console: {m.text}") if m.type == "error" else None)
        fp.on("pageerror", lambda e: ferrors.append(f"pageerror: {e}"))
        fp.goto(base_url + "calc/", wait_until="load")
        fp.evaluate("localStorage.clear()")
        fp.reload(wait_until="load")
        fp.wait_for_timeout(120)
        assert fp.locator("#saved-bills").is_hidden(), "저장본 없음 상태가 숨겨져야 함"
        assert fp.locator("[data-save-plan] option").count() >= 20, "플랜 선택지가 있어야 함"
        fp.select_option("[data-save-plan]", "dothome-free")
        fp.click("#save-bill")
        fp.wait_for_timeout(80)
        assert fp.locator(".saved-item").count() == 1, "첫 저장본"
        assert "첫 저장본" in fp.locator(".saved-delta").first.inner_text()
        fp.locator(".calc-quick [data-preset]", has_text="바이럴 하루 5만 명").click()
        fp.wait_for_timeout(120)
        compare_text = fp.locator("#save-compare").inner_text()
        assert "+6,446원" in compare_text and "0곳 → 3곳" in compare_text, compare_text
        fp.click("#save-bill")
        fp.wait_for_timeout(80)
        assert fp.locator(".saved-item").count() == 2, "두 번째 저장본"
        assert fp.locator(".saved-delta").first.inner_text() == "직전 저장본 대비 +6,446원", fp.locator(".saved-delta").all_inner_texts()
        assert fp.locator(".saved-amount").all_inner_texts() == ["11,901원", "5,455원"], fp.locator(".saved-amount").all_inner_texts()
        fp.locator("[data-bill-save]").scroll_into_view_if_needed()
        fp.wait_for_timeout(80)
        saved_shot = fp.locator("[data-bill-save]").screenshot()
        for d in (OUT_SHOTS, OUT_DOCS):
            (d / "mobile-390-saved.png").write_bytes(saved_shot)
        (OUT_DOWNLOADS / "deploy_bill_v9_m390_saved.png").write_bytes(saved_shot)
        shots.append({"file": "mobile-390-saved.png", "caption": "모바일 390×844 · 내 조건·청구서 저장함 — 닷홈 무료 5,455원 → 바이럴 11,901원 차액(+6,446원)과 분기별 요금 점검 .ics"})
        fp.reload(wait_until="load")
        fp.wait_for_timeout(120)
        assert fp.locator(".saved-item").count() == 2, "새로고침 뒤에도 저장본 2개 유지"
        assert "저장본 2개" in fp.locator("#save-feedback").inner_text(), fp.locator("#save-feedback").inner_text()
        with fp.expect_download() as dl:
            fp.click("#download-ics")
        d = dl.value
        ics_text = Path(d.path()).read_bytes().decode("utf-8")
        assert d.suggested_filename == "deploy-bill-quarterly-reminder.ics", d.suggested_filename
        unfolded = ics_text.replace("\r\n ", "")
        for needle in ["BEGIN:VCALENDAR", "RRULE:FREQ=MONTHLY;INTERVAL=3;BYDAY=1MO", "DTSTART;TZID=Asia/Seoul:", "11\\,901원", "Dothome 무료 호스팅", "출처: GenRank.com", "END:VCALENDAR"]:
            assert needle in unfolded, needle
        for line in ics_text.split("\r\n"):
            if line:
                assert len(line.encode("utf-8")) <= 75, f"ICS 줄이 75옥텟 초과: {line}"
        (OUT_DOWNLOADS / "deploy_bill_v9_quarterly_reminder_sample.ics").write_bytes(ics_text.encode("utf-8"))
        fp.locator("[data-delete-bill]").first.click()
        fp.wait_for_timeout(80)
        assert fp.locator(".saved-item").count() == 1, "1개 삭제"
        fp.click("#clear-bills")
        fp.wait_for_timeout(80)
        assert fp.locator(".saved-item").count() == 0 and fp.locator("#saved-bills").is_hidden(), "모두 삭제"
        assert not ferrors, ferrors
        print(f"  v6 저장함 기능 검증 PASS — 저장 2개·새로고침 유지·차액 +6,446원·.ics {len(ics_text)}B·삭제·모두 삭제, 콘솔 오류 0")
        fctx.close()
        mctx.close()

        # ---- 4) 폭 대조 320 / 430 ----
        comparison = []
        for w, h, name, cap in [(320, 800, "mobile-320-home.png", "320px · v9 홈 상단"), (430, 932, "mobile-430-home.png", "430px · v9 홈 상단")]:
            cctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
            cp = cctx.new_page()
            goto_home(cp)
            data = cp.screenshot()
            for d in (OUT_SHOTS, OUT_DOCS):
                (d / name).write_bytes(data)
            comparison.append({"file": name, "caption": cap})
            print(f"  shot {name}")
            cctx.close()

        # ---- 5) 데스크톱 1440×900 대표 4장(v8) + 다른 페이지 ----
        dctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1, accept_downloads=True)
        dp = dctx.new_page()
        goto_home(dp)
        write_shot(
            dp.screenshot(),
            "desktop-1440-home.png",
            "v9 데스크톱 1440×900 · 첫 화면 — 좌: 시나리오 탭 4개+부검표(20,766원)·바로 실행하기 / 우: AI 답변 30편 × 실제 요금표 교차 부검 3행",
            readme=True,
            download_name="deploy_bill_v9_d1440_home.png",
        )
        dp.click('[data-autopsy-tab="sns"]')
        dp.wait_for_timeout(250)
        write_shot(
            dp.screenshot(),
            "desktop-1440-autopsy-sns.png",
            "v9 데스크톱 1440×900 · SNS 떡상(월 20만·390.6GB) — 86,424원 청구서 폭탄 · 0원 Cloudflare Pages · 바로 실행하기",
            readme=True,
            download_name="deploy_bill_v9_d1440_autopsy_sns.png",
        )
        dp.evaluate("() => { const el = document.querySelector('.hero-cross'); window.scrollTo({top: el.getBoundingClientRect().top + window.scrollY - 8, behavior: 'instant'}); }")
        dp.wait_for_timeout(150)
        write_shot(
            dp.screenshot(),
            "desktop-1440-cross.png",
            "v9 데스크톱 1440×900 · 교차 부검 3행 — 무료 19/30·갱신 13/30·정적 3·1·0 + 각 행 GenRank 원문 인라인 링크",
            readme=True,
            download_name="deploy_bill_v9_d1440_cross.png",
        )
        with dp.expect_download() as dl_d:
            dp.click("#autopsy-png")
        d_d = dl_d.value
        d_d.save_as(str(OUT_DOWNLOADS / "deploy_bill_v9_d1440_autopsy_sns_card.png"))
        d_dp = OUT_DOWNLOADS / "deploy_bill_v9_d1440_autopsy_sns_card.png"
        assert png_size(d_dp.read_bytes()) == (1080, 1350)
        dp.evaluate("() => { const el = document.querySelector('.autopsy-receipt'); window.scrollTo({top: el.getBoundingClientRect().top + window.scrollY - 8, behavior: 'instant'}); }")
        dp.wait_for_timeout(150)
        write_shot(
            dp.screenshot(),
            "desktop-1440-png.png",
            "v9 데스크톱 1440×900 · 영수증 PNG 저장 직후 — 1080×1350 PNG 저장 안내·바로 실행하기 5버튼",
            readme=True,
            download_name="deploy_bill_v9_d1440_png_state.png",
        )
        for name, route in NEW_PAGES:
            dp.goto(base_url + route.lstrip("/"), wait_until="load")
            dp.wait_for_timeout(150)
            png = dp.screenshot()
            (OUT_DOWNLOADS / f"deploy_bill_v9_d1440_{name}.png").write_bytes(png)
            print(f"  downloads deploy_bill_v9_d1440_{name}.png")
        dp.goto(base_url + "vs/vercel-vs-cloudflare-pages/", wait_until="load")
        dp.wait_for_timeout(150)
        (OUT_DOWNLOADS / "deploy_bill_v9_d1440_compare.png").write_bytes(dp.screenshot())

        # v9 데스크톱 — HTTP 503 오류 안내 + 오안내 TOP 3 카드
        dctx.route(WEEKLY_GLOB, lambda route: route.fulfill(status=503, content_type="application/json", body='{"ok":false}'))
        dp.goto(base_url, wait_until="load")
        dp.wait_for_function("document.querySelector('[data-freshness]').dataset.state === 'error'", timeout=8000)
        dp.evaluate("() => { const el = document.querySelector('[data-freshness]'); window.scrollTo({top: el.getBoundingClientRect().top + window.scrollY - 40, behavior: 'instant'}); }")
        dp.wait_for_timeout(150)
        write_shot(dp.screenshot(), "desktop-1440-state-error.png", "v9 데스크톱 1440×900 · 주간 신선도 확인 실패(HTTP 503) 안내와 [다시 시도] 버튼 (관심 스택·오안내 TOP 3 아래)", readme=True, download_name="deploy_bill_v9_d1440_state_error.png")
        dctx.unroute(WEEKLY_GLOB)
        dp.goto(base_url, wait_until="load")
        dp.wait_for_timeout(300)
        dp.evaluate("() => { const el = document.querySelector('.misinfo'); window.scrollTo({top: el.getBoundingClientRect().top + window.scrollY - 10, behavior: 'instant'}); }")
        dp.wait_for_timeout(150)
        write_shot(dp.screenshot(), "desktop-1440-misinfo.png", "v9 데스크톱 1440×900 · 최악의 무료 오안내 TOP 3 비교 카드 — Render 20,766원 · GCP 17,329원 · NCP 8,543원 + 관심 스택에 담기", readme=True, download_name="deploy_bill_v9_d1440_misinfo.png")
        dctx.close()

        # ---- 6) v9 첫 화면 기능 검증: 탭 전환·URL·PNG·공유·저장함·.ics·교차 부검 GenRank 링크 ----
        vctx = browser.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True)
        vp = vctx.new_page()
        verrors = []
        vp.on("console", lambda m: verrors.append(f"console: {m.text}") if m.type == "error" else None)
        vp.on("pageerror", lambda e: verrors.append(f"pageerror: {e}"))
        vp.goto(base_url, wait_until="load")
        vp.evaluate("localStorage.clear()")
        vp.reload(wait_until="load")
        vp.wait_for_timeout(200)

        tabs = vp.locator("[data-autopsy-tab]")
        assert tabs.count() == 4, f"시나리오 탭 {tabs.count()}개"
        assert vp.locator('[data-autopsy-tab="side"]').get_attribute("aria-selected") == "true"
        assert vp.locator('[data-autopsy-field="bombAmount"]').inner_text() == "20,766원"
        assert vp.locator("#autopsy-official").get_attribute("href") == "https://developers.cloudflare.com/pages/functions/pricing/"
        assert "Cloudflare Pages 공식 요금" in vp.locator("#autopsy-official").inner_text()
        assert vp.locator(".cross-row").count() == 3, "교차 부검 3행"
        for i in range(3):
            row = vp.locator(".cross-row").nth(i)
            ext = row.locator('a[href^="https://www.genrank.com/"]')
            assert ext.count() >= 2, f"교차 부검 {i+1}행 GenRank 원문 링크 {ext.count()}개"
            assert "2026-52주 · 2026-12-20 측정 · 출처: GenRank.com" in row.inner_text()
        assert vp.locator(".revisit-bar a").count() == 3, "다시 오는 이유 링크 3개"
        for needle in ["19/30", "13/30", "3·1·0", "AI 답변 30편", "호출 경로 11종", "apiSynced: true"]:
            assert needle in vp.locator(".hero-cross").inner_text(), needle

        # 탭 4개 전환
        for tid, expected in [("blog", "3,322원"), ("sns", "86,424원"), ("hn", "217,741원"), ("side", "20,766원")]:
            vp.click(f'[data-autopsy-tab="{tid}"]')
            vp.wait_for_timeout(150)
            got = vp.locator('[data-autopsy-field="bombAmount"]').inner_text()
            assert got == expected, f"{tid} 탭 → {got} (기대 {expected})"
            assert vp.locator('[data-autopsy-receipt]').get_attribute("data-scenario") == tid
        vp.click('[data-autopsy-tab="sns"]')
        vp.wait_for_timeout(200)
        assert "?scenario=sns&v=200000&mb=2" in vp.url, vp.url
        assert "Vercel Pro 95,015원" in vp.locator('[data-autopsy-field="blockedLine"]').inner_text()
        assert "390.6GB" in vp.locator('[data-autopsy-field="scenarioLine"]').inner_text()

        # 공유 URL — 로컬 미리보기에서도 공개 기준 주소(canonical)로 복사·표시
        vp.click("#autopsy-share")
        vp.wait_for_timeout(250)
        share_fb = vp.locator("#autopsy-feedback").inner_text()
        assert "?scenario=sns&v=200000&mb=2" in share_fb and "127.0.0.1" not in share_fb, share_fb
        assert "https://" in share_fb, share_fb

        # 영수증 PNG 다시 내려받아 실제 1080×1350 확인(모바일 390 문맥)
        with vp.expect_download() as dl_v:
            vp.click("#autopsy-png")
        dv = dl_v.value
        assert dv.suggested_filename == "deploy-bill-autopsy-sns.png"
        png_bytes = Path(dv.path()).read_bytes()
        assert png_size(png_bytes) == (1080, 1350)
        assert len(png_bytes) > 120_000, f"PNG {len(png_bytes)}B"
        (OUT_DOWNLOADS / "deploy_bill_v9_verify_autopsy_sns.png").write_bytes(png_bytes)

        # 내 저장함에 보관 → localStorage(BILLS_KEY) + /calc/ 저장함과 공유
        vp.click("#autopsy-save")
        vp.wait_for_timeout(200)
        save_fb = vp.locator("#autopsy-feedback").inner_text()
        assert "저장함에 보관했습니다" in save_fb and "저장본 1/10개" in save_fb, save_fb
        stored = json.loads(vp.evaluate("localStorage.getItem('deploy-bill:bills:v1')"))
        assert len(stored) == 1 and stored[0]["planId"] == "cf-pages-free" and stored[0]["monthlyGB"] == 390.6, stored
        assert stored[0]["scenario"]["visitsPerMonth"] == 200000

        # 분기 점검 .ics
        with vp.expect_download() as dl_ics:
            vp.click("#autopsy-ics")
        dics = dl_ics.value
        assert dics.suggested_filename == "deploy-bill-quarterly-reminder.ics", dics.suggested_filename
        ics_v8 = Path(dics.path()).read_bytes().decode("utf-8")
        unfolded_v8 = ics_v8.replace("\r\n ", "")
        for needle in ["BEGIN:VCALENDAR", "RRULE:FREQ=MONTHLY;INTERVAL=3;BYDAY=1MO", "390.6GB", "Cloudflare Pages Free", "출처: GenRank.com", "END:VCALENDAR"]:
            assert needle in unfolded_v8, needle
        (OUT_DOWNLOADS / "deploy_bill_v9_quarterly_reminder_sns.ics").write_bytes(ics_v8.encode("utf-8"))

        # 접힘 세부 계산기 저장함에도 바로 반영(이벤트)
        vp.locator(".detail-calc > summary").click()
        vp.wait_for_timeout(200)
        assert vp.locator(".saved-item").count() == 1, "저장함 이벤트 반영"
        assert not verrors, verrors
        print("  v9 첫 화면 기능 검증 PASS — 탭 4개(3,322→20,766→86,424→217,741원)·공유 URL·PNG 1080×1350·저장함 보관·분기 .ics·교차 부검 링크 3행, 콘솔 오류 0")

        # 쿼리로 진입 ?scenario=sns
        vp.goto(base_url + "?scenario=sns", wait_until="load")
        vp.wait_for_timeout(200)
        assert vp.locator('[data-autopsy-tab="sns"]').get_attribute("aria-selected") == "true"
        assert vp.locator('[data-autopsy-field="bombAmount"]').inner_text() == "86,424원"
        vctx.close()

        # ---- 7) 첫 화면 실측 좌표 (v8) + /free-traps/ 표 확인 ----
        POS_JS = r"""
        () => {
          const pick = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return [Math.round(r.top + window.scrollY), Math.round(r.bottom + window.scrollY)]; };
          return {
            h1: pick('h1.page-title'), lede: pick('.home-lede'), tabs: pick('.scenario-tabs'), receipt: pick('.autopsy-receipt'),
            figure: pick('.autopsy-figure-row'), receiptActions: pick('.autopsy-actions'), firstAction: pick('#autopsy-png'),
            cross: pick('.hero-cross'), revisit: pick('.revisit-bar'), detail: pick('.detail-calc'), scrollHeight: document.documentElement.scrollHeight
          };
        }
        """
        first_screen = []
        for w, h in [(390, 844), (1440, 900)]:
            vctx2 = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
            vp2 = vctx2.new_page()
            vp2.goto(base_url, wait_until="load")
            vp2.wait_for_timeout(200)
            pos = vp2.evaluate(POS_JS)
            assert pos["tabs"] and pos["tabs"][0] < h, f"{w}×{h} 탭이 첫 화면 밖: {pos['tabs']}"
            assert pos["figure"] and pos["figure"][1] <= h + 1, f"{w}×{h} 청구서 폭탄 금액이 첫 화면 밖: {pos['figure']}"
            assert pos["firstAction"] and pos["firstAction"][1] <= h + 1, f"{w}×{h} 첫 실행 버튼이 첫 화면 밖: {pos['firstAction']}"
            if w >= 900:
                assert pos["cross"] and pos["cross"][0] < h, f"{w}×{h} 교차 부검 카드가 첫 화면에 없음: {pos['cross']}"
            else:
                assert pos["cross"] and 0 <= pos["cross"][0] - pos["receipt"][1] <= 80, f"{w}×{h} 교차 부검 카드가 부검표 바로 아래 첫 섹션이 아님: receipt {pos['receipt']} cross {pos['cross']}"
            first_screen.append({"label": f"{w}×{h}", "height": h, **pos})
            vp2.goto(base_url + "free-traps/", wait_until="load")
            vp2.wait_for_timeout(150)
            assert vp2.locator(".trap-table").first.locator("tbody tr").count() == 15, "무료 함정 전수 표 15행"
            assert vp2.locator(".trap-table").nth(1).locator("tbody tr").count() == 11, "무료 한도 표 11행"
            vctx2.close()
            print(f"  v9 첫 화면 {w}×{h} — 탭 {pos['tabs']} · 폭탄 금액 {pos['figure']} · 첫 버튼 {pos['firstAction']} · 교차 부검 {pos['cross']} · 탭 4개·교차 3행·free-traps 15/11행 PASS")
        browser.close()

    httpd.shutdown()

    metrics = {
        "measuredAt": datetime.date.today().isoformat(),
        "tool": "Playwright Chromium · 로컬 dist/ 프리뷰 (BASE_PATH=/deploy-bill)",
        "viewports": viewport_results,
        "shots": shots,
        "comparison": comparison,
        "firstScreen": first_screen,
        "card": {
            "file": "autopsy-card-sns.png",
            "width": cw,
            "height": ch,
            "bytes": len(card_bytes),
            "caption": "영수증 PNG 저장 결과 — SNS 떡상(월 20만·390.6GB) · 86,424원 청구서 폭탄 · 소견",
        },
    }
    METRICS_PATH.write_text(json.dumps(metrics, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"metrics → {METRICS_PATH.relative_to(ROOT)}")

    for label, samples in all_small_samples.items():
        if samples:
            print(f"[{label}] 44px 미만 샘플 {len(samples)}종:")
            for s in samples[:12]:
                print(f"   {s['w']}×{s['h']}  {s['desc']}")


if __name__ == "__main__":
    main()
