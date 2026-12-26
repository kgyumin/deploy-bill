/**
 * 결재·공유용 Markdown 보고서 — calculator의 현재 조건·결과에서 만듭니다.
 * 브라우저(복사·다운로드)와 빌드 타임(기본 시나리오 정적 보고서)에서 같이 씁니다.
 */
import type { PlanResult, Scenario } from './settle.ts';
import { bandwidthGB, formatKrw, formatNumber, FLAG_LABEL } from './settle.ts';

export interface ReportOpsItem {
  id: number;
  title: string;
  riskLevel: string;
  weight: number;
}

export interface ReportInput {
  scenario: Scenario;
  results: PlanResult[];
  edition: string;
  measuredAt: string;
  methodology: string;
  generatedAt: string;
  siteUrl: string;
  shareUrl?: string;
  opsChecked?: number[];
  opsItems?: ReportOpsItem[];
}

function priceBasisLabel(s: Scenario): string {
  return s.priceBasis === 'renewal' ? '갱신가(정가)' : '첫 결제(프로모션)';
}

export function reportFileName(date: Date = new Date()): string {
  const kst = new Date(date.getTime() + 9 * 3600 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  return `deploy-bill-${y}${m}${d}.md`;
}

export function buildMarkdownReport(input: ReportInput): string {
  const { scenario: s, results, edition, measuredAt, methodology, generatedAt, siteUrl, shareUrl, opsChecked = [], opsItems = [] } = input;
  const bw = bandwidthGB(s.visitsPerMonth, s.mbPerVisit);
  const eligible = results.filter((r) => r.eligible);
  const best = eligible[0];
  const top5 = eligible.slice(0, 5);
  const blocked = results.filter((r) => r.flags.includes('limit-exceeded'));
  const lines: string[] = [];

  lines.push('# 배포 전 청구서 — 결재·공유 보고서');
  lines.push('');
  lines.push(`- 생성: ${generatedAt} (KST)`);
  lines.push(`- GenRank.com 측정: ${edition}주 · ${measuredAt} 측정 · 방법론 ${methodology} (출처: GenRank.com)`);
  lines.push(`- 계산 주소: ${shareUrl ?? siteUrl}`);
  lines.push(`- 이 보고서는 공개 요금표와 입력한 조건으로 계산한 참고 자료이며, 세무·회계 자문이나 GenRank.com의 공식 발언이 아닙니다.`);
  lines.push('');

  lines.push('## 1. 내 조건');
  lines.push('');
  lines.push('| 항목 | 값 |');
  lines.push('|---|---|');
  lines.push(`| 월 방문자 수 | ${formatNumber(s.visitsPerMonth)}회/월 |`);
  lines.push(`| 페이지당 전송량 | ${s.mbPerVisit}MB |`);
  lines.push(`| 월 대역폭(1GB=1024MB) | ${bw.toFixed(1)}GB |`);
  lines.push(`| 스토리지 | ${s.storageGB}GB |`);
  lines.push(`| DB 필요 | ${s.needsDb ? '예' : '아니오'} |`);
  lines.push(`| 팀원 수 | ${s.teamMembers}명 |`);
  lines.push(`| 환율 | 1 USD=${formatNumber(s.usdKrw)}원 · 1 EUR=${formatNumber(s.eurKrw)}원 |`);
  lines.push(`| 카드 해외이용 수수료 | ${s.cardFeePct}% (USD·EUR 결제에만) |`);
  lines.push(`| 부가세 | ${s.vatPct}% |`);
  lines.push(`| 가격 기준 | ${priceBasisLabel(s)} |`);
  lines.push(`| 첫 달 설치비 포함 | ${s.includeSetupFirstMonth ? '예' : '아니오'} |`);
  lines.push('');

  lines.push('## 2. 결론');
  lines.push('');
  if (best) {
    lines.push(`- **가장 싼 적합 플랜: ${best.plan.hostName} · ${best.plan.name} — 월 ${formatKrw(best.totalKrw)}** (부가세 포함)`);
    lines.push(`- 연간 환산(12개월 동일 조건): ${formatKrw(best.totalKrw * 12)}`);
    lines.push(`- 이 호스팅에서 직접 해야 할 보안 항목: ${best.selfOpsCount}개 / 12`);
    lines.push(`- 적합 플랜: ${eligible.length} / 전체 ${results.length}`);
    lines.push(`- 무료 한도 초과(차단형) 플랜: ${blocked.length}곳`);
  } else {
    lines.push('- 조건에 맞는 적합 플랜이 없습니다. 방문자 수·스토리지·팀원·DB 조건을 낮춰 다시 계산해 보세요.');
  }
  lines.push('');

  lines.push('## 3. 상위 5개 적합 플랜');
  lines.push('');
  if (top5.length) {
    lines.push('| # | 호스팅 | 플랜 | 월 요금 | 초과·설치비 | 부가세 | 월 청구액 | 직접 할 보안 |');
    lines.push('|---:|---|---|---:|---:|---:|---:|---:|');
    top5.forEach((r, i) => {
      lines.push(
        `| ${i + 1} | ${r.plan.hostName} | ${r.plan.name} | ${formatKrw(r.baseKrw)} | ${formatKrw(r.setupKrw + r.overageKrw)} | ${formatKrw(r.vatKrw)} | ${formatKrw(r.totalKrw)} | ${r.selfOpsCount}개 |`,
      );
    });
    lines.push('');
    lines.push('메모:');
    for (const r of top5) {
      const notes: string[] = [];
      if (r.overageKrw > 0) notes.push(`한도 초과 ${r.overageGB.toFixed(1)}GB 반영`);
      if (r.setupKrw > 0) notes.push('첫 달 설치비 포함');
      for (const f of r.flags) notes.push(FLAG_LABEL[f]);
      if (r.plan.pricingStatus === 'partial') notes.push('최저가만 확인(상세 사양 미수집)');
      if (notes.length) lines.push(`- ${r.plan.hostName} ${r.plan.name}: ${notes.join(' · ')}`);
    }
  } else {
    lines.push('- 없음');
  }
  lines.push('');

  lines.push('## 4. 무료 한도 초과(차단형) 플랜');
  lines.push('');
  if (blocked.length) {
    lines.push('| 호스팅 | 플랜 | 포함 | 초과분 | 넘으면 |');
    lines.push('|---|---|---:|---:|---|');
    for (const r of blocked) {
      lines.push(`| ${r.plan.hostName} | ${r.plan.name} | ${r.plan.included.bandwidthGB ?? '—'}GB | ${r.overageGB.toFixed(1)}GB | ${r.plan.overage.note} |`);
    }
  } else {
    lines.push('- 없음 (현재 조건에서 차단형 무료 플랜 안에 들어오는 플랜만 있습니다)');
  }
  lines.push('');

  lines.push('## 5. 남은 보안 리스크 (보안 12항목 중)');
  lines.push('');
  if (opsItems.length) {
    const remaining = opsItems.filter((it) => !opsChecked.includes(it.id));
    const high = remaining.filter((it) => it.riskLevel === '높음');
    lines.push(`- 확인한 항목: ${opsItems.length - remaining.length} / ${opsItems.length}`);
    lines.push(`- 남은 항목: ${remaining.length}개 (높음 ${high.length}개, 가중치 합 ${remaining.reduce((a, b) => a + b.weight, 0)})`);
    for (const it of remaining.slice().sort((a, b) => b.weight - a.weight || a.id - b.id)) {
      lines.push(`- [ ] ${String(it.id).padStart(2, '0')} ${it.title} (${it.riskLevel} ${it.weight}점)`);
    }
  } else {
    lines.push('- 체크리스트 요약을 불러오지 못했습니다. /ops/ 에서 12항목을 확인하세요.');
  }
  lines.push('');

  lines.push('## 6. 출처·가정');
  lines.push('');
  lines.push(`- AI 추천 순위: GenRank.com ${edition}주(${measuredAt} 측정, 방법론 ${methodology}) · https://www.genrank.com/ko-kr/c/services-hosting`);
  lines.push('- 호스팅 요금: 각 공식 가격 페이지 공개 요금표(확인일 2026-12-24~25) · 상세 출처는 /sources/');
  lines.push(`- 환율: 1 USD=${formatNumber(s.usdKrw)}원 · 1 EUR=${formatNumber(s.eurKrw)}원 · 부가세 ${s.vatPct}% · 카드 해외이용 수수료 ${s.cardFeePct}%`);
  lines.push('- AI 추천 순위는 언급 빈도이며 품질·판매 순위가 아닙니다. 실제 계약 조건·프로모션·환율·세금에 따라 달라집니다.');
  lines.push('');
  lines.push('---');
  lines.push('배포 전 청구서 (Deploy Bill) · 출처: GenRank.com');
  lines.push('');
  return lines.join('\n');
}
