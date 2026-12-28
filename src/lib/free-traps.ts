/**
 * v7 「무료 함정」 교차 분석 — 공개 요금표(hosts.json) × GenRank API v2 응답(snapshot-2026-52.json).
 *
 * 이 서비스 아니면 보기 어려운 사실을 만들기 위해, 저장소 안의 두 데이터만 교차합니다.
 *  - 월 $0 표기 플랜(monthly = 0) 15개를 기본 조건(월 5만 회 · 2MB = 97.7GB)에 넣으면 실제로 몇 원인가
 *  - 무료 한도가 끝나는 지점(2MB 기준 월 방문 수)과 그 시점의 청구액
 *  - 첫 가격 → 갱신가 배수(약정·프로모션 만료)
 *  - 팀원 5명이 되는 순간 '팀 좌석 초과' 경고가 붙는 플랜 수
 *  - AI 답변 30편의 '무료'(19/30)와 공개 요금표의 조건을 대조
 *
 * 모든 숫자는 hosts.json · snapshot JSON · settle.ts 계산 결과에서 계산합니다(지어내기 0).
 * FREE_TRAP_LABELS·CLEAN_ZERO_TERMS 의 문구는 각 호스팅 공식 페이지에서 확인해 hosts.json에 적어 둔
 * 노트(cautions·notes·termNote·overage.note)의 문장을 그대로 옮긴 짧은 라벨이며, 테스트가 원문 포함을 검사합니다.
 */
import type { Host, HostType, Scenario } from './settle.ts';
import { computeAll, computePlan, flattenPlans, trafficCeilingVisits } from './settle.ts';
import type { Snapshot } from './catalog.ts';

export interface TrapEvidence {
  label: string;
  /** hosts.json 의 해당 호스팅 객체 안에 반드시 들어 있어야 하는 원문 조각(테스트가 검사) */
  evidence: string[];
}

/** 월 $0 표기 15개 플랜의 공식 문서 조건 라벨 — hosts.json 원문에서 옮김 */
export const FREE_TRAP_LABELS: Record<string, TrapEvidence> = {
  'vercel-hobby': {
    label: '개인·비상업 중심 · 100GB 초과 시 사용 제한(Fair Use)',
    evidence: ['개인·비상업 중심', '사용 제한·Fair Use'],
  },
  'netlify-free': {
    label: '월 300크레딧 한도 — 대역폭·빌드·요청이 한 풀',
    evidence: ['월 300 크레딧 한도', '한 풀에서 차감'],
  },
  'cf-pages-free': {
    label: '정적 자산 무제한 · Functions는 하루 10만 요청',
    evidence: ['정적 자산 요청 무료·무제한', 'Pages Functions 하루 10만 요청'],
  },
  'gh-pages-free': {
    label: '상업 거래·SaaS 용도 금지 · 100GB 소프트 한도',
    evidence: ['상업 거래·SaaS 용도 금지', '월 100GB 소프트 대역폭 한도'],
  },
  'dothome-free': {
    label: '디스크 500MB · 월 15GB · 초과 60원/GB',
    evidence: ['디스크 500MB · 월 15GB', '60원/GB'],
  },
  'oracle-always-free': {
    label: '30일 이상 유휴 시 중단·해지 · 홈 리전 용량 제한',
    evidence: ['30일 이상 유휴 시 중단·해지 가능', 'out of host capacity'],
  },
  'aws-free-plan': {
    label: '6개월 후 계정 자동 정지 — 데이터 90일 보관 후 삭제',
    evidence: ['6개월 후 계정 자동 정지 — 데이터 90일 보관 후 삭제'],
  },
  'gcp-always-free-e2-micro': {
    label: '미국 3개 리전만 · 무료 아웃바운드 1GB/월',
    evidence: ['무료 아웃바운드 1GB/월', 'us-west1·us-central1·us-east1'],
  },
  'azure-swa-free': {
    label: '스토리지 0.5GB · 100GB 초과 시 사이트 제공 중단',
    evidence: ['스토리지 0.5GB', '사이트 제공 중단'],
  },
  'azure-appservice-f1': {
    label: 'SLA 없음 · 공유 60 CPU분/일 · 프로덕션 미지원',
    evidence: ['SLA 없음', '공유 60 CPU분/일', '프로덕션 미지원'],
  },
  'ncp-micro-g1': {
    label: '첫 1년 무료 · Public IP 4,032원/월 별도',
    evidence: ['결제 수단 최초 등록월부터 1년 무료', 'Public IP 4,032원/월 별도'],
  },
  'render-static-hobby': {
    label: 'Hobby 5GB 포함 후 $0.15/GB · 카드 미등록이면 무료 중지',
    evidence: ['Hobby 워크스페이스 월 5GB 포함, 초과 시 $0.15/GB', '카드 미등록이면 남은 달 무료 서비스 중지'],
  },
  'render-web-free': {
    label: '15분 무입력 시 슬립 · 무료 Postgres 30일 만료',
    evidence: ['15분 무입력 시 슬립', '생성 30일 후 만료'],
  },
  'railway-free': {
    label: '월 $5 크레딧 소진 시 슬립 · 볼륨 0.5GB',
    evidence: ['$5 월 크레딧 소진 시 서비스 슬립', '볼륨 0.5GB'],
  },
  'flyio-free': {
    label: '카드 등록 시 월 $5 사용량 · 초과 시 Developer 자동 전환',
    evidence: ['카드 등록 시 월 $5 사용량까지', '$5 초과 시 Developer 자동 전환'],
  },
};

