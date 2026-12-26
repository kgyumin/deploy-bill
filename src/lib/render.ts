import type { PlanResult, FlagCode } from './settle.ts';
import { FLAG_LABEL, formatKrw } from './settle.ts';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function flagClass(code: FlagCode): string {
  return code === 'bandwidth-unknown' || code === 'overage-unknown' ? 'flag ' + code : 'flag';
}

export function flagsHtml(r: PlanResult): string {
  if (r.flags.length === 0) return '';
  return r.flags.map((f) => `<span class="${flagClass(f)}">· ${esc(FLAG_LABEL[f])}</span>`).join('');
}

export function rowHtml(r: PlanResult, index: number, base: string): string {
  const isBest = index === 0 && r.eligible;
  const cls = ['bill-row', isBest ? 'is-best' : '', r.eligible ? '' : 'not-eligible'].filter(Boolean).join(' ');
  const rank = String(index + 1).padStart(2, '0');
  const extra = r.setupKrw + r.overageKrw;
  const hostHref = `${base}host/${r.plan.hostId}/`;
  const badge = isBest ? '<span class="badge-best">최저</span>' : '';
  const extraHtml =
    extra > 0
      ? `<span class="mono">${formatKrw(extra)}</span>` +
        (r.overageKrw > 0 ? `<span class="flag">초과 ${r.overageGB.toFixed(1)}GB</span>` : '') +
        (r.setupKrw > 0 ? `<span class="flag">설치비 포함</span>` : '')
      : '<span class="muted">—</span>';

  return `<tr class="${cls}" data-plan-id="${esc(r.plan.id)}">
  <td class="rank">${rank}</td>
  <td class="who">
    <a href="${hostHref}">${esc(r.plan.hostName)}</a>${badge}
    <span class="plan-name">${esc(r.plan.name)}</span>
    ${flagsHtml(r)}
  </td>
  <td class="num hide-sm">${formatKrw(r.baseKrw)}</td>
  <td class="num hide-sm">${extraHtml}</td>
  <td class="num hide-sm">${formatKrw(r.vatKrw)}</td>
  <td class="num total">${formatKrw(r.totalKrw)}</td>
  <td class="num ops" title="이 호스팅에서 직접 해야 할 보안 12항목 수">${r.selfOpsCount}</td>
</tr>`;
}

export function rowsHtml(results: PlanResult[], base: string): string {
  return results.map((r, i) => rowHtml(r, i, base)).join('\n');
}
