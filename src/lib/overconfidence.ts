/**
 * v9 첫 화면 최상단 「AI 과신 지수」 + 「최악의 무료 오안내 TOP 3」 비교 카드.
 *
 * 모든 숫자는 기존 스냅샷·요금표 계산 결과에서만 파생합니다(새 가정·수치 왜곡 0):
 *   - 과신 지수: GenRank API v2 응답 원문 30편 키워드 카운트(answerAudit.metrics)
 *       '무료'라 답한 19편 중 GB 숫자와 한도 기준을 함께 말한 답변 6편(freeGbLimit) → 과신 13편
 *       갱신(renewal) 13편, 최대 갱신 배수 14.00배(IONOS Plus, free-traps.renewalJumps[0])
 *   - TOP 3: 기본 조건(월 5만 회 × 2MB = 97.7GB)에서 월 $0 표기인데 실제 청구서가 나오는 플랜 상위 3곳
 *       (autopsy 기본 시나리오 topBombs — Render 20,766 · GCP 17,329 · NCP 8,543)
 *       각 카드에 AI 답변 언급 편수(ai.mentions) · 무료 한도 종료 시점(trafficCeilingVisits) ·
 *       SNS 떡상(월 20만) 시 청구액 · GenRank 원문/공식 요금 링크를 붙입니다.
 */
import type { AutopsyBoard, AutopsyOutcome } from './autopsy.ts';
import { shortHostName } from './autopsy.ts';
import type { Host } from './settle.ts';
import { formatKrw, formatNumber, trafficCeilingVisits } from './settle.ts';
import type { Snapshot } from './catalog.ts';

export interface OverconfidenceIndex {
  total: number;
  free: number;
  freeWithLimit: number;
  overconfident: number;
  /** 과신 비율 % (반올림) — 13/19 → 68 */
  pct: number;
  renewal: number;
  maxRenewalMultiplier: number;
  zeroListed: number;
  paidZero: number;
  paidMinKrw: number;
  paidMaxKrw: number;
  /** 첫 화면 최상단 한 줄 — "{overconfident}/{free} ({pct}%) …" */
  figure: string;
  headline: string;
  detail: string;
}

export interface MisinfoCard {
  rank: 1 | 2 | 3;
  planId: string;
  hostId: string;
  hostName: string;
  planName: string;
  /** 호스트+플랜 표시명 — 예: 'Render Static Site (Hobby)' */
  label: string;
  /** AI 답변 30편 중 이 호스트를 언급한 답변 수 */
  aiMentions: number;
  categoryRank: number | null;
  categoryScore: number | null;
  /** '월 $0 표기' */
  listedPrice: string;
  baseTotalKrw: number;
  snsTotalKrw: number | null;
  includedBandwidthGB: number | null;
  ceilingVisits: number | null;
  overageGB: number;
  /** 이 달 청구서 한 줄 — '월 $0 표기 → 97.7GB에서 20,766원' */
  claimLine: string;
  realLine: string;
  limitLine: string;
  snsLine: string;
  /** GPT식 1줄 제목 — 'Render — $0라던 Static Site, 이 달 20,766원' */
  title: string;
  genrankUrl: string | null;
  officialUrl: string;
  watchLabel: string;
}

const GENRANK = 'https://www.genrank.com';

function outcomeById(board: AutopsyBoard, id: string): AutopsyOutcome | undefined {
  return board.scenarios.find((s) => s.id === id);
}

/** 첫 화면 최상단 「AI 과신 지수」 — 기존 스냅샷 수치만 조합 */
export function buildOverconfidenceIndex(board: AutopsyBoard, snapshot: Snapshot): OverconfidenceIndex {
  const m = snapshot.answerAudit.metrics;
  const total = snapshot.answerAudit.totalAnswers;
  const free = m.free.total;
  const freeWithLimit = m.freeGbLimit.total;
  const overconfident = Math.max(0, free - freeWithLimit);
  const pct = free > 0 ? Math.round((overconfident / free) * 100) : 0;
  const renewal = m.renewal.total;
  const side = outcomeById(board, 'side') ?? board.scenarios[0];
  const renewalTop = board.traps.renewalJumps[0];
  const maxRenewalMultiplier = renewalTop ? Math.round(renewalTop.multiplier * 100) / 100 : 0;
  const paid = board.traps.paidAtBase;
  const paidMin = paid.length ? paid[paid.length - 1].baseTotalKrw : 0;
  const paidMax = paid.length ? paid[0].baseTotalKrw : 0;

  const figure = `${overconfident}/${free} (${pct}%)`;
  // 짧은 한 줄(모바일에서도 2줄 이내) — 숫자는 figure가 앞에 크게 보여 준다
  const headline = `'무료'라 답한 AI 답변 ${free}편 중 한도 기준까지 말한 건 ${freeWithLimit}편뿐 — ${overconfident}편은 '무료'만 말했습니다`;
  const detail =
    `이번 주 AI 과신 지수 ${figure} — 그 답들이 가리킨 월 $0 표기 ${board.traps.zeroListCount}개 플랜 중 ${paid.length}개는 첫 청구서부터 ${formatKrw(paidMin)}~${formatKrw(paidMax)} · ` +
    `갱신 언급 ${renewal}/${total}편 · 최대 ${maxRenewalMultiplier.toFixed(2)}배(${renewalTop ? `${renewalTop.hostName} ${renewalTop.planName}` : '—'}) · ` +
    `조건 없는 0원 ${board.traps.cleanZeroUnconditional.length}곳 · 출처: GenRank.com ${board.meta.edition}주(${board.meta.measuredAt} 측정)`;

  return {
    total,
    free,
    freeWithLimit,
    overconfident,
    pct,
    renewal,
    maxRenewalMultiplier,
    zeroListed: board.traps.zeroListCount,
    paidZero: paid.length,
    paidMinKrw: paidMin,
    paidMaxKrw: paidMax,
    figure,
    headline,
    detail,
  };
}

