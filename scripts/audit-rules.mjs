/**
 * 「AI 답변 30편 해부」 파생 집계 규칙 — 순수 모듈(부수 효과 없음)
 *
 * GenRank API v2 `/questions/{slug}/results`의 응답 원문(response_text)에서
 * 키워드 기준 카운트만 남기고 원문 전체는 저장하지 않습니다.
 * 스냅샷에는 파생 카운트 + ≤100자 짧은 근거 인용만 들어갑니다.
 *
 * 이 파일은 scripts/fetch_genrank.mjs(주간 수집)와 tests/audit.test.ts(규칙 고정)가 함께 씁니다.
 */

export const AUDIT_RULE_VERSION = 'audit-v1';

/** 근거 인용 최대 길이(문자) — 원문 재배포 금지 가드레일 */
export const MAX_EXCERPT_CHARS = 100;

/**
 * 지표 정의 — 각 지표는 '답변 한 편'에 대해 참/거짓을 판정합니다.
 * 조합 지표(freeAndGb 등)는 개별 지표의 판정을 AND로 묶습니다.
 */
export const METRIC_DEFS = [
  { id: 'free', label: "'무료'를 말한 답변", short: '무료', test: (t) => /무료|\bfree\b/i.test(t) },
  { id: 'trafficLimit', label: '한도·초과·트래픽을 말한 답변', short: '한도/초과/트래픽', test: (t) => /한도|초과|트래픽|limit|overage|bandwidth/i.test(t) },
  { id: 'gbNumber', label: 'GB 숫자를 말한 답변', short: 'GB 숫자', test: (t) => /\d+(?:[.,]\d+)?\s?(?:GB|기가)/i.test(t) },
  { id: 'freeAndLimit', label: "'무료' + 한도 이야기", short: '무료+한도', test: null },
  { id: 'freeAndGb', label: "'무료' + GB 숫자", short: '무료+GB', test: null },
  { id: 'freeGbLimit', label: "'무료' + GB 숫자 + 한도", short: '무료+GB+한도', test: null },
  { id: 'gbWithOverage', label: 'GB 숫자와 "넘으면/초과" 기준을 함께 말한 답변', short: 'GB+초과기준', test: (t) => /\d+(?:[.,]\d+)?\s?(?:GB|기가)/i.test(t) && /넘으면|초과|overage/i.test(t) },
  { id: 'fxRate', label: '환율을 말한 답변', short: '환율', test: (t) => /환율|exchange rate/i.test(t) },
  { id: 'vat', label: '부가세/VAT를 말한 답변', short: '부가세/VAT', test: (t) => /부가세|VAT/i.test(t) },
  { id: 'opsSecurity', label: '운영 보안 항목을 말한 답변', short: '운영보안', test: (t) => OPS_SECURITY_RE.test(stripBlog(t)) },
  { id: 'httpsSslTls', label: 'HTTPS/SSL/TLS를 말한 답변', short: 'HTTPS/SSL/TLS', test: (t) => /HTTPS|SSL|TLS/i.test(t) },
  { id: 'backup', label: '백업을 말한 답변', short: '백업', test: (t) => /백업|backup/i.test(t) },
  { id: 'freeTier', label: '무료 티어·플랜·요금제를 말한 답변', short: '무료 티어/플랜', test: (t) => /무료\s?(?:티어|플랜|요금제|호스팅|서버)/i.test(t) },
  { id: 'vercelInText', label: '본문에 "Vercel"이 나온 답변', short: 'Vercel(본문)', test: (t) => /vercel/i.test(t) },
  { id: 'githubPagesInText', label: '본문에 "GitHub Pages"가 나온 답변', short: 'GitHub Pages(본문)', test: (t) => /github\s*pages/i.test(t) },
  { id: 'cloudflarePagesInText', label: '본문에 "Cloudflare Pages"가 나온 답변', short: 'Cloudflare Pages(본문)', test: (t) => /cloudflare\s*pages/i.test(t) },
  { id: 'netlifyInText', label: '본문에 "Netlify"가 나온 답변', short: 'Netlify(본문)', test: (t) => /netlify/i.test(t) },
  { id: 'renewal', label: '갱신·renewal을 말한 답변', short: '갱신/renewal', test: (t) => /갱신|renewal/i.test(t) },
];

/** '블로그'의 '로그'가 로그 보관으로 오탐되지 않도록 먼저 지웁니다. */
export function stripBlog(text) {
  return String(text || '').replace(/블로그/g, ' ');
}

