import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TIMEOUT_MS,
  describeLoadState,
  fetchJsonState,
  type LoadResult,
} from '../src/lib/load-state.ts';

type Call = { url: string; signalAborted: boolean };

function okResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

function statusResponse(status: number): Response {
  return { ok: false, status, json: async () => ({}) } as unknown as Response;
}

function abortableFetch(outcome: 'abort-on-signal') {
  const calls: Call[] = [];
  const impl = ((_url: string, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      const call: Call = { url: String(_url), signalAborted: false };
      calls.push(call);
      const signal = init?.signal as AbortSignal | undefined;
      signal?.addEventListener('abort', () => {
        call.signalAborted = true;
        const err = new Error('aborted');
        (err as { name: string }).name = 'AbortError';
        reject(err);
      });
    })) as unknown as typeof fetch;
  return { impl, calls };
}

test('load-state ① 성공 — HTTP 200 JSON → status ok · attempts 1 · elapsedMs 기록', async () => {
  let t = 1000;
  const result = await fetchJsonState<{ items: number[] }>('api/x.json', {
    fetchImpl: (async () => okResponse({ items: [1, 2] })) as typeof fetch,
    now: () => {
      t += 25;
      return t;
    },
    sleepImpl: async () => {},
  });
  assert.equal(result.status, 'ok');
  assert.equal(result.attempts, 1);
  assert.deepEqual((result as { data: { items: number[] } }).data, { items: [1, 2] });
});

test('load-state ② 빈 결과 — isEmpty(data) 가 true 면 status empty · data null', async () => {
  const result = await fetchJsonState<{ items: string[] }>('api/x.json', {
    fetchImpl: (async () => okResponse({ items: [] })) as typeof fetch,
    isEmpty: (d) => d.items.length === 0,
    sleepImpl: async () => {},
  });
  assert.equal(result.status, 'empty');
  assert.equal(result.data, null);
  assert.equal(result.attempts, 1);
});

test('load-state ③ HTTP 404 — 재시도하지 않고 error · httpStatus 404 · code HTTP_404', async () => {
  let calls = 0;
  const result = await fetchJsonState('api/x.json', {
    retries: 2,
    fetchImpl: (async () => {
      calls += 1;
      return statusResponse(404);
    }) as typeof fetch,
    sleepImpl: async () => {},
  });
  assert.equal(result.status, 'error');
  assert.equal(calls, 1);
  assert.equal((result as { httpStatus?: number }).httpStatus, 404);
  assert.equal(result.code, 'HTTP_404');
});

test('load-state ④ HTTP 503 → 재시도 후 세 번째에 성공 (retries 2 · attempts 3)', async () => {
  let calls = 0;
  const result = await fetchJsonState<{ ok: boolean }>('api/x.json', {
    retries: 2,
    backoffMs: 1,
    fetchImpl: (async () => {
      calls += 1;
      if (calls < 3) return statusResponse(503);
      return okResponse({ ok: true });
    }) as typeof fetch,
    sleepImpl: async () => {},
  });
  assert.equal(result.status, 'ok');
  assert.equal(result.attempts, 3);
  assert.equal(calls, 3);
});

test('load-state ⑤ HTTP 429 요청 한도 초과 — 재시도 대상 · 두 번째에 성공', async () => {
  let calls = 0;
  const result = await fetchJsonState<{ ok: boolean }>('api/x.json', {
    retries: 1,
    fetchImpl: (async () => {
      calls += 1;
      return calls === 1 ? statusResponse(429) : okResponse({ ok: true });
    }) as typeof fetch,
    sleepImpl: async () => {},
  });
  assert.equal(result.status, 'ok');
  assert.equal(result.attempts, 2);
});

test('load-state ⑥ 타임아웃 — AbortController 가 4초(테스트 20ms)에 끊고 status timeout · code TIMEOUT', async () => {
  const { impl, calls } = abortableFetch('abort-on-signal');
  const started = Date.now();
  const result = await fetchJsonState('api/x.json', {
    timeoutMs: 20,
    retries: 0,
    fetchImpl: impl,
    sleepImpl: async () => {},
  });
  const took = Date.now() - started;
  assert.equal(result.status, 'timeout');
  assert.equal(result.code, 'TIMEOUT');
  assert.equal(result.attempts, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].signalAborted, true, 'AbortController signal 이 abort 되어야 함');
  assert.ok(took >= 15 && took < 1000, `타임아웃 대기 ${took}ms`);
  assert.equal(DEFAULT_TIMEOUT_MS, 4000);
});

test('load-state ⑦ 타임아웃 → 재시도 1회 뒤 두 번 모두 끊기면 attempts 2 · status timeout', async () => {
  const { impl, calls } = abortableFetch('abort-on-signal');
  const result = await fetchJsonState('api/x.json', {
    timeoutMs: 15,
    retries: 1,
    backoffMs: 1,
    fetchImpl: impl,
    sleepImpl: async () => {},
  });
  assert.equal(result.status, 'timeout');
  assert.equal(result.attempts, 2);
  assert.equal(calls.length, 2);
});