/** 기본 조건에서 '조건 없이 0원' 4곳의 공개 약관 조건 — limited=true 면 상업·기간 등 조건이 붙은 곳 */
export const CLEAN_ZERO_TERMS: Record<string, { label: string; limited: boolean; evidence: string[] }> = {
  'cf-pages-free': {
    label: '상업·기간 제한 표기 없음 — 정적 자산 요청 무제한·대역폭 과금 없음',
    limited: false,
    evidence: ['정적 자산 요청 무료·무제한', '데이터 전송 과금 없음'],
  },
  'gh-pages-free': {
    label: '상업 거래·SaaS 용도 금지(공식 문서)',
    limited: true,
    evidence: ['상업 거래·SaaS 용도 금지'],
  },
  'vercel-hobby': {
    label: '개인·비상업 중심(팀 기능 제한)',
    limited: true,
    evidence: ['개인·비상업 중심'],
  },
  'azure-appservice-f1': {
    label: 'SLA 없음 · 프로덕션 미지원',
    limited: true,
    evidence: ['SLA 없음', '프로덕션 미지원'],
  },
};

export interface FreeTrapRow {
  planId: string;
  hostId: string;
  hostName: string;
  planName: string;
  hostType: HostType;
  currency: string;
  monthly: number;
  includedBandwidthGB: number | null;
  overageMode: string;
  overagePerGB: number | null;
  ceilingVisits: number | null;
  baseTotalKrw: number;
  viralTotalKrw: number;
  baseFlags: string[];
  viralFlags: string[];
  blockedAtViral: boolean;
  zeroAtBase: boolean;
  trapLabel: string;
  /** 기본 조건 '조건 없이 0원' 4곳만 채움: 공개 약관 조건이 붙는지 */
  termsLimited: boolean | null;
  termsLabel: string | null;
  sourceUrl: string | null;
}

export interface RenewalRow {
  planId: string;
  hostId: string;
  hostName: string;
  planName: string;
  termNote: string;
  monthlyFirst: number;
  monthlyRegular: number;
  currency: string;
  firstTotalKrw: number;
  renewalTotalKrw: number;
  multiplier: number;
}

export interface SeatJumpRow {
  planId: string;
  hostName: string;
  planName: string;
  seats: number;
  totalKrw: number;
}

export interface SeatJump {
  teamMembers: number;
  totalPlans: number;
  seatOver: number;
  seatOk: number;
  seatOkPlans: SeatJumpRow[];
  cheapestSeatOkKrw: number | null;
  cheapestSeatOkNames: string[];
}

export interface RequestLimitRow {
  planId: string;
  hostName: string;
  planName: string;
  requestsPerMonth: number;
}

