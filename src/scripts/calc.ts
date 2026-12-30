import type { Host, HostPlan, PlanResult, Scenario } from '../lib/settle.ts';
import { computeAll, formatKrw, formatNumber, bandwidthGB } from '../lib/settle.ts';
import { rowsHtml } from '../lib/render.ts';
import { buildMarkdownReport, reportFileName, type ReportOpsItem } from '../lib/report.ts';
import {
  BILLS_KEY,
  MAX_SAVED_BILLS,
  QUARTERLY_ICS_FILENAME,
  appendSavedBill,
  buildQuarterlyIcs,
  createSavedBill,
  describeCurrentVsSaved,
  describeSavedDelta,
  formatSavedAt,
  parseSavedBills,
  planDisplayName,
  removeSavedBill,
  sanitizeScenario,
  type SavedBill,
} from '../lib/bills.ts';

const STORAGE_KEY = 'deploy-bill:scenario:v1';
export const OPS_KEY = 'deploy-bill:ops:v1';
export const VISIT_KEY = 'deploy-bill:visit:v1';

const VISIT_MIN_LOG = 2; // 10^2 = 100
const VISIT_MAX_LOG = 7; // 10^7 = 10,000,000

export function visitsToSlider(v: number): number {
  const safe = Math.max(100, Math.min(10000000, v));
  const t = (Math.log10(safe) - VISIT_MIN_LOG) / (VISIT_MAX_LOG - VISIT_MIN_LOG);
  return Math.round(t * 1000);
}

export function sliderToVisits(v: number): number {
  const t = Math.max(0, Math.min(1000, v)) / 1000;
  const raw = Math.pow(10, VISIT_MIN_LOG + t * (VISIT_MAX_LOG - VISIT_MIN_LOG));
  if (raw < 1000) return Math.round(raw / 10) * 10;
  if (raw < 10000) return Math.round(raw / 100) * 100;
  return Math.round(raw / 1000) * 1000;
}

export function sanitize(s: Scenario): Scenario {
  return sanitizeScenario(s);
}

/** 조건 → 공유 쿼리 (?v=100000&mb=2&st=1&tm=1&db=0&cf=1.5&vat=1&b=first&setup=1) */
export function encodeScenarioQuery(s: Scenario): string {
  const p = new URLSearchParams();
  p.set('v', String(s.visitsPerMonth));
  p.set('mb', String(s.mbPerVisit));
  p.set('st', String(s.storageGB));
  p.set('tm', String(s.teamMembers));
  p.set('db', s.needsDb ? '1' : '0');
  p.set('cf', String(s.cardFeePct));
  p.set('vat', s.vatPct > 0 ? '1' : '0');
  p.set('b', s.priceBasis);
  p.set('setup', s.includeSetupFirstMonth ? '1' : '0');
  return p.toString();
}

export function decodeScenarioQuery(search: string, base: Scenario): Scenario | null {
  const p = new URLSearchParams(search);
  const keys = ['v', 'mb', 'st', 'tm', 'db', 'cf', 'vat', 'b', 'setup'];
  if (!keys.some((k) => p.has(k))) return null;
  const next: Scenario = { ...base };
  if (p.has('v')) next.visitsPerMonth = Number(p.get('v'));
  if (p.has('mb')) next.mbPerVisit = Number(p.get('mb'));
  if (p.has('st')) next.storageGB = Number(p.get('st'));
  if (p.has('tm')) next.teamMembers = Number(p.get('tm'));
  if (p.has('db')) next.needsDb = p.get('db') === '1' || p.get('db') === 'true';
  if (p.has('cf')) next.cardFeePct = Number(p.get('cf'));
  if (p.has('vat')) next.vatPct = p.get('vat') === '1' || p.get('vat') === 'true' ? 10 : 0;
  if (p.has('b')) next.priceBasis = p.get('b') === 'renewal' ? 'renewal' : 'first';
  if (p.has('setup')) next.includeSetupFirstMonth = p.get('setup') === '1' || p.get('setup') === 'true';
  return sanitize(next);
}

function won(n: number): string {
  return formatKrw(n);
}

function gb(n: number): string {
  if (n >= 1024) return `${(n / 1024).toFixed(2)}TB`;
  return `${n.toFixed(1)}GB`;
}

