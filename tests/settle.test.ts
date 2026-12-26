import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bandwidthGB,
  fxMultiplier,
  computePlan,
  computeAll,
  trafficCeilingVisits,
  compareAtTraffic,
  selfOpsCount,
  formatKrw,
  type HostPlan,
  type Scenario,
  type HostType,
} from '../src/lib/settle.ts';

const base: Scenario = {
  visitsPerMonth: 50000,
  mbPerVisit: 2,
  storageGB: 1,
  needsDb: false,
  teamMembers: 1,
  usdKrw: 1338.19,
  eurKrw: 1428.93,
  cardFeePct: 1.5,
  vatPct: 10,
  priceBasis: 'first',
  includeSetupFirstMonth: true,
};

function mkPlan(over: Partial<HostPlan> = {}): HostPlan {
  return {
    id: 'test-plan',
    name: 'Test',
    currency: 'KRW',
    monthly: 0,
    setupFee: 0,
    included: { bandwidthGB: null, requestsPerMonth: null, storageGB: null, db: true, seats: 1 },
    overage: { bandwidthMode: 'unmetered', bandwidthPerGB: null, note: 'test' },
    notes: [],
    hostId: 'test-host',
    hostName: 'TestHost',
    hostType: 'shared-hosting',
    pricingStatus: 'verified',
    sourceUrl: null,
    ...over,
  };
}

test('월 대역폭: 5만 회 × 2MB = 97.66GB (1GB=1024MB)', () => {
  assert.equal(bandwidthGB(50000, 2).toFixed(4), '97.6563');
});

test('환율 배율: USD에만 카드 해외이용 수수료가 붙는다', () => {
  assert.equal(Number(fxMultiplier('USD', base).toFixed(4)), Number((1338.19 * 1.015).toFixed(4)));
  assert.equal(Number(fxMultiplier('EUR', base).toFixed(4)), Number((1428.93 * 1.015).toFixed(4)));
  assert.equal(fxMultiplier('KRW', base), 1);
  assert.equal(fxMultiplier('USD', { ...base, cardFeePct: 0 }), 1338.19);
});

test('닷홈 무료(15GB) — 5만 회·2MB에서 초과 82.66GB × 60원 + 부가세 10%', () => {
  const plan = mkPlan({
    id: 'dothome-free',
    currency: 'KRW',
    monthly: 0,
    included: { bandwidthGB: 15, requestsPerMonth: null, storageGB: 0.5, db: true, seats: 1 },
    overage: { bandwidthMode: 'metered', bandwidthPerGB: 60, note: '트래픽 추가 50GB/3,000원' },
  });
  const r = computePlan(plan, base);
  assert.equal(Number(r.overageGB.toFixed(3)), Number((97.65625 - 15).toFixed(3)));
  assert.equal(r.overageKrw, 4959); // 82.65625 × 60 = 4959.375 → 반올림 4959
  assert.equal(r.vatKrw, 496);
  assert.equal(r.totalKrw, 5455);
  assert.equal(r.eligible, true);
});

test('무료 한도 안이면 초과 요금 0원, 한도를 넘으면 과금 또는 차단', () => {
  const metered = mkPlan({
    monthly: 0,
    included: { bandwidthGB: 100, requestsPerMonth: null, storageGB: null, db: true, seats: 1 },
    overage: { bandwidthMode: 'metered', bandwidthPerGB: 60, note: 'm' },
  });
  assert.equal(computePlan(metered, base).overageKrw, 0);

  const throttle = mkPlan({
    id: 'gh',
    monthly: 0,
    included: { bandwidthGB: 100, requestsPerMonth: null, storageGB: 1, db: false, seats: 1 },
    overage: { bandwidthMode: 'throttle', bandwidthPerGB: null, note: '소프트 한도' },
  });
  const ok = computePlan(throttle, base);
  assert.equal(ok.eligible, true);
  assert.equal(ok.totalKrw, 0);

  const over = computePlan(throttle, { ...base, visitsPerMonth: 52000 });
  assert.deepEqual(over.flags, ['limit-exceeded']);
  assert.equal(over.eligible, false);
  assert.equal(over.totalKrw, 0);
});

test('Vercel Pro — $20, 카드 수수료 1.5%, 부가세 10%, 100GB 초과분 $0.15/GB', () => {
  const pro = mkPlan({
    id: 'vercel-pro',
    currency: 'USD',
    monthly: 20,
    monthlyRegular: 25,
    included: { bandwidthGB: 100, requestsPerMonth: 1000000, storageGB: 1, db: false, seats: 1 },
    overage: { bandwidthMode: 'metered', bandwidthPerGB: 0.15, note: 'Fast Data Transfer $0.15/GB' },
    hostType: 'static-paas',
  });
  const r = computePlan(pro, base);
  assert.equal(r.baseKrw, 27165); // 20 × 1338.19 × 1.015 = 27165.257
  assert.equal(r.vatKrw, 2717);
  assert.equal(r.totalKrw, 29882);

  const heavy = computePlan(pro, { ...base, visitsPerMonth: 100000000, mbPerVisit: 2 }); // ~195,312GB
  assert.ok(heavy.overageGB > 195000);
  assert.ok(heavy.overageKrw > 0);

  const renewal = computePlan(pro, { ...base, priceBasis: 'renewal' });
  assert.equal(renewal.baseKrw, Math.round(25 * 1338.19 * 1.015));
});

