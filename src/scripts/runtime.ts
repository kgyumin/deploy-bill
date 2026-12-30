/**
 * v9 런타임 스크립트 — 홈 「주간 신선도 확인」·/host/ 「호스팅 검색·필터」·홈 「관심 스택」.
 * 모든 상태 전이는 src/lib/load-state.ts (fetchJsonState · describeLoadState) 하나를 씁니다.
 * 외부 호출 0 — 요청 대상은 같은 사이트의 정적 JSON 두 개뿐입니다:
 *   {base}api/weekly-status.json · {base}api/hosts-index.json
 */
import {
  DEFAULT_TIMEOUT_MS,
  describeLoadState,
  fetchJsonState,
  type LoadCopy,
  type LoadResult,
} from '../lib/load-state.ts';
import {
  WATCH_KEY,
  diffWatch,
  formatWon,
  isWatched,
  parseWatch,
  summarizeWatch,
  toggleWatch,
  watchKeyOf,
  type WatchCurrent,
  type WatchItem,
} from '../lib/watch.ts';

function basePath(): string {
  const b = document.documentElement.dataset.base || '/';
  return b.endsWith('/') ? b : `${b}/`;
}

function apiUrl(p: string): string {
  return `${basePath()}${p.replace(/^\/+/, '')}`;
}

function setCopy(el: HTMLElement | null, copy: LoadCopy): void {
  if (!el) return;
  el.setAttribute('role', copy.role);
  el.setAttribute('aria-live', copy.role === 'alert' ? 'assertive' : 'polite');
  el.dataset.state = copy.status;
  const strong = el.querySelector<HTMLElement>('[data-copy-headline]');
  const span = el.querySelector<HTMLElement>('[data-copy-detail]');
  if (strong) strong.textContent = copy.headline;
  if (span) span.textContent = copy.detail;
}

/* ------------------------------------------------------------------ */
/* ① 홈 — 주간 신선도 확인 (fetch + timeout + 재시도 + 빈 결과)          */
/* ------------------------------------------------------------------ */

interface WeeklyStatus {
  ok: boolean;
  edition: string;
  measuredAt: string;
  methodology: string;
  apiSynced: boolean;
  stale: boolean;
  staleNotice: string | null;
  editions: string[];
  plans: number;
  hosts: number;
  nextSync: { label: string; workflow: string };
}

export function initFreshness(): void {
  const root = document.querySelector<HTMLElement>('[data-freshness]');
  if (!root) return;
  const copyEl = root.querySelector<HTMLElement>('[data-freshness-copy]');
  const retry = root.querySelector<HTMLButtonElement>('[data-freshness-retry]');
  const stamp = root.querySelector<HTMLElement>('[data-freshness-stamp]');
  const ctx = { subject: '이번 주 스냅샷', fallback: '저장된 스냅샷', timeoutMs: DEFAULT_TIMEOUT_MS };
  let running = false;

  function apply(result: LoadResult<WeeklyStatus>): void {
    if (result.status === 'ok') {
      const d = result.data;
      root!.dataset.state = 'ok';
      root!.dataset.edition = d.edition;
      setCopy(copyEl, {
        status: 'ok',
        role: 'status',
        headline: d.stale
          ? `스테일 배지 — ${d.staleNotice ?? '새 주차를 아직 받지 못했습니다'}`
          : `최신 ${d.edition}주 · ${d.measuredAt} 측정 — 최신 확인`,
        detail: `응답 ${Math.round(result.elapsedMs)}ms · 시도 ${result.attempts}회 · HTTP 200 · apiSynced ${d.apiSynced ? 'true' : 'false'} · 플랜 ${d.plans}개(${d.hosts}곳) · 다음 갱신 ${d.nextSync.label}`,
        retryLabel: null,
      });
      if (stamp) stamp.textContent = `${d.edition} · ${d.measuredAt}`;
    } else if (result.status === 'empty') {
      root!.dataset.state = 'empty';
      setCopy(copyEl, describeLoadState(result, { ...ctx, fallback: '저장된 스냅샷(정적 HTML)' }));
    } else {
      root!.dataset.state = result.status;
      setCopy(copyEl, describeLoadState(result, { ...ctx, fallback: '저장된 스냅샷(정적 HTML)' }));
    }
    root!.dataset.attempts = String(result.attempts);
    if (retry) retry.hidden = !(result.status === 'timeout' || result.status === 'error' || result.status === 'empty');
  }

  async function run(): Promise<void> {
    if (running) return;
    running = true;
    root!.dataset.state = 'loading';
    setCopy(copyEl, describeLoadState({ status: 'loading' }, ctx));
    if (retry) retry.hidden = true;
    const result = await fetchJsonState<WeeklyStatus>(apiUrl('api/weekly-status.json'), {
      timeoutMs: DEFAULT_TIMEOUT_MS,
      retries: 1,
      backoffMs: 300,
      isEmpty: (d) => !d || !Array.isArray(d.editions) || d.editions.length === 0,
    });
    apply(result);
    running = false;
  }

  retry?.addEventListener('click', () => {
    void run();
  });
  void run();
}

