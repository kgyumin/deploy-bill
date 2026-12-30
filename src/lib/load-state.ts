/**
 * v9 런타임 상태 기계 — 「빈 결과 · 지연(타임아웃) · 실패 · 성공」을 화면에 알려 주는 공용 모듈.
 *
 * 사이트는 빌드 타임 스냅샷 위에 동작하지만, 브라우저가 실제로 fetch 하는 두 곳이 있습니다.
 *   1) 홈 「주간 신선도 확인」  → GET {base}api/weekly-status.json   (src/scripts/runtime.ts initFreshness)
 *   2) /host/ 「호스팅 검색·필터」 → GET {base}api/hosts-index.json   (src/scripts/runtime.ts initHostFilter)
 * 두 곳 모두 이 모듈의 fetchJsonState() 하나를 씁니다:
 *   - AbortController 로 timeoutMs 안에 응답이 없으면 status='timeout' (지연 안내 + 재시도)
 *   - HTTP 4xx/5xx·네트워크 오류·JSON 파싱 실패는 status='error' (code·httpStatus 보관)
 *   - 응답은 왔지만 isEmpty(data) 면 status='empty' (빈 결과 안내)
 *   - 429·5xx·타임아웃은 backoffMs 뒤 최대 retries 회 재시도(총 attempts = retries + 1)
 * 화면 문구는 describeLoadState() 가 만들고, 버튼 동작(재시도)은 호출한 컴포넌트가 연결합니다.
 */

export type LoadStatus = 'loading' | 'ok' | 'empty' | 'timeout' | 'error';

export interface LoadOk<T> {
  status: 'ok';
  data: T;
  attempts: number;
  elapsedMs: number;
}

export interface LoadEmpty {
  status: 'empty';
  data: null;
  attempts: number;
  elapsedMs: number;
}

export interface LoadFail {
  status: 'timeout' | 'error';
  data: null;
  attempts: number;
  elapsedMs: number;
  /** 'TIMEOUT' | 'NETWORK' | 'JSON_PARSE' | 'HTTP_500' | 'HTTP_429' … */
  code: string;
  /** HTTP 오류일 때만 */
  httpStatus?: number;
}

export type LoadResult<T> = LoadOk<T> | LoadEmpty | LoadFail;

export interface LoadOptions<T> {
  /** 이 시간(ms) 안에 응답 본문까지 못 받으면 중단하고 'timeout' */
  timeoutMs?: number;
  /** 첫 시도 이후 추가 재시도 횟수 (기본 1 → 총 2회 시도) */
  retries?: number;
  /** 재시도 전 대기(ms) */
  backoffMs?: number;
  /** 응답이 비어 있는지 판정 — true 면 status='empty' */
  isEmpty?: (data: T) => boolean;
  /** 테스트용 주입 (기본 전역 fetch) */
  fetchImpl?: typeof fetch;
  /** 테스트용 시계 주입 (기본 Date.now) */
  now?: () => number;
  /** 테스트용 sleep 주입 (기본 setTimeout) */
  sleepImpl?: (ms: number) => Promise<void>;
}

export const DEFAULT_TIMEOUT_MS = 4000;

function sleepDefault(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status: number): boolean {
  // 429 요청 한도 초과 · 408 타임아웃 · 5xx 일시 장애만 재시도한다. 401/403/404 는 재시도해도 같다.
  return status === 429 || status === 408 || status >= 500;
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name;
  return name === 'AbortError' || name === 'TimeoutError';
}

/**
 * JSON 엔드포인트를 상태 기계로 읽는다. 절대 throw 하지 않는다 — 모든 결과를 LoadResult 로 돌려준다.
 */