test('첫 달 설치비 포함/제외 — 닷홈 1.5G(900원, 설치비 5,000원)', () => {
  const plan = mkPlan({
    currency: 'KRW',
    monthly: 900,
    setupFee: 5000,
    included: { bandwidthGB: 90, requestsPerMonth: null, storageGB: 1.5, db: true, seats: 1 },
    overage: { bandwidthMode: 'metered', bandwidthPerGB: 60, note: 'm' },
  });
  const first = computePlan(plan, { ...base, visitsPerMonth: 40000 }); // 78.1GB < 90GB
  assert.equal(first.subtotalKrw, 5900);
  assert.equal(first.vatKrw, 590);
  assert.equal(first.totalKrw, 6490);

  const later = computePlan(plan, { ...base, visitsPerMonth: 40000, includeSetupFirstMonth: false });
  assert.equal(later.subtotalKrw, 900);
  assert.equal(later.totalKrw, 990);
});

test('Hostinger 48개월 선불가 vs 갱신가', () => {
  const plan = mkPlan({
    currency: 'USD',
    monthly: 2.99,
    monthlyRegular: 10.99,
    included: { bandwidthGB: null, requestsPerMonth: null, storageGB: 20, db: true, seats: 1 },
    overage: { bandwidthMode: 'unmetered', bandwidthPerGB: null, note: 'fair use' },
    hostType: 'shared-hosting',
  });
  const first = computePlan(plan, base);
  const renewal = computePlan(plan, { ...base, priceBasis: 'renewal' });
  assert.equal(first.baseKrw, Math.round(2.99 * 1338.19 * 1.015));
  assert.equal(renewal.baseKrw, Math.round(10.99 * 1338.19 * 1.015));
  assert.ok(renewal.totalKrw > first.totalKrw * 3);
});

test('무료 한도가 끝나는 월 방문 수', () => {
  const d = mkPlan({ included: { bandwidthGB: 15, requestsPerMonth: null, storageGB: 0.5, db: true, seats: 1 } });
  assert.equal(trafficCeilingVisits(d, 2), 7680);
  const gh = mkPlan({ included: { bandwidthGB: 100, requestsPerMonth: null, storageGB: 1, db: false, seats: 1 } });
  assert.equal(trafficCeilingVisits(gh, 2), 51200);
  assert.equal(trafficCeilingVisits(mkPlan({ included: { bandwidthGB: null, requestsPerMonth: null, storageGB: null, db: true, seats: 1 } }), 2), null);
});

test('DB 없음·좌석 초과·스토리지 초과 플래그', () => {
  const vercelHobby = mkPlan({
    hostType: 'static-paas',
    included: { bandwidthGB: 100, requestsPerMonth: 1000000, storageGB: null, db: false, seats: 1 },
  });
  assert.ok(computePlan(vercelHobby, { ...base, needsDb: true }).flags.includes('no-db'));

  const dothomeFree = mkPlan({ included: { bandwidthGB: 15, requestsPerMonth: null, storageGB: 0.5, db: true, seats: 1 } });
  const seat = computePlan(dothomeFree, { ...base, teamMembers: 5 });
  assert.ok(seat.flags.includes('seat-over'));
  const storage = computePlan(dothomeFree, { ...base, storageGB: 2 });
  assert.ok(storage.flags.includes('storage-over'));
});

test('초과 단가가 공개되지 않은 플랜은 금액을 지어내지 않고 플래그만 붙인다', () => {
  const gabia = mkPlan({
    currency: 'KRW',
    monthly: 4950,
    setupFee: 11000,
    included: { bandwidthGB: 30, requestsPerMonth: null, storageGB: 1, db: true, seats: 1 },
    overage: { bandwidthMode: 'unknown', bandwidthPerGB: null, note: '미공개' },
  });
  const r = computePlan(gabia, base);
  assert.equal(r.overageKrw, 0);
  assert.ok(r.flags.includes('overage-unknown'));
  assert.equal(r.subtotalKrw, 15950);
  assert.equal(r.vatKrw, 1595);
  assert.equal(r.totalKrw, 17545);
});

test('부가세 토글과 금액 표기', () => {
  const paid = mkPlan({ currency: 'KRW', monthly: 10000 });
  assert.equal(computePlan(paid, base).totalKrw, 11000);
  assert.equal(computePlan(paid, { ...base, vatPct: 0 }).totalKrw, 10000);
  assert.equal(formatKrw(139700), '139,700원');
});

test('호스팅 유형별 직접 해야 할 보안 항목 수', () => {
  const expected: Record<HostType, number> = {
    'static-paas': 9,
    'managed-paas': 9,
    'shared-hosting': 10,
    vps: 12,
    'cloud-major': 12,
  };
  for (const [type, n] of Object.entries(expected)) {
    assert.equal(selfOpsCount(type as HostType), n);
  }
});

