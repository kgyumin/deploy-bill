import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeAll, type Host } from '../src/lib/settle.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const hostsPath = path.resolve(here, '../src/data/hosts.json');
const raw = JSON.parse(fs.readFileSync(hostsPath, 'utf8')) as { checkedAt: string; note: string; hosts: Host[] };
const hosts = raw.hosts;

const NEW_IDS = ['ionos', 'aws', 'gcp', 'azure', 'ncp', 'render', 'railway', 'flyio'];
const OFFICIAL_DOMAIN: Record<string, string> = {
  ionos: 'ionos.com',
  aws: 'aws.amazon.com',
  gcp: 'cloud.google.com',
  azure: 'azure.microsoft.com',
  ncp: 'ncloud.com',
  render: 'render.com',
  railway: 'railway.com',
  flyio: 'fly.io',
};

test('호스팅 20곳 모두 출처 URL·확인일·요금 메모·플랜이 있다', () => {
  assert.equal(hosts.length, 20);
  assert.equal(raw.checkedAt, '2026-12-25');
  const hostIds = new Set<string>();
  const planIds = new Set<string>();
  for (const h of hosts) {
    assert.ok(!hostIds.has(h.id), `중복 호스트 id: ${h.id}`);
    hostIds.add(h.id);
    assert.ok(['verified', 'partial'].includes(h.pricingStatus), `${h.id} pricingStatus=${h.pricingStatus}`);
    assert.ok(typeof h.sourceUrl === 'string' && h.sourceUrl.startsWith('https://'), `${h.id} sourceUrl 없음`);
    assert.match(h.checkedAt ?? '', /^2026-12-(24|25)$/, `${h.id} checkedAt`);
    assert.ok((h.pricingNote ?? '').length > 10, `${h.id} pricingNote 없음`);
    assert.ok(h.plans.length >= 1, `${h.id} 플랜 없음`);
    for (const p of h.plans) {
      assert.ok(!planIds.has(p.id), `중복 플랜 id: ${p.id}`);
      planIds.add(p.id);
    }
  }
});

test('가격 미수집(unverified) 호스팅은 0곳 — 8곳을 공식 요금표로 채웠다', () => {
  const unverified = hosts.filter((h) => h.pricingStatus === 'unverified' || h.plans.length === 0);
  assert.deepEqual(unverified.map((h) => h.id), []);
  for (const id of NEW_IDS) {
    const h = hosts.find((x) => x.id === id)!;
    assert.ok(h, `${id} 없음`);
    assert.equal(h.pricingStatus, 'verified', `${id} 는 verified 여야 함`);
    assert.ok(h.plans.length >= 2, `${id} 플랜이 2개 이상이어야 함`);
    assert.ok((h.sourceUrl ?? '').includes(OFFICIAL_DOMAIN[id]), `${id} 공식 도메인 출처가 아님: ${h.sourceUrl}`);
    assert.equal(h.checkedAt, '2026-12-25', `${id} 확인일`);
  }
});

test('플랜 데이터 무결성 — 단가·한도·통화 타입이 계산기에 넣을 수 있는 형태다', () => {
  const modes = new Set(['metered', 'throttle', 'unmetered', 'unknown']);
  for (const h of hosts) {
    for (const p of h.plans) {
      assert.ok(['USD', 'EUR', 'KRW'].includes(p.currency), `${p.id} currency`);
      assert.ok(Number.isFinite(p.monthly) && p.monthly >= 0, `${p.id} monthly`);
      assert.ok(Number.isFinite(p.setupFee) && p.setupFee >= 0, `${p.id} setupFee`);
      if (p.monthlyRegular != null) assert.ok(p.monthlyRegular > 0, `${p.id} monthlyRegular`);
      assert.ok(modes.has(p.overage.bandwidthMode), `${p.id} bandwidthMode`);
      assert.ok(typeof p.overage.note === 'string' && p.overage.note.length > 0, `${p.id} overage.note`);
      const bw = p.included.bandwidthGB;
      if (bw != null) assert.ok(Number.isFinite(bw) && bw >= 0, `${p.id} included.bandwidthGB`);
      if (p.overage.bandwidthMode === 'metered') {
        assert.ok(bw != null, `${p.id} metered 인데 포함 트래픽이 없음`);
        assert.ok(
          typeof p.overage.bandwidthPerGB === 'number' && p.overage.bandwidthPerGB > 0,
          `${p.id} metered 인데 초과 단가가 없음`,
        );
      } else {
        assert.equal(p.overage.bandwidthPerGB, null, `${p.id} 비-metered 인데 초과 단가가 있음`);
      }
      if ((p.overage.note ?? '').includes('공식 페이지 미기재')) {
        assert.equal(p.overage.bandwidthPerGB, null, `${p.id} 미기재 표기인데 단가가 있음`);
      }
    }
  }
});

