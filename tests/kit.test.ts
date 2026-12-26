import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeScenarioQuery, decodeScenarioQuery, sanitize } from '../src/scripts/calc.ts';
import { buildMarkdownReport, reportFileName } from '../src/lib/report.ts';
import { kitSnippets, githubPagesKit } from '../src/lib/kit-snippets.ts';
import { computeAll, type Host, type Scenario } from '../src/lib/settle.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const hosts = (JSON.parse(fs.readFileSync(path.resolve(here, '../src/data/hosts.json'), 'utf8')) as { hosts: Host[] }).hosts;
const fx = JSON.parse(fs.readFileSync(path.resolve(here, '../src/data/fx.json'), 'utf8'));
const ops = JSON.parse(fs.readFileSync(path.resolve(here, '../src/data/ops-checklist.json'), 'utf8'));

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

test('조건 공유 쿼리 — 인코딩/복원 왕복과 기본값', () => {
  const q = encodeScenarioQuery(base);
  assert.equal(q, 'v=50000&mb=2&st=1&tm=1&db=0&cf=1.5&vat=1&b=first&setup=1');
  const back = decodeScenarioQuery(`?${q}`, { ...base, visitsPerMonth: 1 })!;
  assert.deepEqual(back, sanitize(base));

  const viral = decodeScenarioQuery('?v=100000&mb=2&st=1&tm=1&db=0&cf=1.5&vat=1&b=first&setup=1', base)!;
  assert.equal(viral.visitsPerMonth, 100000);

  const renew = decodeScenarioQuery('?b=renewal&vat=0&db=1&tm=5&setup=0&st=20', base)!;
  assert.equal(renew.priceBasis, 'renewal');
  assert.equal(renew.vatPct, 0);
  assert.equal(renew.needsDb, true);
  assert.equal(renew.teamMembers, 5);
  assert.equal(renew.includeSetupFirstMonth, false);
  assert.equal(renew.storageGB, 20);

  assert.equal(decodeScenarioQuery('', base), null);
  assert.equal(decodeScenarioQuery('?utm_source=x', base), null);
});

test('결재 보고서 .md — 기본 조건에서 최저 플랜·상위 5개·남은 보안 리스크 포함', () => {
  const results = computeAll(hosts, base);
  const md = buildMarkdownReport({
    scenario: base,
    results,
    edition: '2026-52',
    measuredAt: '2026-12-20',
    methodology: 'v7.2',
    generatedAt: '2026-12-26 21:00',
    siteUrl: 'https://kgyumin.github.io/deploy-bill/',
    opsChecked: [1, 2],
    opsItems: ops.items.map((it: { id: number; title: string; riskLevel: string; weight: number }) => ({
      id: it.id,
      title: it.title,
      riskLevel: it.riskLevel,
      weight: it.weight,
    })),
  });
  assert.ok(md.startsWith('# 배포 전 청구서 — 결재·공유 보고서'));
  assert.ok(md.includes('출처: GenRank.com'));
  assert.ok(md.includes('2026-52주'));
  assert.ok(md.includes('월 방문자 수 | 50,000회/월'));
  assert.ok(md.includes('97.7GB'));
  assert.ok(md.includes('Cloudflare Pages · Free'));
  assert.ok(md.includes('0원'));
  assert.ok(md.includes('상위 5개 적합 플랜'));
  assert.ok(md.includes('확인한 항목: 2 / 12'));
  assert.ok(md.includes('남은 항목: 10개'));
  assert.ok(!md.includes('undefined'));
  // 상위 5개 행 수
  const rows = md.split('\n').filter((l) => /^\| \d+ \| /.test(l));
  assert.equal(rows.length, 5);
});

test('보고서 파일명은 KST 날짜 기준', () => {
  assert.equal(reportFileName(new Date('2026-12-26T12:00:00Z')), 'deploy-bill-20261226.md');
  assert.equal(reportFileName(new Date('2026-12-26T16:00:00Z')), 'deploy-bill-20261227.md');
});

test('보안 헤더 스니펫 4종 — 필수 헤더와 GitHub Pages 제약 명시', () => {
  assert.deepEqual(
    kitSnippets.map((s) => s.fileName),
    ['vercel.json', '_headers', 'netlify.toml', 'nginx-security-headers.conf'],
  );
  for (const s of kitSnippets) {
    for (const header of ['Strict-Transport-Security', 'X-Content-Type-Options', 'Referrer-Policy', 'X-Frame-Options', 'Permissions-Policy', 'Content-Security-Policy']) {
      assert.ok(s.snippet.includes(header), `${s.fileName} ${header}`);
    }
    assert.ok(!/grk_/.test(s.snippet));
  }
  const vercel = kitSnippets.find((s) => s.fileName === 'vercel.json')!;
  assert.doesNotThrow(() => JSON.parse(vercel.snippet));
  assert.ok(githubPagesKit.summary.includes('바꿀 수 없습니다'));
  assert.ok(githubPagesKit.options.length >= 3);
  assert.ok(githubPagesKit.options.some((o) => o.includes('Cloudflare')));
});