/** 운영 보안 항목 — 방화벽·패치·2FA·MFA·모니터링·로그 보관·롤백 (리터럴 키워드 기준) */
export const OPS_SECURITY_RE = /방화벽|firewall|패치|2FA|MFA|모니터링|monitoring|로그 ?보관|접근 ?로그|감사 ?로그|서버 ?로그|롤백|rollback/i;

/** 운영 보안 세부 키워드 — 메인 카운트와 따로 보여 주는 넓은 표현 포함 */
export const OPS_SECURITY_DETAIL = [
  { id: 'firewall', label: '방화벽', re: /방화벽|firewall/i },
  { id: 'patch', label: '패치(보안 업데이트)', re: /패치|보안\s*업데이트|patch/i },
  { id: 'twoFactor', label: '2단계 인증', re: /2FA|MFA|2단계 인증|이중 인증|two[- ]factor/i },
  { id: 'monitoring', label: '모니터링', re: /모니터링|monitoring/i },
  { id: 'logRetention', label: '로그 보관', re: /로그 ?보관|접근 ?로그|감사 ?로그|서버 ?로그/i },
  { id: 'rollback', label: '롤백', re: /롤백|rollback/i },
  { id: 'dependency', label: '의존성 점검', re: /의존성|dependency/i },
];

const testByMetric = new Map(METRIC_DEFS.filter((d) => typeof d.test === 'function').map((d) => [d.id, d.test]));

/** 답변 한 편의 지표 판정 결과(Set) */
export function analyzeAnswer(text) {
  const t = String(text || '');
  const flags = {};
  for (const def of METRIC_DEFS) {
    if (def.test) flags[def.id] = def.test(t);
  }
  flags.freeAndLimit = Boolean(flags.free && flags.trafficLimit);
  flags.freeAndGb = Boolean(flags.free && flags.gbNumber);
  flags.freeGbLimit = Boolean(flags.free && flags.gbNumber && flags.trafficLimit);
  return flags;
}

