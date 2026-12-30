import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeAll, type Host, type Scenario } from '../src/lib/settle.ts';
import {
  BILLS_KEY,
  MAX_SAVED_BILLS,
  QUARTERLY_ICS_FILENAME,
  appendSavedBill,
  buildQuarterlyIcs,
  createSavedBill,
  describeCurrentVsSaved,
  describeSavedDelta,
  foldIcsLine,
  formatDiffKrw,
  formatSavedAt,
  icsEscape,
  nextQuarterCheckKst,
  parseSavedBills,
  removeSavedBill,
  sanitizeScenario,
} from '../src/lib/bills.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const hosts = (JSON.parse(fs.readFileSync(path.resolve(here, '../src/data/hosts.json'), 'utf8')) as { hosts: Host[] }).hosts;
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
const viral: Scenario = { ...base, visitsPerMonth: 100000 };
const at1 = '2026-12-28T00:05:00.000Z'; // 09:05 KST
const at2 = '2026-12-28T01:30:00.000Z'; // 10:30 KST

test('v6 저장 청구서 — 기본 조건은 무료 0원, 닷홈 무료를 고르면 5,455원', () => {
  const res = computeAll(hosts, base);
  const best = createSavedBill(base, res, undefined, new Date(at1), 'bill-1');
  assert.equal(best.planId, 'cf-pages-free');
  assert.equal(best.totalKrw, 0);
  assert.equal(best.planLabel, 'Cloudflare Pages Free · 정적 무제한');
  assert.equal(best.limitExceeded, 0);
  assert.equal(best.eligible, res.filter((r) => r.eligible).length);
  assert.equal(best.monthlyGB, 97.7);
  assert.equal(best.selfOps, 9);

  const dothome = createSavedBill(base, res, 'dothome-free', new Date(at1), 'bill-2');
  assert.equal(dothome.planId, 'dothome-free');
  assert.equal(dothome.planLabel, 'Dothome 무료 호스팅');
  assert.equal(dothome.totalKrw, 5455);
  assert.equal(dothome.monthlyGB, 97.7);
  assert.equal(dothome.id, 'bill-2');
  assert.equal(dothome.at, at1);
  assert.equal(formatSavedAt(dothome.at), '2026-12-28 09:05 KST');
});

test('v6 이전 저장본과 차액 비교 — 닷홈 무료 5,455원 → 바이럴 11,901원 (+6,446원)', () => {
  const b1 = createSavedBill(base, computeAll(hosts, base), 'dothome-free', new Date(at1), 'bill-1');
  const b2 = createSavedBill(viral, computeAll(hosts, viral), 'dothome-free', new Date(at2), 'bill-2');
  assert.equal(b2.totalKrw, 11901);
  assert.equal(b2.limitExceeded, 3);
  assert.equal(b2.monthlyGB, 195.3);

  const d2 = describeSavedDelta(b1, b2);
  assert.equal(d2.tone, 'more');
  assert.equal(d2.text, '직전 저장본 대비 +6,446원');
  const d1 = describeSavedDelta(null, b1);
  assert.equal(d1.tone, 'first');
  assert.equal(d1.text, '첫 저장본');
  assert.equal(describeSavedDelta(b2, b2).text, '직전 저장본과 차액 0원');
  const other = createSavedBill(viral, computeAll(hosts, viral), 'cf-pages-free', new Date(at2), 'bill-3');
  const dOther = describeSavedDelta(b1, other);
  assert.equal(dOther.tone, 'less');
  assert.match(dOther.text, /^플랜 변경 — Dothome 무료 호스팅 5,455원 → Cloudflare Pages Free · 정적 무제한 0원 \(−5,455원\)$/);
  assert.equal(formatDiffKrw(0), '차액 0원');
  assert.equal(formatDiffKrw(-1000), '−1,000원');
});

test('v6 현재 조건 vs 직전 저장본 — 같은 플랜을 다시 계산해 차액·한도 초과·대역폭 변화 표시', () => {
  const b1 = createSavedBill(base, computeAll(hosts, base), 'dothome-free', new Date(at1), 'bill-1');
  const same = describeCurrentVsSaved(b1, base, computeAll(hosts, base));
  assert.equal(same.tone, 'same');
  assert.ok(same.text.includes('5,455원'));
  assert.ok(same.text.includes('차액 0원'));
  assert.ok(same.text.includes('같은 조건'));

  const cur = describeCurrentVsSaved(b1, viral, computeAll(hosts, viral));
  assert.equal(cur.tone, 'more');
  assert.ok(cur.text.includes('Dothome 무료 호스팅 5,455원'));
  assert.ok(cur.text.includes('11,901원'));
  assert.ok(cur.text.includes('+6,446원'));
  assert.ok(cur.text.includes('무료 한도 초과 0곳 → 3곳'));
  assert.ok(cur.text.includes('월 대역폭 97.7GB → 195.3GB'));
  assert.ok(cur.text.includes('조건 변경됨'));
  assert.ok(cur.text.includes('2026-12-28 09:05 KST'));

  // 무료 한도 안이던 GitHub Pages가 바이럴 조건에서 차단되는 경우
  const gh = createSavedBill(base, computeAll(hosts, base), 'gh-pages-free', new Date(at1), 'bill-gh');
  assert.equal(gh.totalKrw, 0);
  const blocked = describeCurrentVsSaved(gh, viral, computeAll(hosts, viral));
  assert.equal(blocked.tone, 'blocked');
  assert.ok(blocked.text.includes('무료 한도 초과로 차단'));
  assert.ok(blocked.text.includes('무료 한도 초과 0곳 → 3곳'));
});

