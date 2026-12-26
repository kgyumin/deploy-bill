/**
 * 반전 지수 — AI 추천 순위(GenRank 카테고리) vs 내 지갑 순위(본 사이트 20곳 중 월 청구액 순위)
 *
 * 반전 지수 = AI 순위 − 청구액 순위
 *   양수(+) = AI는 덜 불렀는데 내 조건엔 싸다 (저평가)
 *   음수(−) = AI는 앞세웠는데 내 조건엔 비싸다 (과대평가)
 * 범위: 본 사이트가 요금을 확인한 20곳의 '가장 싼 적합 플랜' 기준. GenRank 50위 밖은 51로 셉니다.
 */
import type { Host, Scenario, HostType, PricingStatus } from './settle.ts';
import { computeAll } from './settle.ts';
import type { Snapshot } from './catalog.ts';

export const AI_RANK_OUTSIDE = 51;

export interface ReversalRow {
  hostId: string;
  name: string;
  type: HostType;
  pricingStatus: PricingStatus;
  aiRank: number | null;
  aiRankUsed: number;
  billRank: number;
  totalKrw: number;
  annualKrw: number;
  planId: string;
  planName: string;
  reversal: number;
  /** 같은 금액 동률 호스팅 수와 그중 순서(1부터) */
  tieCount: number;
  tieIndex: number;
}

export interface ReversalBoard {
  rows: ReversalRow[];
  undervalued: ReversalRow[]; // 반전 지수 큰 순
  overvalued: ReversalRow[]; // 반전 지수 작은 순
  zeroTieCount: number;
}

/** 호스팅별 가장 싼 적합 플랜 → 청구액 순(같은 금액이면 호스팅 이름 순)으로 순위를 매깁니다. */
export function computeReversal(hosts: Host[], scenario: Scenario, snapshot: Snapshot): ReversalBoard {
  const picks: { host: Host; totalKrw: number; planId: string; planName: string }[] = [];
  for (const host of hosts) {
    const results = computeAll([host], scenario);
    const best = results.find((r) => r.eligible);
    if (!best) continue;
    picks.push({ host, totalKrw: best.totalKrw, planId: best.plan.id, planName: best.plan.name });
  }
  picks.sort((a, b) => a.totalKrw - b.totalKrw || a.host.name.localeCompare(b.host.name));
  const totals = picks.map((p) => p.totalKrw);

  const rows: ReversalRow[] = picks.map((p, i) => {
    const entry = p.host.brandId ? snapshot.category.top.find((b) => b.brandId === p.host.brandId) : undefined;
    const aiRank = entry ? entry.rank : null;
    const aiRankUsed = aiRank ?? AI_RANK_OUTSIDE;
    const billRank = i + 1;
    const tieCount = totals.filter((t) => t === p.totalKrw).length;
    const tieIndex = totals.slice(0, i + 1).filter((t) => t === p.totalKrw).length;
    return {
      hostId: p.host.id,
      name: p.host.name,
      type: p.host.type,
      pricingStatus: p.host.pricingStatus,
      aiRank,
      aiRankUsed,
      billRank,
      totalKrw: p.totalKrw,
      annualKrw: p.totalKrw * 12,
      planId: p.planId,
      planName: p.planName,
      reversal: aiRankUsed - billRank,
      tieCount,
      tieIndex,
    };
  });

  return {
    rows,
    undervalued: [...rows].sort((a, b) => b.reversal - a.reversal || a.billRank - b.billRank),
    overvalued: [...rows].sort((a, b) => a.reversal - b.reversal || a.billRank - b.billRank),
    zeroTieCount: totals.filter((t) => t === 0).length,
  };
}

export function aiRankLabel(r: number | null): string {
  return r == null ? '50위 밖' : `${r}위`;
}

export function reversalLabel(n: number): string {
  return n > 0 ? `+${n}` : `${n}`;
}
