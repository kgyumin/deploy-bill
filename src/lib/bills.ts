/**
 * v6 내 조건·청구서 저장함 (localStorage) — 조건·고른 플랜의 월 청구액 스냅샷,
 * 직전 저장본과의 차액 비교, 분기별 요금 점검 리마인더(.ics) 생성.
 * 모든 계산·파일 생성은 브라우저 안에서만 돌고 서버·이메일로 아무것도 보내지 않는다.
 */
import type { PlanResult, Scenario } from './settle.ts';
import { bandwidthGB, formatKrw, formatNumber } from './settle.ts';

export const BILLS_KEY = 'deploy-bill:bills:v1';
export const MAX_SAVED_BILLS = 10;
export const QUARTERLY_ICS_FILENAME = 'deploy-bill-quarterly-reminder.ics';

export interface SavedBill {
  id: string;
  /** 저장 시각 — ISO 8601 (UTC) */
  at: string;
  scenario: Scenario;
  /** 저장한 청구서가 가리키는 플랜 (적합한 플랜이 없으면 null) */
  planId: string | null;
  planLabel: string;
  /** 그 플랜의 월 청구액(부가세 포함, 원) */
  totalKrw: number | null;
  /** 저장 시점 전체 플랜 중 무료 한도 초과(차단) 수 */
  limitExceeded: number;
  /** 저장 시점 적합 플랜 수 */
  eligible: number;
  /** 고른 플랜에서 내가 직접 해야 할 보안 항목 수 */
  selfOps: number;
  /** 저장 시점 월 대역폭(GB, 소수 1자리) */
  monthlyGB: number;
}

