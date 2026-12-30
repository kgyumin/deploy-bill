import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeAll, type Host, type Scenario } from '../src/lib/settle.ts';
import { createSavedBill } from '../src/lib/bills.ts';
import {
  AUTOPSY_SCENARIOS,
  analyzeAutopsyBoard,
  autopsyDef,
  autopsyFields,
  autopsyShareQuery,
  scenarioForAutopsy,
  type AutopsyOutcome,
} from '../src/lib/autopsy.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const hostsJson = JSON.parse(fs.readFileSync(path.resolve(here, '../src/data/hosts.json'), 'utf8')) as { hosts: Host[]; checkedAt: string };
const hosts = hostsJson.hosts;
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
const byId = (id: string): AutopsyOutcome => board.scenarios.find((s) => s.id === id)!;

test('v8 원클릭 시나리오 4개 — 개인 블로그(1만)·사이드 오픈(5만)·SNS 떡상(20만)·HN/커뮤니티 1면(50만)', () => {
  assert.deepEqual(
    AUTOPSY_SCENARIOS.map((s) => [s.id, s.label, s.visitsShort, s.visitsPerMonth, s.mbPerVisit]),
    [
      ['blog', '개인 블로그', '1만', 10000, 2],
      ['side', '사이드 오픈', '5만', 50000, 2],
      ['sns', 'SNS 떡상', '20만', 200000, 2],
      ['hn', 'HN/커뮤니티 1면', '50만', 500000, 2],
    ],
  );
  assert.equal(autopsyDef('sns').visitsPerMonth, 200000);
  assert.equal(autopsyDef('nope').id, 'side');
  assert.deepEqual(
    AUTOPSY_SCENARIOS.map((s) => autopsyShareQuery(s)),
    ['scenario=blog&v=10000&mb=2', 'scenario=side&v=50000&mb=2', 'scenario=sns&v=200000&mb=2', 'scenario=hn&v=500000&mb=2'],
  );
  assert.equal(scenarioForAutopsy(autopsyDef('hn'), base).visitsPerMonth, 500000);
  assert.equal(board.scenarios.length, 4);
});

test('v8 API 배지 — GenRank API v2 apiSynced:true · 호출 경로 11종 · 응답 19회 · 원문 30편 × 플랜 55개(20곳)', () => {
  assert.equal(board.api.apiSynced, true);
  assert.equal(board.api.callPaths, 11);
  assert.equal(board.api.calls, 19);
  assert.equal(board.api.totalAnswers, 30);
  assert.equal(board.api.questionCount, 5);
  assert.equal(board.api.plans, 55);
  assert.equal(board.api.hosts, 20);
  assert.equal(board.api.edition, '2026-52');
  assert.equal(board.api.measuredAt, '2026-12-20');
  assert.equal(board.api.methodology, 'v7.2');
  assert.equal(board.api.pricingCheckedAt, '2026-12-24~25');
});

test('v8 개인 블로그(1만·19.5GB) — 청구서 폭탄 GCP 3,322원, 유료 4개, 차단 0곳', () => {
  const o = byId('blog');
  assert.equal(o.bandwidthGB, 19.5);
  assert.equal(o.bestPlanId, 'cf-pages-free');
  assert.equal(o.bestTotalKrw, 0);
  assert.equal(o.bomb?.planId, 'gcp-always-free-e2-micro');
  assert.equal(o.bomb?.totalKrw, 3322);
  assert.equal(o.paidZeroCount, 4);
  assert.equal(o.paidZeroMinKrw, 299);
  assert.equal(o.paidZeroMaxKrw, 3322);
  assert.equal(o.blockedCount, 0);
  assert.equal(autopsyFields(o).bombAmount, '3,322원');
  assert.ok(autopsyFields(o).blockedLine.startsWith('0곳 차단'));
});