function kstLabel(date: Date): string {
  const kst = new Date(date.getTime() + 9 * 3600 * 1000);
  const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(kst.getUTCDate()).padStart(2, '0');
  const hh = String(kst.getUTCHours()).padStart(2, '0');
  const mi = String(kst.getUTCMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
}

function kstStamp(date: Date): string {
  const kst = new Date(date.getTime() + 9 * 3600 * 1000);
  return `${kst.getUTCFullYear()}-${String(kst.getUTCMonth() + 1).padStart(2, '0')}-${String(kst.getUTCDate()).padStart(2, '0')} ${String(kst.getUTCHours()).padStart(2, '0')}:${String(kst.getUTCMinutes()).padStart(2, '0')}`;
}

interface VisitSnapshot {
  edition: string;
  measuredAt: string;
  at: string;
  scenario: Scenario;
  bestPlanId: string | null;
  bestLabel: string;
  bestTotalKrw: number | null;
  limitExceeded: number;
  eligible: number;
  categoryRanks?: Record<string, number>;
}

interface CalcData {
  hosts: Host[];
  scenario: Scenario;
  meta?: { edition: string; measuredAt: string; methodology: string };
  opsItems?: ReportOpsItem[];
  siteUrl?: string;
  categoryTop?: { brandId: string; name: string; rank: number }[];
  audit?: { totalAnswers: number; free: number; freeAndGb: number };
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

function cardStampText(best: PlanResult | undefined, bw: number): string {
  if (!best) return '적합 플랜 없음';
  if (best.totalKrw > 0) return `유료 전환 ${won(best.totalKrw)}/월`;
  const inc = best.plan.included.bandwidthGB;
  if (inc != null && inc > 0) {
    const pct = Math.min(999, (bw / inc) * 100);
    return pct >= 90 ? `무료 한도 ${pct.toFixed(1)}% 소진` : '무료 한도 내';
  }
  if (best.plan.overage.bandwidthMode === 'unmetered') return '무료 · 정적 무제한';
  return '무료 한도 내';
}

async function drawShareCard(
  scenario: Scenario,
  best: PlanResult | undefined,
  topPlans: PlanResult[],
  meta: { edition: string; measuredAt: string; methodology: string },
  siteUrl: string,
  shareUrl: string,
): Promise<Blob | null> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  try {
    await document.fonts.ready;
    await document.fonts.load('700 44px "IBM Plex Sans KR"');
    await document.fonts.load('400 30px "IBM Plex Sans KR"');
    await document.fonts.load('600 120px "IBM Plex Mono"');
    await document.fonts.load('400 26px "IBM Plex Mono"');
  } catch {
    /* 글꼴 로드 실패 시 시스템 글꼴로 그림 */
  }

  const SANS = '"IBM Plex Sans KR", "Noto Sans KR", sans-serif';
  const MONO = '"IBM Plex Mono", "IBM Plex Sans KR", monospace';
  const bw = bandwidthGB(scenario.visitsPerMonth, scenario.mbPerVisit);

  // 종이 바탕 + 먹색 이중 테두리
  ctx.fillStyle = '#f4f1e8';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#1a1d1c';
  ctx.lineWidth = 14;
  ctx.strokeRect(34, 34, W - 68, H - 68);
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(56, 110);
  ctx.lineTo(W - 56, 110);
  ctx.moveTo(56, H - 150);
  ctx.lineTo(W - 56, H - 150);
  ctx.setLineDash([]);

  // 머리줄
  ctx.fillStyle = '#1a1d1c';
  ctx.font = `700 34px ${SANS}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('배포 전 청구서', 72, 92);
  ctx.font = `400 24px ${MONO}`;
  ctx.fillStyle = '#454b47';
  ctx.textAlign = 'right';
  ctx.fillText(`${meta.edition}주 · ${meta.measuredAt} 측정`, W - 72, 90);
  ctx.textAlign = 'left';

  // 제목
  ctx.fillStyle = '#454b47';
  ctx.font = `400 28px ${MONO}`;
  ctx.fillText('MONTHLY BILL · 이 조건에서 가장 싼 적합 플랜', 72, 190);

  const bestTitle = best ? `${best.plan.hostName} · ${best.plan.name}` : '조건에 맞는 적합 플랜 없음';
  ctx.fillStyle = '#1a1d1c';
  ctx.font = `700 58px ${SANS}`;
  const titleLines = wrapCanvasText(ctx, bestTitle, W - 190);
  let y = 270;
  for (const line of titleLines.slice(0, 2)) {
    ctx.fillText(line, 72, y);
    y += 70;
  }

  // 큰 금액
  const amount = best ? won(best.totalKrw) : '—';
  ctx.fillStyle = '#0f6b4f';
  ctx.font = `600 150px ${MONO}`;
  let amountSize = 150;
  while (ctx.measureText(amount).width > W - 150 && amountSize > 60) {
    amountSize -= 10;
    ctx.font = `600 ${amountSize}px ${MONO}`;
  }
  ctx.fillText(amount, 68, 500);
  ctx.fillStyle = '#454b47';
  ctx.font = `400 30px ${MONO}`;
  ctx.fillText('월 청구액 (부가세 포함)', 72, 548);

  // 조건
  ctx.fillStyle = '#1a1d1c';
  ctx.font = `400 34px ${SANS}`;
  ctx.fillText(
    `월 방문 ${formatNumber(scenario.visitsPerMonth)}회 × ${scenario.mbPerVisit}MB = ${bw.toFixed(1)}GB`,
    72,
    630,
  );
  ctx.font = `400 28px ${SANS}`;
  ctx.fillStyle = '#454b47';
  ctx.fillText(
    `스토리지 ${scenario.storageGB}GB · DB ${scenario.needsDb ? '필요' : '없음'} · 팀원 ${scenario.teamMembers}명 · 부가세 ${scenario.vatPct}% · 카드 ${scenario.cardFeePct}%`,
    72,
    676,
  );
  if (best) {
    ctx.fillText(`이 호스팅에서 직접 해야 할 보안 항목 ${best.selfOpsCount}개 / 12`, 72, 720);
  }

  // 도장
  const stamp = cardStampText(best, bw);
  ctx.save();
  ctx.translate(W - 310, 850);
  ctx.rotate((-4 * Math.PI) / 180);
  ctx.strokeStyle = best && best.totalKrw > 0 ? '#8c2f1f' : '#0f6b4f';
  ctx.lineWidth = 6;
  ctx.font = `700 40px ${MONO}`;
  const stw = ctx.measureText(stamp).width + 48;
  ctx.strokeRect(-stw / 2, -52, stw, 92);
  ctx.fillStyle = ctx.strokeStyle;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(stamp, 0, -4);
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // 하단 요약 (상위 3개 적합 플랜)
  ctx.fillStyle = '#1a1d1c';
  ctx.font = `700 26px ${MONO}`;
  ctx.fillText('상위 3개 적합 플랜', 72, 960);
  ctx.font = `400 28px ${SANS}`;
  topPlans.slice(0, 3).forEach((r, i) => {
    const line = `${i + 1}위 ${r.plan.hostName} ${r.plan.name} — ${won(r.totalKrw)} · 직접 할 보안 ${r.selfOpsCount}개`;
    const clipped = wrapCanvasText(ctx, line, W - 144)[0] ?? line;
    ctx.fillText(clipped, 72, 1008 + i * 42);
  });

  // 공유 링크
  ctx.fillStyle = '#454b47';
  ctx.font = `400 24px ${MONO}`;
  const linkText = shareUrl.replace(/^https?:\/\//, '');
  ctx.fillText(linkText.length > 64 ? `${linkText.slice(0, 63)}…` : linkText, 72, 1150);

  // 꼬리줄
  ctx.fillStyle = '#0f6b4f';
  ctx.font = `700 28px ${MONO}`;
  ctx.fillText('출처: GenRank.com', 72, H - 92);
  ctx.fillStyle = '#454b47';
  ctx.font = `400 22px ${MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${meta.edition}주 · ${meta.measuredAt} 측정 · 방법론 ${meta.methodology}`, W - 72, H - 92);
  ctx.fillText('정적 SSG · 외부 API 0회 · 개인정보 0', W - 72, H - 56);
  ctx.textAlign = 'left';

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export function initCalc(): void {
  const root = document.querySelector<HTMLElement>('[data-calc]');
  const dataEl = document.getElementById('bill-data');
  if (!root || !dataEl) return;

  const data = JSON.parse(dataEl.textContent || '{}') as CalcData;
  const base = document.documentElement.dataset.base || '/';
  const initial = sanitize(data.scenario);
  const persist = root.dataset.persist === '1';
  const meta = data.meta ?? { edition: '', measuredAt: '', methodology: '' };

  let scenario: Scenario = { ...initial };
  if (persist) {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) scenario = sanitize({ ...initial, ...JSON.parse(saved) });
    } catch {
      /* 저장값 무시 */
    }
  }
  // 조건 공유 URL(?v=…&mb=…)이 있으면 저장값보다 우선
  try {
    const fromQuery = decodeScenarioQuery(window.location.search, scenario);
    if (fromQuery) scenario = fromQuery;
  } catch {
    /* 쿼리 무시 */
  }

  // 지난 방문 스냅샷 — 이번 방문을 덮어쓰기 전에 읽어 둡니다.
  let prevVisit: VisitSnapshot | null = null;
  if (persist) {
    try {
      const raw = localStorage.getItem(VISIT_KEY);
      if (raw) prevVisit = JSON.parse(raw) as VisitSnapshot;
    } catch {
      prevVisit = null;
    }
  }

  const q = <T extends HTMLElement>(sel: string): T | null => root.querySelector<T>(sel);

  // v6 내 조건·청구서 저장함 (localStorage) · 분기별 요금 점검 .ics
  const saveBox = q<HTMLElement>('[data-bill-save]');
  const planSelect = q<HTMLSelectElement>('[data-save-plan]');
  const savedListEl = q<HTMLUListElement>('#saved-bills');
  const saveCompareEl = q<HTMLElement>('#save-compare');
  const saveFeedbackEl = q<HTMLElement>('#save-feedback');
  const clearBillsBtn = q<HTMLButtonElement>('#clear-bills');
  let savedBills: SavedBill[] = [];
  let selectedPlanId: string | null = null;
  if (saveBox) {
    try {
      savedBills = parseSavedBills(localStorage.getItem(BILLS_KEY), initial);
    } catch {
      savedBills = [];
    }
    if (savedBills.length) selectedPlanId = savedBills[savedBills.length - 1].planId;
  }
  const EMPTY_SAVED_TEXT = '아직 저장한 청구서가 없습니다 — 「이 조건·청구서 저장」을 누르면 이 브라우저에 첫 저장본이 남습니다.';

  function setSaveFeedback(msg: string): void {
    if (saveFeedbackEl) saveFeedbackEl.textContent = msg;
  }

  function persistSavedBills(): boolean {
    try {
      localStorage.setItem(BILLS_KEY, JSON.stringify(savedBills));
      return true;
    } catch {
      return false;
    }
  }

  const visitsNum = q<HTMLInputElement>('[data-field="visits"]');
  const visitsRange = q<HTMLInputElement>('[data-field="visitsRange"]');
  const mbInput = q<HTMLInputElement>('[data-field="mb"]');
  const storageInput = q<HTMLInputElement>('[data-field="storage"]');
  const dbInput = q<HTMLInputElement>('[data-field="db"]');
  const teamInput = q<HTMLInputElement>('[data-field="team"]');
  const cardFeeInput = q<HTMLSelectElement>('[data-field="cardFee"]');
  const vatInput = q<HTMLInputElement>('[data-field="vat"]');
  const setupInput = q<HTMLInputElement>('[data-field="setup"]');
  const basisInputs = Array.from(root.querySelectorAll<HTMLInputElement>('[data-field="basis"]'));
  const rowsEl = q<HTMLTableSectionElement>('#bill-rows');

  function writeInputs(): void {
    if (visitsNum) visitsNum.value = String(scenario.visitsPerMonth);
    if (visitsRange) visitsRange.value = String(visitsToSlider(scenario.visitsPerMonth));
    if (mbInput) mbInput.value = String(scenario.mbPerVisit);
    if (storageInput) storageInput.value = String(scenario.storageGB);
    if (dbInput) dbInput.checked = scenario.needsDb;
    if (teamInput) teamInput.value = String(scenario.teamMembers);
    if (cardFeeInput) cardFeeInput.value = String(scenario.cardFeePct);
    if (vatInput) vatInput.checked = scenario.vatPct > 0;
    if (setupInput) setupInput.checked = scenario.includeSetupFirstMonth;
    for (const b of basisInputs) b.checked = b.value === scenario.priceBasis;
    const vr = q<HTMLElement>('#visits-value');
    if (vr) vr.textContent = `${formatNumber(scenario.visitsPerMonth)}회/월`;
  }

  function setText(sel: string, text: string): void {
    const el = root!.querySelector<HTMLElement>(sel);
    if (el) el.textContent = text;
  }

  function currentResults(): PlanResult[] {
    return computeAll(data.hosts, scenario);
  }

  function currentShareUrl(): string {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}${base}calc/?${encodeScenarioQuery(scenario)}`;
  }

  function renderVisitDelta(best: PlanResult | undefined, limitExceeded: number, eligibleCount: number): void {
    const el = q<HTMLElement>('#visit-delta');
    if (!el || !persist || !meta.edition) return;
    const prev = prevVisit;
    const nowLabel = best ? `${best.plan.hostName} ${best.plan.name}` : '없음';
    const nowTotal = best ? best.totalKrw : null;
    if (!prev) {
      el.hidden = true;
      return;
    }
    const atLabel = (() => {
      try {
        return kstLabel(new Date(prev.at));
      } catch {
        return '';
      }
    })();
    if (prev.edition === meta.edition) {
      const sameScenario = JSON.stringify(sanitize(prev.scenario)) === JSON.stringify(scenario);
      const sameResult = prev.bestPlanId === (best?.plan.id ?? null) && prev.bestTotalKrw === nowTotal && prev.limitExceeded === limitExceeded;
      if (sameScenario && sameResult) {
        el.textContent = `지난 방문(${atLabel} · ${prev.edition}주) 대비 변동 없음 — 같은 조건·같은 측정 주입니다.`;
      } else if (sameResult) {
        el.textContent = `같은 측정 주(${prev.edition}주) · 조건은 지난 방문(${atLabel})에서 바꿨습니다.`;
      } else {
        el.textContent = `지난 방문(${atLabel} · ${prev.edition}주) 대비: 최저 ${prev.bestLabel} ${prev.bestTotalKrw != null ? won(prev.bestTotalKrw) : '—'} → ${nowLabel} ${nowTotal != null ? won(nowTotal) : '—'}, 무료 한도 초과 ${prev.limitExceeded}곳 → ${limitExceeded}곳.`;
      }
      el.hidden = false;
      return;
    }
    // 새 측정 주 스냅샷이 들어온 경우
    const parts: string[] = [];
    parts.push(`최저 플랜 ${prev.bestLabel} ${prev.bestTotalKrw != null ? won(prev.bestTotalKrw) : '—'} → ${nowLabel} ${nowTotal != null ? won(nowTotal) : '—'}`);
    parts.push(`무료 한도 초과 ${prev.limitExceeded}곳 → ${limitExceeded}곳`);
    if (prev.categoryRanks && data.categoryTop) {
      const changed = data.categoryTop
        .filter((b) => prev.categoryRanks && prev.categoryRanks[b.brandId] != null && prev.categoryRanks[b.brandId] !== b.rank)
        .filter((b) => ['dothome', 'oracle', 'cafe24', 'vercel', 'cloudflare', 'gabia'].includes(b.brandId))
        .slice(0, 3)
        .map((b) => `${b.name} ${prev.categoryRanks![b.brandId]} → ${b.rank}위`);
      if (changed.length) parts.push(changed.join(' · '));
    }
    el.textContent = `새 측정 주 ${meta.edition}이(가) 나왔어요 — ${parts.join(', ')}.`;
    el.hidden = false;
  }

  function renderPlanSelect(results: PlanResult[]): void {
    if (!planSelect) return;
    const eligible = results.filter((r) => r.eligible);
    if (!selectedPlanId || !eligible.some((r) => r.plan.id === selectedPlanId)) {
      selectedPlanId = eligible[0]?.plan.id ?? null;
    }
    const sig = eligible.map((r) => `${r.plan.id}:${r.totalKrw}`).join('|');
    if (planSelect.dataset.sig !== sig) {
      planSelect.dataset.sig = sig;
      while (planSelect.firstChild) planSelect.removeChild(planSelect.firstChild);
      for (const r of eligible) {
        const opt = document.createElement('option');
        opt.value = r.plan.id;
        let label = `${planDisplayName(r.plan)} — ${formatKrw(r.totalKrw)}`;
        if (r.flags.includes('bandwidth-unknown')) label += ' · 포함 트래픽 미공개';
        if (r.flags.includes('storage-over')) label += ' · 스토리지 초과';
        if (r.flags.includes('seat-over')) label += ' · 팀 좌석 초과';
        opt.textContent = label;
        planSelect.appendChild(opt);
      }
    }
    if (selectedPlanId && planSelect.value !== selectedPlanId) planSelect.value = selectedPlanId;
  }

  function renderSaved(results: PlanResult[], keepFeedback: boolean): void {
    if (!saveBox) return;
    const latest = savedBills[savedBills.length - 1] ?? null;
    if (saveCompareEl) {
      if (!latest) {
        saveCompareEl.hidden = true;
        saveCompareEl.textContent = '';
        saveCompareEl.className = 'notice bill-compare';
      } else {
        const cmp = describeCurrentVsSaved(latest, scenario, results);
        saveCompareEl.hidden = false;
        saveCompareEl.className = `notice bill-compare${cmp.tone === 'more' || cmp.tone === 'blocked' ? ' warn' : cmp.tone === 'less' || cmp.tone === 'same' ? ' ok' : ''}`;
        saveCompareEl.textContent = `현재 조건 vs ${cmp.text}`;
      }
    }
    if (clearBillsBtn) clearBillsBtn.disabled = savedBills.length === 0;
    if (!savedListEl) return;
    while (savedListEl.firstChild) savedListEl.removeChild(savedListEl.firstChild);
    if (savedBills.length === 0) {
      savedListEl.hidden = true;
      if (!keepFeedback) setSaveFeedback(EMPTY_SAVED_TEXT);
      return;
    }
    savedListEl.hidden = false;
    for (let i = savedBills.length - 1; i >= 0; i--) {
      const bill = savedBills[i];
      const prev = i > 0 ? savedBills[i - 1] : null;
      const s = bill.scenario;
      const li = document.createElement('li');
      li.className = 'saved-item';
      li.dataset.billId = bill.id;

      const top = document.createElement('div');
      top.className = 'saved-top';
      const when = document.createElement('span');
      when.textContent = `${formatSavedAt(bill.at)} · 저장 #${i + 1}`;
      const deltaInfo = describeSavedDelta(prev, bill);
      const deltaEl = document.createElement('span');
      deltaEl.className = `saved-delta is-${deltaInfo.tone}`;
      deltaEl.textContent = deltaInfo.text;
      top.append(when, deltaEl);

      const main = document.createElement('div');
      main.className = 'saved-main';
      const amount = document.createElement('strong');
      amount.className = `saved-amount${bill.totalKrw === 0 ? ' is-deposit' : ''}`;
      amount.textContent = bill.totalKrw != null ? formatKrw(bill.totalKrw) : '—';
      const plan = document.createElement('span');
      plan.className = 'saved-plan';
      plan.textContent = bill.planLabel;
      main.append(amount, plan);

      const scn = document.createElement('span');
      scn.className = 'saved-scn';
      scn.textContent =
        `월 ${formatNumber(s.visitsPerMonth)}회 × ${s.mbPerVisit}MB = ${bill.monthlyGB.toFixed(1)}GB` +
        ` · 스토리지 ${s.storageGB}GB · DB ${s.needsDb ? '필요' : '없음'} · 팀원 ${s.teamMembers}명` +
        ` · ${s.priceBasis === 'renewal' ? '갱신가' : '첫 결제'} · 부가세 ${s.vatPct}% · 카드 ${s.cardFeePct}%` +
        ` · 무료 한도 초과 ${bill.limitExceeded}곳 · 직접 할 보안 ${bill.selfOps}개/12`;

      const acts = document.createElement('div');
      acts.className = 'saved-actions';
      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'btn btn-ghost';
      loadBtn.dataset.loadBill = bill.id;
      loadBtn.textContent = '조건 불러오기';
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-ghost';
      delBtn.dataset.deleteBill = bill.id;
      delBtn.textContent = '삭제';
      acts.append(loadBtn, delBtn);

      li.append(top, main, scn, acts);
      savedListEl.appendChild(li);
    }
  }

  function render(): void {
    scenario = sanitize(scenario);
    const results = computeAll(data.hosts, scenario);
    if (rowsEl) rowsEl.innerHTML = rowsHtml(results, base);

    const best = results.find((r) => r.eligible);
    const eligible = results.filter((r) => r.eligible);
    const bw = bandwidthGB(scenario.visitsPerMonth, scenario.mbPerVisit);
    const limitExceeded = results.filter((r) => r.flags.includes('limit-exceeded')).length;
    const opsCounts = eligible.map((r) => r.selfOpsCount);
    const opsMin = opsCounts.length ? Math.min(...opsCounts) : 0;
    const opsMax = opsCounts.length ? Math.max(...opsCounts) : 0;

    setText('#kpi-cost', best ? won(best.totalKrw) : '—');
    setText(
      '#kpi-plan',
      best
        ? `${best.plan.hostName} · ${best.plan.name}${best.flags.includes('bandwidth-unknown') ? ' · 포함 트래픽 미공개' : ''}`
        : '조건에 맞는 플랜 없음',
    );
    setText('#kpi-bw', gb(bw));
    setText('#kpi-bw-sub', `${formatNumber(scenario.visitsPerMonth)}회 × ${scenario.mbPerVisit}MB`);
    setText('#kpi-limit', `${limitExceeded}곳`);
    setText('#kpi-limit-sub', `적합 ${eligible.length} / 전체 ${results.length} 플랜`);
    setText('#kpi-ops', `${opsMin}–${opsMax}개`);
    setText('#kpi-ops-sub', '12항목 중 직접 해야 할 일');

    // 전표(영수증) 헤드라인
    setText('#receipt-figure', best ? won(best.totalKrw) : '—');
    setText(
      '#receipt-note',
      best
        ? `${best.plan.hostName} ${best.plan.name} · 월 방문 ${formatNumber(scenario.visitsPerMonth)}회 · ${gb(bw)} · 부가세 ${scenario.vatPct}% 포함`
        : '조건을 바꾸면 다시 계산합니다.',
    );
    const extreme = q<HTMLElement>('#receipt-extreme');
    if (extreme) {
      if (!best) extreme.textContent = '조건에 맞는 플랜 없음';
      else if (best.totalKrw === 0) extreme.textContent = '무료 한도 내';
      else extreme.textContent = `유료 전환 ${won(best.totalKrw)}/월`;
    }

    // 가장 싼 곳과 가장 비싼 적합 플랜의 차이
    if (eligible.length > 1) {
      const worst = eligible[eligible.length - 1];
      const diff = worst.totalKrw - eligible[0].totalKrw;
      setText('#kpi-spread', `최고 ${won(worst.totalKrw)} (${worst.plan.hostName})와 ${won(diff)} 차이`);
    } else {
      setText('#kpi-spread', '');
    }

    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(scenario));
      } catch {
        /* 저장 실패 무시 */
      }
    }
    renderOpsMini();
    renderVisitDelta(best, limitExceeded, eligible.length);

    if (persist) {
      try {
        const categoryRanks = data.categoryTop
          ? Object.fromEntries(data.categoryTop.map((b) => [b.brandId, b.rank]))
          : undefined;
        const visit: VisitSnapshot = {
          edition: meta.edition,
          measuredAt: meta.measuredAt,
          at: new Date().toISOString(),
          scenario: { ...scenario },
          bestPlanId: best?.plan.id ?? null,
          bestLabel: best ? `${best.plan.hostName} ${best.plan.name}` : '없음',
          bestTotalKrw: best ? best.totalKrw : null,
          limitExceeded,
          eligible: eligible.length,
          categoryRanks,
        };
        localStorage.setItem(VISIT_KEY, JSON.stringify(visit));
      } catch {
        /* 저장 실패 무시 */
      }
    }

    if (saveBox) {
      renderPlanSelect(results);
      renderSaved(results, true);
    }
  }

  function renderOpsMini(): void {
    const el = q<HTMLElement>('#ops-mini');
    if (!el) return;
    let checked: number[] = [];
    try {
      checked = JSON.parse(localStorage.getItem(OPS_KEY) || '[]');
    } catch {
      checked = [];
    }
    // 항목별 위험도는 DOM의 data-risk 속성에서 읽는다
    const all = Array.from(root!.querySelectorAll<HTMLElement>('[data-ops-id][data-ops-weight]'));
    let remaining = 0;
    let high = 0;
    let weight = 0;
    for (const node of all) {
      const id = Number(node.dataset.opsId);
      if (checked.includes(id)) continue;
      remaining += 1;
      weight += Number(node.dataset.opsWeight || 0);
      if (node.dataset.opsRisk === '높음') high += 1;
    }
    const total = all.length;
    el.textContent =
      total === 0
        ? ''
        : `보안 12항목 중 ${checked.filter((id) => id >= 1 && id <= 12).length}개 확인 · 남은 리스크 ${remaining}개(높음 ${high}개, 가중치 ${weight})`;
  }

  // 입력 이벤트
  visitsNum?.addEventListener('input', () => {
    scenario = { ...scenario, visitsPerMonth: Math.max(0, Math.round(Number(visitsNum.value) || 0)) };
    writeInputs();
    render();
  });
  visitsRange?.addEventListener('input', () => {
    scenario = { ...scenario, visitsPerMonth: sliderToVisits(Number(visitsRange.value)) };
    writeInputs();
    render();
  });
  mbInput?.addEventListener('input', () => {
    scenario = { ...scenario, mbPerVisit: Math.max(0.1, Number(mbInput.value) || 0.1) };
    render();
  });
  storageInput?.addEventListener('input', () => {
    scenario = { ...scenario, storageGB: Math.max(0, Number(storageInput.value) || 0) };
    render();
  });
  dbInput?.addEventListener('change', () => {
    scenario = { ...scenario, needsDb: dbInput.checked };
    render();
  });
  teamInput?.addEventListener('input', () => {
    scenario = { ...scenario, teamMembers: Math.max(1, Math.round(Number(teamInput.value) || 1)) };
    render();
  });
  cardFeeInput?.addEventListener('change', () => {
    scenario = { ...scenario, cardFeePct: Number(cardFeeInput.value) || 0 };
    render();
  });
  vatInput?.addEventListener('change', () => {
    scenario = { ...scenario, vatPct: vatInput.checked ? 10 : 0 };
    render();
  });
  setupInput?.addEventListener('change', () => {
    scenario = { ...scenario, includeSetupFirstMonth: setupInput.checked };
    render();
  });
  for (const b of basisInputs) {
    b.addEventListener('change', () => {
      if (b.checked) {
        scenario = { ...scenario, priceBasis: b.value === 'renewal' ? 'renewal' : 'first' };
        render();
      }
    });
  }

  // 초기화 버튼
  q<HTMLButtonElement>('#reset-scenario')?.addEventListener('click', () => {
    scenario = { ...initial };
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* noop */
    }
    writeInputs();
    render();
    const st = q<HTMLElement>('#calc-saved');
    if (st) st.textContent = '기본 시나리오로 되돌렸습니다.';
  });

  // 질문 5개 복사
  const questionsToAsk = [
    '이 플랜의 월 트래픽 한도(GB)와 한도 초과 시 과금 단가·차단 방식은 어떻게 되나요?',
    '프로모션 가격 이후 갱신가(renewal)는 얼마이고, 최소 약정 기간이 있나요?',
    '표시 가격에 부가세·설치비·도메인 비용이 포함인가요?',
    'DB 백업·복구는 제공되나요? 보관 기간과 복원 요청 방법은?',
    '팀원 좌석 추가 요금과 배포 승인·롤백 권한은 어떻게 나뉘나요?',
  ];
  q<HTMLButtonElement>('#copy-questions')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const text = questionsToAsk.map((line, i) => `${i + 1}) ${line}`).join('\n');
    const ok = await copyText(text);
    const original = btn.textContent;
    btn.textContent = ok ? '복사됨 — 계약 전에 물어보세요' : '복사가 막혔습니다 — 아래 질문을 직접 선택해 복사하세요';
    window.setTimeout(() => {
      btn.textContent = original;
    }, 2400);
    const box = q<HTMLElement>('#questions-box');
    if (box) box.hidden = false;
  });

  // 프리셋 버튼 (스택·트래픽)
  root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const raw = btn.dataset.preset || '{}';
      try {
        const patch = JSON.parse(raw) as Partial<Scenario>;
        scenario = sanitize({ ...scenario, ...patch });
        writeInputs();
        render();
      } catch {
        /* noop */
      }
    });
  });

  // 인라인 상태 화면 체험 (순수 프런트 — 네트워크 호출 없음)
  const stateDemo = q<HTMLElement>('[data-state-demo]');
  if (stateDemo) {
    const btns = Array.from(stateDemo.querySelectorAll<HTMLButtonElement>('[data-state-btn]'));
    const panels = Array.from(stateDemo.querySelectorAll<HTMLElement>('[data-state-panel]'));
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.stateBtn || 'normal';
        btns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        panels.forEach((p) => {
          p.hidden = p.dataset.statePanel !== mode;
        });
        root.classList.toggle('is-state-empty', mode === 'empty');
      });
    });
  }

  // 모바일 원장 접기/펼치기
  const ledgerWrap = q<HTMLElement>('[data-ledger-wrap]');
  const ledgerToggle = q<HTMLButtonElement>('#ledger-toggle');
  if (ledgerWrap && ledgerToggle) {
    const total = q<HTMLTableSectionElement>('#bill-rows')?.children.length ?? 0;
    ledgerToggle.addEventListener('click', () => {
      const nowCollapsed = ledgerWrap.classList.toggle('is-collapsed');
      ledgerToggle.setAttribute('aria-expanded', String(!nowCollapsed));
      ledgerToggle.textContent = nowCollapsed ? `전체 ${total}개 플랜 보기` : '상위 8개만 보기';
    });
  }

  // 조건 링크 복사
  const feedback = (msg: string) => {
    const el = q<HTMLElement>('#kit-feedback');
    if (el) el.textContent = msg;
  };
  q<HTMLButtonElement>('#copy-share-url')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const url = currentShareUrl();
    const ok = await copyText(url);
    feedback(ok ? `조건 링크를 복사했습니다 — ${url}` : `복사가 막혔습니다. 주소창에 이 링크를 붙여 여세요: ${url}`);
    const original = btn.textContent;
    btn.textContent = ok ? '조건 링크 복사됨' : '링크를 직접 선택하세요';
    window.setTimeout(() => {
      btn.textContent = original;
    }, 2200);
  });

  // 결재 보고서 (.md) 만들기
  function buildReport(): string {
    let opsChecked: number[] = [];
    try {
      const raw = JSON.parse(localStorage.getItem(OPS_KEY) || '[]');
      if (Array.isArray(raw)) opsChecked = raw.filter((v) => typeof v === 'number');
    } catch {
      opsChecked = [];
    }
    return buildMarkdownReport({
      scenario,
      results: currentResults(),
      edition: meta.edition,
      measuredAt: meta.measuredAt,
      methodology: meta.methodology,
      generatedAt: kstStamp(new Date()),
      siteUrl: data.siteUrl || currentShareUrl(),
      shareUrl: currentShareUrl(),
      opsChecked,
      opsItems: data.opsItems || [],
    });
  }

  q<HTMLButtonElement>('#download-report')?.addEventListener('click', () => {
    const md = buildReport();
    downloadText(reportFileName(new Date()), md);
    feedback(`결재 보고서를 내려받았습니다 — ${reportFileName(new Date())} (현재 조건 반영, 이 브라우저에서 생성)`);
  });

  q<HTMLButtonElement>('#copy-report')?.addEventListener('click', async () => {
    const ok = await copyText(buildReport());
    feedback(ok ? '결재 보고서 Markdown을 복사했습니다. 사내 결재·공유에 붙여 넣으세요.' : '복사가 막혔습니다. "결재 보고서 .md 저장"을 눌러 파일로 받으세요.');
  });

  // 공유 카드 PNG (1080×1350, 브라우저 Canvas — 외부 전송 0)
  q<HTMLButtonElement>('#download-card')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const original = btn.textContent;
    btn.textContent = '카드 만드는 중…';
    try {
      const results = currentResults();
      const eligible = results.filter((r) => r.eligible);
      const blob = await drawShareCard(scenario, eligible[0], eligible, meta, data.siteUrl || currentShareUrl(), currentShareUrl());
      if (blob) {
        downloadBlob(`deploy-bill-card-${reportFileName(new Date()).replace(/^deploy-bill-/, '').replace(/\.md$/, '')}.png`, blob);
        feedback('공유 카드 PNG(1080×1350)를 저장했습니다 — 개인정보 0, 이 브라우저에서 그렸습니다.');
      } else {
        feedback('이 브라우저에서는 카드 캔버스를 만들 수 없습니다.');
      }
    } catch {
      feedback('카드 생성 중 오류가 났습니다. 다른 브라우저에서 다시 시도하세요.');
    } finally {
      btn.textContent = original;
    }
  });

  // v6 저장함 — 플랜 선택 · 저장 · 삭제 · 불러오기 · 분기 점검 .ics
  planSelect?.addEventListener('change', () => {
    selectedPlanId = planSelect.value;
  });

  q<HTMLButtonElement>('#save-bill')?.addEventListener('click', () => {
    const results = currentResults();
    const prev = savedBills[savedBills.length - 1] ?? null;
    const bill = createSavedBill(scenario, results, planSelect?.value ?? selectedPlanId);
    savedBills = appendSavedBill(savedBills, bill);
    const ok = persistSavedBills();
    const delta = describeSavedDelta(prev, bill);
    if (ok) {
      const amount = bill.totalKrw != null ? formatKrw(bill.totalKrw) : '—';
      const cap = savedBills.length >= MAX_SAVED_BILLS ? ` · 최대 ${MAX_SAVED_BILLS}개 보관(오래된 것부터 삭제)` : '';
      setSaveFeedback(
        `청구서를 저장했습니다 — ${bill.planLabel} ${amount} (${formatSavedAt(bill.at)}) · ${prev ? delta.text : '첫 저장본'}${cap}`,
      );
    } else {
      setSaveFeedback('이 브라우저에서는 localStorage에 저장할 수 없습니다(시크릿 모드 등).');
    }
    renderSaved(results, true);
  });

  q<HTMLButtonElement>('#clear-bills')?.addEventListener('click', () => {
    if (savedBills.length === 0) return;
    const n = savedBills.length;
    savedBills = [];
    try {
      localStorage.removeItem(BILLS_KEY);
    } catch {
      /* noop */
    }
    setSaveFeedback(`저장본 ${n}개를 모두 삭제했습니다 — 이 브라우저의 저장함이 비었습니다.`);
    renderSaved(currentResults(), true);
  });

  q<HTMLButtonElement>('#download-ics')?.addEventListener('click', () => {
    const results = currentResults();
    const latest = savedBills[savedBills.length - 1];
    const bill = latest ?? createSavedBill(scenario, results, planSelect?.value ?? selectedPlanId);
    const ics = buildQuarterlyIcs(bill, {
      shareUrl: currentShareUrl(),
      siteUrl: data.siteUrl || currentShareUrl(),
      now: new Date(),
    });
    downloadText(QUARTERLY_ICS_FILENAME, ics, 'text/calendar;charset=utf-8');
    const amount = bill.totalKrw != null ? formatKrw(bill.totalKrw) : '—';
    setSaveFeedback(
      latest
        ? `분기별 요금 점검 .ics를 내려받았습니다 — 가장 최근 저장본(${formatSavedAt(latest.at)} · ${latest.planLabel} ${amount})의 조건과 예상 금액이 메모에 들어 있습니다. 이메일·연락처는 받지 않습니다.`
        : `분기별 요금 점검 .ics를 내려받았습니다 — 지금 조건(${bill.planLabel} ${amount})이 메모에 들어 있습니다. 청구서를 저장하면 다음에는 저장본 기준으로 만들어집니다.`,
    );
  });

  savedListEl?.addEventListener('click', (ev) => {
    const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-delete-bill], [data-load-bill]');
    if (!target) return;
    const delId = target.dataset.deleteBill;
    const loadId = target.dataset.loadBill;
    if (delId) {
      const removed = savedBills.find((b) => b.id === delId);
      savedBills = removeSavedBill(savedBills, delId);
      persistSavedBills();
      setSaveFeedback(
        `저장본(${removed ? formatSavedAt(removed.at) : '—'})을 삭제했습니다 — 남은 저장본 ${savedBills.length}개.`,
      );
      renderSaved(currentResults(), true);
      return;
    }
    if (loadId) {
      const bill = savedBills.find((b) => b.id === loadId);
      if (!bill) return;
      scenario = sanitize({ ...initial, ...bill.scenario });
      selectedPlanId = bill.planId;
      writeInputs();
      render();
      setSaveFeedback(
        `저장본(${formatSavedAt(bill.at)} · ${bill.planLabel} ${bill.totalKrw != null ? formatKrw(bill.totalKrw) : '—'})의 조건을 불러왔습니다.`,
      );
    }
  });

  // v8 첫 화면 부검표의 「내 저장함에 보관」과 같은 저장함(BILLS_KEY)을 쓴다 — 바뀌면 바로 다시 읽는다
  window.addEventListener('deploy-bill:bills-changed', () => {
    if (!saveBox) return;
    try {
      savedBills = parseSavedBills(localStorage.getItem(BILLS_KEY), initial);
    } catch {
      savedBills = [];
    }
    const latest = savedBills[savedBills.length - 1];
    if (latest) {
      setSaveFeedback(
        `저장본 ${savedBills.length}개 — 최신 저장 ${formatSavedAt(latest.at)} · ${latest.planLabel} ${latest.totalKrw != null ? formatKrw(latest.totalKrw) : '—'}.`,
      );
    }
    renderSaved(currentResults(), true);
  });

  writeInputs();
  render();
  if (saveBox && savedBills.length > 0) {
    const latest = savedBills[savedBills.length - 1];
    setSaveFeedback(
      `저장본 ${savedBills.length}개를 이 브라우저에서 불러왔습니다 — 최신 저장 ${formatSavedAt(latest.at)} · ${latest.planLabel} ${latest.totalKrw != null ? formatKrw(latest.totalKrw) : '—'}.`,
    );
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCalc);
  } else {
    initCalc();
  }
}
