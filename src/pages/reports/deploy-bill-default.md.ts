import type { APIRoute } from 'astro';
import { snapshot, hosts, baseScenario, ops, fx } from '../../lib/catalog';
import { computeAll, formatNumber } from '../../lib/settle';
import { buildMarkdownReport } from '../../lib/report';
import { absoluteUrl } from '../../lib/seo';

export const GET: APIRoute = () => {
  const meta = snapshot.meta;
  const results = computeAll(hosts, baseScenario);
  const fetched = new Date(meta.fetchedAt);
  const kst = new Date(fetched.getTime() + 9 * 3600 * 1000);
  const generatedAt = `${kst.getUTCFullYear()}-${String(kst.getUTCMonth() + 1).padStart(2, '0')}-${String(kst.getUTCDate()).padStart(2, '0')} ${String(kst.getUTCHours()).padStart(2, '0')}:${String(kst.getUTCMinutes()).padStart(2, '0')}`;
  const body = buildMarkdownReport({
    scenario: baseScenario,
    results,
    edition: meta.edition,
    measuredAt: meta.measuredAt,
    methodology: meta.methodology,
    generatedAt,
    siteUrl: absoluteUrl('/'),
    shareUrl: absoluteUrl('/'),
    opsChecked: [],
    opsItems: ops.items.map((it) => ({ id: it.id, title: it.title, riskLevel: it.riskLevel, weight: it.weight })),
  });
  const header = [
    '<!-- 배포 전 청구서 기본 시나리오 결재·공유 보고서 (빌드 산출 정적 Markdown) -->',
    `<!-- 기본 조건: 월 방문 ${formatNumber(baseScenario.visitsPerMonth)}회 · ${baseScenario.mbPerVisit}MB · 환율 1 USD=${fx.usdKrw}원 · 출처: GenRank.com ${meta.edition}주 -->`,
    '',
  ].join('\n');
  return new Response(header + body, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
