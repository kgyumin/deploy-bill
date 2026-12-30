import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeWeeklyMoves } from '../src/lib/weekly.ts';
import { computeAll } from '../src/lib/settle.ts';
import { computeReversal } from '../src/lib/reversal.ts';
import { auditFunnel, auditQuotes, homeWeeklyRows, homeReversalChips } from '../src/lib/home-proof.ts';
import type { Scenario } from '../src/lib/settle.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const snap = JSON.parse(fs.readFileSync(path.resolve(here, '../src/data/snapshot-2026-52.json'), 'utf8'));
const hosts = (JSON.parse(fs.readFileSync(path.resolve(here, '../src/data/hosts.json'), 'utf8')) as { hosts: any[] }).hosts;
const fx = JSON.parse(fs.readFileSync(path.resolve(here, '../src/data/fx.json'), 'utf8'));
const base: Scenario = {
  visitsPerMonth: 50000,
  mbPerVisit: 2,
  storageGB: 1,
  needsDb: false,
  teamMembers: 1,
  usdKrw: fx.usdKrw,
  eurKrw: fx.eurKrw,
  cardFeePct: 1.5,
  vatPct: 10,
  priceBasis: 'first',
  includeSetupFirstMonth: true,
};

test('첫 화면 AI 답변 30편 깔때기 — 무료 19/30 → GB 8/30 → 초과기준 2/30 → 운영보안 1/30', () => {
  const steps = auditFunnel(snap.answerAudit);
  assert.deepEqual(
    steps.map((s) => [s.id, s.label, s.total, s.denom]),
    [
      ['free', "'무료'", 19, 30],
      ['freeAndGb', 'GB 숫자', 8, 30],
      ['gbWithOverage', '초과 기준', 2, 30],
      ['opsSecurity', '운영 보안', 1, 30],
    ],
  );
});

test('첫 화면 AI 근거 인용 2개 — 100자 이내·모델명·질문 연결', () => {
  const quotes = auditQuotes(snap.answerAudit, snap.questions);
  assert.equal(quotes.length, 2);
  assert.deepEqual(quotes.map((q) => q.metric), ['gbWithOverage', 'opsSecurity']);
  for (const q of quotes) {
    assert.ok(q.excerpt.length > 0 && q.excerpt.length <= 100, `${q.metric} ${q.excerpt.length}자`);
    assert.ok(q.service.length > 0);
    assert.ok(q.questionTitle.length > 0);
    assert.ok(q.questionUrl.startsWith('https://www.genrank.com/ko-kr/q/'));
  }
  assert.equal(quotes[0].metricLabel, 'GB+초과기준');
  assert.equal(quotes[1].metricLabel, '운영보안');
  assert.ok(quotes[0].excerpt.includes('트래픽 한도를 넘으면'));
  assert.ok(quotes[1].excerpt.includes('방화벽'));
});

test('첫 화면 주간 변동 미니 보드 — 닷홈 18→8(+10) · Oracle 20→15(+5) · Gabia 3→10(-7) · Vercel 6→밖', () => {
  const rows = homeWeeklyRows(computeWeeklyMoves(snap));
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((r) => r.name), ['닷홈', 'Oracle Cloud', 'Gabia', 'Vercel']);
  assert.match(rows[0].label, /^18→8위 \(\+10\)$/);
  assert.match(rows[1].label, /^20→15위 \(\+5\)$/);
  assert.match(rows[2].label, /^3→10위 \(-7\)$/);
  assert.match(rows[3].label, /^6위→밖$/);
  assert.deepEqual(rows.map((r) => r.direction), ['up', 'up', 'down', 'down']);
  assert.ok(rows[2].scope.includes('저렴한 웹호스팅 추천해 줘'));
  assert.ok(rows[3].scope.includes('클라우드 서버'));
});

test('첫 화면 반전 지수 요약 바 — GitHub Pages +47 · Vercel +19 vs Gabia −17 · Cafe24 −8', () => {
  const chips = homeReversalChips(computeReversal(hosts, base, snap));
  assert.deepEqual(chips.map((c) => [c.hostId, c.label, c.group]), [
    ['github-pages', '+47', 'under'],
    ['vercel', '+19', 'under'],
    ['gabia', '−17', 'over'],
    ['cafe24', '−8', 'over'],
  ]);
});

