/**
 * 첫 화면(v4) 실측 요약 — GenRank API 응답 30편 해부 · 주간 변동 · 반전 지수.
 *
 * 리뷰 피드백: "첫 화면(/)에서 API 응답 분석 결과를 볼 수 없음" · "주간 보드가 다른 화면에 있어 두드러지지 않음".
 * 빌드 타임에 이미 있는 answerAudit · 스냅샷 9주 추이 · 반전 지수에서 첫 화면용 요약만 뽑습니다(추가 API 호출 0).
 */
import type { AnswerAudit, AuditEvidence, Question, Snapshot } from './catalog.ts';
import { moveLabel, type MoveRow, type WeeklyMoves } from './weekly.ts';
import { reversalLabel, type ReversalBoard } from './reversal.ts';

export interface HomeAuditStep {
  id: 'free' | 'freeAndGb' | 'gbWithOverage' | 'opsSecurity';
  label: string;
  total: number;
  denom: number;
}

export interface HomeQuote {
  metric: string;
  metricLabel: string;
  service: string;
  model: string;
  excerpt: string;
  questionSlug: string;
  questionTitle: string;
  questionUrl: string;
}

export interface HomeMoveRow {
  key: string;
  name: string;
  scope: string;
  label: string;
  direction: 'up' | 'down';
  change: number | null;
  from: number | null;
  to: number | null;
}

export interface HomeReversalChip {
  hostId: string;
  name: string;
  value: number;
  label: string;
  group: 'under' | 'over';
}

const AUDIT_STEPS: { id: HomeAuditStep['id']; label: string }[] = [
  { id: 'free', label: "'무료'" },
  { id: 'freeAndGb', label: 'GB 숫자' },
  { id: 'gbWithOverage', label: '초과 기준' },
  { id: 'opsSecurity', label: '운영 보안' },
];

/** 첫 화면 4단 깔때기 — 무료 19/30 → GB 8/30 → 초과기준 2/30 → 운영보안 1/30 */
export function auditFunnel(audit: AnswerAudit): HomeAuditStep[] {
  return AUDIT_STEPS.map(({ id, label }) => ({
    id,
    label,
    total: audit.metrics[id]?.total ?? 0,
    denom: audit.totalAnswers,
  }));
}

/** 첫 화면에 보여 줄 실제 AI 근거 인용 2개 — '넘으면/초과' 기준과 운영 보안 (둘 다 100자 이내). */
export function auditQuotes(audit: AnswerAudit, questions: Pick<Question, 'slug' | 'title' | 'url'>[]): HomeQuote[] {
  const ids = ['gbWithOverage', 'opsSecurity'];
  const out: HomeQuote[] = [];
  for (const id of ids) {
    const ev: AuditEvidence | undefined = audit.evidence.find((e) => e.metric === id);
    if (!ev) continue;
    const q = questions.find((x) => x.slug === ev.questionSlug);
    out.push({
      metric: ev.metric,
      metricLabel: audit.metrics[ev.metric]?.short ?? ev.metric,
      service: ev.service,
      model: ev.model,
      excerpt: ev.excerpt.length > 100 ? `${ev.excerpt.slice(0, 99)}…` : ev.excerpt,
      questionSlug: ev.questionSlug,
      questionTitle: q?.title ?? ev.questionSlug,
      questionUrl: q?.url ?? '',
    });
  }
  return out;
}

function scopeName(name: string): string {
  return name === 'Dothome' ? '닷홈' : name;
}

function toHomeMove(r: MoveRow, scope: string): HomeMoveRow {
  return {
    key: r.key,
    name: scopeName(r.name),
    scope,
    label: moveLabel(r),
    direction: r.direction === 'up' || r.direction === 'new' ? 'up' : 'down',
    change: r.change,
    from: r.from,
    to: r.to,
  };
}

/**
 * 첫 화면 주간 변동 미니 보드 4줄:
 *   닷홈 18→8(+10) · Oracle Cloud 20→15(+5) (카테고리 종합)
 *   Gabia 3→10(−7) ('저렴한 웹호스팅 추천해 줘') · Vercel 6→밖 ('저렴한 클라우드 서버' 질문)
 */
export function homeWeeklyRows(moves: WeeklyMoves): HomeMoveRow[] {
  const rows: HomeMoveRow[] = [];
  const catRisers = moves.category.risers.filter((r) => r.change != null && r.change > 0).slice(0, 2);
  for (const r of catRisers) rows.push(toHomeMove(r, '카테고리 종합'));

  const gabiaQ = moves.questions.find((q) => q.slug === 'hosting-best-general-2');
  const gabia = gabiaQ?.fallers.find((r) => r.name === 'Gabia');
  if (gabiaQ && gabia) rows.push(toHomeMove(gabia, `질문 · ${gabiaQ.title}`));

  const vercelQ = moves.questions.find((q) => q.slug === 'hosting-best-general-3');
  const vercel = vercelQ?.fallers.find((r) => r.name === 'Vercel');
  if (vercelQ && vercel) rows.push(toHomeMove(vercel, `질문 · ${vercelQ.title}`));

  return rows;
}

/** 첫 화면 반전 지수 요약 바 — 저평가 TOP(GitHub Pages +47 · Vercel +19) vs 과대평가 BOTTOM(Gabia −17 · Cafe24 −8). */
export function homeReversalChips(board: ReversalBoard): HomeReversalChip[] {
  const pick = (hostId: string, group: HomeReversalChip['group']): HomeReversalChip | null => {
    const row = board.rows.find((r) => r.hostId === hostId);
    if (!row) return null;
    return {
      hostId: row.hostId,
      name: row.name,
      value: row.reversal,
      label: reversalLabel(row.reversal).replace('-', '−'),
      group,
    };
  };
  return [
    pick('github-pages', 'under'),
    pick('vercel', 'under'),
    pick('gabia', 'over'),
    pick('cafe24', 'over'),
  ].filter((x): x is HomeReversalChip => x !== null);
}

export function homeProofInputs(snapshot: Snapshot) {
  return {
    steps: auditFunnel(snapshot.answerAudit),
    quotes: auditQuotes(snapshot.answerAudit, snapshot.questions),
  };
}
