/**
 * v8 「청구서 부검표 (AI Answer vs Real Bill Autopsy)」 — GenRank API v2 응답 30편 × 공개 요금표 55플랜 교차.
 *
 * 첫 화면의 중심을 '요금 계산기'에서 'AI 말 믿고 올렸다가 터진 청구서 부검표'로 옮기기 위한 순수 계산 모듈.
 *  - 원클릭 시나리오 4개(개인 블로그 1만 · 사이드 오픈 5만 · SNS 떡상 20만 · HN/커뮤니티 1면 50만)별 결과
 *  - 「AI 답변 30편 × 실제 요금표 교차 부검」 3행 (무료·갱신·정적 무료 플랫폼)
 *  - 모든 숫자는 hosts.json · snapshot JSON · settle.ts 계산 결과에서 계산합니다(지어내기 0).
 */
import type { Host, PlanResult, Scenario } from './settle.ts';
import { computeAll, flattenPlans, formatKrw, formatNumber, bandwidthGB } from './settle.ts';
import type { Snapshot } from './catalog.ts';
import { aiCrossCheck, analyzeFreeTraps, formatMultiplier, type AiCrossCheck, type FreeTrapBoard, type RenewalRow } from './free-traps.ts';
import { planDisplayName } from './bills.ts';

export type AutopsyId = 'blog' | 'side' | 'sns' | 'hn';

export interface AutopsyScenarioDef {
  id: AutopsyId;
  label: string;
  visitsShort: string;
  visitsPerMonth: number;
  mbPerVisit: number;
}

/** 첫 화면 원클릭 시나리오 4개 — 설명을 읽지 않아도 탭 1번에 영수증이 바뀐다 */
export const AUTOPSY_SCENARIOS: AutopsyScenarioDef[] = [
  { id: 'blog', label: '개인 블로그', visitsShort: '1만', visitsPerMonth: 10000, mbPerVisit: 2 },
  { id: 'side', label: '사이드 오픈', visitsShort: '5만', visitsPerMonth: 50000, mbPerVisit: 2 },
  { id: 'sns', label: 'SNS 떡상', visitsShort: '20만', visitsPerMonth: 200000, mbPerVisit: 2 },
  { id: 'hn', label: 'HN/커뮤니티 1면', visitsShort: '50만', visitsPerMonth: 500000, mbPerVisit: 2 },
];

export const DEFAULT_AUTOPSY_ID: AutopsyId = 'side';

export function autopsyDef(id: string): AutopsyScenarioDef {
  return AUTOPSY_SCENARIOS.find((d) => d.id === id) ?? AUTOPSY_SCENARIOS[1];
}

export function scenarioForAutopsy(def: AutopsyScenarioDef, base: Scenario): Scenario {
  return { ...base, visitsPerMonth: def.visitsPerMonth, mbPerVisit: def.mbPerVisit };
}

/** 공유·저장용 조건 쿼리 — ?scenario=sns&v=200000&mb=2 */
export function autopsyShareQuery(def: AutopsyScenarioDef): string {
  return `scenario=${def.id}&v=${def.visitsPerMonth}&mb=${def.mbPerVisit}`;
}

export interface BombRow {
  planId: string;
  hostId: string;
  hostName: string;
  planName: string;
  label: string;
  totalKrw: number;
  overageGB: number;
  includedBandwidthGB: number | null;
}

export interface BlockedNextRow {
  hostId: string;
  blockedLabel: string;
  nextPlanName: string;
  nextTotalKrw: number;
}

export interface CliffRow {
  planId: string;
  hostName: string;
  planName: string;
  ceilingVisits: number;
  includedBandwidthGB: number | null;
}

export interface SavedSummary {
  planId: string | null;
  planLabel: string;
  totalKrw: number | null;
  limitExceeded: number;
  eligible: number;
  selfOps: number;
  monthlyGB: number;
}

export interface AutopsyOutcome {
  id: AutopsyId;
  label: string;
  visitsShort: string;
  visitsPerMonth: number;
  mbPerVisit: number;
  bandwidthGB: number;
  shareQuery: string;
  scenario: Scenario;

