/**
 * 주간 변동 보드 — 스냅샷 안 9주 추이(카테고리 history, 질문별 trend)만으로
 * 전주(2026-51) → 이번 주(2026-52) 순위 변동을 계산합니다. 추가 API 호출 0.
 */
import type { Snapshot } from './catalog.ts';

export type MoveDirection = 'up' | 'down' | 'new' | 'out' | 'flat';

export interface MoveRow {
  key: string;
  name: string;
  from: number | null;
  to: number | null;
  /** 순위 숫자가 줄어든 만큼(+ = 상승). 신규/이탈은 null */
  change: number | null;
  direction: MoveDirection;
  questionSlug?: string;
  questionTitle?: string;
}

export interface QuestionMoves {
  slug: string;
  title: string;
  risers: MoveRow[];
  fallers: MoveRow[];
  all: MoveRow[];
}

export interface WeeklyMoves {
  weeks: string[];
  prevWeek: string;
  curWeek: string;
  category: { risers: MoveRow[]; fallers: MoveRow[]; all: MoveRow[] };
  questions: QuestionMoves[];
}

export function moveOf(key: string, name: string, from: number | null, to: number | null): MoveRow {
  let direction: MoveDirection;
  let change: number | null = null;
  if (from == null && to == null) direction = 'flat';
  else if (from == null) direction = 'new';
  else if (to == null) direction = 'out';
  else {
    change = from - to;
    direction = change > 0 ? 'up' : change < 0 ? 'down' : 'flat';
  }
  return { key, name, from, to, change, direction };
}

function moverWeight(r: MoveRow): number {
  if (r.change != null) return Math.abs(r.change);
  if (r.direction === 'new') return 1000 - (r.to ?? 100);
  if (r.direction === 'out') return 900 - (r.from ?? 100);
  return 0;
}

function sortMovers(rows: MoveRow[]): MoveRow[] {
  return [...rows].sort((a, b) => moverWeight(b) - moverWeight(a) || String(a.name).localeCompare(String(b.name)));
}

/** 마지막 두 주 사이 변동만 뽑습니다. (기본: 2026-51 → 2026-52) */
export function computeWeeklyMoves(snapshot: Snapshot): WeeklyMoves {
  const weeks = snapshot.category.history.weeks;
  const n = weeks.length;
  const prevWeek = weeks[n - 2] ?? weeks[0];
  const curWeek = weeks[n - 1];

  const categoryAll: MoveRow[] = [];
  for (const [brandId, row] of Object.entries(snapshot.category.history.rows)) {
    const entry = snapshot.category.top.find((b) => b.brandId === brandId);
    const name = entry?.name ?? brandId;
    const from = row[n - 2] ?? null;
    const to = row[n - 1] ?? null;
    categoryAll.push(moveOf(brandId, name, from, to));
  }

  const questions: QuestionMoves[] = snapshot.questions.map((q) => {
    const all: MoveRow[] = [];
    if (q.trend) {
      for (const [name, row] of Object.entries(q.trend.rows)) {
        const from = row[n - 2] ?? null;
        const to = row[n - 1] ?? null;
        const m = moveOf(name, name, from, to);
        m.questionSlug = q.slug;
        m.questionTitle = q.title;
        all.push(m);
      }
    }
    return { slug: q.slug, title: q.title, risers: [], fallers: [], all };
  });

  const split = (all: MoveRow[]) => ({
    risers: sortMovers(all.filter((r) => r.direction === 'up' || r.direction === 'new')),
    fallers: sortMovers(all.filter((r) => r.direction === 'down' || r.direction === 'out')),
    all: sortMovers(all.filter((r) => r.direction !== 'flat')),
  });

  for (const q of questions) {
    const s = split(q.all);
    q.risers = s.risers;
    q.fallers = s.fallers;
    q.all = s.all;
  }

  const cat = split(categoryAll);
  return {
    weeks,
    prevWeek,
    curWeek,
    category: { risers: cat.risers, fallers: cat.fallers, all: cat.all },
    questions,
  };
}

export function rankLabel(r: number | null): string {
  return r == null ? '밖' : `${r}위`;
}

export function moveLabel(r: MoveRow): string {
  if (r.direction === 'new') return `밖→${r.to}위 (신규)`;
  if (r.direction === 'out') return `${r.from}위→밖`;
  if (r.change != null && r.change > 0) return `${r.from}→${r.to}위 (+${r.change})`;
  if (r.change != null && r.change < 0) return `${r.from}→${r.to}위 (${r.change})`;
  return `${r.to}위 유지`;
}

/** 주간 보드 한 줄 요약 — "닷홈 18→8위(+10), Oracle Cloud 20→15위(+5) …" */
export function weeklyHeadline(moves: WeeklyMoves, limit = 4): string {
  const risers = moves.category.risers.filter((r) => r.change != null && r.change > 0).slice(0, limit);
  const parts = risers.map((r) => `${r.name} ${r.from}→${r.to}위(+${r.change})`);
  return parts.join(', ');
}