test('v6 저장본 보관 — 최대 10개, 삭제, 깨진 localStorage 값은 버림', () => {
  let list = [] as ReturnType<typeof createSavedBill>[];
  for (let i = 0; i < 12; i++) {
    list = appendSavedBill(list, createSavedBill(base, computeAll(hosts, base), 'dothome-free', new Date(Date.parse(at1) + i * 60000), `bill-${i}`));
  }
  assert.equal(MAX_SAVED_BILLS, 10);
  assert.equal(list.length, 10);
  assert.equal(list[0].id, 'bill-2');
  assert.equal(list[9].id, 'bill-11');
  const after = removeSavedBill(list, 'bill-5');
  assert.equal(after.length, 9);
  assert.ok(!after.some((b) => b.id === 'bill-5'));

  // 저장 → parse 왕복
  const raw = JSON.stringify(list);
  const parsed = parseSavedBills(raw, base);
  assert.equal(parsed.length, 10);
  assert.deepEqual(parsed[0], list[0]);
  assert.deepEqual(parsed[9].scenario, sanitizeScenario(base));

  assert.deepEqual(parseSavedBills(null, base), []);
  assert.deepEqual(parseSavedBills('{not json', base), []);
  assert.deepEqual(parseSavedBills('{"a":1}', base), []);
  const mixed = JSON.stringify([{ at: 'nope' }, { scenario: base }, { at: at1, scenario: { ...base, visitsPerMonth: -5 }, totalKrw: 'x' }]);
  const safe = parseSavedBills(mixed, base);
  assert.equal(safe.length, 1);
  const fixed = safe[0];
  assert.equal(fixed.at, at1);
  assert.equal(fixed.scenario.visitsPerMonth, 0);
  assert.equal(fixed.totalKrw, null);
  assert.equal(fixed.planId, null);
  assert.equal(fixed.planLabel, '—');
  assert.equal(parseSavedBills(JSON.stringify([...list, ...list]), base).length, 10);
  assert.equal(BILLS_KEY, 'deploy-bill:bills:v1');
});

