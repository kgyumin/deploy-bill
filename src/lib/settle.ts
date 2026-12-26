/**
 * 배포 전 청구서 — 계산 엔진 (순수 함수, 브라우저·빌드 공용)
 * - 환율·카드 해외이용 수수료·부가세 10%·초과 요금·팀 좌석·스토리지 반영
 * - 호스팅 유형별 '직접 해야 할 보안 12항목' 수 계산
 */

export type Currency = 'USD' | 'EUR' | 'KRW';
export type HostType = 'static-paas' | 'managed-paas' | 'shared-hosting' | 'vps' | 'cloud-major';
export type BandwidthMode = 'metered' | 'throttle' | 'unmetered' | 'unknown';
export type PriceBasis = 'first' | 'renewal';
export type PricingStatus = 'verified' | 'partial' | 'unverified';

export interface PlanIncluded {
  bandwidthGB: number | null;
  requestsPerMonth: number | null;
  storageGB: number | null;
  db: boolean;
  seats: number;
}

export interface PlanOverage {
  bandwidthMode: BandwidthMode;
  bandwidthPerGB: number | null;
  note: string;
}

export interface Plan {
  id: string;
  name: string;
  currency: Currency;
  monthly: number;
  monthlyRegular?: number;
  setupFee: number;
  termNote?: string;
  included: PlanIncluded;
  overage: PlanOverage;
  notes: string[];
}

export interface Host {
  id: string;
  name: string;
  koName?: string;
  type: HostType;
  brandId: string | null;
  entitySlug: string | null;
  website: string;
  tagline: string;
  fit: string;
  cautions: string[];
  marks: string[];
  pricingStatus: PricingStatus;
  sourceUrl: string | null;
  sourceUrl2?: string;
  sourceLabel?: string;
  checkedAt: string | null;
  pricingNote?: string;
  plans: Plan[];
}

export interface HostPlan extends Plan {
  hostId: string;
  hostName: string;
  hostType: HostType;
  pricingStatus: PricingStatus;
  sourceUrl: string | null;
}

export interface Scenario {
  visitsPerMonth: number;
  mbPerVisit: number;
  storageGB: number;
  needsDb: boolean;
  teamMembers: number;
  usdKrw: number;
  eurKrw: number;
  cardFeePct: number;
  vatPct: number;
  priceBasis: PriceBasis;
  includeSetupFirstMonth: boolean;
}

export type FlagCode =
  | 'limit-exceeded'
  | 'overage-unknown'
  | 'no-db'
  | 'seat-over'
  | 'storage-over'
  | 'bandwidth-unknown';

export interface PlanResult {
  plan: HostPlan;
  rate: number;
  fxRate: number;
  bandwidthGB: number;
  overageGB: number;
  baseKrw: number;
  setupKrw: number;
  overageKrw: number;
  subtotalKrw: number;
  vatKrw: number;
  totalKrw: number;
  flags: FlagCode[];
  eligible: boolean;
  selfOpsCount: number;
}

export const HOST_TYPE_LABEL: Record<HostType, string> = {
  'static-paas': '정적 PaaS',
  'managed-paas': '관리형 PaaS',
  'shared-hosting': '국내 공유호스팅',
  vps: '직접 관리 VPS',
  'cloud-major': '기업용 클라우드',
};

/** 호스팅 유형별로 사용자가 직접 해야 하는 보안 12항목 번호 (ops-checklist.json selfOpsByType 과 동일) */
export const SELF_OPS_BY_TYPE: Record<HostType, number[]> = {
  'static-paas': [2, 3, 4, 5, 6, 7, 10, 11, 12],
  'managed-paas': [2, 3, 4, 5, 6, 7, 10, 11, 12],
  'shared-hosting': [1, 2, 3, 4, 5, 6, 7, 10, 11, 12],
  vps: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  'cloud-major': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
};

export const PLATFORM_HANDLES_BY_TYPE: Record<HostType, number[]> = {
  'static-paas': [1, 8, 9],
  'managed-paas': [1, 8, 9],
  'shared-hosting': [8, 9],
  vps: [],
  'cloud-major': [],
};