/* ------------------------------------------------------------------ */
/* ② /host/ — 호스팅 검색·필터 (fetch + 스켈레톤 + 빈 결과 + 재시도)      */
/* ------------------------------------------------------------------ */

interface HostIndexItem {
  id: string;
  name: string;
  koName: string | null;
  href: string;
  rank: number | null;
  score: number | null;
  typeLabel: string;
  pricingStatus: string;
  priceLabel: string;
  zeroAtBase: boolean;
  blockedAtBase: number;
  bestTotalKrw: number | null;
  bestLabel: string | null;
  selfOps: number;
  keywords: string;
}

interface HostIndex {
  ok: boolean;
  edition: string;
  measuredAt: string;
  count: number;
  items: HostIndexItem[];
  scenario: { label: string };
}

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function initHostFilter(): void {
  const root = document.querySelector<HTMLElement>('[data-host-filter]');
  if (!root) return;
  const input = root.querySelector<HTMLInputElement>('[data-host-filter-input]');
  const list = root.querySelector<HTMLElement>('[data-host-filter-list]');
  const copyEl = root.querySelector<HTMLElement>('[data-host-filter-copy]');
  const retry = root.querySelector<HTMLButtonElement>('[data-host-filter-retry]');
  const reset = root.querySelector<HTMLButtonElement>('[data-host-filter-reset]');
  const countEl = root.querySelector<HTMLElement>('[data-host-filter-count]');
  const ctx = { subject: '호스팅 목록', fallback: '아래 전체 표(정적 HTML)', timeoutMs: DEFAULT_TIMEOUT_MS };
  let items: HostIndexItem[] | null = null;
  let running = false;

  function skeleton(): void {
    if (!list) return;
    list.innerHTML = Array.from({ length: 4 })
      .map(
        () =>
          '<li class="hf-row hf-skeleton" aria-hidden="true"><span class="sk sk-name"></span><span class="sk sk-meta"></span><span class="sk sk-num"></span></li>',
      )
      .join('');
  }

  function render(query: string): void {
    if (!items || !list) return;
    const q = query.trim().toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    const matched = tokens.length === 0 ? items : items.filter((it) => tokens.every((t) => it.keywords.includes(t)));
    root!.dataset.filterState = matched.length === 0 ? 'empty' : 'ok';
    root!.dataset.matched = String(matched.length);
    if (countEl) countEl.textContent = tokens.length === 0 ? `전체 ${items.length}곳` : `${items.length}곳 중 ${matched.length}곳`;
    if (matched.length === 0) {
      list.innerHTML = '';
      list.hidden = true;
      setCopy(copyEl, {
        status: 'empty',
        role: 'status',
        headline: `'${query.trim()}'와 맞는 호스팅이 없습니다`,
        detail: `검색어를 바꾸거나 지워 보세요 — 호스팅 ${items.length}곳 중 0곳이 맞습니다. (호스팅 이름·유형·'무료'·'0원'으로 찾을 수 있습니다)`,
        retryLabel: null,
      });
      if (reset) reset.hidden = false;
      return;
    }
    list.hidden = false;
    if (reset) reset.hidden = tokens.length === 0;
    setCopy(copyEl, {
      status: 'ok',
      role: 'status',
      headline: `호스팅 ${items.length}곳 중 ${matched.length}곳`,
      detail: `기준 ${root!.dataset.scenario || '기본 조건'} · 목록 응답 ${root!.dataset.elapsed || '—'}ms · '무료'·'0원'·유형(예: VPS)으로도 찾을 수 있습니다`,
      retryLabel: null,
    });
    list.innerHTML = matched
      .map((it) => {
        const meta = [
          it.rank != null ? `GenRank ${it.rank}위 · ${it.score?.toFixed(1)}` : 'GenRank 50위 밖',
          it.typeLabel,
          it.zeroAtBase ? '이 조건 0원' : it.bestTotalKrw != null ? `이 조건 ${formatWon(it.bestTotalKrw)}~` : '적합 플랜 없음',
          it.blockedAtBase > 0 ? `차단 ${it.blockedAtBase}` : '',
        ]
          .filter(Boolean)
          .join(' · ');
        return `<li class="hf-row" data-host-row="${escHtml(it.id)}"><a class="hf-link" href="${escHtml(it.href)}"><span class="hf-name">${escHtml(it.name)}${it.koName && it.koName !== it.name ? `<span class="hf-ko"> ${escHtml(it.koName)}</span>` : ''}</span><span class="hf-meta">${escHtml(meta)}</span></a><span class="hf-price">${escHtml(it.priceLabel)}</span><span class="hf-ops">보안 ${it.selfOps}/12</span></li>`;
      })
      .join('');
  }

  async function run(): Promise<void> {
    if (running) return;
    running = true;
    root!.dataset.state = 'loading';
    root!.dataset.filterState = 'loading';
    if (items == null) {
      skeleton();
      setCopy(copyEl, describeLoadState({ status: 'loading' }, ctx));
    }
    const result = await fetchJsonState<HostIndex>(apiUrl('api/hosts-index.json'), {
      timeoutMs: DEFAULT_TIMEOUT_MS,
      retries: 1,
      backoffMs: 300,
      isEmpty: (d) => !d || !Array.isArray(d.items) || d.items.length === 0,
    });
    root!.dataset.attempts = String(result.attempts);
    if (result.status === 'ok') {
      items = result.data.items;
      root!.dataset.state = 'ok';
      root!.dataset.elapsed = String(Math.round(result.elapsedMs));
      root!.dataset.scenario = result.data.scenario.label;
      if (retry) retry.hidden = true;
      render(input ? input.value : '');
    } else if (result.status === 'empty') {
      items = [];
      root!.dataset.state = 'empty';
      setCopy(copyEl, describeLoadState(result, ctx));
      if (list) list.innerHTML = '';
      if (retry) retry.hidden = false;
    } else {
      root!.dataset.state = result.status;
      setCopy(copyEl, describeLoadState(result, ctx));
      if (list) list.innerHTML = '';
      if (retry) retry.hidden = false;
    }
    running = false;
  }

  input?.addEventListener('input', () => render(input.value));
  input?.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      input.value = '';
      render('');
    }
  });
  reset?.addEventListener('click', () => {
    if (input) {
      input.value = '';
      input.focus();
    }
    render('');
  });
  retry?.addEventListener('click', () => {
    items = null;
    void run();
  });
  void run();
}

