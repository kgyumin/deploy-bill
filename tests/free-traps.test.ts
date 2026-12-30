import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeAll, type Host, type Scenario } from '../src/lib/settle.ts';
import {
  CLEAN_ZERO_TERMS,
  FREE_TRAP_LABELS,
  aiCrossCheck,
  analyzeFreeTraps,
  formatMultiplier,
  hostCorpus,
  mentionHostId,
} from '../src/lib/free-traps.ts';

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
const viral: Scenario = { ...base, visitsPerMonth: 100000 };
const board = analyzeFreeTraps(hosts, base, viral);
const ai = aiCrossCheck(snap, hosts);

test('v7 월 $0 표기 플랜 — 15개(13개 사업자) 중 기본 조건(97.7GB) 실제 0원 9개, 6개는 1,653~20,766원', () => {
  assert.equal(board.zeroListCount, 15);
  assert.equal(board.zeroListHostCount, 13);
  assert.equal(board.rows.length, 15);
  assert.equal(board.zeroAtBaseCount, 9);
  assert.deepEqual(
    board.paidAtBase.map((r) => [r.planId, r.baseTotalKrw]),
    [
      ['render-static-hobby', 20766],
      ['render-web-free', 20766],
      ['gcp-always-free-e2-micro', 17329],
      ['ncp-micro-g1', 8543],
      ['dothome-free', 5455],
      ['flyio-free', 1653],
    ],
  );
  // 여섯 번째로 싼 유료 청구서가 1,653원, 가장 비싼 무료 표기가 20,766원
  assert.equal(board.paidAtBase[board.paidAtBase.length - 1].baseTotalKrw, 1653);
  assert.equal(board.paidAtBase[0].baseTotalKrw, 20766);
});

test('v7 조건 없는 0원 4곳 — 공개 약관까지 보면 상업·기간 제한 표기 없는 곳은 Cloudflare Pages 1곳', () => {
  assert.deepEqual(
    board.cleanZeroAtBase.map((r) => r.planId).sort(),
    ['azure-appservice-f1', 'cf-pages-free', 'gh-pages-free', 'vercel-hobby'],
  );
  assert.deepEqual(board.cleanZeroLimited.map((r) => r.planId).sort(), ['azure-appservice-f1', 'gh-pages-free', 'vercel-hobby']);
  assert.deepEqual(board.cleanZeroUnconditional.map((r) => r.planId), ['cf-pages-free']);
  assert.equal(board.rows.find((r) => r.planId === 'cf-pages-free')?.termsLimited, false);
  assert.equal(board.rows.find((r) => r.planId === 'gh-pages-free')?.termsLimited, true);
});

test('v7 무료 한도가 끝나는 지점 TOP 3 — GCP 512회 → Render 2,560회 → 닷홈 무료 7,680회', () => {
  assert.equal(board.cliffs.length, 11);
  assert.deepEqual(
    board.topCliffs.map((r) => [r.planId, r.ceilingVisits, r.baseTotalKrw]),
    [
      ['gcp-always-free-e2-micro', 512, 17329],
      ['render-static-hobby', 2560, 20766],
      ['dothome-free', 7680, 5455],
    ],
  );
  // 같은 사업자(Render Static·Web 5GB)는 한 줄로 묶음
  assert.equal(board.cliffs.filter((r) => r.planId.startsWith('render-') && r.ceilingVisits === 2560).length, 2);
  assert.equal(board.rows.find((r) => r.planId === 'cf-pages-free')?.ceilingVisits, null);
  // 100GB 그룹은 51,200회에서 끝
  assert.deepEqual(
    board.cliffs.filter((r) => r.ceilingVisits === 51200).map((r) => r.planId).sort(),
    ['azure-appservice-f1', 'azure-swa-free', 'gh-pages-free', 'railway-free', 'vercel-hobby'],
  );
});

test('v7 바이럴 195.3GB — 3곳 차단, 무료 표기 플랜 6곳의 청구서', () => {
  const byId = new Map(board.rows.map((r) => [r.planId, r]));
  assert.deepEqual(
    board.rows.filter((r) => r.blockedAtViral).map((r) => r.planId).sort(),
    ['azure-swa-free', 'gh-pages-free', 'vercel-hobby'],
  );
  assert.equal(byId.get('gcp-always-free-e2-micro')?.viralTotalKrw, 34838);
  assert.equal(byId.get('render-static-hobby')?.viralTotalKrw, 42651);
  assert.equal(byId.get('dothome-free')?.viralTotalKrw, 11901);
  assert.equal(byId.get('ncp-micro-g1')?.viralTotalKrw, 19284);
  assert.equal(byId.get('azure-appservice-f1')?.viralTotalKrw, 17089);
  assert.equal(byId.get('railway-free')?.viralTotalKrw, 7120);
  assert.equal(byId.get('flyio-free')?.viralTotalKrw, 7489);
  assert.equal(byId.get('cf-pages-free')?.viralTotalKrw, 0);
  assert.equal(byId.get('cf-pages-free')?.blockedAtViral, false);
});