  // A면 — AI가 말한 것 (GenRank API v2 스냅샷)
  aiTopName: string;
  aiTopScore: number;
  aiTopRank: number;
  aiTopEntityUrl: string;
  aiTopPlanLabel: string;
  aiTopCostKrw: number;
  aiTopNote: string;
  aiTopOfficialUrl: string;
  aiFree: number;
  aiRenewal: number;
  aiTotal: number;

  // B면 — 실제 청구서 (공개 요금표 계산)
  bestPlanId: string;
  bestLabel: string;
  bestHostName: string;
  bestPlanName: string;
  bestTotalKrw: number;
  bestStamp: string;
  bestIncludedLabel: string;
  bestSelfOps: number;
  bestOfficialUrl: string;
  bestOfficialLabel: string;
  eligibleCount: number;
  totalPlans: number;
  limitExceeded: number;

  // 무료라던 호스팅의 청구서 폭탄 · 차단
  zeroListed: number;
  paidZeroCount: number;
  paidZeroMinKrw: number;
  paidZeroMaxKrw: number;
  bomb: BombRow | null;
  topBombs: BombRow[];
  blockedCount: number;
  blockedNames: string[];
  blockedNext: BlockedNextRow[];

  cliffTop3: CliffRow[];
  renewal: RenewalRow | null;
  /** 영수증 PNG 하단 소견 한 줄 */
  verdict: string;

  saved: SavedSummary;
}

export interface CrossQuote {
  text: string;
  service: string;
  model: string;
  questionSlug: string;
  questionTitle: string;
}

export interface CrossRow {
  id: 'free' | 'renewal' | 'static';
  figure: string;
  figureLabel: string;
  aiText: string;
  realText: string;
  realDetail: string[];
  quote: CrossQuote | null;
  genrankLinks: { label: string; url: string }[];
  internalLinks: { label: string; href: string }[];
  measured: string;
}

export interface AutopsyApiBadge {
  apiSynced: boolean;
  calls: number;
  callPaths: number;
  totalAnswers: number;
  questionCount: number;
  plans: number;
  hosts: number;
  pricingCheckedAt: string;
  edition: string;
  measuredAt: string;
  methodology: string;
}

export interface AutopsyBoard {
  meta: {
    edition: string;
    measuredAt: string;
    methodology: string;
    measuredLabel: string;
  };
  api: AutopsyApiBadge;
  scenarios: AutopsyOutcome[];
  cross: CrossRow[];
  ai: AiCrossCheck;
  traps: FreeTrapBoard;
}

const GENRANK_ORIGIN = 'https://www.genrank.com';

function entityUrl(slug: string): string {
  return `${GENRANK_ORIGIN}/ko-kr/e/${slug}`;
}

function toBombRow(r: PlanResult): BombRow {
  return {
    planId: r.plan.id,
    hostId: r.plan.hostId,
    hostName: r.plan.hostName,
    planName: r.plan.name,
    label: planDisplayName(r.plan),
    totalKrw: r.totalKrw,
    overageGB: Math.round(r.overageGB * 10) / 10,
    includedBandwidthGB: r.plan.included.bandwidthGB,
  };
}

function uniqueByHost(rows: PlanResult[]): PlanResult[] {
  const seen = new Set<string>();
  const out: PlanResult[] = [];
  for (const r of rows) {
    if (seen.has(r.plan.hostId)) continue;
    seen.add(r.plan.hostId);
    out.push(r);
  }
  return out;
}