test('v8 사이드 오픈(5만·97.7GB) — 기본 조건: Render 20,766원 최대, 유료 6개(1,653~20,766원), 차단 0곳', () => {
  const o = byId('side');
  assert.equal(o.bandwidthGB, 97.7);
  assert.equal(o.bomb?.planId, 'render-static-hobby');
  assert.equal(o.bomb?.totalKrw, 20766);
  assert.equal(o.paidZeroCount, 6);
  assert.equal(o.paidZeroMinKrw, 1653);
  assert.equal(o.paidZeroMaxKrw, 20766);
  assert.equal(o.blockedCount, 0);
  assert.deepEqual(
    o.topBombs.map((b) => [b.hostId, b.totalKrw]),
    [
      ['render', 20766],
      ['gcp', 17329],
      ['ncp', 8543],
    ],
  );
  assert.equal(autopsyFields(o).paidLine, '월 $0 표기 15개 중 6개 유료 · 최대 20,766원');
});

test('v8 SNS 떡상(20만·390.6GB) — Render 86,424원, 유료 8개, 차단 3곳(→ Vercel Pro 95,015원)', () => {
  const o = byId('sns');
  assert.equal(o.bandwidthGB, 390.6);
  assert.equal(o.bomb?.planId, 'render-static-hobby');
  assert.equal(o.bomb?.totalKrw, 86424);
  assert.equal(o.paidZeroCount, 8);
  assert.equal(o.paidZeroMinKrw, 19162);
  assert.equal(o.paidZeroMaxKrw, 86424);
  assert.equal(o.blockedCount, 3);
  assert.deepEqual(o.blockedNames, ['Vercel Hobby', 'GitHub Pages (Free)', 'Azure Static Web Apps Free']);
  assert.deepEqual(
    o.blockedNext.map((b) => [b.hostId, b.nextPlanName, b.nextTotalKrw]),
    [
      ['vercel', 'Vercel Pro', 95015],
      ['azure', 'Azure App Service F1 Free (Linux)', 52106],
    ],
  );
  assert.equal(o.limitExceeded, 3);
  assert.equal(o.eligibleCount, 52);
  const f = autopsyFields(o);
  assert.equal(f.bombAmount, '86,424원');
  assert.equal(f.blockedLine, '3곳 차단 — Vercel Hobby · GitHub Pages (Free) · Azure Static Web Apps Free → Vercel Pro 95,015원');
  assert.ok(o.verdict.includes('86,424원') && o.verdict.includes('Cloudflare Pages'));
});

test('v8 HN/커뮤니티 1면(50만·976.6GB) — Render 217,741원, 차단 3곳, Vercel Pro 226,331원', () => {
  const o = byId('hn');
  assert.equal(o.bandwidthGB, 976.6);
  assert.equal(o.bomb?.totalKrw, 217741);
  assert.equal(o.paidZeroCount, 8);
  assert.equal(o.blockedCount, 3);
  assert.equal(o.blockedNext.find((b) => b.hostId === 'vercel')?.nextTotalKrw, 226331);
  assert.equal(autopsyFields(o).bombAmount, '217,741원');
  assert.ok(autopsyFields(o).blockedLine.includes('→ Vercel Pro 226,331원'));
});

test('v8 A면·B면 — AI 1위 Cafe24 167.4(이 조건 495원~) vs 실제 0원 Cloudflare Pages Free · 한도 종료 TOP3 · 갱신 14.00배', () => {
  for (const o of board.scenarios) {
    assert.equal(o.aiTopName, 'Cafe24');
    assert.equal(o.aiTopScore, 167.4);
    assert.equal(o.aiTopRank, 1);
    assert.equal(o.aiTopCostKrw, 495);
    assert.equal(o.aiTopEntityUrl, 'https://www.genrank.com/ko-kr/e/cafe24');
    assert.equal(o.aiFree, 19);
    assert.equal(o.aiRenewal, 13);
    assert.equal(o.aiTotal, 30);
    assert.equal(o.bestPlanId, 'cf-pages-free');
    assert.equal(o.bestTotalKrw, 0);
    assert.equal(o.bestStamp, '정적 무제한');
    assert.equal(o.bestSelfOps, 9);
    assert.equal(o.bestOfficialUrl, 'https://developers.cloudflare.com/pages/functions/pricing/');
    assert.deepEqual(o.cliffTop3.map((c) => c.ceilingVisits), [512, 2560, 7680]);
    assert.equal(autopsyFields(o).cliffLine, 'GCP 512회 · Render 2,560회 · 닷홈 7,680회');
    assert.equal(o.renewal?.planId, 'ionos-plus');
    assert.equal(o.renewal?.multiplier.toFixed(2), '14.00');
    assert.equal(o.renewal?.firstTotalKrw, 1494);
    assert.equal(o.renewal?.renewalTotalKrw, 20918);
    assert.ok(autopsyFields(o).renewalLine.includes('IONOS Plus $1→$14 · 14.00배 (1,494원→20,918원)'));
    assert.ok(autopsyFields(o).officialLabel.endsWith('↗'));
  }
});

