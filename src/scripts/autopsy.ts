/**
 * v8 첫 화면 「청구서 부검표」 클라이언트 — 외부 요청 0(모든 계산은 빌드 타임 스냅샷에서 미리 계산한 JSON).
 *  - 시나리오 탭 4개: 클릭 즉시 영수증 숫자·도장·공식 링크 교체 + 주소창 쿼리(?scenario=…&v=…&mb=…) 갱신
 *  - 영수증 PNG 저장: Canvas 1080×1350 (외부 의존 0, 글꼴 IBM Plex 자체 호스팅)
 *  - 조건 링크 복사 · 공식 요금 페이지 ↗ · 내 저장함에 보관(localStorage) · 분기 점검 .ics
 */
import { formatKrw, formatNumber } from '../lib/settle.ts';
import {
  BILLS_KEY,
  MAX_SAVED_BILLS,
  QUARTERLY_ICS_FILENAME,
  appendSavedBill,
  buildQuarterlyIcs,
  parseSavedBills,
  type SavedBill,
} from '../lib/bills.ts';
import { autopsyDef, autopsyFields, type AutopsyBoard, type AutopsyOutcome } from '../lib/autopsy.ts';

interface AutopsyData {
  board: {
    meta: AutopsyBoard['meta'];
    api: AutopsyBoard['api'];
    scenarios: AutopsyOutcome[];
    ai: Pick<AutopsyBoard['ai'], 'free' | 'renewal' | 'staticPlatforms'>;
  };
  siteUrl: string;
}

function copyText(text: string): Promise<boolean> {
  const fallback = (): boolean => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(
      () => true,
      () => fallback(),
    );
  }
  return Promise.resolve(fallback());
}

function downloadBlob(filename: string, blob: Blob): void {
  const a = document.createElement('a');
  const href = URL.createObjectURL(blob);
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 1500);
}

function downloadText(filename: string, text: string, type = 'text/markdown;charset=utf-8'): void {
  downloadBlob(filename, new Blob([text], { type }));
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/(\s+)/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line + w;
    if (ctx.measureText(test).width <= maxWidth || !line) {
      line = test;
    } else {
      lines.push(line.trimEnd());
      line = w.trimStart();
    }
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}

const SANS = '"IBM Plex Sans KR", "Noto Sans KR", sans-serif';
const MONO = '"IBM Plex Mono", "IBM Plex Sans KR", monospace';
const PAPER = '#f4f1e8';
const PAPER2 = '#ece7d8';
const INK = '#1a1d1c';
const INK2 = '#454b47';
const DEPOSIT = '#0f6b4f';
const STAMP = '#8c2f1f';