test('첫 화면 index.astro에 실측 보드·링크가 모두 있다', () => {
  const src = fs.readFileSync(path.resolve(here, '../src/pages/index.astro'), 'utf8');
  for (const needle of ['proof-board', 'proof-flow', 'proof-quotes', '/audit/', '/weekly/', '/reversal/', '/downloads/genrank-weekly-reminder.ics', '매주 월 07:00 .ics']) {
    assert.ok(src.includes(needle), needle);
  }
});

test('v8 첫 화면 순서 — 부검표 히어로 → 교차 부검 → (접힘) 세부 계산기 → v7 무료 함정 → 실측 보드', () => {
  const src = fs.readFileSync(path.resolve(here, '../src/pages/index.astro'), 'utf8');
  const heroAt = src.search(/<h1 class="page-title[^"]*">/);
  const autopsyAt = src.indexOf('<AutopsyHero');
  const calcAt = src.indexOf('<Calculator');
  const discoveryAt = src.indexOf('id="discovery-title"');
  const proofAt = src.indexOf('class="proof-board"');
  assert.ok(heroAt > 0 && autopsyAt > heroAt, '히어로 다음에 부검표');
  assert.ok(autopsyAt < calcAt, '부검표 다음에 세부 계산기(접힘)');
  assert.ok(calcAt < discoveryAt && discoveryAt < proofAt, '계산기 → 무료 함정 → 실측 보드');
  for (const needle of ['<nav class="discovery-links"', '/audit/', '/weekly/', '/reversal/', '/kit/']) {
    assert.ok(src.indexOf(needle, discoveryAt) > 0, needle);
  }
});

test('v5 배포 전 발견 수치 — 0원 9개 플랜(8개 사업자) 중 조건 없는 0원 4곳 · 바이럴 3곳 차단 · 닷홈 무료 11,901원', () => {
  const res = computeAll(hosts, base);
  const zero = res.filter((r) => r.totalKrw === 0);
  assert.equal(res.length, 55);
  assert.equal(zero.length, 9);
  assert.equal(new Set(zero.map((r) => r.plan.hostId)).size, 8);
  assert.equal(zero.filter((r) => r.flags.length === 0).length, 4);
  assert.deepEqual(zero.filter((r) => r.flags.includes('storage-over')).map((r) => r.plan.id), ['azure-swa-free', 'railway-free']);
  assert.deepEqual(zero.filter((r) => r.flags.includes('bandwidth-unknown')).map((r) => r.plan.id), ['aws-free-plan', 'netlify-free', 'oracle-always-free']);
  assert.equal([...res].filter((r) => r.totalKrw > 0).sort((a, b) => a.totalKrw - b.totalKrw)[0].totalKrw, 495);
  assert.equal(res.find((r) => r.plan.id === 'dothome-free')?.totalKrw, 5455);
  const viral = computeAll(hosts, { ...base, visitsPerMonth: 100000 });
  assert.equal(viral.filter((r) => r.flags.includes('limit-exceeded')).length, 3);
  assert.equal(viral.find((r) => r.plan.id === 'cf-pages-free')?.totalKrw, 0);
  assert.equal(viral.find((r) => r.plan.id === 'dothome-free')?.totalKrw, 11901);
});

test('계산기 컴포넌트 — 빠른 프리셋(월 10GB·100GB·1TB·바이럴) 버튼이 입력 칸보다 먼저', () => {
  const src = fs.readFileSync(path.resolve(here, '../src/components/Calculator.astro'), 'utf8');
  const quickAt = src.indexOf('class="calc-quick"');
  const trafficAt = src.indexOf('trafficPresets.map', quickAt);
  const gridAt = src.indexOf('class="calc-grid"');
  const stackAt = src.indexOf('stacks.map', gridAt);
  assert.ok(quickAt > 0 && trafficAt > quickAt && trafficAt < gridAt, '빠른 프리셋이 입력 칸보다 먼저');
  assert.ok(stackAt > gridAt, '배포 유형 프리셋은 입력 칸 뒤');
});