test('v8 교차 부검 3행 — 무료 19/30 · 갱신 13/30 · 정적 3·1·0, 각 행에 GenRank 원문 인라인 링크와 측정 주', () => {
  assert.deepEqual(board.cross.map((r) => r.id), ['free', 'renewal', 'static']);
  assert.deepEqual(board.cross.map((r) => r.figure), ['19/30', '13/30', '3·1·0']);

  const [free, renewal, stat] = board.cross;
  assert.ok(free.aiText.includes('30편 중 19편'));
  assert.ok(free.realText.includes('1,653원~20,766원'));
  assert.ok(free.realDetail.includes('Render 20,766원'));
  assert.ok(free.realDetail.includes('GCP 17,329원') && free.realDetail.includes('닷홈 5,455원'));
  assert.ok(free.genrankLinks.some((l) => l.url === 'https://www.genrank.com/ko-kr/q/hosting-best-general-2'));

  assert.ok(renewal.aiText.includes('30편 중 13편'));
  assert.ok(renewal.realText.includes('14.00배') && renewal.realText.includes('20,918원'));
  assert.ok(renewal.genrankLinks.some((l) => l.url === 'https://www.genrank.com/ko-kr/q/web-hosting-providers-ko'));
  assert.ok(renewal.realDetail.some((d) => d.includes('Hostinger Unlimited 4.26배')));

  assert.ok(stat.aiText.includes('Cloudflare Pages 3편') && stat.aiText.includes('GitHub Pages 1편') && stat.aiText.includes('Vercel 0편'));
  assert.ok(stat.aiText.includes('Cloudflare 35.5(17위)') && stat.aiText.includes('Vercel 18(27위)') && stat.aiText.includes('50위 밖'));
  assert.ok(stat.realText.includes('95,015원') && stat.realText.includes('226,331원'));
  assert.ok(stat.genrankLinks.some((l) => l.url === 'https://www.genrank.com/ko-kr/c/services-hosting'));
  assert.ok(stat.genrankLinks.some((l) => l.url === 'https://www.genrank.com/ko-kr/e/cloudflare-2'));
  assert.ok(stat.genrankLinks.some((l) => l.url === 'https://www.genrank.com/ko-kr/e/vercel-2'));

  for (const row of board.cross) {
    assert.ok(row.genrankLinks.length >= 2, row.id);
    assert.ok(row.genrankLinks.every((l) => l.url.startsWith('https://www.genrank.com/')), row.id);
    assert.ok(row.internalLinks.length >= 1 && row.internalLinks.every((l) => l.href.startsWith('/')), row.id);
    assert.equal(row.measured, '2026-52주 · 2026-12-20 측정 · 출처: GenRank.com');
    if (row.quote) assert.ok(row.quote.text.length > 0 && row.quote.text.length <= 100, `${row.id} 인용 ${row.quote.text.length}자`);
  }
});

test('v8 저장함 요약 — createSavedBill 결과와 같은 플랜·금액·차단 수(첫 화면 「저장함에 보관」)', () => {
  for (const def of AUTOPSY_SCENARIOS) {
    const o = board.scenarios.find((s) => s.id === def.id)!;
    const scn = scenarioForAutopsy(def, base);
    const bill = createSavedBill(scn, computeAll(hosts, scn), 'cf-pages-free', new Date('2026-12-30T08:00:00Z'), 'x');
    assert.equal(o.saved.planId, bill.planId);
    assert.equal(o.saved.planLabel, bill.planLabel);
    assert.equal(o.saved.totalKrw, bill.totalKrw);
    assert.equal(o.saved.limitExceeded, bill.limitExceeded);
    assert.equal(o.saved.eligible, bill.eligible);
    assert.equal(o.saved.selfOps, bill.selfOps);
    assert.equal(o.saved.monthlyGB, bill.monthlyGB);
  }
});

