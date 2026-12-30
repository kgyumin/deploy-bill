/**
 * v9 「관심 스택」 — 북마크(localStorage)와 다음 주 재방문 변동 배지.
 *
 * 시나리오: 첫 화면 「최악의 무료 오안내 TOP 3」 카드나 부검표에서 「관심 스택에 담기」를 누르면
 *   { planId, hostId, label, edition(저장 당시 스냅샷 주차), totalKrw(저장 당시 청구서), scenarioId } 를 localStorage 에 남긴다.
 * 다음 주 새 스냅샷(edition 변경)이나 요금표 수정으로 청구액이 바뀌면 재방문 시 카드 옆에
 *   「새 주차 2026-53 · 저장 20,766원 → 지금 86,424원 (▲ +65,658원)」 배지가 붙는다.
 * 서버(정적 HTML)는 빈 저장함 안내를 그리고, 브라우저 스크립트(src/scripts/runtime.ts initWatch)가 이 모듈로 덮어쓴다.
 */

export const WATCH_KEY = 'deploy-bill:watch:v1';
export const MAX_WATCH_ITEMS = 12;

export interface WatchItem {
  planId: string;
  hostId: string;
  /** 예: 'Render Static Site (Hobby)' */
  label: string;
  /** 저장 당시 스냅샷 주차 — 예: '2026-52' */
  edition: string;
  /** 저장 당시 이 시나리오의 월 청구액(원) */
  totalKrw: number;
  /** 어느 시나리오의 금액인지 — 'blog' | 'side' | 'sns' | 'hn' */
  scenarioId: string;
  /** ISO 시각 */
  savedAt: string;
}

export interface WatchCurrent {
  edition: string;
  /** 지금 스냅샷·요금표로 다시 계산한 월 청구액. 없으면 null */
  totalKrw: number | null;
}

export interface WatchDelta {
  item: WatchItem;
  currentKrw: number | null;
  /** 지금 − 저장 (음수면 내려감). 계산 불가면 null */
  diffKrw: number | null;
  editionChanged: boolean;
  direction: 'up' | 'down' | 'same' | 'unknown';
  /** 카드 옆 배지 한 줄 — 예: '▲ +65,658원 · 새 주차 2026-53' */
  badge: string;
  /** 자세한 설명 한 줄 */
  note: string;
}

function isWatchItem(x: unknown): x is WatchItem {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o.planId === 'string' &&
    typeof o.hostId === 'string' &&
    typeof o.label === 'string' &&
    typeof o.edition === 'string' &&
    typeof o.totalKrw === 'number' &&
    Number.isFinite(o.totalKrw) &&
    typeof o.scenarioId === 'string' &&
    typeof o.savedAt === 'string'
  );
}