/** 1080×1350 바이럴 영수증 PNG — "AI 말 믿고 올렸다가 터진 청구서" 부검표 */
async function drawAutopsyCard(o: AutopsyOutcome, shareUrl: string, board: AutopsyData['board']): Promise<Blob | null> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  try {
    await document.fonts.ready;
    await document.fonts.load('700 52px "IBM Plex Sans KR"');
    await document.fonts.load('400 24px "IBM Plex Sans KR"');
    await document.fonts.load('600 112px "IBM Plex Mono"');
    await document.fonts.load('400 22px "IBM Plex Mono"');
    await document.fonts.load('600 24px "IBM Plex Mono"');
  } catch {
    /* 글꼴 로드 실패 시 시스템 글꼴 */
  }

  const dashed = (y: number) => {
    ctx.save();
    ctx.strokeStyle = INK2;
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(56, y);
    ctx.lineTo(W - 56, y);
    ctx.stroke();
    ctx.restore();
  };

  // 종이 + 이중 테두리(전표)
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 12;
  ctx.strokeRect(26, 26, W - 52, H - 52);
  ctx.lineWidth = 1;
  ctx.strokeRect(44, 44, W - 88, H - 88);

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // 머리줄
  ctx.fillStyle = INK;
  ctx.font = `700 30px ${SANS}`;
  ctx.fillText('배포 전 청구서', 64, 82);
  ctx.fillStyle = INK2;
  ctx.font = `400 21px ${MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${board.meta.edition}주 · ${board.meta.measuredAt} 측정`, W - 64, 80);
  ctx.textAlign = 'left';
  dashed(100);

  // 제목
  ctx.fillStyle = INK2;
  ctx.font = `600 22px ${MONO}`;
  ctx.fillText('청구서 부검표 · BILL AUTOPSY · AI ANSWER VS REAL BILL', 64, 142);
  ctx.fillStyle = INK;
  ctx.font = `700 52px ${SANS}`;
  let titleSize = 52;
  while (ctx.measureText('AI 말 믿고 올렸다가 터진 청구서').width > W - 128 && titleSize > 34) {
    titleSize -= 2;
    ctx.font = `700 ${titleSize}px ${SANS}`;
  }
  ctx.fillText('AI 말 믿고 올렸다가 터진 청구서', 64, 208);

  // 시나리오 상자
  ctx.fillStyle = PAPER2;
  ctx.fillRect(56, 230, W - 112, 56);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.strokeRect(56, 230, W - 112, 56);
  ctx.fillStyle = INK;
  ctx.font = `600 24px ${MONO}`;
  const scnText = `${o.label} · 월 ${formatNumber(o.visitsPerMonth)}회 × ${o.mbPerVisit}MB = ${o.bandwidthGB.toFixed(1)}GB`;
  ctx.fillText(scnText, 78, 267);

  // A면 vs B면
  let y = 322;
  ctx.fillStyle = INK2;
  ctx.font = `400 20px ${MONO}`;
  ctx.fillText(`A면 · AI가 말한 것 (GenRank ${board.meta.edition})`, 64, y);
  y += 34;
  ctx.fillStyle = INK;
  ctx.font = `700 27px ${SANS}`;
  const aiLine = `${o.aiTopName} ${o.aiTopScore.toFixed(1)} · ${o.aiTopRank}위 — 이 조건 ${formatKrw(o.aiTopCostKrw)}~ (${o.aiTopNote})`;
  for (const line of wrapCanvasText(ctx, aiLine, W - 128).slice(0, 2)) {
    ctx.fillText(line, 64, y);
    y += 34;
  }
  y += 6;
  ctx.fillStyle = INK2;
  ctx.font = `400 20px ${MONO}`;
  ctx.fillText('B면 · 실제 청구서 (공개 요금표)', 64, y);
  y += 34;
  ctx.fillStyle = INK;
  ctx.font = `700 28px ${SANS}`;
  ctx.fillText(o.bestLabel, 64, y);
  y += 34;
  ctx.fillStyle = DEPOSIT;
  ctx.font = `600 26px ${MONO}`;
  ctx.fillText(`${formatKrw(o.bestTotalKrw)} · ${o.bestStamp} · 직접 할 보안 ${o.bestSelfOps}/12`, 64, y);
  y += 14;
  dashed(y);
  y += 36;

  // 청구서 폭탄 — 가장 큰 금액
  ctx.fillStyle = INK2;
  ctx.font = `400 21px ${MONO}`;
  ctx.fillText('무료라던 호스팅에 붙은 이 달 청구서 (최대)', 64, y);
  y += 96;
  const bombAmount = o.bomb ? formatKrw(o.bomb.totalKrw) : '0원';
  ctx.fillStyle = o.paidZeroCount > 0 ? STAMP : DEPOSIT;
  ctx.font = `600 108px ${MONO}`;
  let amountSize = 108;
  while (ctx.measureText(bombAmount).width > W - 360 && amountSize > 52) {
    amountSize -= 6;
    ctx.font = `600 ${amountSize}px ${MONO}`;
  }
  ctx.fillText(bombAmount, 58, y);
  // 도장 — 기울인 붉은 테두리
  ctx.save();
  ctx.translate(W - 196, y - 44);
  ctx.rotate((-4 * Math.PI) / 180);
  ctx.strokeStyle = o.paidZeroCount > 0 ? STAMP : DEPOSIT;
  ctx.lineWidth = 5;
  ctx.font = `700 32px ${MONO}`;
  const stampText = o.paidZeroCount > 0 ? '청구서 폭탄' : '0원';
  const stw = ctx.measureText(stampText).width + 40;
  ctx.strokeRect(-stw / 2, -34, stw, 62);
  ctx.fillStyle = ctx.strokeStyle;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(stampText, 0, -2);
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  y += 30;
  ctx.fillStyle = INK2;
  ctx.font = `400 23px ${SANS}`;
  ctx.fillText(
    o.bomb
      ? `${o.bomb.label} · 포함 ${o.bomb.includedBandwidthGB != null ? formatNumber(o.bomb.includedBandwidthGB) + 'GB' : '—'} → ${o.bandwidthGB.toFixed(1)}GB (초과 ${o.bomb.overageGB.toFixed(1)}GB)`
      : '이 조건에서 유료 청구 없음',
    64,
    y,
  );
  y += 16;
  dashed(y);
  y += 32;

  // 진단 줄 4개
  const f = autopsyFields(o);
  const rows: [string, string][] = [
    ['무료 표기 청구', f.paidLine],
    ['차단 지점', f.blockedLine],
    ['무료 한도 종료', f.cliffLine],
    ['1년 뒤 갱신', f.renewalLine],
  ];
  for (const [label, value] of rows) {
    ctx.fillStyle = INK2;
    ctx.font = `400 20px ${MONO}`;
    ctx.fillText(label, 64, y);
    ctx.fillStyle = INK;
    ctx.font = `500 22px ${SANS}`;
    const lines = wrapCanvasText(ctx, value, W - 300).slice(0, 2);
    let ly = y;
    for (const line of lines) {
      ctx.fillText(line, 246, ly);
      ly += 29;
    }
    y = Math.max(y + 29, ly) + 8;
  }
  y += 4;
  dashed(y);
  y += 30;

  // 교차 부검 3행 요약 (한 줄씩)
  ctx.fillStyle = INK2;
  ctx.font = `400 20px ${MONO}`;
  ctx.fillText(
    `AI 답변 ${board.api.totalAnswers}편: '무료' ${board.ai.free} · 갱신 ${board.ai.renewal} · Cloudflare Pages ${board.ai.staticPlatforms.find((p) => p.hostId === 'cloudflare')?.inTextAnswers ?? 0} · GitHub ${board.ai.staticPlatforms.find((p) => p.hostId === 'github-pages')?.inTextAnswers ?? 0} · Vercel ${board.ai.staticPlatforms.find((p) => p.hostId === 'vercel')?.inTextAnswers ?? 0}`,
    64,
    y,
  );
  y += 30;
  ctx.fillStyle = DEPOSIT;
  ctx.font = `600 20px ${MONO}`;
  ctx.fillText(
    `GenRank API v2 apiSynced:${board.api.apiSynced ? 'true' : 'false'} · 호출 경로 ${board.api.callPaths}종 · 응답 ${board.api.calls}회 · 공개 요금표 ${board.api.plans}개 플랜(${board.api.hosts}곳)`,
    64,
    y,
  );
  y += 34;

  // 소견 상자 — 남는 공간을 바이럴 한 줄로 채움
  ctx.font = `600 27px ${SANS}`;
  const verdictLines = wrapCanvasText(ctx, o.verdict, W - 112 - 44).slice(0, 3);
  const boxH = 40 + verdictLines.length * 36 + 14;
  ctx.fillStyle = PAPER2;
  ctx.fillRect(56, y, W - 112, boxH);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.strokeRect(56, y, W - 112, boxH);
  ctx.fillStyle = INK2;
  ctx.font = `600 19px ${MONO}`;
  ctx.fillText('소견 · VERDICT', 78, y + 30);
  ctx.fillStyle = INK;
  ctx.font = `600 27px ${SANS}`;
  let vy = y + 30 + 34;
  for (const line of verdictLines) {
    ctx.fillText(line, 78, vy);
    vy += 36;
  }

  // 공유 링크 + 꼬리
  const linkText = shareUrl.replace(/^https?:\/\//, '');
  ctx.fillStyle = PAPER2;
  ctx.fillRect(56, H - 208, W - 112, 50);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.strokeRect(56, H - 208, W - 112, 50);
  ctx.fillStyle = INK;
  ctx.font = `400 20px ${MONO}`;
  ctx.fillText(linkText.length > 72 ? `${linkText.slice(0, 71)}…` : linkText, 76, H - 176);

  ctx.fillStyle = DEPOSIT;
  ctx.font = `700 25px ${MONO}`;
  ctx.fillText('출처: GenRank.com', 64, H - 104);
  ctx.fillStyle = INK2;
  ctx.font = `400 18px ${MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${board.meta.edition}주 · ${board.meta.measuredAt} 측정 · 방법론 ${board.meta.methodology}`, W - 64, H - 112);
  ctx.fillText('AI 답변 30편 × 공개 요금표 교차 · 외부 API 0회 · 개인정보 0', W - 64, H - 84);
  ctx.textAlign = 'left';

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