export function sanitizeScenario(s: Scenario): Scenario {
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

/** 'Cloudflare Pages Free' 처럼 호스팅 이름이 플랜 이름에 이미 들어 있으면 겹쳐 쓰지 않는다 */
export function planDisplayName(plan: { hostName: string; name: string }): string {
  return plan.name.startsWith(plan.hostName) ? plan.name : `${plan.hostName} ${plan.name}`;
}

export function createSavedBill(
  scenario: Scenario,
  results: PlanResult[],
  planId?: string | null,
  now: Date = new Date(),
  id?: string,
): SavedBill {
  const s = sanitizeScenario(scenario);
  const eligible = results.filter((r) => r.eligible);
  const picked = (planId ? eligible.find((r) => r.plan.id === planId) : undefined) ?? eligible[0];
  const stamp = now.toISOString();
  return {
    id: id ?? `bill-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    at: stamp,
    scenario: s,
    planId: picked?.plan.id ?? null,
    planLabel: picked ? planDisplayName(picked.plan) : '적합 플랜 없음',
    totalKrw: picked ? picked.totalKrw : null,
    limitExceeded: results.filter((r) => r.flags.includes('limit-exceeded')).length,
    eligible: eligible.length,
    selfOps: picked?.selfOpsCount ?? 0,
    monthlyGB: Math.round(bandwidthGB(s.visitsPerMonth, s.mbPerVisit) * 10) / 10,
  };
}

/** 최대 MAX_SAVED_BILLS 개까지 보관 — 넘치면 가장 오래된 것부터 버린다 */
export function appendSavedBill(list: SavedBill[], bill: SavedBill): SavedBill[] {
  return [...list, bill].slice(-MAX_SAVED_BILLS);
}

export function removeSavedBill(list: SavedBill[], id: string): SavedBill[] {
  return list.filter((b) => b.id !== id);
}

/** ISO 시각 → KST 'YYYY-MM-DD HH:MM' (저장 시각 표시용) */
export function formatSavedAt(at: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return at;
  const kst = new Date(date.getTime() + 9 * 3600 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  const hh = String(kst.getUTCHours()).padStart(2, '0');
  const mi = String(kst.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mi} KST`;
}

/** 원 단위 차액 표시 — '+6,446원' / '−1,000원' / '차액 0원' */
export function formatDiffKrw(diff: number): string {
  if (diff === 0) return '차액 0원';
  return `${diff > 0 ? '+' : '−'}${formatKrw(Math.abs(diff))}`;
}

export type DeltaTone = 'first' | 'more' | 'less' | 'same' | 'none';

/** 저장본 목록에서 — 이 저장본과 바로 앞 저장본의 차액 */
export function describeSavedDelta(prev: SavedBill | null, cur: SavedBill): { tone: DeltaTone; text: string } {
  if (!prev) return { tone: 'first', text: '첫 저장본' };
  if (prev.totalKrw == null || cur.totalKrw == null) return { tone: 'none', text: '적합 플랜 없음 — 비교 불가' };
  const diff = cur.totalKrw - prev.totalKrw;
  const tone: DeltaTone = diff > 0 ? 'more' : diff < 0 ? 'less' : 'same';
  if (prev.planId !== cur.planId) {
    return {
      tone,
      text: `플랜 변경 — ${prev.planLabel} ${formatKrw(prev.totalKrw)} → ${cur.planLabel} ${formatKrw(cur.totalKrw)} (${formatDiffKrw(diff)})`,
    };
  }
  return {
    tone,
    text: diff === 0 ? '직전 저장본과 차액 0원' : `직전 저장본 대비 ${formatDiffKrw(diff)}`,
  };
}

function sameScenario(a: Scenario, b: Scenario): boolean {
  const sa = sanitizeScenario(a);
  const sb = sanitizeScenario(b);
  return (
    sa.visitsPerMonth === sb.visitsPerMonth &&
    sa.mbPerVisit === sb.mbPerVisit &&
    sa.storageGB === sb.storageGB &&
    sa.needsDb === sb.needsDb &&
    sa.teamMembers === sb.teamMembers &&
    sa.cardFeePct === sb.cardFeePct &&
    sa.vatPct === sb.vatPct &&
    sa.priceBasis === sb.priceBasis &&
    sa.includeSetupFirstMonth === sb.includeSetupFirstMonth
  );
}

export type CompareTone = 'same' | 'changed' | 'more' | 'less' | 'blocked' | 'none';

/** 현재 화면의 조건으로 직전 저장본의 플랜을 다시 계산해 보여 주는 비교 문장 */
export function describeCurrentVsSaved(
  prev: SavedBill,
  scenario: Scenario,
  results: PlanResult[],
): { tone: CompareTone; text: string } {
  const s = sanitizeScenario(scenario);
  const when = formatSavedAt(prev.at);
  const prevAmount = prev.totalKrw != null ? formatKrw(prev.totalKrw) : '—';
  const exceeded = results.filter((r) => r.flags.includes('limit-exceeded')).length;
  const nowGB = bandwidthGB(s.visitsPerMonth, s.mbPerVisit);
  const secondary: string[] = [];
  if (prev.limitExceeded !== exceeded) secondary.push(`무료 한도 초과 ${prev.limitExceeded}곳 → ${exceeded}곳`);
  if (Math.abs(prev.monthlyGB - nowGB) >= 0.05) secondary.push(`월 대역폭 ${prev.monthlyGB.toFixed(1)}GB → ${nowGB.toFixed(1)}GB`);
  if (!sameScenario(prev.scenario, s)) secondary.push('조건 변경됨');
  const tail = secondary.length ? ` · ${secondary.join(' · ')}` : ' · 같은 조건';

  const row = prev.planId ? results.find((r) => r.plan.id === prev.planId) : undefined;
  if (row && row.eligible) {
    const diff = row.totalKrw - (prev.totalKrw ?? 0);
    const tone: CompareTone = diff > 0 ? 'more' : diff < 0 ? 'less' : sameScenario(prev.scenario, s) ? 'same' : 'changed';
    return {
      tone,
      text: `직전 저장본(${when} · ${prev.planLabel} ${prevAmount}) 대비 지금 ${planDisplayName(row.plan)} ${formatKrw(row.totalKrw)} (${formatDiffKrw(diff)})${tail}`,
    };
  }
  if (row && !row.eligible) {
    return {
      tone: 'blocked',
      text: `직전 저장본(${when} · ${prev.planLabel} ${prevAmount})의 플랜이 지금 조건에서는 무료 한도 초과로 차단됩니다${tail}`,
    };
  }
  const best = results.find((r) => r.eligible);
  if (!best) return { tone: 'none', text: `직전 저장본(${when})의 플랜을 지금 조건에서 찾을 수 없고, 적합한 플랜도 없습니다.` };
  if (prev.totalKrw == null) return { tone: 'none', text: `직전 저장본(${when})에는 적합 플랜이 없었고, 지금 최저는 ${planDisplayName(best.plan)} ${formatKrw(best.totalKrw)}입니다.` };
  const diff = best.totalKrw - prev.totalKrw;
  const tone: CompareTone = diff > 0 ? 'more' : diff < 0 ? 'less' : 'changed';
  return {
    tone,
    text: `직전 저장본(${when} · ${prev.planLabel} ${prevAmount})의 플랜이 지금 목록에 없어 최저 적합 플랜 ${planDisplayName(best.plan)} ${formatKrw(best.totalKrw)}와 비교 (${formatDiffKrw(diff)})${tail}`,
  };
}

/** localStorage 문자열 → 저장본 배열 (깨진 값·잘못된 항목은 버린다) */
export function parseSavedBills(raw: string | null, base: Scenario): SavedBill[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: SavedBill[] = [];
  for (const item of data) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    if (!b.scenario || typeof b.scenario !== 'object') continue;
    if (typeof b.at !== 'string' || Number.isNaN(Date.parse(b.at))) continue;
    const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
    out.push({
      id: typeof b.id === 'string' && b.id ? b.id : `bill-${b.at}`,
      at: b.at,
      scenario: sanitizeScenario({ ...base, ...(b.scenario as Partial<Scenario>) } as Scenario),
      planId: typeof b.planId === 'string' ? b.planId : null,
      planLabel: typeof b.planLabel === 'string' && b.planLabel ? b.planLabel : '—',
      totalKrw: typeof b.totalKrw === 'number' && Number.isFinite(b.totalKrw) ? b.totalKrw : null,
      limitExceeded: Math.max(0, Math.round(num(b.limitExceeded))),
      eligible: Math.max(0, Math.round(num(b.eligible))),
      selfOps: Math.max(0, Math.round(num(b.selfOps))),
      monthlyGB: Math.max(0, num(b.monthlyGB)),
    });
  }
  return out.slice(-MAX_SAVED_BILLS);
}

/* ------------------------------------------------------------------ */
/* 분기별 요금 점검 리마인더 (.ics, RFC 5545)                           */
/* ------------------------------------------------------------------ */

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** UTC 'YYYYMMDDTHHMMSSZ' */
export function icsUtcStamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
  );
}