export interface FreeTrapBoard {
  rows: FreeTrapRow[];
  zeroListCount: number;
  zeroListHostCount: number;
  zeroAtBaseCount: number;
  paidAtBase: FreeTrapRow[];
  cleanZeroAtBase: FreeTrapRow[];
  cleanZeroLimited: FreeTrapRow[];
  cleanZeroUnconditional: FreeTrapRow[];
  cliffs: FreeTrapRow[];
  topCliffs: FreeTrapRow[];
  renewalJumps: RenewalRow[];
  seatJump: SeatJump;
  requestLimits: RequestLimitRow[];
}

export function hostCorpus(host: Host): string {
  const parts: string[] = [
    host.tagline,
    host.fit,
    ...(host.cautions ?? []),
    ...(host.marks ?? []),
    host.pricingNote ?? '',
    host.sourceLabel ?? '',
  ];
  for (const p of host.plans) {
    parts.push(p.name, p.termNote ?? '', p.overage.note, ...(p.notes ?? []));
  }
  return parts.join('\n');
}

/** 월 $0 표기 플랜 전수 분석 */
export function analyzeFreeTraps(hosts: Host[], base: Scenario, viral: Scenario): FreeTrapBoard {
  const baseRes = computeAll(hosts, base);
  const viralRes = computeAll(hosts, viral);
  const byId = new Map(baseRes.map((r) => [r.plan.id, r]));
  const viralById = new Map(viralRes.map((r) => [r.plan.id, r]));
  const hostById = new Map(hosts.map((h) => [h.id, h]));

  const zeroPlans = flattenPlans(hosts).filter((p) => p.monthly === 0);
  const rows: FreeTrapRow[] = zeroPlans.map((p) => {
    const r = byId.get(p.id)!;
    const v = viralById.get(p.id)!;
    const host = hostById.get(p.hostId)!;
    const label = FREE_TRAP_LABELS[p.id]?.label ?? p.notes[0] ?? '';
    const terms = CLEAN_ZERO_TERMS[p.id];
    return {
      planId: p.id,
      hostId: p.hostId,
      hostName: p.hostName,
      planName: p.name,
      hostType: p.hostType,
      currency: p.currency,
      monthly: p.monthly,
      includedBandwidthGB: p.included.bandwidthGB,
      overageMode: p.overage.bandwidthMode,
      overagePerGB: p.overage.bandwidthPerGB,
      ceilingVisits: trafficCeilingVisits(p, base.mbPerVisit),
      baseTotalKrw: r.totalKrw,
      viralTotalKrw: v.totalKrw,
      baseFlags: [...r.flags],
      viralFlags: [...v.flags],
      blockedAtViral: v.flags.includes('limit-exceeded'),
      zeroAtBase: r.totalKrw === 0,
      trapLabel: label,
      termsLimited: terms ? terms.limited : null,
      termsLabel: terms ? terms.label : null,
      sourceUrl: p.sourceUrl ?? host.sourceUrl ?? null,
    };
  });

  // 전수 표 순서: 기본 조건 청구액 오름차순 → 무료 종료 지점 이른 순 → id
  rows.sort((a, b) => {
    if (a.baseTotalKrw !== b.baseTotalKrw) return a.baseTotalKrw - b.baseTotalKrw;
    const ca = a.ceilingVisits ?? Number.MAX_SAFE_INTEGER;
    const cb = b.ceilingVisits ?? Number.MAX_SAFE_INTEGER;
    if (ca !== cb) return ca - cb;
    return a.planId.localeCompare(b.planId);
  });

  const paidAtBase = rows.filter((r) => !r.zeroAtBase).sort((a, b) => b.baseTotalKrw - a.baseTotalKrw || a.planId.localeCompare(b.planId));
  const cleanZeroAtBase = rows.filter((r) => r.zeroAtBase && r.baseFlags.length === 0);
  const cleanZeroLimited = cleanZeroAtBase.filter((r) => r.termsLimited === true);
  const cleanZeroUnconditional = cleanZeroAtBase.filter((r) => r.termsLimited === false);

  const cliffs = rows
    .filter((r) => r.ceilingVisits != null)
    .sort((a, b) => (a.ceilingVisits as number) - (b.ceilingVisits as number) || a.planId.localeCompare(b.planId));

  // 무료 한도가 끊기는 지점 TOP 3 — 같은 사업자(예: Render Static·Web 둘 다 5GB)는 한 줄로 묶음
  const topCliffs: FreeTrapRow[] = [];
  const seenHosts = new Set<string>();
  for (const r of cliffs) {
    if (seenHosts.has(r.hostId)) continue;
    seenHosts.add(r.hostId);
    topCliffs.push(r);
    if (topCliffs.length === 3) break;
  }

  // 갱신가 반전 — monthlyRegular가 있는 플랜 전부
  const renewalJumps: RenewalRow[] = [];
  for (const p of flattenPlans(hosts)) {
    if (p.monthlyRegular == null) continue;
    const first = computePlan(p, base);
    const renewal = computePlan(p, { ...base, priceBasis: 'renewal' });
    if (first.totalKrw <= 0) continue;
    renewalJumps.push({
      planId: p.id,
      hostId: p.hostId,
      hostName: p.hostName,
      planName: p.name,
      termNote: p.termNote ?? '',
      monthlyFirst: p.monthly,
      monthlyRegular: p.monthlyRegular,
      currency: p.currency,
      firstTotalKrw: first.totalKrw,
      renewalTotalKrw: renewal.totalKrw,
      multiplier: renewal.totalKrw / first.totalKrw,
    });
  }
  renewalJumps.sort((a, b) => b.multiplier - a.multiplier || a.planId.localeCompare(b.planId));

  // 팀원 5명 반전 — 좌석 초과 경고가 붙는 플랜 수
  const teamScenario: Scenario = { ...base, teamMembers: 5 };
  const teamRes = computeAll(hosts, teamScenario);
  const seatOkPlans: SeatJumpRow[] = teamRes
    .filter((r) => r.eligible && !r.flags.includes('seat-over') && (r.plan.included.seats >= teamScenario.teamMembers))
    .map((r) => ({ planId: r.plan.id, hostName: r.plan.hostName, planName: r.plan.name, seats: r.plan.included.seats, totalKrw: r.totalKrw }))
    .sort((a, b) => a.totalKrw - b.totalKrw || a.planId.localeCompare(b.planId));
  const cheapest = seatOkPlans.length ? seatOkPlans[0].totalKrw : null;
  const seatJump: SeatJump = {
    teamMembers: teamScenario.teamMembers,
    totalPlans: teamRes.length,
    seatOver: teamRes.filter((r) => r.flags.includes('seat-over')).length,
    seatOk: seatOkPlans.length,
    seatOkPlans,
    cheapestSeatOkKrw: cheapest,
    cheapestSeatOkNames: seatOkPlans.filter((p) => p.totalKrw === cheapest).map((p) => `${p.hostName} ${p.planName}`),
  };

  const requestLimits: RequestLimitRow[] = flattenPlans(hosts)
    .filter((p) => p.included.requestsPerMonth != null)
    .map((p) => ({ planId: p.id, hostName: p.hostName, planName: p.name, requestsPerMonth: p.included.requestsPerMonth as number }))
    .sort((a, b) => (a.requestsPerMonth as number) - (b.requestsPerMonth as number) || a.planId.localeCompare(b.planId));

  return {
    rows,
    zeroListCount: zeroPlans.length,
    zeroListHostCount: new Set(zeroPlans.map((p) => p.hostId)).size,
    zeroAtBaseCount: rows.filter((r) => r.zeroAtBase).length,
    paidAtBase,
    cleanZeroAtBase,
    cleanZeroLimited,
    cleanZeroUnconditional,
    cliffs,
    topCliffs,
    renewalJumps,
    seatJump,
    requestLimits,
  };
}