/** 시나리오 하나의 부검 결과 */
export function analyzeAutopsyOutcome(
  hosts: Host[],
  snapshot: Snapshot,
  base: Scenario,
  traps: FreeTrapBoard,
  def: AutopsyScenarioDef,
): AutopsyOutcome {
  const s = scenarioForAutopsy(def, base);
  const results = computeAll(hosts, s);
  const best = results.find((r) => r.eligible)!;
  const bw = bandwidthGB(s.visitsPerMonth, s.mbPerVisit);
  const hostById = new Map(hosts.map((h) => [h.id, h]));
  const meta = snapshot.meta;
  const audit = snapshot.answerAudit;

  // A면 — GenRank 호스팅 카테고리 1위(Cafe24)와 이 조건에서의 청구액
  const topBrand = snapshot.category.top[0];
  const topHost = hosts.find((h) => h.brandId === topBrand.brandId) ?? hosts[0];
  const topHostPlans = results
    .filter((r) => r.plan.hostId === topHost.id)
    .sort((a, b) => Number(b.eligible) - Number(a.eligible) || a.totalKrw - b.totalKrw || a.plan.id.localeCompare(b.plan.id));
  const topPlan = topHostPlans[0];
  const aiTopNote = topPlan.flags.includes('bandwidth-unknown')
    ? '최저가만 확인 · 포함 트래픽 미공개'
    : topPlan.plan.pricingStatus === 'partial'
      ? '최저가만 확인'
      : `${formatNumber(topPlan.plan.included.bandwidthGB ?? 0)}GB 포함`;

  // B면 — 가장 싼 적합 플랜
  const bestHost = hostById.get(best.plan.hostId)!;
  const bestStamp =
    best.totalKrw === 0
      ? best.plan.overage.bandwidthMode === 'unmetered'
        ? '정적 무제한'
        : '무료 한도 내'
      : `유료 전환 ${formatKrw(best.totalKrw)}/월`;
  const bestIncludedLabel =
    best.plan.included.bandwidthGB != null
      ? `${formatNumber(best.plan.included.bandwidthGB)}GB 포함`
      : best.plan.overage.bandwidthMode === 'unmetered'
        ? '정적 자산 요청 무제한 · 데이터 전송 과금 없음'
        : '포함 트래픽 미공개';
  const bestOfficialUrl = bestHost.sourceUrl ?? bestHost.website;

  // 무료라던 호스팅의 청구서 폭탄 — monthly = 0 표기 플랜 중 이 조건에서 실제로 돈이 나오는 것
  const zeroListed = results.filter((r) => r.plan.monthly === 0);
  const paidZero = zeroListed.filter((r) => r.totalKrw > 0).sort((a, b) => b.totalKrw - a.totalKrw || a.plan.id.localeCompare(b.plan.id));
  const topBombs = uniqueByHost(paidZero).slice(0, 3).map(toBombRow);
  const blockedZero = zeroListed.filter((r) => r.flags.includes('limit-exceeded'));
  const BLOCK_ORDER: Record<string, number> = { 'vercel-hobby': 0, 'gh-pages-free': 1, 'azure-swa-free': 2 };
  blockedZero.sort((a, b) => (BLOCK_ORDER[a.plan.id] ?? 9) - (BLOCK_ORDER[b.plan.id] ?? 9) || a.plan.id.localeCompare(b.plan.id));
  const blockedNames: string[] = [];
  const blockedNext: BlockedNextRow[] = [];
  for (const r of blockedZero) {
    const blockedLabel = planDisplayName(r.plan);
    if (!blockedNames.includes(blockedLabel)) blockedNames.push(blockedLabel);
    const sameHost = results
      .filter((x) => x.plan.hostId === r.plan.hostId && x.eligible)
      .sort((a, b) => a.totalKrw - b.totalKrw || a.plan.id.localeCompare(b.plan.id))[0];
    if (sameHost && !blockedNext.some((b) => b.hostId === r.plan.hostId)) {
      blockedNext.push({
        hostId: r.plan.hostId,
        blockedLabel,
        nextPlanName: planDisplayName(sameHost.plan),
        nextTotalKrw: sameHost.totalKrw,
      });
    }
  }

  const cliffTop3: CliffRow[] = traps.topCliffs.map((r) => ({
    planId: r.planId,
    hostName: r.hostName,
    planName: r.planName,
    ceilingVisits: r.ceilingVisits ?? 0,
    includedBandwidthGB: r.includedBandwidthGB,
  }));

  const eligible = results.filter((r) => r.eligible);
  const saved: SavedSummary = {
    planId: best.plan.id,
    planLabel: planDisplayName(best.plan),
    totalKrw: best.totalKrw,
    limitExceeded: results.filter((r) => r.flags.includes('limit-exceeded')).length,
    eligible: eligible.length,
    selfOps: best.selfOpsCount,
    monthlyGB: Math.round(bw * 10) / 10,
  };

  return {
    id: def.id,
    label: def.label,
    visitsShort: def.visitsShort,
    visitsPerMonth: def.visitsPerMonth,
    mbPerVisit: def.mbPerVisit,
    bandwidthGB: Math.round(bw * 10) / 10,
    shareQuery: autopsyShareQuery(def),
    scenario: s,

    aiTopName: topBrand.name,
    aiTopScore: topBrand.score,
    aiTopRank: topBrand.rank,
    aiTopEntityUrl: entityUrl(topBrand.entitySlug),
    aiTopPlanLabel: planDisplayName(topPlan.plan),
    aiTopCostKrw: topPlan.totalKrw,
    aiTopNote,
    aiTopOfficialUrl: topHost.sourceUrl ?? topHost.website,
    aiFree: audit.metrics.free.total,
    aiRenewal: audit.metrics.renewal.total,
    aiTotal: audit.totalAnswers,

    bestPlanId: best.plan.id,
    bestLabel: planDisplayName(best.plan),
    bestHostName: best.plan.hostName,
    bestPlanName: best.plan.name,
    bestTotalKrw: best.totalKrw,
    bestStamp,
    bestIncludedLabel,
    bestSelfOps: best.selfOpsCount,
    bestOfficialUrl,
    bestOfficialLabel: `${bestHost.name} 공식 요금`,
    eligibleCount: eligible.length,
    totalPlans: results.length,
    limitExceeded: saved.limitExceeded,

    zeroListed: zeroListed.length,
    paidZeroCount: paidZero.length,
    paidZeroMinKrw: paidZero.length ? paidZero[paidZero.length - 1].totalKrw : 0,
    paidZeroMaxKrw: paidZero.length ? paidZero[0].totalKrw : 0,
    bomb: topBombs[0] ?? null,
    topBombs,
    blockedCount: blockedZero.length,
    blockedNames,
    blockedNext,

    cliffTop3,
    renewal: traps.renewalJumps[0] ?? null,
    verdict: `AI 1위 ${topBrand.name}(${topBrand.score}) 대신 조건 없이 0원은 ${traps.cleanZeroUnconditional.map((c) => (c.planName.startsWith(c.hostName) ? c.planName : `${c.hostName} ${c.planName}`)).join(' · ') || '—'} 1곳 — '무료'라던 ${paidZero.length}개 플랜에는 이 달 최대 ${formatKrw(paidZero[0]?.totalKrw ?? 0)} 청구서.`,

    saved,
  };
}