/** 「최악의 무료 오안내 TOP 3」 — 기본 시나리오의 paidZero 상위 3곳(서로 다른 호스팅) */
export function buildMisinfoTop3(board: AutopsyBoard, snapshot: Snapshot, hosts: Host[]): MisinfoCard[] {
  const side = outcomeById(board, 'side') ?? board.scenarios[0];
  const sns = outcomeById(board, 'sns');
  const hostById = new Map(hosts.map((h) => [h.id, h]));
  const mentionByHost = new Map(board.ai.mentions.map((m) => [m.hostId, m.count]));
  const rankByHost = new Map(board.ai.categoryRanks.map((c) => [c.hostId, c]));
  const entitySlug = new Map(snapshot.category.top.map((b) => [b.brandId, b.entitySlug]));

  const cards: MisinfoCard[] = [];
  side.topBombs.slice(0, 3).forEach((bomb, i) => {
    const host = hostById.get(bomb.hostId);
    const plan = host?.plans.find((p) => p.id === bomb.planId);
    if (!host || !plan) return;
    const snsBomb = sns?.topBombs.find((b) => b.planId === bomb.planId);
    const snsKrw = snsBomb ? snsBomb.totalKrw : sns && sns.bomb && sns.bomb.planId === bomb.planId ? sns.bomb.totalKrw : null;
    const ceiling = trafficCeilingVisits(plan, side.mbPerVisit);
    const rankRow = rankByHost.get(host.id);
    const slug = entitySlug.get(host.brandId ?? '') ?? null;
    const short = shortHostName(host.name);
    const label = bomb.label;
    const included = bomb.includedBandwidthGB;
    const claimLine = `월 $0 표기 — ${plan.termNote ?? bomb.planName} (AI 답변 ${mentionByHost.get(host.id) ?? 0}편이 ${bomb.hostName} 언급)`;
    const realLine = `월 $0 표기인데 기본 조건 ${side.bandwidthGB.toFixed(1)}GB에서 이 달 ${formatKrw(bomb.totalKrw)} — ${included != null ? `${formatNumber(included)}GB 포함 → ${bomb.overageGB.toFixed(1)}GB 초과` : `${bomb.overageGB.toFixed(1)}GB 초과`}`;
    const limitLine = ceiling != null ? `무료 한도 ${formatNumber(ceiling)}회(월)에서 끝 — 2MB·${included != null ? `${formatNumber(included)}GB` : '트래픽'} 기준` : '무료 한도 정보 없음';
    const snsLine = snsKrw != null ? `SNS 떡상(월 20만·390.6GB)이면 ${formatKrw(snsKrw)}` : 'SNS 떡상 조건은 부검표 탭에서 계산';
    cards.push({
      rank: (i + 1) as 1 | 2 | 3,
      planId: bomb.planId,
      hostId: host.id,
      hostName: bomb.hostName,
      planName: bomb.planName,
      label,
      aiMentions: mentionByHost.get(host.id) ?? 0,
      categoryRank: rankRow?.rank ?? null,
      categoryScore: rankRow?.score ?? null,
      listedPrice: '월 $0 표기',
      baseTotalKrw: bomb.totalKrw,
      snsTotalKrw: snsKrw,
      includedBandwidthGB: included,
      ceilingVisits: ceiling,
      overageGB: bomb.overageGB,
      claimLine,
      realLine,
      limitLine,
      snsLine,
      title: `${short} — $0라던 ${bomb.planName}, 이 달 ${formatKrw(bomb.totalKrw)}`,
      genrankUrl: slug ? `${GENRANK}/ko-kr/e/${slug}` : snapshot.meta.categoryUrl,
      officialUrl: host.sourceUrl ?? host.website,
      watchLabel: label,
    });
  });
  return cards;
}
