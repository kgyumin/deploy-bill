import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeAll, bandwidthGB, type Host, type Scenario } from '../src/lib/settle.ts';
import { computeReversal, AI_RANK_OUTSIDE, reversalLabel, aiRankLabel } from '../src/lib/reversal.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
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

const board = computeReversal(hosts, base, snap);
const row = (b: typeof board, id: string) => b.rows.find((r) => r.hostId === id)!;

test('반전 지수 기본 조건 — GitHub Pages +47, Vercel +19, Gabia −17, Cafe24 −8', () => {
  const gh = row(board, 'github-pages');
  assert.equal(gh.aiRank, null);
  assert.equal(gh.aiRankUsed, AI_RANK_OUTSIDE);
  assert.equal(gh.billRank, 4);
  assert.equal(gh.totalKrw, 0);
  assert.equal(gh.reversal, 47);

  const v = row(board, 'vercel');
  assert.equal(v.aiRank, 27);
  assert.equal(v.billRank, 8);
  assert.equal(v.totalKrw, 0);
  assert.equal(v.reversal, 19);
  assert.equal(v.tieCount, 8);
  assert.equal(v.tieIndex, 8);

  const g = row(board, 'gabia');
  assert.equal(g.aiRank, 2);
  assert.equal(g.billRank, 19);
  assert.equal(g.totalKrw, 17545);
  assert.equal(g.reversal, -17);
  assert.equal(g.annualKrw, 17545 * 12);

  const c = row(board, 'cafe24');
  assert.equal(c.aiRank, 1);
  assert.equal(c.billRank, 9);
  assert.equal(c.totalKrw, 495);
  assert.equal(c.reversal, -8);
  assert.equal(c.pricingStatus, 'partial');
});

test('반전 지수 기본 조건 — 저평가·과대평가 순서와 1년 환산', () => {
  const under = board.undervalued.slice(0, 6).map((r) => [r.hostId, r.reversal]);
  assert.deepEqual(under, [
    ['github-pages', 47],
    ['railway', 37],
    ['flyio', 26],
    ['netlify', 23],
    ['vercel', 19],
    ['cloudflare', 14],
  ]);
  const over = board.overvalued.slice(0, 6).map((r) => [r.hostId, r.reversal]);
  assert.deepEqual(over, [
    ['gabia', -17],
    ['gcp', -13],
    ['hostinger', -10],
    ['cafe24', -8],
    ['dothome', -6],
    ['digitalocean', -6],
  ]);
  assert.equal(row(board, 'flyio').annualKrw, 1653 * 12);
  assert.equal(row(board, 'railway').annualKrw, 0);
  assert.equal(board.zeroTieCount, 8);
  assert.equal(board.rows.length, 20);
  // 청구액 순위는 1..20 고유
  assert.deepEqual(board.rows.map((r) => r.billRank).sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
});

test('바이럴 10만 방문·195.3GB — 차단 3곳, Railway +34, Netlify +25, Cloudflare +15, Oracle +11, Gabia −13', () => {
  assert.equal(bandwidthGB(100000, 2).toFixed(1), '195.3');
  const results = computeAll(hosts, viral);
  const blocked = results.filter((r) => r.flags.includes('limit-exceeded')).map((r) => `${r.plan.hostName} ${r.plan.name}`).sort();
  assert.deepEqual(blocked, ['Azure Static Web Apps Free', 'GitHub Pages GitHub Pages (Free)', 'Vercel Hobby'].sort());

  const cf = results.find((r) => r.plan.id === 'cf-pages-free')!;
  assert.equal(cf.totalKrw, 0);
  assert.equal(cf.eligible, true);
  const dothomeFree = results.find((r) => r.plan.id === 'dothome-free')!;
  assert.equal(dothomeFree.totalKrw, 11901);
  assert.equal(Number(dothomeFree.overageGB.toFixed(1)), 180.3);
  const dothome5g = results.find((r) => r.plan.id === 'dothome-5g')!;
  assert.equal(dothome5g.totalKrw, 10450);

  const vb = computeReversal(hosts, viral, snap);
  const vrow = (id: string) => vb.rows.find((r) => r.hostId === id)!;
  assert.equal(vrow('railway').reversal, 34);
  assert.equal(vrow('railway').billRank, 10);
  assert.equal(vrow('railway').totalKrw, 7120);
  assert.equal(vrow('netlify').reversal, 25);
  assert.equal(vrow('netlify').billRank, 3);
  assert.equal(vrow('cloudflare').reversal, 15);
  assert.equal(vrow('cloudflare').billRank, 2);
  assert.equal(vrow('oracle').reversal, 11);
  assert.equal(vrow('oracle').billRank, 4);
  assert.equal(vrow('oracle').totalKrw, 0);
  assert.equal(vrow('gabia').reversal, -13);
  assert.equal(vrow('gcp').reversal, -12);
  assert.equal(vrow('azure').reversal, -7);
  assert.equal(vrow('dothome').reversal, -5);
  assert.equal(vrow('vercel').billRank, 19);
  assert.equal(vrow('vercel').totalKrw, 51242);
});

test('반전 표기 helper', () => {
  assert.equal(reversalLabel(47), '+47');
  assert.equal(reversalLabel(-17), '-17');
  assert.equal(aiRankLabel(null), '50위 밖');
  assert.equal(aiRankLabel(27), '27위');
});
