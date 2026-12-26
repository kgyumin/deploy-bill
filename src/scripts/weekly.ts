/** /weekly/ — localStorage 지난 방문 스냅샷 대비 변화 배지 */
import { formatKrw } from '../lib/settle.ts';

const VISIT_KEY = 'deploy-bill:visit:v1';

interface Visit {
  edition: string;
  measuredAt: string;
  at: string;
  bestPlanId: string | null;
  bestLabel: string;
  bestTotalKrw: number | null;
  limitExceeded: number;
  eligible: number;
  categoryRanks?: Record<string, number>;
}

interface WeeklyData {
  edition: string;
  measuredAt: string;
  bestLabel: string;
  bestTotalKrw: number | null;
  limitExceeded: number;
  categoryTop: { brandId: string; name: string; rank: number }[];
}

function esc(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function kstLabel(iso: string): string {
  try {
    const kst = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
    const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(kst.getUTCDate()).padStart(2, '0');
    const hh = String(kst.getUTCHours()).padStart(2, '0');
    const mi = String(kst.getUTCMinutes()).padStart(2, '0');
    return `${mm}-${dd} ${hh}:${mi}`;
  } catch {
    return '';
  }
}

export function initWeekly(): void {
  const el = document.getElementById('my-visit');
  const dataEl = document.getElementById('weekly-data');
  if (!el || !dataEl) return;
  let cur: WeeklyData;
  try {
    cur = JSON.parse(dataEl.textContent || '{}') as WeeklyData;
  } catch {
    return;
  }
  let visit: Visit | null = null;
  try {
    const raw = localStorage.getItem(VISIT_KEY);
    if (raw) visit = JSON.parse(raw) as Visit;
  } catch {
    visit = null;
  }
  if (!visit) {
    el.className = 'notice';
    el.innerHTML =
      '<strong>지난 방문 스냅샷</strong> — 이 브라우저에는 저장된 방문 기록이 없습니다. ' +
      '<a href="./../calc/">내 조건 계산기</a>에서 조건을 한 번 계산·저장하면, 다음 방문 때 이 자리에 지난 방문 대비 변화가 표시됩니다.';
    return;
  }

  const prevTotal = visit.bestTotalKrw != null ? formatKrw(visit.bestTotalKrw) : '—';
  const curTotal = cur.bestTotalKrw != null ? formatKrw(cur.bestTotalKrw) : '—';
  const parts: string[] = [];
  parts.push(
    `<strong>지난 방문</strong>(${esc(kstLabel(visit.at))} · ${esc(visit.edition)}주) — 최저 ${esc(visit.bestLabel)} ${esc(prevTotal)} · 무료 한도 초과 ${visit.limitExceeded}곳 · 적합 ${visit.eligible}개 플랜`,
  );

  if (visit.edition === cur.edition) {
    parts.push(`지금 이 페이지와 같은 측정 주(<strong>${esc(cur.edition)}주 · ${esc(cur.measuredAt)} 측정</strong>)입니다 — 새 측정이 나오면 이 자리에 최저 플랜·한도 초과·순위 변화가 표시됩니다.`);
  } else {
    const changed = cur.categoryTop
      .filter((b) => visit!.categoryRanks && visit!.categoryRanks[b.brandId] != null && visit!.categoryRanks[b.brandId] !== b.rank)
      .map((b) => `${b.name} ${visit!.categoryRanks![b.brandId]} → ${b.rank}위`)
      .slice(0, 4);
    parts.push(
      `새 측정 주 <strong>${esc(cur.edition)}</strong>이(가) 나왔어요 — 최저 플랜 ${esc(visit.bestLabel)} ${esc(prevTotal)} → ${esc(cur.bestLabel)} ${esc(curTotal)}, ` +
        `무료 한도 초과 ${visit.limitExceeded}곳 → ${cur.limitExceeded}곳${changed.length ? `, ${esc(changed.join(' · '))}` : ''}.`,
    );
  }
  el.className = 'notice ok';
  el.innerHTML = parts.join('<br />');
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initWeekly);
  else initWeekly();
}
