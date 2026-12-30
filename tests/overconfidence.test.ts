import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Host, Scenario } from '../src/lib/settle.ts';
import { analyzeAutopsyBoard } from '../src/lib/autopsy.ts';
import { buildMisinfoTop3, buildOverconfidenceIndex } from '../src/lib/overconfidence.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const hosts = (JSON.parse(fs.readFileSync(path.resolve(here, '../src/data/hosts.json'), 'utf8')) as { hosts: Host[] }).hosts;
const fx = JSON.parse(fs.readFileSync(path.resolve(here, '../src/data/fx.json'), 'utf8'));
const snap = JSON.parse(fs.readFileSync(path.resolve(here, '../src/data/snapshot-2026-52.json'), 'utf8'));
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
const board = analyzeAutopsyBoard(hosts, snap, base, '2026-12-24~25');
const index = buildOverconfidenceIndex(board, snap);
const cards = buildMisinfoTop3(board, snap, hosts);

test('v9 AI 과신 지수 — 무료 19편 중 한도까지 말한 6편 → 과신 13편(68%) · 갱신 13편 · 최대 14.00배', () => {
  assert.equal(index.total, 30);
  assert.equal(index.free, 19);
  assert.equal(index.freeWithLimit, 6);
  assert.equal(index.overconfident, 13);
  assert.equal(index.pct, 68);
  assert.equal(index.renewal, 13);
  assert.equal(index.maxRenewalMultiplier, 14);
  assert.equal(index.zeroListed, 15);
  assert.equal(index.paidZero, 6);
  assert.equal(index.paidMinKrw, 1653);
  assert.equal(index.paidMaxKrw, 20766);
  assert.equal(index.figure, '13/19 (68%)');
  // 과신 = '무료' - ('무료'+GB+한도) — 두 수치는 answerAudit.metrics 원문 카운트
  assert.equal(snap.answerAudit.metrics.free.total, 19);
  assert.equal(snap.answerAudit.metrics.freeGbLimit.total, 6);
});

test('v9 과신 지수 문구 — 한 줄 펀치라인과 상세 줄에 숫자가 모두 들어간다', () => {
  assert.ok(index.headline.includes("'무료'라 답한 AI 답변 19편"));
  assert.ok(index.headline.includes('한도 기준까지 말한 건 6편뿐'));
  assert.ok(index.headline.includes('13편은'));
  assert.ok(index.detail.includes('이번 주 AI 과신 지수 13/19 (68%)'));
  assert.ok(index.detail.includes('1,653원~20,766원'));
  assert.ok(index.detail.includes('14.00배'));
  assert.ok(index.detail.includes('출처: GenRank.com 2026-52주'));
});

test('v9 최악의 무료 오안내 TOP 3 — Render 20,766 · GCP 17,329 · NCP 8,543 (기본 조건 97.7GB)', () => {
  assert.deepEqual(
    cards.map((c) => [c.rank, c.planId, c.hostId, c.baseTotalKrw]),
    [
      [1, 'render-static-hobby', 'render', 20766],
      [2, 'gcp-always-free-e2-micro', 'gcp', 17329],
      [3, 'ncp-micro-g1', 'ncp', 8543],
    ],
  );
  // SNS 떡상(월 20만·390.6GB) 청구액은 부검표 SNS 시나리오와 같은 수
  const sns = board.scenarios.find((s) => s.id === 'sns')!;
  assert.equal(cards[0].snsTotalKrw, sns.topBombs.find((b) => b.planId === 'render-static-hobby')!.totalKrw);
  assert.equal(cards[0].snsTotalKrw, 86424);
  assert.equal(cards[0].includedBandwidthGB, 5);
  assert.equal(cards[0].ceilingVisits, 2560);
  assert.equal(cards[1].ceilingVisits, 512);
  assert.equal(cards[2].ceilingVisits, 10240);
});

test('v9 TOP 3 카드 근거 — AI 언급 편수·GenRank 원문 링크·공식 요금 링크·청구서 한 줄', () => {
  const render = cards[0];
  assert.equal(render.aiMentions, 1);
  assert.ok(render.genrankUrl.startsWith('https://www.genrank.com/ko-kr/e/'));
  assert.ok(render.officialUrl.startsWith('https://render.com'));
  assert.ok(render.claimLine.includes('월 $0 표기') && render.claimLine.includes('정적 사이트 무료') && render.claimLine.includes('AI 답변 1편이 Render 언급'), render.claimLine);
  assert.ok(render.realLine.includes('20,766원'));
  assert.ok(render.realLine.includes('5GB 포함'));
  assert.ok(render.limitLine.includes('2,560회'));
  assert.ok(render.snsLine.includes('86,424원'));
  assert.equal(render.title, 'Render — $0라던 Static Site (Hobby), 이 달 20,766원');

  const gcp = cards[1];
  assert.equal(gcp.aiMentions, 8);
  assert.ok(gcp.realLine.includes('17,329원'));

  const ncp = cards[2];
  assert.equal(ncp.aiMentions, 4);
  assert.ok(ncp.realLine.includes('8,543원'));
});

test('v9 UI 배선 — 최상단 과신 지수·오안내 TOP 3·관심 스택·신선도 위젯이 첫 화면에 있다', () => {
  const home = fs.readFileSync(path.resolve(repo, 'src/pages/index.astro'), 'utf8');
  for (const needle of ['OverconfidenceBar', 'MisinfoTop3', 'WatchPanel', 'FreshnessCheck', 'buildOverconfidenceIndex', 'buildMisinfoTop3', "import '../scripts/runtime'"]) {
    assert.ok(home.includes(needle), needle);
  }
  // 최상단 배치: OverconfidenceBar 가 eyebrow·h1 보다 먼저
  assert.ok(home.indexOf('<OverconfidenceBar') < home.indexOf('<h1'), '과신 지수 바가 h1 보다 먼저');
  assert.ok(home.indexOf('<MisinfoTop3') < home.indexOf('revisit-bar'), 'TOP 3 카드가 다시 오는 이유 바보다 먼저');
  const bar = fs.readFileSync(path.resolve(repo, 'src/components/OverconfidenceBar.astro'), 'utf8');
  for (const needle of ['data-overconfidence', '이번 주 AI 과신 지수', 'overconf-num', 'overconf-headline', 'overconf-detail']) {
    assert.ok(bar.includes(needle), needle);
  }
  const cardsAstro = fs.readFileSync(path.resolve(repo, 'src/components/MisinfoTop3.astro'), 'utf8');
  for (const needle of ['data-misinfo-top3', 'data-misinfo-rank', '최악의 무료 오안내 TOP 3', 'data-watch-toggle', 'GenRank 원문', '공식 요금']) {
    assert.ok(cardsAstro.includes(needle), needle);
  }
  const panel = fs.readFileSync(path.resolve(repo, 'src/components/WatchPanel.astro'), 'utf8');
  for (const needle of ['data-watch-panel', 'data-watch-empty', 'data-watch-list', 'data-watch-summary', 'watch-data', 'WATCH_KEY', '재방문 변동 배지']) {
    assert.ok(panel.includes(needle), needle);
  }
});