/* ------------------------------------------------------------------ */
/* ③ 홈 — 관심 스택(북마크) + 다음 주 재방문 변동 배지 (localStorage)     */
/* ------------------------------------------------------------------ */

interface WatchData {
  edition: string;
  measuredAt: string;
  /** scenarioId → planId → 지금 계산한 월 청구액 */
  byScenario: Record<string, Record<string, number>>;
}

function loadWatch(): WatchItem[] {
  try {
    return parseWatch(localStorage.getItem(WATCH_KEY));
  } catch {
    return [];
  }
}

function saveWatch(list: WatchItem[]): boolean {
  try {
    localStorage.setItem(WATCH_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function initWatch(): void {
  const root = document.querySelector<HTMLElement>('[data-watch-panel]');
  if (!root) return;
  const dataEl = document.getElementById('watch-data');
  const listEl = root.querySelector<HTMLElement>('[data-watch-list]');
  const emptyEl = root.querySelector<HTMLElement>('[data-watch-empty]');
  const summaryEl = root.querySelector<HTMLElement>('[data-watch-summary]');
  const feedbackEl = root.querySelector<HTMLElement>('[data-watch-feedback]');
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-watch-toggle]'));
  let data: WatchData = { edition: root.dataset.edition || '', measuredAt: '', byScenario: {} };
  try {
    if (dataEl?.textContent) data = JSON.parse(dataEl.textContent) as WatchData;
  } catch {
    /* 기본값 */
  }

  function currentFor(item: WatchItem): WatchCurrent {
    const map = data.byScenario[item.scenarioId] || {};
    const krw = Object.prototype.hasOwnProperty.call(map, item.planId) ? map[item.planId] : null;
    return { edition: data.edition, totalKrw: krw };
  }

  function syncButtons(list: WatchItem[]): void {
    for (const btn of buttons) {
      const planId = btn.dataset.watchPlan || '';
      const scenario = btn.dataset.watchScenario || 'side';
      const on = isWatched(list, planId, scenario);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.classList.toggle('is-watched', on);
      btn.textContent = on ? '관심 스택에 담김 · 완료' : '관심 스택에 담기';
    }
  }

  function render(): void {
    const list = loadWatch();
    const deltas = list.map((it) => diffWatch(it, currentFor(it)));
    const sum = summarizeWatch(deltas);
    root!.dataset.count = String(sum.count);
    root!.dataset.changed = String(sum.up + sum.down);
    if (summaryEl) summaryEl.textContent = sum.headline;
    if (emptyEl) emptyEl.hidden = list.length > 0;
    if (listEl) {
      listEl.hidden = list.length === 0;
      listEl.innerHTML = deltas
        .map((d) => {
          const dir = d.direction;
          const prefix = dir === 'same' ? '＝ ' : dir === 'unknown' ? '? ' : '';
          return `<li class="watch-item watch-${dir}" data-watch-item="${escHtml(d.item.planId)}" data-watch-direction="${dir}">
  <span class="watch-badge watch-badge-${dir}">${prefix}${escHtml(d.badge)}</span>
  <span class="watch-label">${escHtml(d.item.label)}</span>
  <span class="watch-note">${escHtml(d.note)}</span>
  <button type="button" class="btn btn-ghost watch-remove" data-watch-remove="${escHtml(watchKeyOf(d.item))}">빼기</button>
</li>`;
        })
        .join('');
    }
    syncButtons(list);
    return;
  }

  function feedback(msg: string): void {
    if (feedbackEl) feedbackEl.textContent = msg;
  }

  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const list = loadWatch();
      const item: WatchItem = {
        planId: btn.dataset.watchPlan || '',
        hostId: btn.dataset.watchHost || '',
        label: btn.dataset.watchLabel || '',
        edition: data.edition || root.dataset.edition || '',
        totalKrw: Number(btn.dataset.watchKrw || 0),
        scenarioId: btn.dataset.watchScenario || 'side',
        savedAt: new Date().toISOString(),
      };
      const res = toggleWatch(list, item);
      if (res.full) {
        feedback('관심 스택이 가득 찼습니다(최대 12개). 하나를 빼고 다시 담아 주세요.');
        return;
      }
      if (!saveWatch(res.list)) {
        feedback('이 브라우저에서는 localStorage에 저장할 수 없습니다(시크릿 모드 등).');
        return;
      }
      root!.dataset.lastAction = res.added ? 'added' : 'removed';
      feedback(
        res.added
          ? `관심 스택에 담았습니다 — ${item.label} ${formatWon(item.totalKrw)} (${item.edition}주 저장). 다음 주 새 스냅샷이 올 때 이 자리에 변동 배지가 붙습니다.`
          : `관심 스택에서 뺐습니다 — ${item.label}`,
      );
      render();
    });
  }

  listEl?.addEventListener('click', (ev) => {
    const t = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-watch-remove]');
    if (!t) return;
    const key = t.dataset.watchRemove || '';
    const next = loadWatch().filter((w) => watchKeyOf(w) !== key);
    saveWatch(next);
    root!.dataset.lastAction = 'removed';
    feedback('관심 스택에서 뺐습니다.');
    render();
  });

  window.addEventListener('deploy-bill:watch-changed', () => render());
  render();
}

if (typeof document !== 'undefined') {
  const boot = (): void => {
    initFreshness();
    initHostFilter();
    initWatch();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}
