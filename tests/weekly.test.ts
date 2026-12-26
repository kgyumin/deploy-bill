import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeWeeklyMoves, moveLabel, rankLabel, weeklyHeadline } from '../src/lib/weekly.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const snap = JSON.parse(fs.readFileSync(path.resolve(here, '../src/data/snapshot-2026-52.json'), 'utf8'));
const moves = computeWeeklyMoves(snap);

test('주간 변동 — 2026-51 → 2026-52 마지막 두 주를 비교한다', () => {
  assert.equal(moves.prevWeek, '2026-51');
  assert.equal(moves.curWeek, '2026-52');
  assert.deepEqual(moves.weeks.slice(-2), ['2026-51', '2026-52']);
});

test('카테고리 급등·급락 — 닷홈 18→8(+10), Oracle 20→15(+5), Cloudways 10→13(−3)', () => {
  const risers = moves.category.risers;
  assert.equal(risers[0].name, 'Dothome');
  assert.equal(risers[0].from, 18);
  assert.equal(risers[0].to, 8);
  assert.equal(risers[0].change, 10);
  const oracle = risers.find((r) => r.name === 'Oracle Cloud')!;
  assert.equal(oracle.change, 5);
  assert.equal(oracle.from, 20);
  assert.equal(oracle.to, 15);

  const fallers = moves.category.fallers;
  assert.equal(fallers[0].name, 'Cloudways');
  assert.equal(fallers[0].change, -3);
  const fallNames = fallers.map((r) => r.name);
  for (const n of ['Namecheap', 'DigitalOcean', 'Vultr', 'IONOS']) assert.ok(fallNames.includes(n), n);
});

test('카테고리 변동은 최대 15개 추적 중 일부만 나온다', () => {
  const totalMovers = moves.category.risers.length + moves.category.fallers.length;
  assert.ok(totalMovers >= 8 && totalMovers <= 15);
});

test('질문별 변동 — Vercel 6→밖, Gabia 3→10(−7), Oracle Cloud 5→1, NCP 밖→4', () => {
  const q2 = moves.questions.find((q) => q.slug === 'hosting-best-general-2')!;
  const gabia = q2.fallers.find((r) => r.name === 'Gabia')!;
  assert.equal(gabia.change, -7);
  assert.equal(gabia.direction, 'down');
  assert.ok(q2.risers.some((r) => r.name === 'Dothome' && r.change === 2));
  assert.ok(q2.risers.some((r) => r.name === 'Cloudways' && r.direction === 'new'));

  const q3 = moves.questions.find((q) => q.slug === 'hosting-best-general-3')!;
  const oracle = q3.risers.find((r) => r.name === 'Oracle Cloud')!;
  assert.equal(oracle.change, 4);
  assert.equal(oracle.to, 1);
  const vercel = q3.fallers.find((r) => r.name === 'Vercel')!;
  assert.equal(vercel.direction, 'out');
  assert.equal(vercel.from, 6);
  assert.equal(vercel.to, null);

  const q4 = moves.questions.find((q) => q.slug === 'hosting-choose-general')!;
  assert.ok(q4.risers.some((r) => r.name === '후이즈' && r.change === 5));

  const q5 = moves.questions.find((q) => q.slug === 'hosting-best-general')!;
  assert.ok(q5.risers.some((r) => r.name === 'NCP' && r.direction === 'new' && r.to === 4));
});

test('라벨·한 줄 요약', () => {
  const d = moves.category.risers[0];
  assert.equal(moveLabel(d), '18→8위 (+10)');
  assert.equal(moveLabel({ key: 'x', name: 'x', from: 6, to: null, change: null, direction: 'out' }), '6위→밖');
  assert.equal(moveLabel({ key: 'x', name: 'x', from: null, to: 4, change: null, direction: 'new' }), '밖→4위 (신규)');
  assert.equal(rankLabel(null), '밖');
  assert.equal(rankLabel(8), '8위');
  const head = weeklyHeadline(moves);
  assert.ok(head.includes('Dothome 18→8위(+10)'));
  assert.ok(head.includes('Oracle Cloud 20→15위(+5)'));
});

test('캘린더 .ics 2종 — 시각·반복 규칙·시간대·정적 파일', () => {
  const dir = path.resolve(here, '../public/downloads');
  const weekly = fs.readFileSync(path.join(dir, 'genrank-weekly-reminder.ics'), 'utf8');
  const monthly = fs.readFileSync(path.join(dir, 'monthly-limit-check.ics'), 'utf8');
  for (const ics of [weekly, monthly]) {
    assert.ok(ics.startsWith('BEGIN:VCALENDAR'));
    assert.ok(ics.trimEnd().endsWith('END:VCALENDAR'));
    assert.ok(ics.includes('TZID:Asia/Seoul'));
    assert.ok(ics.includes('BEGIN:VEVENT'));
    assert.ok(ics.includes('BEGIN:VALARM'));
  }
  assert.ok(weekly.includes('RRULE:FREQ=WEEKLY;BYDAY=MO'));
  assert.ok(weekly.includes('DTSTART;TZID=Asia/Seoul:20261228T070000'));
  assert.ok(monthly.includes('RRULE:FREQ=MONTHLY;BYMONTHDAY=1'));
  assert.ok(monthly.includes('DTSTART;TZID=Asia/Seoul:20270101T090000'));
});