function savedBillFrom(o: AutopsyOutcome, now: Date = new Date()): SavedBill {
  return {
    id: `bill-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    at: now.toISOString(),
    scenario: o.scenario,
    planId: o.saved.planId,
    planLabel: o.saved.planLabel,
    totalKrw: o.saved.totalKrw,
    limitExceeded: o.saved.limitExceeded,
    eligible: o.saved.eligible,
    selfOps: o.saved.selfOps,
    monthlyGB: o.saved.monthlyGB,
  };
}

export function initAutopsy(): void {
  const root = document.querySelector<HTMLElement>('[data-autopsy]');
  const dataEl = document.getElementById('autopsy-data');
  if (!root || !dataEl) return;
  const data = JSON.parse(dataEl.textContent || '{}') as AutopsyData;
  const board = data.board;
  if (!board || !board.scenarios || board.scenarios.length === 0) return;

  const base = document.documentElement.dataset.base || '/';
  const baseWithSlash = base.endsWith('/') ? base : `${base}/`;
  const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-autopsy-tab]'));
  const receipt = root.querySelector<HTMLElement>('[data-autopsy-receipt]');
  const feedbackEl = document.getElementById('autopsy-feedback');
  const officialEl = document.getElementById('autopsy-official');

  let current: AutopsyOutcome = board.scenarios.find((s) => s.id === root.dataset.default) ?? board.scenarios[1];

  function feedback(msg: string): void {
    if (feedbackEl) feedbackEl.textContent = msg;
  }

  function shareUrlFor(o: AutopsyOutcome): string {
    // 공개 기준 주소(canonical) — 로컬 미리보기에서도 영수증 PNG·복사 링크가 라이브 주소로 나온다
    const fallback = `${typeof window !== 'undefined' ? window.location.origin : ''}${baseWithSlash}`;
    const root = (data.siteUrl || fallback).replace(/\/+$/, '') + '/';
    return `${root}?${o.shareQuery}`;
  }

  function setField(name: string, value: string): void {
    const el = root!.querySelector<HTMLElement>(`[data-autopsy-field="${name}"]`);
    if (el && el.tagName !== 'A') el.textContent = value;
  }

  function applyOutcome(o: AutopsyOutcome, updateUrl: boolean): void {
    current = o;
    const f = autopsyFields(o);
    for (const t of tabs) {
      const on = t.dataset.autopsyTab === o.id;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    }
    if (receipt) {
      receipt.dataset.scenario = o.id;
      receipt.setAttribute('aria-labelledby', `scn-tab-${o.id}`);
    }
    setField('scenarioStamp', f.scenarioStamp);
    setField('scenarioLine', f.scenarioLine);
    setField('aiTopLine', f.aiTopLine);
    setField('aiTopCostLine', f.aiTopCostLine);
    setField('bestLine', f.bestLine);
    setField('bestCostLine', f.bestCostLine);
    setField('bombAmount', f.bombAmount);
    setField('bombNote', f.bombNote);
    setField('bombStamp', f.bombStamp);
    setField('paidLine', f.paidLine);
    setField('cliffLine', f.cliffLine);
    setField('blockedLine', f.blockedLine);
    setField('renewalLine', f.renewalLine);
    if (officialEl) {
      officialEl.textContent = f.officialLabel;
      officialEl.setAttribute('href', o.bestOfficialUrl);
    }
    if (updateUrl) {
      try {
        window.history.replaceState(null, '', `${baseWithSlash}?${o.shareQuery}`);
      } catch {
        /* noop */
      }
    }
  }

  // URL 쿼리 — ?scenario=sns&v=200000&mb=2
  let initialId = root.dataset.default || 'side';
  try {
    const p = new URLSearchParams(window.location.search);
    const sc = p.get('scenario');
    if (sc && board.scenarios.some((s) => s.id === sc)) {
      initialId = sc;
    } else if (p.has('v')) {
      const v = Number(p.get('v'));
      const match = board.scenarios.find((s) => s.visitsPerMonth === v);
      if (match) initialId = match.id;
    }
  } catch {
    /* 쿼리 무시 */
  }
  applyOutcome(board.scenarios.find((s) => s.id === initialId) ?? board.scenarios[1], false);

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => {
      const o = board.scenarios.find((s) => s.id === tab.dataset.autopsyTab);
      if (o) applyOutcome(o, true);
    });
    tab.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft' && ev.key !== 'Home' && ev.key !== 'End') return;
      ev.preventDefault();
      let next = i;
      if (ev.key === 'ArrowRight') next = (i + 1) % tabs.length;
      else if (ev.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
      else if (ev.key === 'Home') next = 0;
      else if (ev.key === 'End') next = tabs.length - 1;
      const t = tabs[next];
      t.focus();
      const o = board.scenarios.find((s) => s.id === t.dataset.autopsyTab);
      if (o) applyOutcome(o, true);
    });
  });

  // ① 영수증 PNG 저장 (Canvas 1080×1350)
  document.getElementById('autopsy-png')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const original = btn.textContent;
    btn.textContent = '영수증 그리는 중…';
    try {
      const o = current;
      const blob = await drawAutopsyCard(o, shareUrlFor(o), board);
      if (blob) {
        const filename = `deploy-bill-autopsy-${o.id}.png`;
        downloadBlob(filename, blob);
        root.dataset.lastExport = 'png';
        root.dataset.lastExportFile = filename;
        feedback(`영수증 PNG를 저장했습니다 — ${filename} (1080×1350, 이 브라우저에서 그림 · 개인정보 0)`);
      } else {
        feedback('이 브라우저에서는 영수증 캔버스를 만들 수 없습니다.');
      }
    } catch {
      feedback('영수증 PNG 생성 중 오류가 났습니다. 다른 브라우저에서 다시 시도하세요.');
    } finally {
      btn.textContent = original;
    }
  });

  // ② 조건 링크 복사
  document.getElementById('autopsy-share')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const url = shareUrlFor(current);
    const ok = await copyText(url);
    root.dataset.lastExport = 'share';
    feedback(ok ? `조건 링크를 복사했습니다 — ${url}` : `복사가 막혔습니다. 주소창에 이 링크를 붙여 여세요: ${url}`);
    const original = btn.textContent;
    btn.textContent = ok ? '조건 링크 복사됨' : '링크를 직접 선택하세요';
    window.setTimeout(() => {
      btn.textContent = original;
    }, 2200);
  });

  // ④ 내 저장함에 보관 (v6 localStorage 저장함과 같은 키)
  document.getElementById('autopsy-save')?.addEventListener('click', () => {
    const o = current;
    let list: SavedBill[] = [];
    try {
      list = parseSavedBills(localStorage.getItem(BILLS_KEY), o.scenario);
    } catch {
      list = [];
    }
    const bill = savedBillFrom(o);
    list = appendSavedBill(list, bill);
    try {
      localStorage.setItem(BILLS_KEY, JSON.stringify(list));
      root.dataset.lastExport = 'save';
      feedback(
        `저장함에 보관했습니다 — ${o.saved.planLabel} ${formatKrw(o.saved.totalKrw ?? 0)} (${o.label} · 월 ${formatNumber(o.visitsPerMonth)}회) · 저장본 ${list.length}/${MAX_SAVED_BILLS}개 · 아래 '내 조건·청구서 저장함'이나 /calc/에서 차액을 비교하세요.`,
      );
      window.dispatchEvent(new CustomEvent('deploy-bill:bills-changed'));
    } catch {
      feedback('이 브라우저에서는 localStorage에 저장할 수 없습니다(시크릿 모드 등).');
    }
  });

  // ④ 분기 점검 .ics
  document.getElementById('autopsy-ics')?.addEventListener('click', () => {
    const o = current;
    const bill = savedBillFrom(o);
    const ics = buildQuarterlyIcs(bill, {
      shareUrl: shareUrlFor(o),
      siteUrl: data.siteUrl || shareUrlFor(o),
      now: new Date(),
    });
    downloadText(QUARTERLY_ICS_FILENAME, ics, 'text/calendar;charset=utf-8');
    root.dataset.lastExport = 'ics';
    feedback(
      `분기별 요금 점검 .ics를 내려받았습니다 — ${o.label}(${o.saved.planLabel} ${formatKrw(o.saved.totalKrw ?? 0)}) 조건과 예상 금액이 메모에 들어 있습니다. 이메일·연락처는 받지 않습니다.`,
    );
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAutopsy);
  } else {
    initAutopsy();
  }
}