/** localStorage 문자열 → 관심 스택 목록 (깨진 값·중복은 버린다) */
export function parseWatch(raw: string | null | undefined): WatchItem[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: WatchItem[] = [];
  const seen = new Set<string>();
  for (const x of parsed) {
    if (!isWatchItem(x)) continue;
    const key = `${x.planId}::${x.scenarioId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      planId: x.planId,
      hostId: x.hostId,
      label: x.label,
      edition: x.edition,
      totalKrw: x.totalKrw,
      scenarioId: x.scenarioId,
      savedAt: x.savedAt,
    });
    if (out.length >= MAX_WATCH_ITEMS) break;
  }
  return out;
}

export function watchKeyOf(item: Pick<WatchItem, 'planId' | 'scenarioId'>): string {
  return `${item.planId}::${item.scenarioId}`;
}

export function isWatched(list: WatchItem[], planId: string, scenarioId?: string): boolean {
  return list.some((w) => w.planId === planId && (scenarioId == null || w.scenarioId === scenarioId));
}

export interface ToggleResult {
  list: WatchItem[];
  added: boolean;
  /** 이미 최대 개수라 못 담았을 때 true */
  full: boolean;
}

/** 있으면 빼고, 없으면 담는다(최대 MAX_WATCH_ITEMS). 새 항목은 맨 앞에. */
export function toggleWatch(list: WatchItem[], item: WatchItem): ToggleResult {
  const key = watchKeyOf(item);
  if (list.some((w) => watchKeyOf(w) === key)) {
    return { list: list.filter((w) => watchKeyOf(w) !== key), added: false, full: false };
  }
  if (list.length >= MAX_WATCH_ITEMS) {
    return { list, added: false, full: true };
  }
  return { list: [item, ...list].slice(0, MAX_WATCH_ITEMS), added: true, full: false };
}

/** 원 단위 부호 포함 — '+65,658원' / '−5,455원' / '0원' */
export function signedKrw(diff: number): string {
  const abs = Math.abs(Math.round(diff));
  const num = abs.toLocaleString('en-US');
  if (diff > 0) return `+${num}원`;
  if (diff < 0) return `−${num}원`;
  return '0원';
}

/**
 * 저장 당시 스냅샷 vs 지금 계산값 — 다음 주 재방문 변동 배지.
 *  - 지금 값을 모르면(플랜이 스냅샷에서 빠짐) 'unknown' + "다음 갱신에서 다시 확인"
 *  - 주차가 바뀌었거나 금액이 달라졌으면 ▲/▼ 배지, 같으면 'same' + '변동 없음'
 */
export function diffWatch(item: WatchItem, current: WatchCurrent): WatchDelta {
  const editionChanged = item.edition !== current.edition;
  if (current.totalKrw == null || !Number.isFinite(current.totalKrw)) {
    return {
      item,
      currentKrw: null,
      diffKrw: null,
      editionChanged,
      direction: 'unknown',
      badge: '확인 불가',
      note: `${item.edition} 저장 ${formatWon(item.totalKrw)} · 지금 스냅샷(${current.edition})에서 이 플랜 값을 찾지 못했습니다. 다음 갱신에서 다시 확인합니다.`,
    };
  }
  const diff = current.totalKrw - item.totalKrw;
  const direction: WatchDelta['direction'] = diff > 0 ? 'up' : diff < 0 ? 'down' : 'same';
  const arrow = diff > 0 ? '▲ ' : diff < 0 ? '▼ ' : '';
  const badge =
    direction === 'same'
      ? editionChanged
        ? `새 주차 ${current.edition} · 변동 없음`
        : '변동 없음'
      : `${arrow}${signedKrw(diff)}${editionChanged ? ` · 새 주차 ${current.edition}` : ' · 요금표 수정'}`;
  const note =
    direction === 'same'
      ? editionChanged
        ? `${item.edition} 저장 ${formatWon(item.totalKrw)} → ${current.edition} 지금 ${formatWon(current.totalKrw)} (같음)`
        : `${item.edition} 저장 ${formatWon(item.totalKrw)} → 지금 ${formatWon(current.totalKrw)} (변동 없음)`
      : `${item.edition} 저장 ${formatWon(item.totalKrw)} → ${current.edition} 지금 ${formatWon(current.totalKrw)} (${arrow}${signedKrw(diff)})`;
  return { item, currentKrw: current.totalKrw, diffKrw: diff, editionChanged, direction, badge, note };
}

export function formatWon(n: number): string {
  return `${Math.round(n).toLocaleString('en-US')}원`;
}

/** 관심 스택 전체 요약 — 홈 「내 관심 스택」 머리줄 */
export function summarizeWatch(deltas: WatchDelta[]): { count: number; up: number; down: number; same: number; unknown: number; headline: string } {
  const up = deltas.filter((d) => d.direction === 'up').length;
  const down = deltas.filter((d) => d.direction === 'down').length;
  const same = deltas.filter((d) => d.direction === 'same').length;
  const unknown = deltas.filter((d) => d.direction === 'unknown').length;
  const count = deltas.length;
  const headline =
    count === 0
      ? '관심 스택 0개'
      : `관심 스택 ${count}개 — ${up + down > 0 ? `변동 ${up + down}개 (▲${up} ▼${down})` : '변동 없음'}${unknown ? ` · 확인 불가 ${unknown}` : ''}${same && up + down > 0 ? ` · 같음 ${same}` : ''}`;
  return { count, up, down, same, unknown, headline };
}