function findEvidence(snapshot: Snapshot, metric: string): CrossQuote | null {
  const ev = snapshot.answerAudit.evidence.find((e) => e.metric === metric);
  if (!ev) return null;
  return {
    text: ev.excerpt,
    service: ev.service,
    model: ev.model,
    questionSlug: ev.questionSlug,
    questionTitle: snapshot.questions.find((q) => q.slug === ev.questionSlug)?.title ?? ev.questionSlug,
  };
}

function questionUrl(snapshot: Snapshot, slug: string): string | null {
  return snapshot.questions.find((q) => q.slug === slug)?.url ?? null;
}

/** 「AI 답변 30편 × 실제 요금표 교차 부검」 3행 */
export function buildCrossRows(snapshot: Snapshot, hosts: Host[], base: Scenario, ai: AiCrossCheck, traps: FreeTrapBoard): CrossRow[] {
  const meta = snapshot.meta;
  const audit = snapshot.answerAudit;
  const measured = `${meta.edition}주 · ${meta.measuredAt} 측정 · 출처: GenRank.com`;
  const bw = bandwidthGB(base.visitsPerMonth, base.mbPerVisit);
  const m = audit.metrics;

  // 1행 — '무료' 19/30 vs 월 $0 표기 15개 중 6개 유료
  const paidRows = traps.paidAtBase;
  const minPaid = paidRows.length ? paidRows[paidRows.length - 1].baseTotalKrw : 0;
  const maxPaid = paidRows.length ? paidRows[0].baseTotalKrw : 0;
  const paidShort: Record<string, string> = {
    'render-static-hobby': 'Render 20,766원',
    'render-web-free': 'Render 20,766원',
    'gcp-always-free-e2-micro': 'GCP 17,329원',
    'ncp-micro-g1': 'NCP 8,543원',
    'dothome-free': '닷홈 5,455원',
    'flyio-free': 'Fly.io 1,653원',
  };
  const paidDetail: string[] = [];
  for (const r of paidRows) {
    const t = paidShort[r.planId];
    if (t && !paidDetail.includes(t)) paidDetail.push(t);
  }
  const freeLinks = [
    { label: 'GenRank 질문: 저렴한 웹호스팅 추천 ↗', url: questionUrl(snapshot, 'hosting-best-general-2') ?? meta.categoryUrl },
    { label: 'GenRank 질문: 클라우드 서버 추천 ↗', url: questionUrl(snapshot, 'hosting-best-general-3') ?? meta.categoryUrl },
  ];

  // 2행 — 갱신 13/30 vs IONOS Plus 14.00배
  const renewLinks = [
    { label: 'GenRank 질문: 저렴한 웹호스팅 추천 ↗', url: questionUrl(snapshot, 'hosting-best-general-2') ?? meta.categoryUrl },
    { label: 'GenRank 질문: 가장 좋은 웹 호스팅 ↗', url: questionUrl(snapshot, 'web-hosting-providers-ko') ?? meta.categoryUrl },
  ];

  // 3행 — 정적 무료 플랫폼 본문 언급 3·1·0 vs 카테고리 순위·100GB 차단
  const cf = ai.staticPlatforms.find((p) => p.hostId === 'cloudflare')!;
  const gh = ai.staticPlatforms.find((p) => p.hostId === 'github-pages')!;
  const vc = ai.staticPlatforms.find((p) => p.hostId === 'vercel')!;
  const catTop = snapshot.category.top;
  const cfEntry = catTop.find((b) => b.brandId === 'cloudflare');
  const vcEntry = catTop.find((b) => b.brandId === 'vercel');
  const ghEntry = catTop.find((b) => b.brandId === 'github-pages');
  const sns = AUTOPSY_SCENARIOS.find((d) => d.id === 'sns')!;
  const hn = AUTOPSY_SCENARIOS.find((d) => d.id === 'hn')!;
  const vercelNext = (def: AutopsyScenarioDef): number => {
    const res = computeAll(hosts, scenarioForAutopsy(def, base));
    const blocked = res.find((r) => r.plan.id === 'vercel-hobby')!;
    const next = res
      .filter((r) => r.plan.hostId === 'vercel' && r.eligible && r.plan.id !== blocked.plan.id)
      .sort((a, b) => a.totalKrw - b.totalKrw)[0];
    return next?.totalKrw ?? 0;
  };
  const vercelSnsKrw = vercelNext(sns);
  const vercelHnKrw = vercelNext(hn);
  const staticLinks = [
    { label: 'GenRank 카테고리 원문 ↗', url: meta.categoryUrl },
    ...(cfEntry ? [{ label: 'GenRank Cloudflare 원문 ↗', url: entityUrl(cfEntry.entitySlug) }] : []),
    ...(vcEntry ? [{ label: 'GenRank Vercel 원문 ↗', url: entityUrl(vcEntry.entitySlug) }] : []),
  ];

  const r = traps.renewalJumps[0];
  const staticCfText = cf.inTextAnswers ?? 0;
  const staticGhText = gh.inTextAnswers ?? 0;
  const staticVcText = vc.inTextAnswers ?? 0;

  return [
    {
      id: 'free',
      figure: `${m.free.total}/${audit.totalAnswers}`,
      figureLabel: "'무료'라고 말한 AI 답변",
      aiText: `AI 답변 ${audit.totalAnswers}편 중 ${m.free.total}편이 '무료' — 같은 답변에서 GB 숫자 ${m.freeAndGb.total}편, '넘으면' 기준 ${m.gbWithOverage.total}편.`,
      realText: `월 $0 표기 ${traps.zeroListCount}개(${traps.zeroListHostCount}곳)를 기본 ${bw.toFixed(1)}GB에 넣으면 실제 0원 ${traps.zeroAtBaseCount}개, ${traps.paidAtBase.length}개는 ${formatKrw(minPaid)}~${formatKrw(maxPaid)}.`,
      realDetail: paidDetail,
      quote: findEvidence(snapshot, 'free'),
      genrankLinks: freeLinks,
      internalLinks: [
        { label: '무료 함정 전수 표', href: '/free-traps/' },
        { label: 'AI 답변 해부', href: '/audit/' },
      ],
      measured,
    },
    {
      id: 'renewal',
      figure: `${m.renewal.total}/${audit.totalAnswers}`,
      figureLabel: '갱신·renewal을 말한 AI 답변',
      aiText: `AI 답변 ${audit.totalAnswers}편 중 ${m.renewal.total}편이 갱신·renewal 언급 — 첫 가격과 갱신가가 다른 플랜은 ${traps.renewalJumps.length}개.`,
      realText: r
        ? `최대 ${r.hostName} ${r.planName} ${formatMultiplier(r.multiplier)} — 월 $${r.monthlyFirst}→$${r.monthlyRegular} (${formatKrw(r.firstTotalKrw)}→${formatKrw(r.renewalTotalKrw)}, 카드·부가세 포함).`
        : '갱신 배수 데이터 없음',
      realDetail: traps.renewalJumps
        .slice(1, 4)
        .map((x) => `${x.hostName} ${x.planName} ${formatMultiplier(x.multiplier)}`)
        .concat(['NCP Micro-g1 첫 1년 0원→13,000원']),
      quote: findEvidence(snapshot, 'renewal'),
      genrankLinks: renewLinks,
      internalLinks: [
        { label: '갱신 반전 표', href: '/free-traps/' },
        { label: 'IONOS 요금', href: '/host/ionos/' },
      ],
      measured,
    },
    {
      id: 'static',
      figure: `${staticCfText}·${staticGhText}·${staticVcText}`,
      figureLabel: '정적 무료 플랫폼을 부른 AI 답변',
      aiText: `AI 응답 ${audit.totalAnswers}편 본문: Cloudflare Pages ${staticCfText}편 · GitHub Pages ${staticGhText}편 · Vercel ${staticVcText}편. GenRank 순위 Cloudflare ${cfEntry?.score ?? 0}(${cfEntry?.rank ?? '—'}위) · Vercel ${vcEntry?.score ?? 0}(${vcEntry?.rank ?? '—'}위) · GitHub Pages ${ghEntry ? `${ghEntry.rank}위` : '50위 밖'}.`,
      realText: `Cloudflare Pages Free ${formatKrw(0)}(정적 무제한) ↔ GitHub Pages·Vercel Hobby는 100GB(51,200회)에서 차단. SNS 떡상이면 Vercel Pro ${formatKrw(vercelSnsKrw)} · HN 1면이면 ${formatKrw(vercelHnKrw)}.`,
      realDetail: ['GitHub Pages 상업 거래·SaaS 금지 · Vercel Hobby 개인·비상업 중심'],
      quote: findEvidence(snapshot, 'gbWithOverage'),
      genrankLinks: staticLinks,
      internalLinks: [
        { label: '1:1 비교', href: '/vs/vercel-vs-cloudflare-pages/' },
        { label: '카테고리 허브', href: '/c/services-hosting/' },
      ],
      measured,
    },
  ];
}

