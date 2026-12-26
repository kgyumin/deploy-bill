import type { Host, Scenario } from '../lib/settle.ts';
import { computeAll, formatKrw, formatNumber, bandwidthGB } from '../lib/settle.ts';
import { rowsHtml } from '../lib/render.ts';

const STORAGE_KEY = 'deploy-bill:scenario:v1';
export const OPS_KEY = 'deploy-bill:ops:v1';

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

function sanitize(s: Scenario): Scenario {
  return {
    ...s,
    visitsPerMonth: Math.max(0, Math.round(Number(s.visitsPerMonth) || 0)),
    mbPerVisit: Math.max(0.1, Number(s.mbPerVisit) || 0.1),
    storageGB: Math.max(0, Number(s.storageGB) || 0),
    teamMembers: Math.max(1, Math.round(Number(s.teamMembers) || 1)),
    needsDb: Boolean(s.needsDb),
    cardFeePct: Number(s.cardFeePct) || 0,
    vatPct: s.vatPct === 0 ? 0 : 10,
    priceBasis: s.priceBasis === 'renewal' ? 'renewal' : 'first',
    includeSetupFirstMonth: Boolean(s.includeSetupFirstMonth),
  };
}

function won(n: number): string {
  return formatKrw(n);
}

function gb(n: number): string {
  if (n >= 1024) return `${(n / 1024).toFixed(2)}TB`;
  return `${n.toFixed(1)}GB`;
}

export function initCalc(): void {
  const root = document.querySelector<HTMLElement>('[data-calc]');
  const dataEl = document.getElementById('bill-data');
  if (!root || !dataEl) return;

  const data = JSON.parse(dataEl.textContent || '{}') as { hosts: Host[]; scenario: Scenario };
  const base = document.documentElement.dataset.base || '/';
  const initial = sanitize(data.scenario);
  const persist = root.dataset.persist === '1';

  let scenario: Scenario = { ...initial };
  if (persist) {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) scenario = sanitize({ ...initial, ...JSON.parse(saved) });
    } catch {
      /* 저장값 무시 */
    }
  }

  const q = <T extends HTMLElement>(sel: string): T | null => root.querySelector<T>(sel);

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
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = false;
    }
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

  writeInputs();
  render();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCalc);
  } else {
    initCalc();
  }
}