/** 다음 분기 첫 월요일 09:00 (KST) — 1·4·7·10월의 첫 월요일 */
export function nextQuarterCheckKst(now: Date): { y: number; m: number; d: number } {
  const kstNow = new Date(now.getTime() + 9 * 3600 * 1000);
  const y0 = kstNow.getUTCFullYear();
  let best: number | null = null;
  for (const y of [y0, y0 + 1]) {
    for (const m of [1, 4, 7, 10]) {
      const first = new Date(Date.UTC(y, m - 1, 1));
      const offset = (8 - first.getUTCDay()) % 7; // 그 달 첫 월요일까지 더할 일수 (월요일이면 0)
      const at = Date.UTC(y, m - 1, 1 + offset, 0, 0, 0); // 09:00 KST = 00:00 UTC
      if (at > now.getTime() && (best === null || at < best)) best = at;
    }
  }
  const picked = new Date(best ?? now.getTime());
  const kst = new Date(picked.getTime() + 9 * 3600 * 1000);
  return { y: kst.getUTCFullYear(), m: kst.getUTCMonth() + 1, d: kst.getUTCDate() };
}

/** RFC 5545 TEXT 이스케이프 — 역슬래시·세미콜론·쉼표·줄바꿈 */
export function icsEscape(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** RFC 5545 줄 접기 — 줄마다 75옥텟(UTF-8 바이트) 이하, 이어지는 줄은 공백 1개로 시작 */
export function foldIcsLine(line: string): string {
  const enc = new TextEncoder();
  const parts: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > 75) {
      parts.push(cur);
      cur = ' ' + ch;
      bytes = 1 + b;
    } else {
      cur += ch;
      bytes += b;
    }
  }
  parts.push(cur);
  return parts.join('\r\n');
}