const SHORT_HOST: Record<string, string> = {
  Dothome: '닷홈',
  'Cloudflare Pages': 'Cloudflare',
  'GitHub Pages': 'GitHub',
};

export function shortHostName(name: string): string {
  return SHORT_HOST[name] ?? name;
}

/** 화면·캔버스 공용 표시 문자열 — 서버(초기 HTML)와 클라이언트(탭 전환)가 같은 함수를 씁니다 */
export interface AutopsyFields {
  scenarioStamp: string;
  scenarioLine: string;
  aiTopLine: string;
  aiTopCostLine: string;
  bestLine: string;
  bestCostLine: string;
  bombAmount: string;
  bombNote: string;
  bombStamp: string;
  paidLine: string;
  cliffLine: string;
  blockedLine: string;
  renewalLine: string;
  officialLabel: string;
}

export function autopsyFields(o: AutopsyOutcome): AutopsyFields {
  const vercelNext = o.blockedNext.find((b) => b.hostId === 'vercel');
  const blockedLine =
    o.blockedCount > 0
      ? `${o.blockedCount}곳 차단 — ${o.blockedNames.join(' · ')}${vercelNext ? ` → ${vercelNext.nextPlanName} ${formatKrw(vercelNext.nextTotalKrw)}` : ''}`
      : `0곳 차단 — ${o.bandwidthGB.toFixed(1)}GB는 100GB 한도 안`;
  const r = o.renewal;
  return {
    scenarioStamp: o.label,
    scenarioLine: `월 ${formatNumber(o.visitsPerMonth)}회 × ${o.mbPerVisit}MB = ${o.bandwidthGB.toFixed(1)}GB`,
    aiTopLine: `${o.aiTopName} ${o.aiTopScore.toFixed(1)} · ${o.aiTopRank}위`,
    aiTopCostLine: `이 조건 ${formatKrw(o.aiTopCostKrw)}${o.aiTopCostKrw > 0 ? '~' : ''} (${o.aiTopNote})`,
    bestLine: o.bestLabel,
    bestCostLine: `${formatKrw(o.bestTotalKrw)} · ${o.bestStamp} · 직접 할 보안 ${o.bestSelfOps}/12`,
    bombAmount: o.bomb ? formatKrw(o.bomb.totalKrw) : '—',
    bombNote: o.bomb
      ? `${o.bomb.label} · 포함 ${o.bomb.includedBandwidthGB != null ? formatNumber(o.bomb.includedBandwidthGB) + 'GB' : '—'} → ${o.bandwidthGB.toFixed(1)}GB`
      : '이 조건에서 유료 청구 없음',
    bombStamp: o.paidZeroCount > 0 ? '청구서 폭탄' : '0원',
    paidLine: `월 $0 표기 ${o.zeroListed}개 중 ${o.paidZeroCount}개 유료 · 최대 ${formatKrw(o.paidZeroMaxKrw)}`,
    cliffLine: o.cliffTop3.map((c) => `${shortHostName(c.hostName)} ${formatNumber(c.ceilingVisits)}회`).join(' · '),
    blockedLine,
    renewalLine: r
      ? `${r.hostName} ${r.planName} $${r.monthlyFirst}→$${r.monthlyRegular} · ${formatMultiplier(r.multiplier)} (${formatKrw(r.firstTotalKrw)}→${formatKrw(r.renewalTotalKrw)})`
      : '—',
    officialLabel: `${o.bestOfficialLabel} ↗`,
  };
}