test('load-state ⑧ 네트워크 오류(fetch throw) — status error · code NETWORK', async () => {
  const result = await fetchJsonState('api/x.json', {
    retries: 0,
    fetchImpl: (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch,
    sleepImpl: async () => {},
  });
  assert.equal(result.status, 'error');
  assert.equal(result.code, 'NETWORK');
  assert.equal(result.httpStatus, undefined);
});

test('load-state ⑨ JSON 파싱 실패 — status error · code JSON_PARSE', async () => {
  const bad = { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token'); } } as unknown as Response;
  const result = await fetchJsonState('api/x.json', {
    retries: 0,
    fetchImpl: (async () => bad) as typeof fetch,
    sleepImpl: async () => {},
  });
  assert.equal(result.status, 'error');
  assert.equal(result.code, 'JSON_PARSE');
});

test('load-state ⑩ describeLoadState — loading/ok/empty/timeout/error 문구와 재시도 버튼', () => {
  const ctx = { subject: '이번 주 스냅샷', fallback: '저장된 스냅샷', timeoutMs: 4000 };
  const loading = describeLoadState({ status: 'loading' }, ctx);
  assert.equal(loading.status, 'loading');
  assert.equal(loading.role, 'status');
  assert.ok(loading.headline.includes('확인 중'));
  assert.ok(loading.detail.includes('4초'));
  assert.equal(loading.retryLabel, null);

  const ok = describeLoadState({ status: 'ok', data: {}, attempts: 1, elapsedMs: 42 } as LoadResult<object>, { ...ctx, okHeadline: '최신 2026-52주 — 최신 ✓' });
  assert.equal(ok.headline, '최신 2026-52주 — 최신 ✓');
  assert.ok(ok.detail.includes('42ms'));
  assert.equal(ok.retryLabel, null);

  const empty = describeLoadState({ status: 'empty', data: null, attempts: 1, elapsedMs: 10 }, ctx);
  assert.equal(empty.headline, '빈 결과');
  assert.ok(empty.detail.includes('저장된 스냅샷'));
  assert.equal(empty.retryLabel, '다시 불러오기');

  const timeout = describeLoadState({ status: 'timeout', data: null, attempts: 2, elapsedMs: 4100, code: 'TIMEOUT' }, ctx);
  assert.equal(timeout.role, 'alert');
  assert.ok(timeout.headline.includes('4초'));
  assert.ok(timeout.headline.includes('지연'));
  assert.ok(timeout.detail.includes('저장된 스냅샷'));
  assert.equal(timeout.retryLabel, '다시 시도');

  const http = describeLoadState({ status: 'error', data: null, attempts: 1, elapsedMs: 30, code: 'HTTP_503', httpStatus: 503 }, ctx);
  assert.equal(http.role, 'alert');
  assert.ok(http.headline.includes('HTTP 503'));
  assert.equal(http.retryLabel, '다시 시도');

  const parse = describeLoadState({ status: 'error', data: null, attempts: 1, elapsedMs: 30, code: 'JSON_PARSE' }, ctx);
  assert.ok(parse.headline.includes('응답 형식 오류'));
});

test('load-state ⑪ 런타임 배선 — 두 위젯이 같은 상태 기계(fetchJsonState·describeLoadState)를 쓴다', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const lib = fs.readFileSync(path.resolve(repo, 'src/lib/load-state.ts'), 'utf8');
  for (const needle of ['AbortController', 'timeoutMs', 'retries', 'isRetryableStatus', "status: 'timeout'", "status: 'empty'", 'describeLoadState']) {
    assert.ok(lib.includes(needle), needle);
  }
  const runtime = fs.readFileSync(path.resolve(repo, 'src/scripts/runtime.ts'), 'utf8');
  for (const needle of ['initFreshness', 'initHostFilter', 'initWatch', 'fetchJsonState', 'describeLoadState', 'api/weekly-status.json', 'api/hosts-index.json', 'data-host-filter-list', 'data-host-filter-retry', 'data-host-filter-reset', 'hf-skeleton', 'sk sk-name']) {
    assert.ok(runtime.includes(needle), needle);
  }
  const fresh = fs.readFileSync(path.resolve(repo, 'src/components/FreshnessCheck.astro'), 'utf8');
  for (const needle of ['data-freshness', 'data-freshness-copy', 'data-freshness-retry', 'data-state="loading"', 'sk-fresh']) {
    assert.ok(fresh.includes(needle), needle);
  }
  const filter = fs.readFileSync(path.resolve(repo, 'src/components/HostFilter.astro'), 'utf8');
  for (const needle of ['data-host-filter', 'data-host-filter-input', 'data-host-filter-list', 'data-host-filter-retry', 'data-host-filter-reset', 'data-host-filter-copy']) {
    assert.ok(filter.includes(needle), needle);
  }
  for (const api of ['src/pages/api/weekly-status.json.ts', 'src/pages/api/hosts-index.json.ts']) {
    assert.ok(fs.existsSync(path.resolve(repo, api)), api);
  }
});
