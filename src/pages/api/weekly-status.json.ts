import type { APIRoute } from 'astro';
import { snapshot, current, hosts } from '../../lib/catalog';
import { flattenPlans } from '../../lib/settle';

/**
 * v9 런타임 상태 ① — 홈 「주간 신선도 확인」이 브라우저에서 실제로 fetch 하는 정적 JSON.
 * 빌드 산출물: dist/api/weekly-status.json (Astro 정적 엔드포인트 · 외부 호출 0 · API 키 없음)
 * 클라이언트: src/scripts/runtime.ts initFreshness() → src/lib/load-state.ts fetchJsonState()
 *   timeout 4초 · 재시도 1회 · 응답의 editions 배열이 비면 'empty' 로 판정
 */
export const GET: APIRoute = () => {
  const meta = snapshot.meta;
  const body = {
    ok: true,
    source: 'GenRank.com',
    edition: meta.edition,
    measuredAt: meta.measuredAt,
    methodology: meta.methodology,
    fetchedAt: meta.fetchedAt,
    apiSynced: meta.apiSynced,
    stale: Boolean(current.stale),
    staleNotice: current.stale ? current.staleNotice : null,
    editions: [meta.edition],
    latestEdition: meta.edition,
    hosts: hosts.length,
    plans: flattenPlans(hosts).length,
    nextSync: { cron: '0 22 * * 0', label: '매주 월 07:00 KST', workflow: 'weekly-genrank-sync.yml' },
    builtAt: new Date().toISOString(),
  };
  return new Response(JSON.stringify(body), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