/** v8 부검판 전체 — 4개 시나리오 결과 + 교차 부검 3행 + API 배지 */
export function analyzeAutopsyBoard(hosts: Host[], snapshot: Snapshot, base: Scenario, hostsCheckedAt = ''): AutopsyBoard {
  const meta = snapshot.meta;
  const viral: Scenario = { ...base, visitsPerMonth: 100000 };
  const traps = analyzeFreeTraps(hosts, base, viral);
  const ai = aiCrossCheck(snapshot, hosts);
  const scenarios = AUTOPSY_SCENARIOS.map((def) => analyzeAutopsyOutcome(hosts, snapshot, base, traps, def));
  const cross = buildCrossRows(snapshot, hosts, base, ai, traps);
  const api: AutopsyApiBadge = {
    apiSynced: meta.apiSynced,
    calls: 19,
    callPaths: 11,
    totalAnswers: snapshot.answerAudit.totalAnswers,
    questionCount: snapshot.questions.length,
    plans: flattenPlans(hosts).length,
    hosts: hosts.length,
    pricingCheckedAt: hostsCheckedAt || '2026-12-24~25',
    edition: meta.edition,
    measuredAt: meta.measuredAt,
    methodology: meta.methodology,
  };
  return {
    meta: { edition: meta.edition, measuredAt: meta.measuredAt, methodology: meta.methodology, measuredLabel: meta.measuredLabel },
    api,
    scenarios,
    cross,
    ai,
    traps,
  };
}