test('computeAll 정렬: 적합 플랜이 먼저, 총액 오름차순', () => {
  const hosts = [
    {
      id: 'h1',
      name: 'H1',
      type: 'vps' as HostType,
      brandId: null,
      entitySlug: null,
      website: '',
      tagline: '',
      fit: '',
      cautions: [],
      marks: [],
      pricingStatus: 'verified' as const,
      sourceUrl: null,
      checkedAt: null,
      plans: [
        mkPlan({ id: 'paid', currency: 'KRW', monthly: 5000, hostId: 'h1', hostName: 'H1', hostType: 'vps' }),
        mkPlan({
          id: 'throttled',
          currency: 'KRW',
          monthly: 0,
          included: { bandwidthGB: 10, requestsPerMonth: null, storageGB: null, db: true, seats: 1 },
          overage: { bandwidthMode: 'throttle', bandwidthPerGB: null, note: 't' },
          hostId: 'h1',
          hostName: 'H1',
          hostType: 'vps',
        }),
      ],
    },
    {
      id: 'h2',
      name: 'H2',
      type: 'static-paas' as HostType,
      brandId: null,
      entitySlug: null,
      website: '',
      tagline: '',
      fit: '',
      cautions: [],
      marks: [],
      pricingStatus: 'verified' as const,
      sourceUrl: null,
      checkedAt: null,
      plans: [
        mkPlan({
          id: 'free',
          currency: 'KRW',
          monthly: 0,
          included: { bandwidthGB: null, requestsPerMonth: null, storageGB: null, db: true, seats: 1 },
          overage: { bandwidthMode: 'unmetered', bandwidthPerGB: null, note: 'u' },
          hostId: 'h2',
          hostName: 'H2',
          hostType: 'static-paas',
        }),
      ],
    },
  ];
  const results = computeAll(hosts, base);
  assert.equal(results[0].plan.id, 'free');
  assert.equal(results[0].eligible, true);
  assert.equal(results[1].plan.id, 'paid');
  assert.equal(results[2].plan.id, 'throttled');
  assert.equal(results[2].eligible, false);
});

test('트래픽이 늘 때 우열이 뒤집히는지 (GitHub Pages 100GB vs Cloudflare Pages 정적 무제한)', () => {
  const gh = mkPlan({
    id: 'gh',
    currency: 'KRW',
    monthly: 0,
    included: { bandwidthGB: 100, requestsPerMonth: null, storageGB: 1, db: false, seats: 1 },
    overage: { bandwidthMode: 'throttle', bandwidthPerGB: null, note: '소프트 한도' },
    hostType: 'static-paas',
  });
  const cf = mkPlan({
    id: 'cf',
    currency: 'KRW',
    monthly: 0,
    included: { bandwidthGB: null, requestsPerMonth: null, storageGB: null, db: false, seats: 1 },
    overage: { bandwidthMode: 'unmetered', bandwidthPerGB: null, note: '무제한' },
    hostType: 'static-paas',
  });
  const rows = compareAtTraffic(gh, cf, base, [50000, 100000]);
  assert.equal(rows[0].winner, 'tie');
  assert.equal(rows[1].winner, 'b');
  assert.equal(rows[1].aTotal, 0); // 차단형은 과금이 아니라 사용 제한
});

test('같은 0원이면 트래픽 무제한(unmetered) 플랜을 먼저 정렬한다', () => {
  const host = {
    id: 'h-eq',
    name: 'H-eq',
    type: 'static-paas' as HostType,
    brandId: null,
    entitySlug: null,
    website: '',
    tagline: '',
    fit: '',
    cautions: [],
    marks: [],
    pricingStatus: 'verified' as const,
    sourceUrl: null,
    checkedAt: null,
    plans: [
      mkPlan({
        id: 'a-throttle',
        currency: 'KRW',
        monthly: 0,
        included: { bandwidthGB: 100, requestsPerMonth: null, storageGB: 1, db: true, seats: 1 },
        overage: { bandwidthMode: 'throttle', bandwidthPerGB: null, note: 't' },
        hostId: 'h-eq',
        hostName: 'H-eq',
        hostType: 'static-paas',
      }),
      mkPlan({
        id: 'z-unmetered',
        currency: 'KRW',
        monthly: 0,
        included: { bandwidthGB: null, requestsPerMonth: null, storageGB: null, db: true, seats: 1 },
        overage: { bandwidthMode: 'unmetered', bandwidthPerGB: null, note: 'u' },
        hostId: 'h-eq',
        hostName: 'H-eq',
        hostType: 'static-paas',
      }),
    ],
  };
  const results = computeAll([host], base);
  assert.equal(results[0].totalKrw, 0);
  assert.equal(results[1].totalKrw, 0);
  assert.equal(results[0].plan.id, 'z-unmetered');
  assert.equal(results[1].plan.id, 'a-throttle');
});