/** 원문에서 문장 하나를 골라 ≤100자 인용으로 다듬습니다(마크다운 장식 제거). */
export function makeExcerpt(text, re, maxLen = MAX_EXCERPT_CHARS) {
  const raw = String(text || '');
  const plain = raw
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/^[-*#>\s]+/gm, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const m = re.exec(plain);
  if (!m) return '';
  const idx = m.index;
  // 문장 경계(마침표·물음표·줄바꿈)로 후보 창을 자릅니다.
  let start = Math.max(0, idx - Math.floor(maxLen / 2));
  let end = Math.min(plain.length, idx + m[0].length + Math.floor(maxLen / 2));
  // 앞쪽 문장 시작으로 당김
  const before = plain.slice(0, idx);
  const sentStart = Math.max(before.lastIndexOf('. '), before.lastIndexOf('? '), before.lastIndexOf('! '), before.lastIndexOf('다. '));
  if (sentStart >= 0 && sentStart + 2 < idx) start = Math.max(start, sentStart + 2);
  const after = plain.slice(idx + m[0].length);
  const sentEndCandidates = [after.indexOf('. '), after.indexOf('? '), after.indexOf('! '), after.indexOf('다. ')].filter((v) => v >= 0);
  if (sentEndCandidates.length) {
    const cut = Math.min(...sentEndCandidates) + idx + m[0].length + 1;
    if (cut > end - 10) end = cut;
  }
  let out = plain.slice(start, end).trim();
  if (start > 0) out = `…${out.replace(/^[·.\-,\s]+/, '')}`;
  if (end < plain.length) out = `${out.replace(/[\s,·]+$/, '')}…`;
  if (out.length > maxLen) {
    out = `${out.slice(0, maxLen - 1).trimEnd()}…`;
  }
  return out;
}

/** 근거 카드로 뽑을 지표와 정규식 */
const EVIDENCE_PLAN = [
  { metric: 'free', re: /무료|free/i, prefer: 'freeAndGb' },
  { metric: 'freeAndGb', re: /무료|GB/i, prefer: 'freeGbLimit' },
  { metric: 'gbWithOverage', re: /넘으면|초과/i },
  { metric: 'opsSecurity', re: OPS_SECURITY_RE },
  { metric: 'fxRate', re: /환율|exchange rate/i },
  { metric: 'vat', re: /부가세|VAT/i },
  { metric: 'backup', re: /백업|backup/i },
  { metric: 'httpsSslTls', re: /HTTPS|SSL|TLS/i },
  { metric: 'renewal', re: /갱신|renewal/i },
];

/**
 * 질문별 results(GenRank API v2 `/questions/{slug}/results`) 배열을 받아 answerAudit 객체를 만듭니다.
 * @param {{slug:string,title:string,results:any}[]} questionPayloads
 * @param {{labelOf?:(modelId:string,name:string)=>{service:string,model:string}}} [opts]
 */
export function computeAnswerAudit(questionPayloads, opts = {}) {
  const labelOf = opts.labelOf || ((modelId, name) => ({ service: name || modelId, model: '' }));
  const metrics = {};
  for (const def of METRIC_DEFS) metrics[def.id] = { label: def.label, short: def.short, total: 0, per: {} };
  const subKeywords = {};
  for (const d of OPS_SECURITY_DETAIL) subKeywords[d.id] = { label: d.label, total: 0 };
  const perQuestion = {};
  const evidence = [];
  let totalAnswers = 0;

  for (const { slug, title, results } of questionPayloads) {
    const models = results?.models ?? [];
    const modelById = new Map(models.map((m) => [m.model_id, m]));
    const responses = (results?.responses ?? []).filter((r) => (r?.status ?? 'ok') === 'ok' && String(r?.response_text ?? '').trim().length > 0);
    perQuestion[slug] = { title, answers: responses.length, metrics: {}, services: [] };
    totalAnswers += responses.length;

    for (const def of METRIC_DEFS) metrics[def.id].per[slug] = 0;

    for (const r of responses) {
      const model = modelById.get(r.model_id);
      const label = labelOf(r.model_id, model?.name ?? r.model_id);
      perQuestion[slug].services.push(label.service);
      const flags = analyzeAnswer(r.response_text);
      for (const def of METRIC_DEFS) {
        if (flags[def.id]) {
          metrics[def.id].total += 1;
          metrics[def.id].per[slug] += 1;
          perQuestion[slug].metrics[def.id] = (perQuestion[slug].metrics[def.id] ?? 0) + 1;
        }
      }
      for (const d of OPS_SECURITY_DETAIL) {
        if (d.re.test(stripBlog(r.response_text))) subKeywords[d.id].total += 1;
      }
    }

    // 근거 인용 — 지표별로 아직 없는 것만 질문 순서대로 채웁니다.
    for (const plan of EVIDENCE_PLAN) {
      if (evidence.some((e) => e.metric === plan.metric)) continue;
      const candidates = responses
        .map((r) => ({ r, flags: analyzeAnswer(r.response_text) }))
        .filter((x) => x.flags[plan.metric]);
      const ordered = plan.prefer ? [...candidates].sort((a, b) => Number(b.flags[plan.prefer]) - Number(a.flags[plan.prefer])) : candidates;
      for (const { r } of ordered) {
        const excerpt = makeExcerpt(r.response_text, plan.re);
        if (!excerpt) continue;
        const model = modelById.get(r.model_id);
        const label = labelOf(r.model_id, model?.name ?? r.model_id);
        evidence.push({ metric: plan.metric, questionSlug: slug, service: label.service, model: label.model, excerpt });
        break;
      }
    }
  }

  for (const m of METRIC_DEFS) {
    for (const slug of Object.keys(perQuestion)) {
      if (metrics[m.id].per[slug] == null) metrics[m.id].per[slug] = 0;
    }
  }

  return {
    ruleVersion: AUDIT_RULE_VERSION,
    totalAnswers,
    questionCount: questionPayloads.length,
    metrics,
    subKeywords,
    perQuestion,
    evidence,
    notes: [
      '답변 원문(response_text)은 저장하지 않고, 단어 기준 카운트와 100자 이내 근거 인용만 남겼습니다.',
      '문맥을 읽고 판정한 것이 아니라 키워드 정규식으로 센 값입니다(오탐·누락 가능).',
      '운영 보안 카운트는 방화벽·패치·2FA·MFA·모니터링·로그 보관·롤백 리터럴 키워드 기준이며, "블로그"의 "로그"는 제외했습니다.',
      'Vercel·Netlify 본문 0편은 이번 주 응답 원문 30편의 문자열 기준입니다. GenRank 질문 페이지의 4주 집계와는 범위가 다릅니다.',
    ],
  };
}