export async function fetchJsonState<T>(url: string, opts: LoadOptions<T> = {}): Promise<LoadResult<T>> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retries = Math.max(0, opts.retries ?? 1);
  const backoffMs = opts.backoffMs ?? 400;
  const fetchImpl = opts.fetchImpl ?? (globalThis.fetch as typeof fetch);
  const now = opts.now ?? (() => Date.now());
  const sleepImpl = opts.sleepImpl ?? sleepDefault;
  const started = now();

  let attempts = 0;
  let last: LoadFail = { status: 'error', data: null, attempts: 0, elapsedMs: 0, code: 'NETWORK' };

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    attempts += 1;
    const elapsed = () => Math.max(0, now() - started);

    if (typeof fetchImpl !== 'function') {
      return { status: 'error', data: null, attempts, elapsedMs: elapsed(), code: 'NO_FETCH' };
    }

    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);

    try {
      const res = await fetchImpl(url, {
        signal: ctrl.signal,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        clearTimeout(timer);
        const code = `HTTP_${res.status}`;
        last = { status: 'error', data: null, attempts, elapsedMs: elapsed(), code, httpStatus: res.status };
        if (!isRetryableStatus(res.status) || attempt === retries) return last;
        await sleepImpl(backoffMs);
        continue;
      }
      let data: T;
      try {
        data = (await res.json()) as T;
      } catch {
        clearTimeout(timer);
        last = { status: 'error', data: null, attempts, elapsedMs: elapsed(), code: 'JSON_PARSE' };
        if (attempt === retries) return last;
        await sleepImpl(backoffMs);
        continue;
      }
      clearTimeout(timer);
      if (opts.isEmpty && opts.isEmpty(data)) {
        return { status: 'empty', data: null, attempts, elapsedMs: elapsed() };
      }
      return { status: 'ok', data, attempts, elapsedMs: elapsed() };
    } catch (err) {
      clearTimeout(timer);
      const aborted = timedOut || isAbortError(err);
      last = {
        status: aborted ? 'timeout' : 'error',
        data: null,
        attempts,
        elapsedMs: elapsed(),
        code: aborted ? 'TIMEOUT' : 'NETWORK',
      };
      if (attempt === retries) return last;
      await sleepImpl(backoffMs);
    }
  }
  return last;
}

export interface LoadCopyContext {
  /** 무엇을 불러오는지 — 예: '이번 주 스냅샷' */
  subject: string;
  /** 실패·지연 때 "대신 무엇으로 계속 보나" — 예: '저장된 2026-52 스냅샷' */
  fallback: string;
  timeoutMs?: number;
  /** ok 일 때 한 줄 */
  okHeadline?: string;
}

export interface LoadCopy {
  status: LoadStatus;
  /** 스크린리더 알림 역할: 진행/정상은 status, 실패는 alert */
  role: 'status' | 'alert';
  headline: string;
  detail: string;
  /** 재시도 버튼 라벨 — null 이면 버튼 없음 */
  retryLabel: string | null;
}

/** 상태별 화면 문구 — 컴포넌트는 이 문구를 그대로 렌더링한다. */
export function describeLoadState<T>(result: LoadResult<T> | { status: 'loading' }, ctx: LoadCopyContext): LoadCopy {
  const timeoutMs = ctx.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (result.status === 'loading') {
    return {
      status: 'loading',
      role: 'status',
      headline: `${ctx.subject} 확인 중…`,
      detail: `응답을 기다리는 중입니다 · ${Math.round(timeoutMs / 1000)}초 안에 오지 않으면 ${ctx.fallback}으로 계속 보여 드립니다.`,
      retryLabel: null,
    };
  }
  if (result.status === 'ok') {
    return {
      status: 'ok',
      role: 'status',
      headline: ctx.okHeadline ?? `${ctx.subject} 최신`,
      detail: `${Math.round(result.elapsedMs)}ms · 시도 ${result.attempts}회`,
      retryLabel: null,
    };
  }
  if (result.status === 'empty') {
    return {
      status: 'empty',
      role: 'status',
      headline: '빈 결과',
      detail: `불러온 ${ctx.subject}이 비어 있습니다. ${ctx.fallback}으로 계속 보여 드립니다.`,
      retryLabel: '다시 불러오기',
    };
  }
  if (result.status === 'timeout') {
    return {
      status: 'timeout',
      role: 'alert',
      headline: `응답이 ${Math.round(timeoutMs / 1000)}초를 넘었습니다 (지연)`,
      detail: `${ctx.subject} 요청이 시간 안에 오지 않아 중단했습니다(시도 ${result.attempts}회). ${ctx.fallback}으로 계속 보여 드립니다.`,
      retryLabel: '다시 시도',
    };
  }
  const statusLabel = result.httpStatus ? `HTTP ${result.httpStatus}` : result.code === 'JSON_PARSE' ? '응답 형식 오류' : '네트워크 오류';
  return {
    status: 'error',
    role: 'alert',
    headline: `${ctx.subject} 실패 — ${statusLabel}`,
    detail: `${ctx.fallback}으로 계속 보여 드립니다(시도 ${result.attempts}회). 잠시 뒤 다시 시도해 보세요.`,
    retryLabel: '다시 시도',
  };
}

/** 상태를 data-state 속성으로 — CSS·검증 스크립트가 같은 이름을 쓴다 */
export function stateAttr(status: LoadStatus): string {
  return status;
}