export function scenarioSummary(s: Scenario): string {
  const safe = sanitizeScenario(s);
  return (
    `월 방문 ${formatNumber(safe.visitsPerMonth)}회 × ${safe.mbPerVisit}MB = ${bandwidthGB(safe.visitsPerMonth, safe.mbPerVisit).toFixed(1)}GB` +
    ` · 스토리지 ${safe.storageGB}GB · DB ${safe.needsDb ? '필요' : '없음'} · 팀원 ${safe.teamMembers}명` +
    ` · ${safe.priceBasis === 'renewal' ? '갱신가' : '첫 결제'} · 부가세 ${safe.vatPct}% · 카드 ${safe.cardFeePct}%`
  );
}

export interface QuarterlyIcsOptions {
  /** 조건이 담긴 계산기 링크 (?v=…&mb=…) */
  shareUrl: string;
  /** 사이트 첫 주소 (일정 메모의 기준 링크) */
  siteUrl: string;
  now?: Date;
}

export function buildQuarterlyIcs(bill: SavedBill, opts: QuarterlyIcsOptions): string {
  const now = opts.now ?? new Date();
  const q = nextQuarterCheckKst(now);
  const day = `${q.y}${pad2(q.m)}${pad2(q.d)}`;
  const utc = icsUtcStamp(now);
  const amount = bill.totalKrw != null ? formatKrw(bill.totalKrw) : '적합 플랜 없음';
  const desc = [
    '배포 전 청구서 (Deploy Bill) — 분기별 호스팅 요금 점검',
    `저장한 조건 (${formatSavedAt(bill.at)}): ${scenarioSummary(bill.scenario)}`,
    `예상 월 청구액: ${amount}${bill.planId ? ` (${bill.planLabel})` : ''} · 무료 한도 초과 ${bill.limitExceeded}곳 · 직접 할 보안 ${bill.selfOps}개/12`,
    '점검할 것: 무료 한도(GB)와 초과 단가, 갱신가, 한도 초과 시 차단·과금 방식',
    `다시 계산: ${opts.shareUrl}`,
    '출처: GenRank.com · 이 파일은 브라우저에서 만들어졌고 이메일·연락처를 서버로 보내지 않습니다.',
  ].join('\n');
  const uid = `deploy-bill-quarterly-${utc}-${bill.id.replace(/[^A-Za-z0-9-]/g, '')}@kgyumin.github.io`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Deploy Bill//Quarterly Hosting Bill Check//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${utc}`,
    `DTSTART;TZID=Asia/Seoul:${day}T090000`,
    `DTEND;TZID=Asia/Seoul:${day}T093000`,
    'RRULE:FREQ=MONTHLY;INTERVAL=3;BYDAY=1MO',
    'SUMMARY:호스팅 요금 분기 점검 — 배포 전 청구서',
    `DESCRIPTION:${icsEscape(desc)}`,
    `URL:${opts.shareUrl}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}