test('v7 갱신가 반전 — IONOS Plus 14.00배, Hostinger 4.26/3.68/3.25배, NCP Micro-g1 첫 1년 0→13,000원', () => {
  assert.equal(board.renewalJumps.length, 9);
  assert.deepEqual(
    board.renewalJumps.slice(0, 4).map((r) => [r.planId, r.firstTotalKrw, r.renewalTotalKrw, Number(r.multiplier.toFixed(2))]),
    [
      ['ionos-plus', 1494, 20918, 14],
      ['hostinger-unlimited', 5961, 25385, 4.26],
      ['hostinger-premium', 4467, 16420, 3.68],
      ['hostinger-pro', 11938, 38831, 3.25],
    ],
  );
  const ncp = board.renewalJumps.find((r) => r.planId === 'ncp-micro-g1')!;
  assert.equal(ncp.monthlyFirst, 0);
  assert.equal(ncp.monthlyRegular, 13000);
  assert.equal(ncp.firstTotalKrw, 8543);
  assert.equal(ncp.renewalTotalKrw, 22843);
  assert.equal(formatMultiplier(14), '14.00배');
  assert.equal(board.renewalJumps.find((r) => r.planId === 'vercel-pro')?.renewalTotalKrw, 37353);
});

test('v7 팀원 5명 반전 — 55개 중 51개 좌석 초과, 좌석 무제한 4개·최저 29,882원 · 요청 수 명시 4개', () => {
  assert.equal(board.seatJump.teamMembers, 5);
  assert.equal(board.seatJump.totalPlans, 55);
  assert.equal(board.seatJump.seatOver, 51);
  assert.equal(board.seatJump.seatOk, 4);
  assert.equal(board.seatJump.cheapestSeatOkKrw, 29882);
  assert.deepEqual(board.seatJump.cheapestSeatOkNames.sort(), ['Netlify Pro', 'Railway Pro']);
  assert.deepEqual(
    board.seatJump.seatOkPlans.map((p) => [p.planId, p.totalKrw]),
    [
      ['netlify-pro', 29882],
      ['railway-pro', 29882],
      ['render-pro-workspace', 53636],
      ['flyio-team', 373523],
    ],
  );
  assert.deepEqual(
    board.requestLimits.map((p) => [p.planId, p.requestsPerMonth]),
    [
      ['vercel-hobby', 1000000],
      ['vercel-pro', 1000000],
      ['cf-pages-free', 3000000],
      ['cf-workers-paid', 10000000],
    ],
  );
});

test('v7 AI 답변 30편 교차 — 무료 19/30 · 갱신 13/30 · 정적 무료 4곳의 본문·브랜드 언급과 순위', () => {
  assert.equal(ai.totalAnswers, 30);
  assert.equal(ai.free, 19);
  assert.equal(ai.freeAndGb, 8);
  assert.equal(ai.gbWithOverage, 2);
  assert.equal(ai.renewal, 13);
  assert.deepEqual(
    ai.topMentions.map((m) => [m.hostId, m.count]),
    [
      ['cafe24', 14],
      ['gabia', 12],
      ['aws', 9],
      ['hostinger', 9],
      ['dothome', 8],
      ['gcp', 8],
    ],
  );
  assert.deepEqual(
    ai.staticPlatforms.map((p) => [p.hostId, p.inTextAnswers, p.mentionCount, p.categoryRank]),
    [
      ['cloudflare', 3, 3, 17],
      ['github-pages', 1, 0, null],
      ['vercel', 0, 0, 27],
      ['netlify', 0, 0, 28],
    ],
  );
  assert.deepEqual(
    ai.categoryRanks.map((c) => [c.hostId, c.rank, c.score]),
    [
      ['cafe24', 1, 167.4],
      ['gabia', 2, 138.6],
      ['hostinger', 3, 124.2],
      ['cloudflare', 17, 35.5],
      ['vercel', 27, 18],
      ['github-pages', null, null],
    ],
  );
  // 클라우드 브랜드 언급(Cloudflare)은 Cloudflare Pages 호스트로 매핑, Cloudflare Registrar는 제외
  assert.equal(mentionHostId(hosts, 'Cloudflare'), 'cloudflare');
  assert.equal(mentionHostId(hosts, 'Cloudflare Registrar'), null);
  assert.equal(mentionHostId(hosts, 'Vercel'), 'vercel');
});

