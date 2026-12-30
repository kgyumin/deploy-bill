import type { APIRoute } from 'astro';
import { snapshot, hosts, baseScenario, brandByBrandId, url } from '../../lib/catalog';
import {
  HOST_TYPE_LABEL,
  SELF_OPS_BY_TYPE,
  computeAll,
  formatKrw,
  formatUsd,
  formatEur,
} from '../../lib/settle';

/**
 * v9 런타임 상태 ② — /host/ 「호스팅 검색·필터」가 브라우저에서 실제로 fetch 하는 정적 JSON.
 * 빌드 산출물: dist/api/hosts-index.json (외부 호출 0 · API 키 없음)
 * 클라이언트: src/scripts/runtime.ts initHostFilter() → fetchJsonState(/api/hosts-index.json)
 *   · 응답 항목(items)이 0개면 'empty'
 *   · 검색어가 어떤 호스팅과도 맞지 않으면 필터 결과 0개 → '빈 결과' 안내 + [검색어 지우기]
 *   · timeout → '지연' 안내 + [다시 시도], HTTP 오류 → '실패' 안내 + [다시 시도]
 */
export const GET: APIRoute = () => {
  const meta = snapshot.meta;
  const results = computeAll(hosts, baseScenario);
  const items = hosts.map((h) => {
    const brand = brandByBrandId(h.brandId);
    const rows = results.filter((r) => r.plan.hostId === h.id);
    const eligible = rows.filter((r) => r.eligible).sort((a, b) => a.totalKrw - b.totalKrw);
    const best = eligible[0];
    const zeroAtBase = rows.some((r) => r.totalKrw === 0);
    const blocked = rows.filter((r) => r.flags.includes('limit-exceeded')).length;
    const firstPlan = h.plans[0];
    const priceLabel =
      h.plans.length === 0
        ? '가격 미수집'
        : !firstPlan
          ? '—'
          : firstPlan.monthly === 0
            ? '0원~'
            : firstPlan.currency === 'KRW'
              ? `${formatKrw(firstPlan.monthly)}~`
              : firstPlan.currency === 'USD'
                ? `${formatUsd(firstPlan.monthly)}~`
                : `${formatEur(firstPlan.monthly)}~`;
    const typeLabel = HOST_TYPE_LABEL[h.type];
    const keywords = [h.name, h.koName ?? '', h.id, typeLabel, h.tagline ?? '', zeroAtBase ? '무료 0원 free' : '유료', ...h.marks]
      .join(' ')
      .toLowerCase();
    return {
      id: h.id,
      name: h.name,
      koName: h.koName ?? null,
      href: url(`/host/${h.id}/`),
      rank: brand ? brand.rank : null,
      score: brand ? brand.score : null,
      type: h.type,
      typeLabel,
      pricingStatus: h.pricingStatus,
      priceLabel,
      zeroAtBase,
      blockedAtBase: blocked,
      bestTotalKrw: best ? best.totalKrw : null,
      bestLabel: best ? `${best.plan.name.startsWith(best.plan.hostName) ? best.plan.name : `${best.plan.hostName} ${best.plan.name}`}` : null,
      selfOps: SELF_OPS_BY_TYPE[h.type].length,
      keywords,
    };
  });
  const body = {
    ok: true,
    source: 'GenRank.com',
    edition: meta.edition,
    measuredAt: meta.measuredAt,
    methodology: meta.methodology,
    checkedAt: '2026-12-24~25',
    scenario: {
      visitsPerMonth: baseScenario.visitsPerMonth,
      mbPerVisit: baseScenario.mbPerVisit,
      label: `월 ${baseScenario.visitsPerMonth.toLocaleString('en-US')}회 × ${baseScenario.mbPerVisit}MB`,
    },
    count: items.length,
    items,
  };
  return new Response(JSON.stringify(body), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
