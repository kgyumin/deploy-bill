import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_WATCH_ITEMS,
  WATCH_KEY,
  diffWatch,
  formatWon,
  isWatched,
  parseWatch,
  signedKrw,
  summarizeWatch,
  toggleWatch,
  watchKeyOf,
  type WatchItem,
} from '../src/lib/watch.ts';

function item(over: Partial<WatchItem> = {}): WatchItem {
  return {
    planId: 'render-static-hobby',
    hostId: 'render',
    label: 'Render Static Site (Hobby)',
    edition: '2026-52',
    totalKrw: 20766,
    scenarioId: 'side',
    savedAt: '2026-12-31T00:00:00.000Z',
    ...over,
  };
}

test('watch ① localStorage 키·최대 개수 상수', () => {
  assert.equal(WATCH_KEY, 'deploy-bill:watch:v1');
  assert.equal(MAX_WATCH_ITEMS, 12);
});

test('watch ② parseWatch — null·깨진 JSON·잘못된 항목·중복을 버리고 유효 항목만', () => {
  assert.deepEqual(parseWatch(null), []);
  assert.deepEqual(parseWatch(''), []);
  assert.deepEqual(parseWatch('{not json'), []);
  assert.deepEqual(parseWatch('{"planId":"x"}'), []);
  const raw = JSON.stringify([
    item(),
    item(), // 중복
    { planId: 'x' }, // 필수 필드 없음
    item({ planId: 'gcp-always-free-e2-micro', hostId: 'gcp', totalKrw: 17329 }),
  ]);
  const parsed = parseWatch(raw);
  assert.deepEqual(
    parsed.map((p) => p.planId),
    ['render-static-hobby', 'gcp-always-free-e2-micro'],
  );
  assert.equal(parseWatch(JSON.stringify(Array.from({ length: 30 }, (_, i) => item({ planId: `p${i}` })))).length, MAX_WATCH_ITEMS);
});

test('watch ③ toggleWatch — 없으면 맨 앞에 담고, 있으면 빼고, 12개면 full', () => {
  const a = item();
  const b = item({ planId: 'gcp-always-free-e2-micro', hostId: 'gcp', totalKrw: 17329 });
  const first = toggleWatch([], a);
  assert.equal(first.added, true);
  assert.equal(first.full, false);
  assert.deepEqual(first.list.map(watchKeyOf), ['render-static-hobby::side']);

  const second = toggleWatch(first.list, b);
  assert.deepEqual(second.list.map((w) => w.planId), ['gcp-always-free-e2-micro', 'render-static-hobby']);

  const removed = toggleWatch(second.list, a);
  assert.equal(removed.added, false);
  assert.deepEqual(removed.list.map((w) => w.planId), ['gcp-always-free-e2-micro']);

  const fullList = Array.from({ length: MAX_WATCH_ITEMS }, (_, i) => item({ planId: `p${i}` }));
  const full = toggleWatch(fullList, item({ planId: 'new-one' }));
  assert.equal(full.full, true);
  assert.equal(full.added, false);
  assert.equal(full.list.length, MAX_WATCH_ITEMS);

  assert.equal(isWatched(second.list, 'render-static-hobby', 'side'), true);
  assert.equal(isWatched(second.list, 'render-static-hobby', 'sns'), false);
  assert.equal(isWatched(second.list, 'nope'), false);
});

test('watch ④ diffWatch — 같은 주차·같은 금액은 변동 없음, 새 주차에 오르면 ▲ 배지, 내리면 ▼', () => {
  const same = diffWatch(item(), { edition: '2026-52', totalKrw: 20766 });
  assert.equal(same.direction, 'same');
  assert.equal(same.editionChanged, false);
  assert.equal(same.badge, '변동 없음');
  assert.equal(same.diffKrw, 0);
  assert.ok(same.note.includes('20,766원'));

  // 다음 주 새 스냅샷에서 86,424원으로 오른 경우
  const up = diffWatch(item(), { edition: '2026-53', totalKrw: 86424 });
  assert.equal(up.direction, 'up');
  assert.equal(up.editionChanged, true);
  assert.equal(up.diffKrw, 65658);
  assert.equal(up.badge, '▲ +65,658원 · 새 주차 2026-53');
  assert.ok(up.note.includes('2026-52 저장 20,766원 → 2026-53 지금 86,424원'));
  assert.ok(up.note.includes('▲ +65,658원'));

  const down = diffWatch(item(), { edition: '2026-53', totalKrw: 0 });
  assert.equal(down.direction, 'down');
  assert.equal(down.badge, '▼ −20,766원 · 새 주차 2026-53');

  // 같은 주차인데 요금표가 수정된 경우
  const fixed = diffWatch(item(), { edition: '2026-52', totalKrw: 17329 });
  assert.equal(fixed.direction, 'down');
  assert.equal(fixed.badge, '▼ −3,437원 · 요금표 수정');

  // 새 주차지만 금액은 그대로
  const newSame = diffWatch(item(), { edition: '2026-53', totalKrw: 20766 });
  assert.equal(newSame.direction, 'same');
  assert.equal(newSame.badge, '새 주차 2026-53 · 변동 없음');
  assert.equal(newSame.editionChanged, true);

  // 지금 계산값을 모르면 확인 불가
  const unknown = diffWatch(item(), { edition: '2026-53', totalKrw: null });
  assert.equal(unknown.direction, 'unknown');
  assert.equal(unknown.badge, '확인 불가');
  assert.equal(unknown.diffKrw, null);
  assert.ok(unknown.note.includes('다음 갱신에서 다시 확인'));
});

test('watch ⑤ summarizeWatch — 개수·변동 방향 요약 머리줄', () => {
  const empty = summarizeWatch([]);
  assert.equal(empty.count, 0);
  assert.equal(empty.headline, '관심 스택 0개');

  const deltas = [
    diffWatch(item(), { edition: '2026-53', totalKrw: 86424 }),
    diffWatch(item({ planId: 'gcp-always-free-e2-micro', totalKrw: 17329 }), { edition: '2026-53', totalKrw: 17329 }),
    diffWatch(item({ planId: 'ncp-micro-g1', totalKrw: 8543 }), { edition: '2026-53', totalKrw: 8000 }),
  ];
  const sum = summarizeWatch(deltas);
  assert.equal(sum.count, 3);
  assert.equal(sum.up, 1);
  assert.equal(sum.down, 1);
  assert.equal(sum.same, 1);
  assert.ok(sum.headline.includes('관심 스택 3개'));
  assert.ok(sum.headline.includes('변동 2개 (▲1 ▼1)'));
  assert.ok(sum.headline.includes('같음 1'));
});

test('watch ⑥ 부호 표시 — signedKrw · formatWon', () => {
  assert.equal(signedKrw(65658), '+65,658원');
  assert.equal(signedKrw(-5455), '−5,455원');
  assert.equal(signedKrw(0), '0원');
  assert.equal(formatWon(20766), '20,766원');
  assert.equal(formatWon(0), '0원');
});