export function selfOpsCount(type: HostType): number {
  return SELF_OPS_BY_TYPE[type].length;
}

/** 월 방문 수 × 페이지당 전송량(MB) → 월 대역폭 GB (1GB = 1024MB) */
export function bandwidthGB(visitsPerMonth: number, mbPerVisit: number): number {
  return (visitsPerMonth * mbPerVisit) / 1024;
}

/** 통화별 원화 환산 배율 (해외 결제 카드 수수료 포함, 국내 KRW는 1) */
export function fxMultiplier(currency: Currency, s: Pick<Scenario, 'usdKrw' | 'eurKrw' | 'cardFeePct'>): number {
  const fee = 1 + s.cardFeePct / 100;
  if (currency === 'USD') return s.usdKrw * fee;
  if (currency === 'EUR') return s.eurKrw * fee;
  return 1;
}

/** 약정/프로모션 중 어느 월 요금을 쓸지 */
export function monthlyRate(plan: Plan, basis: PriceBasis): number {
  if (basis === 'renewal' && plan.monthlyRegular != null) return plan.monthlyRegular;
  return plan.monthly;
}

export function computePlan(plan: HostPlan, s: Scenario): PlanResult {
  const rate = monthlyRate(plan, s.priceBasis);
  const fxRate = fxMultiplier(plan.currency, s);
  const bw = bandwidthGB(s.visitsPerMonth, s.mbPerVisit);

  const flags: FlagCode[] = [];
  const baseKrw = Math.round(rate * fxRate);
  const setupKrw = s.includeSetupFirstMonth ? Math.round(plan.setupFee * fxRate) : 0;

  let overageGB = 0;
  let overageKrw = 0;
  let limitExceeded = false;

  if (plan.included.bandwidthGB != null) {
    overageGB = Math.max(0, bw - plan.included.bandwidthGB);
    if (overageGB > 0) {
      if (plan.overage.bandwidthMode === 'metered' && plan.overage.bandwidthPerGB != null) {
        overageKrw = Math.round(overageGB * plan.overage.bandwidthPerGB * fxRate);
      } else if (plan.overage.bandwidthMode === 'throttle') {
        limitExceeded = true;
        flags.push('limit-exceeded');
      } else if (plan.overage.bandwidthMode === 'unknown' || plan.overage.bandwidthPerGB == null) {
        flags.push('overage-unknown');
      }
    }
  } else if (plan.overage.bandwidthMode === 'unknown') {
    flags.push('bandwidth-unknown');
  }

  if (s.needsDb && !plan.included.db) flags.push('no-db');
  if (s.teamMembers > plan.included.seats) flags.push('seat-over');
  if (plan.included.storageGB != null && s.storageGB > plan.included.storageGB) flags.push('storage-over');

  const subtotalKrw = baseKrw + setupKrw + overageKrw;
  const vatKrw = Math.round((subtotalKrw * s.vatPct) / 100);
  const totalKrw = subtotalKrw + vatKrw;

  const eligible =
    !limitExceeded && !flags.includes('no-db') && plan.pricingStatus !== 'unverified';

  return {
    plan,
    rate,
    fxRate,
    bandwidthGB: bw,
    overageGB,
    baseKrw,
    setupKrw,
    overageKrw,
    subtotalKrw,
    vatKrw,
    totalKrw,
    flags,
    eligible,
    selfOpsCount: selfOpsCount(plan.hostType),
  };
}

export function flattenPlans(hosts: Host[]): HostPlan[] {
  const out: HostPlan[] = [];
  for (const h of hosts) {
    for (const p of h.plans) {
      out.push({
        ...p,
        hostId: h.id,
        hostName: h.name,
        hostType: h.type,
        pricingStatus: h.pricingStatus,
        sourceUrl: h.sourceUrl,
      });
    }
  }
  return out;
}