test('v8 UI 배선 — 부검표 히어로 컴포넌트·스크립트·첫 화면·GenRank 인라인 링크', () => {
  const hero = fs.readFileSync(path.resolve(repo, 'src/components/AutopsyHero.astro'), 'utf8');
  for (const needle of [
    'role="tablist"',
    'data-autopsy-tab',
    'data-autopsy-receipt',
    '청구서 부검표',
    'BILL AUTOPSY',
    'AI 말 믿고 올렸다가 터진 청구서',
    '바로 실행하기',
    'id="autopsy-png"',
    'id="autopsy-share"',
    'id="autopsy-official"',
    'id="autopsy-save"',
    'id="autopsy-ics"',
    'GenRank API v2',
    'apiSynced',
    '호출 경로',
    'AI 답변 {api.totalAnswers}편 × 실제 요금표',
    '교차 부검',
    'data-cross-row',
    'data-autopsy-field="bombAmount"',
    '출처: GenRank.com',
    'GenRank 원문',
  ]) {
    assert.ok(hero.includes(needle), needle);
  }
  const script = fs.readFileSync(path.resolve(repo, 'src/scripts/autopsy.ts'), 'utf8');
  for (const needle of ['drawAutopsyCard', '1080', '1350', 'deploy-bill-autopsy-', 'lastExport', 'deploy-bill:bills-changed', 'buildQuarterlyIcs', 'QUARTERLY_ICS_FILENAME', 'scenario=', 'replaceState']) {
    assert.ok(script.includes(needle), needle);
  }
  const home = fs.readFileSync(path.resolve(repo, 'src/pages/index.astro'), 'utf8');
  for (const needle of [
    'AutopsyHero',
    'analyzeAutopsyBoard',
    'AI 말 믿고 올렸다가 터진 청구서',
    '첫 배포 전날 밤, 트래픽 터지면 얼마 나올까?',
    'detail-calc',
    'revisit-bar',
    'GenRank 원문',
    'genrankQuestionUrl',
    'showSave',
  ]) {
    assert.ok(home.includes(needle), needle);
  }
  // 주요 GenRank 원문 인라인 링크가 홈에 여러 곳(hero cross는 컴포넌트, 홈은 discovery/proof/질문/호스팅)
  const linkCount = (home.match(/target="_blank" rel="noopener">[^<]*GenRank[^<]*↗|<a href=\{genrank[^>]*>[^<]*↗/g) || []).length;
  assert.ok(linkCount >= 12, `GenRank 원문 인라인 링크 ${linkCount}개`);
});

test('v8 주간 자동 갱신 워크플로 — 매주 월 07:00 KST(cron 0 22 * * 0) · workflow_dispatch · secrets.GENRANK_API_KEY · 테스트·빌드·gh-pages 배포', () => {
  const candidates = [
    path.resolve(repo, '.github/workflows/weekly-genrank-sync.yml'),
    path.resolve(repo, '.github/workflows-template/weekly-genrank-sync.yml'),
  ];
  const file = candidates.find((p) => fs.existsSync(p));
  assert.ok(file, 'weekly-genrank-sync.yml 존재');
  const yml = fs.readFileSync(file!, 'utf8');
  for (const needle of ["cron: '0 22 * * 0'", 'workflow_dispatch', 'secrets.GENRANK_API_KEY', 'scripts/fetch_genrank.mjs', 'npm test', 'npm run build', 'gh-pages', 'contents: write']) {
    assert.ok(yml.includes(needle), needle);
  }
  assert.ok(!/grk_[A-Za-z0-9]{6,}/.test(yml), '워크플로에 API 키 값 없음');
});

test('v8 보드 전체 JSON 직렬화 가능(클라이언트 #autopsy-data로 전달)', () => {
  const trimmed = {
    meta: board.meta,
    api: board.api,
    scenarios: board.scenarios,
    ai: { free: board.ai.free, renewal: board.ai.renewal, staticPlatforms: board.ai.staticPlatforms },
  };
  const parsed = JSON.parse(JSON.stringify(trimmed));
  assert.equal(parsed.scenarios.length, 4);
  assert.equal(parsed.scenarios.find((s: AutopsyOutcome) => s.id === 'sns').bomb.totalKrw, 86424);
  assert.equal(parsed.api.callPaths, 11);
});