test('새로 채운 8곳의 핵심 공개 요금이 데이터에 그대로 들어 있다', () => {
  const plan = (id: string) => hosts.flatMap((h) => h.plans).find((p) => p.id === id)!;
  assert.equal(plan('ionos-essential').monthly, 4);
  assert.equal(plan('ionos-essential').monthlyRegular, 8);
  assert.equal(plan('ionos-plus').monthly, 1);
  assert.equal(plan('aws-lightsail-ipv6-512').monthly, 3.5);
  assert.equal(plan('aws-lightsail-512').monthly, 5);
  assert.equal(plan('aws-lightsail-512').included.bandwidthGB, 1024);
  assert.equal(plan('aws-lightsail-512').overage.bandwidthPerGB, 0.13);
  assert.equal(plan('gcp-always-free-e2-micro').monthly, 0);
  assert.equal(plan('gcp-always-free-e2-micro').included.bandwidthGB, 1);
  assert.equal(plan('gcp-e2-micro-paid').monthly, 6.11);
  assert.equal(plan('azure-swa-free').included.bandwidthGB, 100);
  assert.equal(plan('azure-swa-free').overage.bandwidthMode, 'throttle');
  assert.equal(plan('azure-appservice-b1').monthly, 13.14);
  assert.equal(plan('ncp-micro-g1').monthly, 0);
  assert.equal(plan('ncp-micro-g1').monthlyRegular, 13000);
  assert.equal(plan('ncp-standard-g2').monthly, 85120);
  assert.equal(plan('ncp-standard-g2').overage.bandwidthPerGB, 100);
  assert.equal(plan('render-static-hobby').monthly, 0);
  assert.equal(plan('render-web-7').monthly, 7);
  assert.equal(plan('render-pro-workspace').included.seats, 99);
  assert.equal(plan('railway-free').monthly, 0);
  assert.equal(plan('railway-hobby').monthly, 5);
  assert.equal(plan('railway-pro').included.seats, 99);
  assert.equal(plan('flyio-free').monthly, 0);
  assert.equal(plan('flyio-developer').monthly, 2.19);
  assert.equal(plan('flyio-team').monthly, 250);
  assert.equal(plan('flyio-developer').overage.bandwidthPerGB, 0.04);
});

test('기본 시나리오(5만뷰·2MB)에서 새 8곳도 계산 결과에 들어온다', () => {
  const s = {
    visitsPerMonth: 50000,
    mbPerVisit: 2,
    storageGB: 1,
    needsDb: false,
    teamMembers: 1,
    usdKrw: 1338.19,
    eurKrw: 1428.93,
    cardFeePct: 1.5,
    vatPct: 10,
    priceBasis: 'first' as const,
    includeSetupFirstMonth: true,
  };
  const results = computeAll(hosts, s);
  assert.equal(results.length, hosts.reduce((n, h) => n + h.plans.length, 0));
  assert.equal(results[0].eligible, true);
  const hostIds = new Set(results.map((r) => r.plan.hostId));
  for (const id of NEW_IDS) assert.ok(hostIds.has(id), `${id} 결과 없음`);
  // 무료/유료 플랜이 모두 0원 이상의 숫자로 계산된다
  for (const r of results) assert.ok(Number.isFinite(r.totalKrw) && r.totalKrw >= 0, `${r.plan.id} totalKrw`);
});
