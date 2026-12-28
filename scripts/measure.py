#!/usr/bin/env python3
"""
로컬 dist/ 실측 + 스크린샷 캡처 (Playwright Chromium, Python)

- 폭 320·360·390·412·430·1440px × 전체 정적 페이지: 가로 넘침 0·최소 글꼴·44px 미만 터치 대상·콘솔/페이지 오류
- 390×844(모바일) · 1440×900(데스크톱) 주요 페이지 스크린샷 → downloads/deploy_bill_v7_*.png · screens/(README 대표 8장)
- v6 저장함 실동작 검증(유지): 저장 2개(닷홈 무료 5,455원 → 바이럴 11,901원) → 새로고침 유지 → 차액 +6,446원 → .ics 내려받기 → 1개 삭제 → 모두 삭제
- v7 확인: 첫 화면 「다시 오는 이유」 바(저장함·분기 .ics·주간 변동) 링크 3개 · /free-traps/ 월 $0 표기 15개 표 · 첫 화면 실측 좌표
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
    "mobile-390-saved.png",
    "mobile-390-reversal.png",
    "mobile-390-traps.png",
    "desktop-1440-home.png",
    "desktop-1440-compare.png",
    "desktop-1440-traps.png",
    "desktop-1440-saved.png",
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

        # ---- 스크린샷 (390×844 모바일) ----
        OUT_SHOTS.mkdir(parents=True, exist_ok=True)
        OUT_DOCS.mkdir(parents=True, exist_ok=True)
        OUT_README.mkdir(parents=True, exist_ok=True)
        OUT_DOWNLOADS.mkdir(parents=True, exist_ok=True)
        shots = []

        def save_shot(page, route, filename, caption, full=False, wide=False, clip_sel=None):
            page.goto(base_url + route.lstrip("/"), wait_until="load")
            page.wait_for_timeout(120)
            if clip_sel:
                el = page.locator(clip_sel).first
                el.scroll_into_view_if_needed()
                page.wait_for_timeout(80)
                data = el.screenshot()
            else:
                data = page.screenshot(full_page=full)
            for d in (OUT_SHOTS, OUT_DOCS):
                (d / filename).write_bytes(data)
            if filename in README_SHOTS:
                (OUT_README / filename).write_bytes(data)
            shots.append({"file": filename, "caption": caption, "wide": wide})
            print(f"  shot {filename} ({len(data)//1024}KB)")

        mctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1)
        mp = mctx.new_page()
        save_shot(mp, "/", "mobile-390-home.png", "모바일 390×844 · 홈 첫 화면 — 대상·시점 히어로 → 월 청구액 전표·빠른 프리셋")
        save_shot(mp, "/", "mobile-390-home-full.png", "모바일 390×844 · 홈 전체(계산기·저장함·배포 전 발견·실측 보드·FAQ까지)", full=True, wide=True)
        save_shot(mp, "/", "mobile-390-discovery.png", "모바일 390×844 · '배포 전 발견' — 실제 청구액 격차 요약 카드", clip_sel="[aria-labelledby='discovery-title']")
        save_shot(mp, "/calc/", "mobile-390-calc.png", "모바일 390×844 · 계산기 — 전표·프리셋·슬라이더·KPI·상태 체험")
        save_shot(mp, "/calc/", "mobile-390-ledger.png", "모바일 390×844 · 원장 상위 8행 + '전체 55개 플랜 보기' 토글", clip_sel="[data-ledger-wrap]")
        save_shot(mp, "/ops/", "mobile-390-ops.png", "모바일 390×844 · 보안 12항목 체크리스트")
        save_shot(mp, "/audit/", "mobile-390-audit.png", "모바일 390×844 · AI 답변 30편 해부")
        save_shot(mp, "/weekly/", "mobile-390-weekly.png", "모바일 390×844 · 주간 변동 보드")
        save_shot(mp, "/reversal/", "mobile-390-reversal.png", "모바일 390×844 · 반전 지수")
        save_shot(mp, "/free-traps/", "mobile-390-traps.png", "모바일 390×844 · 무료 함정 — 월 $0 표기 15개 플랜 전수 표·무료 한도가 끝나는 지점")
        save_shot(mp, "/kit/", "mobile-390-kit.png", "모바일 390×844 · 다음 동작 키트")
        save_shot(mp, "/traffic/viral-100k/", "mobile-390-viral.png", "모바일 390×844 · 바이럴 폭탄 청구서")
        save_shot(mp, "/sources/", "mobile-390-sources.png", "모바일 390×844 · 출처·기준일 — GenRank API 경로 11종 표")
        save_shot(mp, "/design/", "mobile-390-design.png", "모바일 390×844 · 디자인·실측")
        mctx.close()

        # ---- v6 저장함·차액 비교·분기 점검 .ics 실동작 검증 (390×844) ----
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
        (OUT_SHOTS / "mobile-390-saved.png").write_bytes(saved_shot)
        (OUT_DOCS / "mobile-390-saved.png").write_bytes(saved_shot)
        (OUT_README / "mobile-390-saved.png").write_bytes(saved_shot)
        (OUT_DOWNLOADS / "deploy_bill_v7_m390_saved.png").write_bytes(saved_shot)
        shots.append({"file": "mobile-390-saved.png", "caption": "모바일 390×844 · 내 조건·청구서 저장함 — 닷홈 무료 5,455원 → 바이럴 11,901원 차액(+6,446원)과 분기별 요금 점검 .ics"})
        fp.reload(wait_until="load")
        fp.wait_for_timeout(120)
        assert fp.locator(".saved-item").count() == 2, "새로고침 뒤에도 저장본 2개 유지"
        assert "저장본 2개" in fp.locator("#save-feedback").inner_text(), fp.locator("#save-feedback").inner_text()
        with fp.expect_download() as dl:
            fp.click("#download-ics")
        d = dl.value
        ics_text = Path(d.path()).read_bytes().decode("utf-8")  # CRLF 보존(유니버설 개행 변환 금지)
        assert d.suggested_filename == "deploy-bill-quarterly-reminder.ics", d.suggested_filename
        unfolded = ics_text.replace("\r\n ", "")
        for needle in [
            "BEGIN:VCALENDAR",
            "RRULE:FREQ=MONTHLY;INTERVAL=3;BYDAY=1MO",
            "DTSTART;TZID=Asia/Seoul:",
            "11\\,901원",
            "Dothome 무료 호스팅",
            "출처: GenRank.com",
            "END:VCALENDAR",
        ]:
            assert needle in unfolded, needle
        for line in ics_text.split("\r\n"):
            if line:
                assert len(line.encode("utf-8")) <= 75, f"ICS 줄이 75옥텟 초과: {line}"
        (OUT_DOWNLOADS / "deploy_bill_v7_quarterly_reminder_sample.ics").write_bytes(ics_text.encode("utf-8"))
        fp.locator("[data-delete-bill]").first.click()
        fp.wait_for_timeout(80)
        assert fp.locator(".saved-item").count() == 1, "1개 삭제"
        fp.click("#clear-bills")
        fp.wait_for_timeout(80)
        assert fp.locator(".saved-item").count() == 0 and fp.locator("#saved-bills").is_hidden(), "모두 삭제"
        assert not ferrors, ferrors
        print(f"  v6 기능 검증 PASS — 저장 2개·새로고침 유지·차액 +6,446원·.ics {len(ics_text)}B·삭제·모두 삭제, 콘솔 오류 0")
        fctx.close()

        comparison = []
        for w, h, name, cap in [(320, 800, "mobile-320-home.png", "320px · 홈 상단"), (430, 932, "mobile-430-home.png", "430px · 홈 상단")]:
            cctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
            cp = cctx.new_page()
            cp.goto(base_url, wait_until="load")
            cp.wait_for_timeout(120)
            data = cp.screenshot()
            for d in (OUT_SHOTS, OUT_DOCS):
                (d / name).write_bytes(data)
            comparison.append({"file": name, "caption": cap})
            print(f"  shot {name}")
            cctx.close()

        # ---- 주요 신규 페이지 390×844 · 1440×900 스크린샷 → downloads/deploy_bill_v7_*.png · README용 screens/ ----
        for w, h, prefix in [(390, 844, "m390"), (1440, 900, "d1440")]:
            dctx = browser.new_context(viewport={"width": w, "height": h}, accept_downloads=True)
            dp = dctx.new_page()
            for name, route in NEW_PAGES:
                dp.goto(base_url + route.lstrip("/"), wait_until="load")
                dp.wait_for_timeout(150)
                png = dp.screenshot()
                out = OUT_DOWNLOADS / f"deploy_bill_v7_{prefix}_{name}.png"
                out.write_bytes(png)
                print(f"  downloads {out.name}")
                if prefix == "d1440" and name == "traps":
                    (OUT_README / "desktop-1440-traps.png").write_bytes(png)
            dp.goto(base_url, wait_until="load")
            dp.wait_for_timeout(150)
            home_png = dp.screenshot()
            out = OUT_DOWNLOADS / f"deploy_bill_v7_{prefix}_home.png"
            out.write_bytes(home_png)
            print(f"  downloads {out.name}")
            if prefix == "d1440":
                (OUT_README / "desktop-1440-home.png").write_bytes(home_png)
                # 데스크톱 1:1 비교 화면 → README 대표 스크린샷
                dp.goto(base_url + "vs/vercel-vs-cloudflare-pages/", wait_until="load")
                dp.wait_for_timeout(150)
                cmp_png = dp.screenshot()
                (OUT_DOWNLOADS / "deploy_bill_v7_d1440_compare.png").write_bytes(cmp_png)
                (OUT_README / "desktop-1440-compare.png").write_bytes(cmp_png)
                print("  downloads deploy_bill_v7_d1440_compare.png")
                # 데스크톱 저장함 스크린샷 — 같은 2회 저장 흐름
                dp.goto(base_url + "calc/", wait_until="load")
                dp.evaluate("localStorage.clear()")
                dp.reload(wait_until="load")
                dp.wait_for_timeout(120)
                dp.select_option("[data-save-plan]", "dothome-free")
                dp.click("#save-bill")
                dp.wait_for_timeout(80)
                dp.locator(".calc-quick [data-preset]", has_text="바이럴 하루 5만 명").click()
                dp.wait_for_timeout(120)
                dp.click("#save-bill")
                dp.wait_for_timeout(80)
                dp.locator("[data-bill-save]").scroll_into_view_if_needed()
                dp.wait_for_timeout(80)
                saved_png = dp.locator("[data-bill-save]").screenshot()
                out = OUT_DOWNLOADS / "deploy_bill_v7_d1440_saved.png"
                out.write_bytes(saved_png)
                (OUT_README / "desktop-1440-saved.png").write_bytes(saved_png)
                print(f"  downloads {out.name}")
            dctx.close()

        # ---- v7 확인: 첫 화면 「다시 오는 이유」 바 · /free-traps/ 전수 표 · 첫 화면 실측 좌표 ----
        POS_JS = r"""
        () => {
          const pick = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return [Math.round(r.top + window.scrollY), Math.round(r.bottom + window.scrollY)]; };
          return {
            title: pick('h1.page-title'), lede: pick('.home-lede'), receipt: pick('.receipt'), revisit: pick('.revisit-bar'),
            calcHead: pick('.calc-head'), firstPreset: pick('.calc-quick .btn'), slider: pick('[data-field="visitsRange"]'),
            discovery: pick('#discovery-title'), proof: pick('.proof-board'), scrollHeight: document.documentElement.scrollHeight
          };
        }
        """
        first_screen = []
        for w, h in [(390, 844), (1440, 900)]:
            vctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
            vp = vctx.new_page()
            vp.goto(base_url, wait_until="load")
            vp.wait_for_timeout(120)
            bars = vp.locator(".revisit-bar a")
            assert bars.count() == 3, f"다시 오는 이유 링크 3개여야 함: {bars.count()}"
            bar_texts = bars.all_inner_texts()
            assert "내 조건·청구서 저장함" in bar_texts[0] and "분기별 요금 점검 .ics" in bar_texts[1] and "주간 요금 변동" in bar_texts[2], bar_texts
            pos = vp.evaluate(POS_JS)
            assert pos["firstPreset"][1] <= h + 1, f"{w}×{h} 첫 프리셋 줄이 첫 화면 밖: {pos['firstPreset']}"
            first_screen.append({"label": f"{w}×{h}", "height": h, **pos})
            vp.goto(base_url + "free-traps/", wait_until="load")
            vp.wait_for_timeout(120)
            assert vp.locator(".trap-table").first.locator("tbody tr").count() == 15, "무료 함정 전수 표 15행"
            assert vp.locator(".trap-table").nth(1).locator("tbody tr").count() == 11, "무료 한도 표 11행"
            vctx.close()
            print(f"  v7 확인 {w}×{h} — 다시 오는 이유 링크 3개 · free-traps 표 15행/11행 · 첫 프리셋 {pos['firstPreset']} PASS")
        browser.close()

    httpd.shutdown()

    metrics = {
        "measuredAt": datetime.date.today().isoformat(),
        "tool": "Playwright Chromium · 로컬 dist/ 프리뷰 (BASE_PATH=/deploy-bill)",
        "viewports": viewport_results,
        "shots": shots,
        "comparison": comparison,
        "firstScreen": first_screen,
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