/* ------------------------------------------------------------------ */
/* AI 답변 30편 ↔ 공개 요금표 교차                                     */
/* ------------------------------------------------------------------ */

export interface MentionRow {
  hostId: string;
  name: string;
  count: number;
}

export interface StaticPlatformMention {
  hostId: string;
  name: string;
  mentionCount: number;
  inTextAnswers: number | null;
  categoryRank: number | null;
}

export interface AiCrossCheck {
  totalAnswers: number;
  free: number;
  freeAndGb: number;
  gbWithOverage: number;
  freeTier: number;
  renewal: number;
  mentions: MentionRow[];
  topMentions: MentionRow[];
  zeroTierMentions: MentionRow[];
  staticPlatforms: StaticPlatformMention[];
  categoryRanks: { hostId: string; name: string; rank: number | null; score: number | null }[];
}

/** 응답 mentions의 표시 이름 → hosts.json 호스트 id (Cloudflare는 호스트명이 Cloudflare Pages) */
const MENTION_TO_HOST: Record<string, string> = {
  Cloudflare: 'cloudflare',
  'Cloudflare Pages': 'cloudflare',
  'GitHub Pages': 'github-pages',
};

export function mentionHostId(hosts: Host[], mention: string): string | null {
  if (MENTION_TO_HOST[mention]) return MENTION_TO_HOST[mention];
  const h = hosts.find((x) => x.name === mention || x.koName === mention);
  return h ? h.id : null;
}