/** 모든 플랜 계산 → 적합한 것 먼저, 총액 오름차순 (같은 금액이면 트래픽 무제한 → 포함 트래픽·초과 단가가 공개된 쪽을 먼저) */
export function computeAll(hosts: Host[], s: Scenario): PlanResult[] {
  const results = flattenPlans(hosts).map((p) => computePlan(p, s));
  const unknownRank = (r: PlanResult) =>
    r.flags.some((f) => f === 'bandwidth-unknown' || f === 'overage-unknown') ? 1 : 0;
  const unmeteredRank = (r: PlanResult) => (r.plan.overage.bandwidthMode === 'unmetered' ? 0 : 1);
  results.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (a.totalKrw !== b.totalKrw) return a.totalKrw - b.totalKrw;
    if (a.eligible) {
      const ua = unknownRank(a);
      const ub = unknownRank(b);
      if (ua !== ub) return ua - ub;
      const ma = unmeteredRank(a);
      const mb = unmeteredRank(b);
      if (ma !== mb) return ma - mb;
    }
    return a.plan.id.localeCompare(b.plan.id);
  });
  return results;
}

/** 무료/기본 트래픽 한도가 끝나는 월 방문 수 (1GB=1024MB 기준) */
export function trafficCeilingVisits(plan: Plan, mbPerVisit: number): number | null {
  if (plan.included.bandwidthGB == null || mbPerVisit <= 0) return null;
  return Math.floor((plan.included.bandwidthGB * 1024) / mbPerVisit);
}

/** 예산이 같을 때 가장 싼 유료 플랜과의 차액(절감액) */
export function savingsVs(results: PlanResult[], otherTotalKrw: number): number {
  const best = results.find((r) => r.eligible);
  if (!best) return 0;
  return Math.max(0, otherTotalKrw - best.totalKrw);
}

export function formatKrw(n: number): string {
  return `${Math.round(n).toLocaleString('ko-KR')}원`;
}

export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('ko-KR');
}

export function formatUsd(n: number): string {
  return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

export function formatEur(n: number): string {
  return `€${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

/** 만원 단위 축약: 123,456 → "12.3만원" */
export function formatManwon(n: number): string {
  if (n >= 10000) {
    const man = Math.round(n / 1000) / 10;
    return `${man.toLocaleString('ko-KR')}만원`;
  }
  return formatKrw(n);
}

export const FLAG_LABEL: Record<FlagCode, string> = {
  'limit-exceeded': '무료 한도 초과 — 이 플랜 안에선 못 버팀',
  'overage-unknown': '한도 초과 — 초과 단가 미공개(문의 필요)',
  'no-db': 'DB 미포함 — 별도 DB 필요',
  'seat-over': '팀 좌석 초과 — 좌석 추가 비용 확인 필요',
  'storage-over': '스토리지 초과',
  'bandwidth-unknown': '포함 트래픽 미공개',
};

/** 트래픽이 늘 때 두 플랜의 우열이 뒤집히는지 점검 (방문 수 구간별 비교)
 *  적합(eligible) 여부가 다르면 적합한 쪽이 이긴 것으로 본다 — 한도 초과로 차단된 플랜은 금액이 0원이어도 쓸 수 없기 때문. */
export function compareAtTraffic(
  a: HostPlan,
  b: HostPlan,
  base: Scenario,
  visitsList: number[],
): { visits: number; aTotal: number; bTotal: number; aEligible: boolean; bEligible: boolean; winner: 'a' | 'b' | 'tie' }[] {
  return visitsList.map((v) => {
    const s = { ...base, visitsPerMonth: v };
    const ra = computePlan(a, s);
    const rb = computePlan(b, s);
    let winner: 'a' | 'b' | 'tie';
    if (ra.eligible !== rb.eligible) winner = ra.eligible ? 'a' : 'b';
    else if (ra.totalKrw === rb.totalKrw) winner = 'tie';
    else winner = ra.totalKrw < rb.totalKrw ? 'a' : 'b';
    return { visits: v, aTotal: ra.totalKrw, bTotal: rb.totalKrw, aEligible: ra.eligible, bEligible: rb.eligible, winner };
  });
}