test('v7 공식 조건 라벨 15개·약관 라벨 4개 — 모두 hosts.json 원문 문장에서 옮겼다', () => {
  assert.equal(Object.keys(FREE_TRAP_LABELS).length, 15);
  for (const [planId, t] of Object.entries(FREE_TRAP_LABELS)) {
    const host = hosts.find((h) => h.plans.some((p) => p.id === planId));
    assert.ok(host, `호스트 없음: ${planId}`);
    const corpus = hostCorpus(host!);
    for (const ev of t.evidence) assert.ok(corpus.includes(ev), `${planId} 원문 누락: ${ev}`);
    assert.ok(t.label.length > 0);
  }
  for (const [planId, t] of Object.entries(CLEAN_ZERO_TERMS)) {
    const host = hosts.find((h) => h.plans.some((p) => p.id === planId))!;
    const corpus = hostCorpus(host);
    for (const ev of t.evidence) assert.ok(corpus.includes(ev), `${planId} 약관 원문 누락: ${ev}`);
  }
  // 월 $0 플랜 전부에 라벨이 있다
  for (const r of board.rows) assert.ok(FREE_TRAP_LABELS[r.planId], `라벨 누락: ${r.planId}`);
});

test('v7 UI 배선 — 첫 화면 v7 발견·다시 오는 이유 바·/free-traps/ 페이지·내비·OG', () => {
  const home = fs.readFileSync(path.resolve(repo, 'src/pages/index.astro'), 'utf8');
  for (const needle of [
    'v7 무료 함정',
    '월 $0 표기',
    '무료 한도가 끝나는 첫 지점 TOP 3',
    '갱신 반전',
    'discovery-subhead',
    '/free-traps/',
    'showRevisit',
    '바이럴 스트레스 테스트',
  ]) {
    assert.ok(home.includes(needle), needle);
  }
  const calc = fs.readFileSync(path.resolve(repo, 'src/components/Calculator.astro'), 'utf8');
  for (const needle of ['revisit-bar', '다시 오는 이유', '내 조건·청구서 저장함', '분기별 요금 점검 .ics', '주간 요금 변동', 'showRevisit']) {
    assert.ok(calc.includes(needle), needle);
  }
  const page = fs.readFileSync(path.resolve(repo, 'src/pages/free-traps.astro'), 'utf8');
  for (const needle of ['무료 함정', 'board.rows.map', 'board.cliffs.map', 'board.renewalJumps.map', 'ai.staticPlatforms.map', 'top3', '출처: GenRank.com']) {
    assert.ok(page.includes(needle), needle);
  }
  const baseLayout = fs.readFileSync(path.resolve(repo, 'src/layouts/Base.astro'), 'utf8');
  assert.ok(baseLayout.includes("url('/free-traps/')"));
  const og = fs.readFileSync(path.resolve(repo, 'src/pages/og/[slug].png.ts'), 'utf8');
  assert.ok(og.includes("slug: 'free-traps'"));
  const verify = fs.readFileSync(path.resolve(repo, 'scripts/verify.mjs'), 'utf8');
  assert.ok(verify.includes("'free-traps/index.html'"));
});

test('v7→v8 README 최상단 — 실제 screens/ v8 이미지 8장·디자인 실측 표·3줄 로컬 실행이 바로 렌더링된다', () => {
  const readme = fs.readFileSync(path.resolve(repo, 'README.md'), 'utf8');
  const top = readme.split('\n').slice(0, 140).join('\n');
  // 이미지 8장이 상대 경로 screens/ 로 들어가고 파일이 실제 존재
  for (const img of [
    'screens/mobile-390-home.png',
    'screens/mobile-390-autopsy-sns.png',
    'screens/mobile-390-cross.png',
    'screens/mobile-390-png.png',
    'screens/desktop-1440-home.png',
    'screens/desktop-1440-autopsy-sns.png',
    'screens/desktop-1440-cross.png',
    'screens/desktop-1440-png.png',
  ]) {
    assert.ok(top.includes(`](${img})`), `README 상단 이미지 링크 누락: ${img}`);
    assert.ok(fs.existsSync(path.resolve(repo, img)), `이미지 파일 없음: ${img}`);
  }
  assert.ok(top.includes('디자인 실측 한눈에'));
  for (const needle of ['#f4f1e8', '#1a1d1c', '#0f6b4f', '#8c2f1f', 'IBM Plex', '11px', '44px', '가로 넘침 0', '콘솔']) {
    assert.ok(top.includes(needle), `디자인 실측 표 누락: ${needle}`);
  }
  for (const needle of ['3줄 로컬 실행', 'git clone https://github.com/kgyumin/deploy-bill.git', 'npm install', 'npm test', 'npm run build', 'npm run dev']) {
    assert.ok(top.includes(needle), `로컬 실행 안내 누락: ${needle}`);
  }
});