export function aiCrossCheck(snapshot: Snapshot, hosts: Host[]): AiCrossCheck {
  const counts = new Map<string, number>();
  for (const q of snapshot.questions) {
    for (const a of q.aiAnswers) {
      for (const m of a.mentions ?? []) {
        const id = mentionHostId(hosts, m);
        if (!id) continue;
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
  }
  const mentions: MentionRow[] = hosts
    .map((h) => ({ hostId: h.id, name: h.name, count: counts.get(h.id) ?? 0 }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const topMentions = mentions.filter((m) => m.count > 0).slice(0, 6);

  // 월 $0 플랜이 있는 호스팅만
  const zeroHostIds = new Set(hosts.filter((h) => h.plans.some((p) => p.monthly === 0)).map((h) => h.id));
  const zeroTierMentions = mentions.filter((m) => zeroHostIds.has(m.hostId));

  const catTop = snapshot.category.top;
  const rankOf = (hostId: string): { rank: number | null; score: number | null } => {
    const h = hosts.find((x) => x.id === hostId);
    const entry = h?.brandId ? catTop.find((b) => b.brandId === h.brandId) : undefined;
    return entry ? { rank: entry.rank, score: entry.score } : { rank: null, score: null };
  };

  const metrics = snapshot.answerAudit.metrics;
  const textKey: Record<string, string> = {
    cloudflare: 'cloudflarePagesInText',
    'github-pages': 'githubPagesInText',
    vercel: 'vercelInText',
    netlify: 'netlifyInText',
  };
  const staticPlatforms: StaticPlatformMention[] = ['cloudflare', 'github-pages', 'vercel', 'netlify'].map((id) => {
    const h = hosts.find((x) => x.id === id)!;
    const m = mentions.find((x) => x.hostId === id);
    const metric = metrics[textKey[id]];
    return {
      hostId: id,
      name: h.name,
      mentionCount: m?.count ?? 0,
      inTextAnswers: metric ? metric.total : null,
      categoryRank: rankOf(id).rank,
    };
  });

  const categoryRanks = ['cafe24', 'gabia', 'hostinger', 'cloudflare', 'vercel', 'github-pages'].map((id) => {
    const h = hosts.find((x) => x.id === id)!;
    const r = rankOf(id);
    return { hostId: id, name: h.name, rank: r.rank, score: r.score };
  });

  return {
    totalAnswers: snapshot.answerAudit.totalAnswers,
    free: metrics.free.total,
    freeAndGb: metrics.freeAndGb.total,
    gbWithOverage: metrics.gbWithOverage.total,
    freeTier: metrics.freeTier.total,
    renewal: metrics.renewal.total,
    mentions,
    topMentions,
    zeroTierMentions,
    staticPlatforms,
    categoryRanks,
  };
}

export function formatMultiplier(n: number): string {
  return `${n.toFixed(2)}배`;
}
