import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeAnswer, computeAnswerAudit, makeExcerpt, METRIC_DEFS, OPS_SECURITY_RE, stripBlog } from '../scripts/audit-rules.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const snap = JSON.parse(fs.readFileSync(path.resolve(here, '../src/data/snapshot-2026-52.json'), 'utf8'));
const audit = snap.answerAudit;

test('키워드 규칙: 무료 + 100GB + 넘으면 → 조합 지표가 모두 참', () => {
  const flags = analyzeAnswer('Cloudflare Pages 무료 플랜은 대역폭 100GB까지이고, 트래픽 한도를 넘으면 과금됩니다.');
  assert.equal(flags.free, true);
  assert.equal(flags.gbNumber, true);
  assert.equal(flags.trafficLimit, true);
  assert.equal(flags.freeAndGb, true);
  assert.equal(flags.freeGbLimit, true);
  assert.equal(flags.gbWithOverage, true);
});

test("'블로그'의 '로그'는 로그 보관으로 오탐하지 않는다", () => {
  assert.equal(OPS_SECURITY_RE.test(stripBlog('내 블로그를 웹 호스팅에 올리세요')), false);
  assert.equal(analyzeAnswer('내 블로그를 웹 호스팅에 올리세요').opsSecurity, false);
  assert.equal(analyzeAnswer('접근 로그 보관과 방화벽 설정을 확인하세요').opsSecurity, true);
  assert.equal(analyzeAnswer('2FA를 켜고 모니터링을 붙이세요').opsSecurity, true);
  assert.equal(analyzeAnswer('서버를 롤백할 수 있게 배포하세요').opsSecurity, true);
  // '블로그'가 있어도 다른 보안 키워드가 있으면 잡는다
  assert.equal(analyzeAnswer('블로그에 방화벽 이야기를 적었습니다').opsSecurity, true);
});

test('GB 숫자·본문 브랜드·요금 키워드 규칙', () => {
  const f = analyzeAnswer('Vercel과 GitHub Pages, Cloudflare Pages는 무료 티어가 있고 월 100기가 트래픽에 갱신 가격이 따로 있습니다. 환율과 부가세도 확인하세요.');
  assert.equal(f.vercelInText, true);
  assert.equal(f.githubPagesInText, true);
  assert.equal(f.cloudflarePagesInText, true);
  assert.equal(f.netlifyInText, false);
  assert.equal(f.freeTier, true);
  assert.equal(f.renewal, true);
  assert.equal(f.fxRate, true);
  assert.equal(f.vat, true);
  assert.equal(f.gbNumber, true); // 100기가
});

test('근거 인용은 ≤100자로 다듬고 마크다운 링크 장식을 제거한다', () => {
  const long = `${'앞 내용 '.repeat(40)}**무료 플랜**은 [여기](https://example.com/a/b)에서 100GB 트래픽 한도를 넘으면 차단됩니다. ${'뒤 내용 '.repeat(40)}`;
  const ex = makeExcerpt(long, /넘으면/);
  assert.ok(ex.length <= 100, `excerpt length ${ex.length}`);
  assert.ok(!ex.includes(']('), 'markdown link leaked');
  assert.ok(ex.includes('넘으면'));
});

test('스냅샷 answerAudit — 핵심 4수(19·8·2·1)와 원문 미저장', () => {
  assert.equal(audit.totalAnswers, 30);
  assert.equal(audit.questionCount, 5);
  assert.equal(audit.metrics.free.total, 19);
  assert.equal(audit.metrics.freeAndGb.total, 8);
  assert.equal(audit.metrics.gbWithOverage.total, 2);
  assert.equal(audit.metrics.opsSecurity.total, 1);
  assert.equal(audit.metrics.vercelInText.total, 0);
  assert.equal(audit.metrics.netlifyInText.total, 0);
  assert.equal(audit.metrics.githubPagesInText.total, 1);
  assert.equal(audit.metrics.cloudflarePagesInText.total, 3);
  assert.equal(audit.metrics.trafficLimit.total, 16);
  assert.equal(audit.metrics.gbNumber.total, 9);
  assert.equal(audit.metrics.freeAndLimit.total, 14);
  assert.equal(audit.metrics.freeGbLimit.total, 6);
  assert.equal(audit.metrics.fxRate.total, 1);
  assert.equal(audit.metrics.vat.total, 1);
  assert.equal(audit.metrics.httpsSslTls.total, 12);
  assert.equal(audit.metrics.backup.total, 7);
  assert.equal(audit.metrics.freeTier.total, 12);
  assert.equal(audit.metrics.renewal.total, 13);
});

test('스냅샷 answerAudit — 질문별 답변 6편·합계 일치·근거 인용 ≤100자·response_text 키 없음', () => {
  const slugs = ['hosting-best-general-2', 'hosting-best-general-3', 'web-hosting-providers-ko', 'hosting-choose-general', 'hosting-best-general'];
  let sum = 0;
  for (const slug of slugs) {
    const q = audit.perQuestion[slug];
    assert.ok(q, slug);
    assert.equal(q.answers, 6, `${slug} answers`);
    sum += q.answers;
    assert.equal(audit.metrics.free.per[slug], q.metrics.free ?? 0);
  }
  assert.equal(sum, audit.totalAnswers);
  assert.ok(audit.evidence.length >= 6);
  for (const e of audit.evidence) {
    assert.ok(e.excerpt.length > 0 && e.excerpt.length <= 100, `${e.metric} excerpt ${e.excerpt.length}`);
    assert.ok(slugs.includes(e.questionSlug));
  }
  assert.ok(!/"response_text"\s*:/.test(JSON.stringify(audit)), 'response_text key must not exist');
  assert.equal(audit.subKeywords.firewall.total, 1);
  assert.equal(audit.subKeywords.patch.total, 1);
  assert.equal(audit.subKeywords.twoFactor.total, 1);
  assert.equal(audit.subKeywords.monitoring.total, 0);
  assert.equal(audit.subKeywords.rollback.total, 0);
});

test('computeAnswerAudit — 합성 응답 2편으로 파생 카운트와 인용 생성', () => {
  const payloads = [
    {
      slug: 'q1',
      title: '질문1',
      results: {
        models: [{ model_id: 'openai/gpt-6-luna', name: 'GPT-6 Luna', weight: 0.25 }],
        responses: [
          { model_id: 'openai/gpt-6-luna', status: 'ok', response_text: '무료 플랜은 100GB 트래픽 한도를 넘으면 차단됩니다.' },
          { model_id: 'openai/gpt-6-luna', status: 'error', response_text: '무료 100GB 무료 무료' },
        ],
      },
    },
  ];
  const out = computeAnswerAudit(payloads, { labelOf: (id, name) => ({ service: 'ChatGPT', model: name }) });
  assert.equal(out.totalAnswers, 1); // status != ok 제외
  assert.equal(out.metrics.free.total, 1);
  assert.equal(out.metrics.freeGbLimit.total, 1);
  assert.equal(out.metrics.gbWithOverage.total, 1);
  assert.equal(out.evidence.find((e) => e.metric === 'free').service, 'ChatGPT');
  assert.ok(out.evidence.every((e) => e.excerpt.length <= 100));
  // 지표 정의 수는 고정
  assert.equal(METRIC_DEFS.length, 18);
});