test('v6 분기 점검 .ics — 다음 분기 첫 월요일 09:00 KST, 3개월 반복, 저장 조건·예상 금액이 메모에', () => {
  assert.deepEqual(nextQuarterCheckKst(new Date('2026-12-27T23:00:00Z')), { y: 2027, m: 1, d: 4 });
  assert.deepEqual(nextQuarterCheckKst(new Date('2027-01-05T00:00:00Z')), { y: 2027, m: 4, d: 5 });
  assert.deepEqual(nextQuarterCheckKst(new Date('2027-04-05T00:00:00Z')), { y: 2027, m: 7, d: 5 });

  const bill = createSavedBill(viral, computeAll(hosts, viral), 'dothome-free', new Date(at2), 'bill-2');
  const shareUrl = 'https://kgyumin.github.io/deploy-bill/calc/?v=100000&mb=2&st=1&tm=1&db=0&cf=1.5&vat=1&b=first&setup=1';
  const ics = buildQuarterlyIcs(bill, { shareUrl, siteUrl: 'https://kgyumin.github.io/deploy-bill/', now: new Date('2026-12-27T23:00:00Z') });

  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.includes('\r\nBEGIN:VEVENT\r\n'));
  assert.ok(ics.includes('\r\nEND:VEVENT\r\n'));
  assert.ok(ics.includes('DTSTART;TZID=Asia/Seoul:20270104T090000'));
  assert.ok(ics.includes('DTEND;TZID=Asia/Seoul:20270104T093000'));
  assert.ok(ics.includes('RRULE:FREQ=MONTHLY;INTERVAL=3;BYDAY=1MO'));
  assert.ok(ics.includes('SUMMARY:호스팅 요금 분기 점검 — 배포 전 청구서'));
  assert.ok(ics.includes('DTSTAMP:20261227T230000Z'));
  assert.ok(ics.includes('UID:deploy-bill-quarterly-20261227T230000Z-bill-2@kgyumin.github.io'));
  assert.ok(ics.includes('URL:https://kgyumin.github.io/deploy-bill/calc/?v=100000'));

  // 줄을 펼쳐 DESCRIPTION 내용 확인 — 저장 조건·예상 금액·출처·비수집 안내
  const unfolded = ics.replace(/\r\n /g, '');
  for (const needle of [
    'DESCRIPTION:배포 전 청구서 (Deploy Bill) — 분기별 호스팅 요금 점검\\n',
    '저장한 조건 (2026-12-28 10:30 KST): 월 방문 100\\,000회 × 2MB = 195.3GB',
    '스토리지 1GB · DB 없음 · 팀원 1명 · 첫 결제 · 부가세 10% · 카드 1.5%',
    '예상 월 청구액: 11\\,901원 (Dothome 무료 호스팅) · 무료 한도 초과 3곳 · 직접 할 보안 10개/12',
    '다시 계산: https://kgyumin.github.io/deploy-bill/calc/?v=100000',
    '출처: GenRank.com',
    '이메일·연락처를 서버로 보내지 않습니다.',
  ]) {
    assert.ok(unfolded.includes(needle), needle);
  }
  assert.ok(unfolded.includes('100\\,000회'), '쉼표 이스케이프');
  assert.ok(unfolded.includes('11\\,901원'), '쉼표 이스케이프(금액)');

  // 모든 줄이 75옥텟 이하 + CRLF만 사용
  const lines = ics.split('\r\n').filter((l, i, arr) => i < arr.length - 1);
  const enc = new TextEncoder();
  for (const line of lines) {
    assert.ok(enc.encode(line).length <= 75, `줄이 75옥텟 초과: ${line}`);
    assert.ok(!/\r|\n/.test(line), '줄 안에 개행 없음');
  }
  assert.equal(QUARTERLY_ICS_FILENAME, 'deploy-bill-quarterly-reminder.ics');
  assert.equal(icsEscape('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
  const folded = foldIcsLine(`X:${'가나다라마바사아자차'.repeat(8)}`);
  assert.ok(folded.includes('\r\n '));
  for (const line of folded.split('\r\n')) assert.ok(enc.encode(line).length <= 75);
  assert.equal(folded.replace(/\r\n /g, ''), `X:${'가나다라마바사아자차'.repeat(8)}`);
});

test('v6 UI 배선 — 저장함 마크업·스크립트·홈 첫 화면 대상 문장', () => {
  const calc = fs.readFileSync(path.resolve(here, '../src/components/Calculator.astro'), 'utf8');
  for (const needle of ['data-bill-save', 'id="save-bill"', 'id="download-ics"', 'id="clear-bills"', 'data-save-plan', 'id="saved-bills"', 'id="save-compare"', 'id="save-feedback"', 'showSave']) {
    assert.ok(calc.includes(needle), needle);
  }
  const calcScript = fs.readFileSync(path.resolve(here, '../src/scripts/calc.ts'), 'utf8');
  for (const needle of ['BILLS_KEY', 'buildQuarterlyIcs', 'QUARTERLY_ICS_FILENAME', 'parseSavedBills', 'describeSavedDelta', 'describeCurrentVsSaved', 'renderSaved']) {
    assert.ok(calcScript.includes(needle), needle);
  }
  const home = fs.readFileSync(path.resolve(here, '../src/pages/index.astro'), 'utf8');
  for (const needle of ['1인 개발자·예비 창업자', '바이럴 스트레스 테스트', 'showSave', '/traffic/viral-100k/', '참고 · AI 답변 30편 해부']) {
    assert.ok(home.includes(needle), needle);
  }
  const calcPage = fs.readFileSync(path.resolve(here, '../src/pages/calc.astro'), 'utf8');
  assert.ok(calcPage.includes('persist showSave'));
  // 실측 보드 순서 — 주간 변동·반전 지수 먼저, 30편 키워드 집계는 참고 블록
  const colsAt = home.indexOf('class="proof-cols"');
  const blockAt = home.indexOf('class="proof-block"');
  assert.ok(colsAt > 0 && blockAt > colsAt, '주간 변동·반전 지수가 AI 답변 30편 해부보다 먼저');
});

test('v6 README 상단·데이터 섹션 — GenRank API v2 경로 표와 Authorization: Bearer 직접 명시', () => {
  const readme = fs.readFileSync(path.resolve(here, '../README.md'), 'utf8');
  const top = readme.split('\n').slice(0, 135).join('\n');
  for (const needle of [
    'Authorization: Bearer <GENRANK_API_KEY>',
    'https://www.genrank.com/api/v2',
    '/runs?weeks=8',
    '/methodology',
    '/categories/services-hosting/rankings?limit=100',
    '/categories/services-hosting/history?weeks=9&top=15',
    '/questions/{slug}/results',
    '/questions/{slug}/history?weeks=9',
  ]) {
    assert.ok(top.includes(needle), `README 상단 누락: ${needle}`);
  }
  const dataSection = readme.slice(readme.indexOf('## 3. 데이터 구조와 주간 갱신'), readme.indexOf('## 4.'));
  assert.ok(dataSection.includes('Authorization: Bearer <GENRANK_API_KEY>'));
  assert.ok(dataSection.includes('/categories/services-hosting/history?weeks=9&top=15'));
});
