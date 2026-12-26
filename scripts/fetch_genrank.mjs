#!/usr/bin/env node
/**
 * GenRank API v2 주간 스냅샷 수집 스크립트 (빌드/배치 시점 전용)
 *
 * - API 키는 환경변수 GENRANK_API_KEY(또는 로컬 .env)에서만 읽고, 출력 JSON·로그에는 절대 남기지 않습니다.
 * - CORS 헤더가 없는 API이므로 브라우저가 아니라 여기(서버/CI)에서만 호출합니다.
 * - 429를 받으면 Retry-After 헤더가 가리키는 초만큼 기다린 뒤 재시도합니다(즉시 재시도 금지).
 * - 요청 사이 2초 간격, 필드 화이트리스트로 정규화합니다.
 *
 * 사용법:
 *   GENRANK_API_KEY=... node scripts/fetch_genrank.mjs
 *   node scripts/fetch_genrank.mjs --dry-run      # 파일 쓰지 않고 요약만 출력
 *   node scripts/fetch_genrank.mjs --force        # 같은 주차여도 다시 쓰기
 *   node scripts/fetch_genrank.mjs --out src/data
 *
 * GenRank.com API v2 문서: https://www.genrank.com/api/v2/docs.md (v2.13.1)
 * 쓰는 경로(모두 language=ko):
 *   GET /runs?weeks=8                                     완료된 최신 측정 주차(week_start)
 *   GET /methodology                                      현재 방법론 버전
 *   GET /models                                           AI 패널(가중치·이름)
 *   GET /categories/services-hosting                       카테고리 이름·브랜드 수
 *   GET /categories/services-hosting/questions             질문별 우선순위 점수(rank.score)
 *   GET /categories/services-hosting/rankings?limit=100    카테고리 순위(점수·이전 주 순위)
 *   GET /categories/services-hosting/history?weeks=9&top=15  9주 카테고리 순위 추이
 *   GET /categories/services-hosting/matrix?limit=50      AI 서비스별 언급 수(최근 4주)
 *   GET /categories/services-hosting/citations?limit=20    카테고리 답변이 인용한 출처
 *   GET /questions/{slug}/results                          질문 5개 AI 답변·엔티티·인용
 *   GET /questions/{slug}/history?weeks=9                 질문 5개 주별·모델별 언급·순위
 *
 * 응답 스키마 메모(2026-12-26, API v2.13.1 실제 응답 기준):
 *   - /runs → runs[].week_start(일요일, YYYY-MM-DD)·status. 에디션 라벨(2026-52)은 week_start 다음 날(월요일)의 ISO 주차.
 *   - /rankings → rankings[] = { id, slug, name, rank, score, previous_rank }, week_start, methodology_version.
 *   - /history → weeks[] = { week_start, methodology_version }, entities[] = { id, slug, name, current_rank },
 *                 points[] = { week_start, entity_id, rank, score }.
 *   - /matrix → window{ from_week, to_week }, surfaces[] = { model_id, name, weight }, rows[] = { slug, cells[{ model_id, trials, mentions }] }.
 *   - /questions/{slug}/results → question{ text }, models[] = { model_id, name, weight, collection },
 *                 responses[] = { model_id, entities[{ slug, name, rank }], citations[{ domain, url }] },
 *                 cells_4w{ from_week, to_week, cells[{ entity_id, model_id, trials, mentions, mean_rank }] }, entities[].
 *   - /questions/{slug}/history → entities[] = { id, slug, name }, points[] = { week_start, entity_id, model_id, mentioned, rank }.
 *   - 질문 점수는 API가 파생값을 제공하지 않으므로(문서: "The API publishes counts, never derived shares")
 *     질문별 history의 주별·모델별 언급·순위에 GenRank 공개 방법론의 산식 S = [1/(1+log10 r)] × w × 100 을 적용해 계산합니다.
 *     최근 4주 평균 = 질문 점수, 4주 표본 분산으로 95% 신뢰구간(1.96 × sqrt(Σ w² s² / n) × 100)을 계산합니다.
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { computeAnswerAudit } from './audit-rules.mjs';

const API_BASE = 'https://www.genrank.com/api/v2';
const LANGUAGE = 'ko';
const CATEGORY_KEY = 'services-hosting';
const QUESTION_SLUGS = [
  'hosting-best-general-2',
  'hosting-best-general-3',
  'web-hosting-providers-ko',
  'hosting-choose-general',
  'hosting-best-general',
];
const MAX_RETRIES = 3;
const REQUEST_GAP_MS = 2000;
const SCORE_WEEKS = 4;
const HISTORY_WEEKS = 9;
const HISTORY_TOP = 15;

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const FORCE = args.includes('--force');
const outArg = args.indexOf('--out');
const DATA_DIR = path.resolve(process.cwd(), outArg >= 0 ? args[outArg + 1] : 'src/data');

function readEnvFile() {
  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const text = fs.readFileSync(envPath, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    if (process.env[m[1]] == null) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

function getKey() {
  readEnvFile();
  const key = process.env.GENRANK_API_KEY;
  if (!key || key.trim().length < 8) {
    console.error('GENRANK_API_KEY 가 없습니다. .env 또는 GitHub Actions Secret에 등록하세요 (.env.example 참고).');
    console.error('이 키는 스냅샷을 만들 때만 쓰이며 출력 JSON·화면·저장소에 남지 않습니다.');
    process.exit(1);
  }
  return key.trim();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const requestLog = [];

async function apiGet(pathname, key) {
  const url = `${API_BASE}${pathname}${pathname.includes('?') ? '&' : '?'}language=${LANGUAGE}`;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
        'User-Agent': 'deploy-bill-snapshot/0.1 (+https://www.genrank.com/ko-kr/contest)',
      },
    });
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after'));
      const waitSec = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 30 * (attempt + 1);
      if (attempt === MAX_RETRIES) throw new Error(`429 한도 초과 — ${pathname} (재시도 ${MAX_RETRIES}회 실패)`);
      console.warn(`429 Retry-After ${waitSec}s — ${waitSec}초 대기 후 재시도 (${attempt + 1}/${MAX_RETRIES})`);
      await sleep(waitSec * 1000);
      continue;
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      requestLog.push({ path: pathname, status: res.status });
      throw new Error(`GenRank API ${res.status} — ${pathname} ${body.slice(0, 200)}`);
    }
    requestLog.push({ path: pathname, status: res.status });
    return res.json();
  }
  throw new Error(`요청 실패: ${pathname}`);
}

/** 응답에서 키·토큰처럼 보이는 문자열을 제거(화이트리스트 정규화 보강) */
function scrub(value) {
  if (typeof value === 'string') return value.replace(/grk_[A-Za-z0-9_-]+/g, '[redacted]');
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (/authorization|api[_-]?key|token|secret/i.test(k)) continue;
      out[k] = scrub(v);
    }
    return out;
  }
  return value;
}

function pick(obj, keys, fallback = null) {
  for (const k of keys) {
    if (obj && obj[k] != null) return obj[k];
  }
  return fallback;
}

function asArray(json) {
  if (Array.isArray(json)) return json;
  if (json && typeof json === 'object') {
    for (const k of ['data', 'items', 'results', 'rankings', 'questions', 'runs', 'entities', 'rows']) {
      if (Array.isArray(json[k])) return json[k];
    }
  }
  return [];
}

function slugifyName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9가-힣-]/g, '')
    .slice(0, 40);
}

const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;

/** GenRank 에디션 라벨: week_start(일요일) 다음 날(월요일)이 속한 ISO 주차 — 2026-12-20 → 2026-52 */
function editionOfWeekStart(weekStart) {
  if (!weekStart) return null;
  const d = new Date(`${weekStart}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + 1);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-${String(week).padStart(2, '0')}`;
}

function kstIso(date = new Date()) {
  return `${new Date(date.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 19)}+09:00`;
}

/* ------------------------------------------------------------------ */
/* AI 서비스(패널) 이름표                                               */
/* ------------------------------------------------------------------ */

const SURFACE_KEYS_BY_WEIGHT = ['chatgpt', 'naverBriefing', 'claude', 'gemini', 'googleAiOverview', 'naverAiTab'];
const SURFACE_SERVICE = {
  chatgpt: 'ChatGPT',
  naverBriefing: '네이버 AI 브리핑',
  claude: 'Claude',
  gemini: 'Gemini',
  googleAiOverview: '구글 AI 개요',
  naverAiTab: '네이버 AI 탭',
};
const APP_SURFACES = new Set(['chatgpt', 'claude', 'gemini']);

function surfaceKey(modelId) {
  const id = String(modelId || '').toLowerCase();
  if (id.includes('gpt')) return 'chatgpt';
  if (id.includes('claude')) return 'claude';
  if (id.includes('gemini')) return 'gemini';
  if (id.includes('naver-ai-overview')) return 'naverBriefing';
  if (id.includes('naver-ai-mode')) return 'naverAiTab';
  if (id.includes('google-ai-overview')) return 'googleAiOverview';
  return slugifyName(id.split('/').pop());
}

function serviceLabel(modelId, fallbackName = '') {
  return SURFACE_SERVICE[surfaceKey(modelId)] ?? fallbackName;
}

function familyOf(modelId) {
  const id = String(modelId || '').toLowerCase();
  if (id.includes('gpt')) return 'chatgpt';
  if (id.includes('claude')) return 'claude';
  if (id.includes('gemini')) return 'gemini';
  if (id.includes('naver-ai-overview')) return 'naverBriefing';
  if (id.includes('naver-ai-mode')) return 'naverAiTab';
  if (id.includes('google-ai-overview')) return 'googleAiOverview';
  return null;
}

/* ------------------------------------------------------------------ */
/* 브랜드 ID 매핑 (사이트 hosts.json의 id와 맞춤)                       */
/* ------------------------------------------------------------------ */

const BRAND_ALIASES = {
  'cloudflare': 'cloudflare',
  'cloudflare registrar': 'cloudflare-registrar',
  'amazon web services (aws)': 'aws',
  'wordpress.com': 'wordpresscom',
  'nhn cloud': 'nhncloud',
  'kt cloud': 'ktcloud',
  'kt 클라우드': 'ktcloud',
  'samsung sds': 'samsungsds',
  'inmotion hosting': 'inmotionhosting',
  'wp engine': 'wpengine',
  'liquid web': 'liquidweb',
  'hosting.com(구 a2 hosting)': 'hostingcom',
  '호스팅케이알': 'hostingkr',
  '호스팅kr': 'hosting-kr',
  '후이즈': 'whois',
  '네이버클라우드': 'navercloud',
  '비아웹': 'viaweb',
  '아이티이지': 'itgi',
  '카페투알 호스팅': 'cafe24r',
  '닷네임코리아': 'dotname',
  '아임웹': 'imweb',
  '아이네임즈': 'inames',
  '에그호스팅': 'egghosting',
  '우비': 'ubi',
  '블루웹': 'blueweb',
  '아이비호스팅': 'ivyhosting',
  '가마테라': 'kamatera',
  '호스팅라이더': 'hostingrider',
  '가비아 클라우드': 'gabiacloud',
  '드롭박스': 'dropbox',
};

function makeBrandResolver() {
  const hostsPath = path.join(DATA_DIR, 'hosts.json');
  const hostByName = new Map();
  const hostIds = new Set();
  if (fs.existsSync(hostsPath)) {
    try {
      const json = JSON.parse(fs.readFileSync(hostsPath, 'utf8'));
      for (const h of json.hosts ?? []) {
        hostIds.add(h.id);
        if (h.brandId) hostByName.set(String(h.name || '').trim().toLowerCase(), h.id);
      }
    } catch {
      // hosts.json을 읽지 못해도 이름 기반 매핑으로 계속 진행
    }
  }
  return {
    hostIds,
    brandId(entity) {
      const name = String(entity?.name ?? '').trim();
      const low = name.toLowerCase();
      if (hostByName.has(low)) return hostByName.get(low);
      if (BRAND_ALIASES[low]) return BRAND_ALIASES[low];
      const slug = String(entity?.slug ?? entity?.entitySlug ?? '');
      if (slug && /^[a-z0-9-]+$/.test(slug)) {
        const base = slug.replace(/-\d+$/, '');
        if (BRAND_ALIASES[base]) return BRAND_ALIASES[base];
        return slugifyName(base);
      }
      return slugifyName(name);
    },
  };
}

/* ------------------------------------------------------------------ */
/* 질문 점수·신뢰구간·추이 (GenRank 공개 방법론 산식으로 API 원시값에서 계산) */
/* ------------------------------------------------------------------ */

function modelsFromResults(results) {
  return (results?.models ?? []).map((m) => ({
    model_id: m.model_id,
    name: m.name,
    weight: Number(m.weight) || 0,
    collection: m.collection,
  }));
}

/**
 * 최근 SCORE_WEEKS주 평균 질문 점수와 95% 신뢰구간.
 * S(e, r, m) = [1 / (1 + log10 r)] × w_m × 100,  언급 없으면 0.
 * CI = 1.96 × sqrt(Σ_m w_m² s_m² / n) × 100 (s_m: 주별 원점수의 표본표준편차, n = 주 수)
 */
function computeQuestionTop(history, results, brandOf) {
  const points = history?.points ?? [];
  const entities = history?.entities ?? [];
  const models = modelsFromResults(results);
  const weeks = Array.from(new Set(points.map((p) => p.week_start))).sort().slice(-SCORE_WEEKS);
  const n = weeks.length || 1;
  const denom = n * models.length;
  const index = new Map();
  for (const p of points) {
    if (p.model_id != null) index.set(`${p.week_start}|${p.entity_id}|${p.model_id}`, p);
  }

  const rows = entities.map((e) => {
    const weeklyTotals = [];
    let mentions = 0;
    for (const wk of weeks) {
      let total = 0;
      for (const m of models) {
        const p = index.get(`${wk}|${e.id}|${m.model_id}`);
        if (p && p.mentioned) {
          mentions += 1;
          if (p.rank != null) total += (1 / (1 + Math.log10(p.rank))) * m.weight * 100;
        }
      }
      weeklyTotals.push(total);
    }
    const score = weeklyTotals.reduce((a, b) => a + b, 0) / n;
    let variance = 0;
    for (const m of models) {
      const raw = weeks.map((wk) => {
        const p = index.get(`${wk}|${e.id}|${m.model_id}`);
        return p && p.mentioned && p.rank != null ? 1 / (1 + Math.log10(p.rank)) : 0;
      });
      const mean = raw.reduce((a, b) => a + b, 0) / raw.length;
      const s2 = raw.length > 1 ? raw.reduce((a, b) => a + (b - mean) ** 2, 0) / (raw.length - 1) : 0;
      variance += (m.weight ** 2) * s2;
    }
    const ci = 1.96 * Math.sqrt(variance / n) * 100;
    return { e, score, ci, mentions };
  });

  rows.sort((a, b) => b.score - a.score || String(a.e.name).localeCompare(String(b.e.name)));

  return rows.slice(0, 10).map((r, i) => ({
    rank: i + 1,
    brandId: brandOf(r.e),
    name: r.e.name,
    mentioned: `${r.mentions}/${denom}`,
    score: round1(r.score),
    ci: round1(r.ci),
  }));
}

/**
 * 주별 순위 추이: 각 주의 모델별 언급·순위에 현행 패널 가중치를 적용해(구 패널의 같은 제품군 모델은 현행 모델로 이어서)
 * 이 질문 상위 10곳 사이에서 주별 순위를 계산합니다. 그 주에 언급이 없으면 null.
 */
function computeQuestionTrend(history, results) {
  const points = history?.points ?? [];
  const entities = history?.entities ?? [];
  const models = modelsFromResults(results);
  const weightByFamily = new Map(models.map((m) => [familyOf(m.model_id), m.weight]));
  const weeks = Array.from(new Set(points.map((p) => p.week_start))).sort();
  if (!weeks.length) return undefined;

  // (주, 엔티티) → { family → point }
  const cell = new Map();
  for (const p of points) {
    const fam = familyOf(p.model_id);
    if (!fam || !weightByFamily.has(fam)) continue;
    const key = `${p.week_start}|${p.entity_id}`;
    if (!cell.has(key)) cell.set(key, new Map());
    const byFam = cell.get(key);
    const prev = byFam.get(fam);
    if (!prev || (p.mentioned && p.rank != null && (!prev.mentioned || prev.rank == null))) byFam.set(fam, p);
  }

  const weekKeys = weeks.map((wk) => editionOfWeekStart(wk));
  const rows = {};
  for (const e of entities) rows[e.name] = [];
  for (const wk of weeks) {
    const scored = entities.map((e) => {
      const byFam = cell.get(`${wk}|${e.id}`) ?? new Map();
      let total = 0;
      let any = false;
      for (const [fam, weight] of weightByFamily) {
        const p = byFam.get(fam);
        if (p && p.mentioned && p.rank != null) {
          total += (1 / (1 + Math.log10(p.rank))) * weight * 100;
          any = true;
        }
      }
      return { name: e.name, total, any };
    });
    const ranked = scored.filter((s) => s.any).sort((a, b) => b.total - a.total || String(a.name).localeCompare(String(b.name)));
    const rankByName = new Map(ranked.map((s, i) => [s.name, i + 1]));
    for (const e of entities) rows[e.name].push(rankByName.get(e.name) ?? null);
  }
  return { weeks: weekKeys, rows };
}

function computeAiAnswers(results) {
  const models = [...modelsFromResults(results)].sort((a, b) => b.weight - a.weight);
  const responses = results?.responses ?? [];
  const seen = new Set();
  const out = [];
  for (const m of models) {
    const resp = responses.find((r) => r.model_id === m.model_id && (r.status ?? 'ok') === 'ok');
    if (seen.has(m.model_id)) continue;
    seen.add(m.model_id);
    const key = surfaceKey(m.model_id);
    const ents = [...(resp?.entities ?? [])].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
    const mentions = [];
    for (const e of ents) {
      const n = e.name ?? e.slug;
      if (n && !mentions.includes(n)) mentions.push(n);
    }
    const citations = [];
    for (const c of resp?.citations ?? []) {
      const d = c.domain ?? (c.url ? String(c.url).replace(/^https?:\/\//, '').split('/')[0] : null);
      if (d && !citations.includes(d)) citations.push(d);
    }
    out.push({
      service: serviceLabel(m.model_id, m.name),
      model: APP_SURFACES.has(key) ? m.name : '',
      weight: Math.round(m.weight * 100),
      mentions,
      excluded: [],
      citations: citations.slice(0, 8),
    });
  }
  return out;
}

function computeQuestionCitations(results) {
  const models = [...modelsFromResults(results)].sort((a, b) => b.weight - a.weight);
  const responses = results?.responses ?? [];
  const agg = new Map();
  for (const m of models) {
    const resp = responses.find((r) => r.model_id === m.model_id && (r.status ?? 'ok') === 'ok');
    if (!resp) continue;
    const service = serviceLabel(m.model_id, m.name);
    const domains = new Set();
    for (const c of resp.citations ?? []) {
      const d = c.domain ?? (c.url ? String(c.url).replace(/^https?:\/\//, '').split('/')[0] : null);
      if (d) domains.add(d);
    }
    for (const d of domains) {
      if (!agg.has(d)) agg.set(d, { count: 0, ais: [] });
      const row = agg.get(d);
      row.count += 1;
      if (!row.ais.includes(service)) row.ais.push(service);
    }
  }
  return [...agg.entries()]
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([source, v]) => ({ source, count: v.count, ais: v.ais }));
}

function buildQuestionSummary(question, results, aiAnswers) {
  const top = question.top;
  if (top.length < 3) return `${top[0]?.name ?? ''} 1위 (${top[0]?.score?.toFixed(1) ?? '—'}).`;
  const total = String(top[0].mentioned ?? '').split('/')[1] ?? '';
  const m = (t) => String(t.mentioned ?? '').split('/')[0];
  const fmt = (t) => (t.mentioned ? `${t.name} ${t.mentioned}·${t.score.toFixed(1)}` : `${t.name} ${t.score.toFixed(1)}`);
  let text = `1위 ${fmt(top[0])} · 2위 ${fmt(top[1])} · 3위 ${fmt(top[2])}${total ? ` (답변 ${total}개 기준)` : ''}.`;

  const firsts = new Map();
  for (const a of aiAnswers) {
    const first = a.mentions[0] ?? null;
    if (first) firsts.set(first, (firsts.get(first) ?? 0) + 1);
  }
  const orderedFirsts = [...firsts.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
  if (orderedFirsts.length) {
    text += ` AI ${aiAnswers.length}곳의 첫 번째 추천: ${orderedFirsts.map(([n, c]) => `${n} ${c}곳`).join(' · ')}.`;
  }

  if (question.slug === 'hosting-best-general-2') {
    const names = new Set((results.entities ?? []).map((e) => String(e.name).toLowerCase()));
    const absent = ['vercel', 'github pages', 'cloudflare pages'].filter((n) => !names.has(n));
    if (absent.length === 3) {
      text += ` Vercel·GitHub Pages·Cloudflare Pages 같은 정적 배포 무료 티어는 이 질문 최근 4주 언급 브랜드 ${(results.entities ?? []).length}곳 밖.`;
    }
  }
  return text;
}

/* ------------------------------------------------------------------ */
/* 메인                                                                 */
/* ------------------------------------------------------------------ */

async function main() {
  const key = getKey();
  console.log(`GenRank API v2 스냅샷 수집 시작 — ${API_BASE} (language=${LANGUAGE})`);

  // 1) 최신 완료 주차
  const runsJson = await apiGet('/runs?weeks=8', key);
  await sleep(REQUEST_GAP_MS);
  const runs = asArray(runsJson).filter((r) => {
    const scope = String(r.scope ?? 'national');
    const lang = String(r.language ?? LANGUAGE);
    const status = String(r.status ?? '').toLowerCase();
    return scope === 'national' && lang === LANGUAGE && (status === 'completed' || status === 'done' || status === 'published' || status === '');
  });
  runs.sort((a, b) => String(b.week_start ?? '').localeCompare(String(a.week_start ?? '')));
  const run = runs[0] ?? null;
  const weekStart = run?.week_start ?? null;
  const edition = editionOfWeekStart(weekStart);
  if (!edition) throw new Error('/runs 응답에서 완료된 주차(week_start)를 찾지 못했습니다. 응답 형식을 확인하세요.');

  const currentPath = path.join(DATA_DIR, 'current.json');
  const current = fs.existsSync(currentPath) ? JSON.parse(fs.readFileSync(currentPath, 'utf8')) : null;
  if (current && current.edition === edition && !FORCE) {
    console.log(`새 측정이 없습니다 — 현재 스냅샷 ${edition} 유지. (강제로 다시 쓰려면 --force)`);
    return;
  }

  // 2) 메타: 방법론·모델 패널·카테고리
  const methodologyJson = await apiGet('/methodology', key);
  await sleep(REQUEST_GAP_MS);
  const modelsJson = await apiGet('/models', key);
  await sleep(REQUEST_GAP_MS);
  const categoryJson = await apiGet(`/categories/${CATEGORY_KEY}`, key);
  await sleep(REQUEST_GAP_MS);
  const categoryQuestionsJson = await apiGet(`/categories/${CATEGORY_KEY}/questions?limit=100`, key);
  await sleep(REQUEST_GAP_MS);

  // 3) 카테고리 순위·9주 추이·AI 언급 매트릭스·인용 출처
  const rankingsJson = await apiGet(`/categories/${CATEGORY_KEY}/rankings?limit=100`, key);
  await sleep(REQUEST_GAP_MS);
  const historyJson = await apiGet(`/categories/${CATEGORY_KEY}/history?weeks=${HISTORY_WEEKS}&top=${HISTORY_TOP}`, key);
  await sleep(REQUEST_GAP_MS);
  const matrixJson = await apiGet(`/categories/${CATEGORY_KEY}/matrix?limit=50`, key);
  await sleep(REQUEST_GAP_MS);
  const citationsJson = await apiGet(`/categories/${CATEGORY_KEY}/citations?limit=20&urls=3`, key);
  await sleep(REQUEST_GAP_MS);

  if (weekStart && rankingsJson.week_start && rankingsJson.week_start !== weekStart) {
    throw new Error(`/runs 최신 완료 주차(${weekStart})와 /rankings 주차(${rankingsJson.week_start})가 다릅니다. 잠시 후 다시 실행하세요.`);
  }

  // 4) 질문 5개 결과 + 주별 기록
  const questionPayloads = [];
  for (const slug of QUESTION_SLUGS) {
    const results = await apiGet(`/questions/${slug}/results`, key);
    await sleep(REQUEST_GAP_MS);
    const history = await apiGet(`/questions/${slug}/history?weeks=${HISTORY_WEEKS}`, key);
    await sleep(REQUEST_GAP_MS);
    questionPayloads.push({ slug, results, history });
  }

  const brandOf = makeBrandResolver().brandId;
  const hostIds = makeBrandResolver().hostIds;
  const category = categoryJson.category ?? {};
  const methodologyVersion = String(
    pick(rankingsJson, ['methodology_version']) ??
      pick(methodologyJson?.meta ?? {}, ['methodology_version']) ??
      pick(methodologyJson?.current ?? {}, ['version'], 'unknown'),
  ).replace(/^v/, '');
  const methodology = `v${methodologyVersion}`;
  const measuredAt = weekStart;
  const fetchedAt = kstIso();

  const panelModels = [...(modelsJson.models ?? [])]
    .map((m) => ({ model_id: m.model_id, name: m.name, weight: Number(m.weight) || 0 }))
    .sort((a, b) => b.weight - a.weight);
  const aiPanel = panelModels.map((m) => serviceLabel(m.model_id, m.name)).filter(Boolean);

  const questionIndexList = ((categoryQuestionsJson && categoryQuestionsJson.questions) ?? []).slice();
  const questionIndexBySlug = new Map(
    questionIndexList.map((q) => [q.slug, Math.round(Number(q?.rank?.score ?? 0) || 0)]),
  );

  // 카테고리 순위: 상위 20곳 + 상위 20 밖의 호스팅 상세 페이지 대상(정적 배포·PaaS 등)
  // 같은 브랜드가 두 엔티티로 잡힌 경우(예: AWS / Amazon Web Services (AWS)) 더 높은 순위만 남깁니다.
  const rankingRows = asArray(rankingsJson).filter((r) => r && r.name && r.rank != null);
  const rankedAll = rankingRows.map((r) => ({
    rank: Number(r.rank),
    brandId: brandOf(r),
    name: r.name,
    score: round1(r.score),
    entitySlug: r.slug ?? slugifyName(r.name),
  }));
  rankedAll.sort((a, b) => a.rank - b.rank);
  const seenBrand = new Set();
  const ranked = [];
  for (const b of rankedAll) {
    if (seenBrand.has(b.brandId)) continue;
    seenBrand.add(b.brandId);
    ranked.push(b);
  }
  const top = ranked.filter((b) => b.rank <= 20);
  const extraHosts = ranked.filter((b) => b.rank > 20 && hostIds.has(b.brandId));
  for (const b of extraHosts) top.push(b);

  // 9주 카테고리 순위 추이
  const histWeeks = (historyJson.weeks ?? []).slice().sort((a, b) => String(a.week_start).localeCompare(String(b.week_start)));
  const histWeekKeys = histWeeks.map((w) => editionOfWeekStart(w.week_start));
  const histPoints = new Map();
  for (const p of historyJson.points ?? []) {
    if (p.week_start && p.entity_id) histPoints.set(`${p.week_start}|${p.entity_id}`, p.rank);
  }
  const histEntitiesAll = (historyJson.entities ?? [])
    .map((e) => ({ ...e, brandId: brandOf(e) }))
    .filter((e) => e.current_rank != null && e.current_rank <= HISTORY_TOP)
    .sort((a, b) => a.current_rank - b.current_rank);
  const histEntities = [];
  const seenHist = new Set();
  for (const e of histEntitiesAll) {
    if (seenHist.has(e.brandId)) continue;
    seenHist.add(e.brandId);
    histEntities.push(e);
  }
  const historyRows = {};
  for (const e of histEntities) {
    historyRows[e.brandId] = histWeeks.map((w) => histPoints.get(`${w.week_start}|${e.id}`) ?? null);
  }

  // 최근 4주 AI 서비스별 언급 수 (매트릭스)
  const surfaces = matrixJson.surfaces ?? [];
  const aiColumns = surfaces.map((s) => surfaceKey(s.model_id));
  const aiRows = {};
  const aiRowByBrand = new Map();
  for (const row of matrixJson.rows ?? []) {
    aiRowByBrand.set(brandOf(row), row);
  }
  let maxAnswers = 0;
  for (const b of ranked.filter((x) => x.rank <= 15)) {
    const row = aiRowByBrand.get(b.brandId);
    if (!row) continue;
    const byModel = new Map((row.cells ?? []).map((c) => [c.model_id, c]));
    aiRows[b.brandId] = surfaces.map((s) => {
      const cell = byModel.get(s.model_id);
      if (cell && Number(cell.trials) > maxAnswers) maxAnswers = Number(cell.trials);
      return cell ? Number(cell.mentions) || 0 : 0;
    });
  }
  if (!maxAnswers) {
    for (const c of matrixJson.rows?.[0]?.cells ?? []) maxAnswers = Math.max(maxAnswers, Number(c.trials) || 0);
  }

  // 카테고리 답변 인용 출처
  const citationTop = (citationsJson.domains ?? []).slice(0, 9).map((d, i) => ({
    rank: i + 1,
    source: d.domain,
    count: Number(d.responses) || 0,
  }));

  // 질문 5개
  const questions = questionPayloads.map(({ slug, results, history }) => {
    const qTitle = pick(results.question ?? {}, ['text', 'title'], slug);
    const brandCount = (results.entities ?? []).length;
    const topRows = computeQuestionTop(history, results, brandOf);
    const aiAnswers = computeAiAnswers(results);
    const q = {
      slug,
      title: qTitle,
      url: `https://www.genrank.com/ko-kr/q/${slug}`,
      questionIndex: questionIndexBySlug.get(slug) ?? 0,
      brandCount,
      summary: '',
      top: topRows,
      aiAnswers,
      citations: computeQuestionCitations(results),
    };
    const trend = computeQuestionTrend(history, results);
    if (trend) q.trend = trend;
    q.summary = buildQuestionSummary(q, results, aiAnswers);
    return q;
  });

  // AI 답변 30편 해부 — 응답 원문(response_text)은 버리고 키워드 카운트 + ≤100자 근거 인용만 저장
  const answerAudit = computeAnswerAudit(
    questionPayloads.map(({ slug, results }) => ({
      slug,
      title: pick(results.question ?? {}, ['text', 'title'], slug),
      results,
    })),
    {
      labelOf: (modelId, name) => {
        const key = surfaceKey(modelId);
        return { service: SURFACE_SERVICE[key] ?? name, model: APP_SURFACES.has(key) ? name : '' };
      },
    },
  );

  // 빌드 필수값 안전 점검 (없으면 사이트 빌드가 깨지므로 스냅샷을 덮어쓰지 않음)
  const haveBrand = (id) => top.some((b) => b.brandId === id);
  for (const id of ['cafe24', 'hostinger', 'vercel', 'cloudflare']) {
    if (!haveBrand(id)) throw new Error(`카테고리 상위 목록에 필수 브랜드(${id})가 없습니다.`);
  }
  if (questions.length !== QUESTION_SLUGS.length) throw new Error(`질문 수가 ${QUESTION_SLUGS.length}개가 아닙니다(${questions.length}).`);
  for (const q of questions) {
    if (q.top.length < 3) throw new Error(`질문 ${q.slug}의 상위 브랜드가 3곳 미만입니다.`);
  }
  if (!aiPanel.length) throw new Error('AI 패널(/models)이 비어 있습니다.');
  if (!answerAudit.totalAnswers) throw new Error('AI 답변 원문(response_text)이 비어 있어 답변 해부를 만들 수 없습니다.');

  const okCalls = requestLog.filter((r) => r.status === 200).length;
  const snapshot = scrub({
    meta: {
      source: 'GenRank.com',
      edition,
      measuredAt,
      methodology,
      fetchedAt,
      fetchedVia: 'api-v2',
      apiSynced: true,
      note: `GenRank API v2(${API_BASE}) 응답 ${okCalls}회(HTTP 200)로 만든 ${edition}주 스냅샷입니다. /runs·/methodology·/models·/categories·/questions·/rankings·/history·/matrix·/citations·/questions/{slug}/results·/questions/{slug}/history. 질문 점수·신뢰구간·주별 순위는 API의 주별·모델별 원시값과 GenRank 공개 산식으로 계산했습니다. answerAudit은 /questions/{slug}/results의 답변 원문 ${answerAudit.totalAnswers}편에서 파생 카운트와 100자 이내 근거 인용만 남긴 것이며 원문은 저장하지 않습니다. API 키는 저장하지 않았습니다.`,
      categoryKey: CATEGORY_KEY,
      categoryName: pick(category, ['name_ko', 'name', 'name_en'], '호스팅, 클라우드 및 도메인'),
      categoryUrl: `https://www.genrank.com/ko-kr/c/${CATEGORY_KEY}`,
      questionCount: questions.length,
      brandCount: Number(category.brands ?? ranked.length),
      aiPanel,
      measuredLabel: `${edition}주 · ${measuredAt} 측정 · 방법론 ${methodology}`,
    },
    category: {
      url: `https://www.genrank.com/ko-kr/c/${CATEGORY_KEY}`,
      editionUrl: `https://www.genrank.com/ko-kr/w/${edition}/c/${CATEGORY_KEY}`,
      top,
      aiMentions: {
        period: `${editionOfWeekStart(matrixJson.window?.from_week)} ~ ${editionOfWeekStart(matrixJson.window?.to_week)}`,
        maxAnswers,
        columns: aiColumns,
        rows: aiRows,
      },
      history: { weeks: histWeekKeys, rows: historyRows },
      citations: {
        note: `이 카테고리 질문 답변이 인용한 사이트(${edition}, 인용 답변 수)`,
        top: citationTop,
      },
    },
    questions,
    answerAudit,
  });

  const outFile = path.join(DATA_DIR, `snapshot-${edition}.json`);
  if (DRY_RUN) {
    console.log(
      `[dry-run] ${edition} (${measuredAt}): 카테고리 ${ranked.length}곳 중 ${top.length}곳 저장 · 질문 ${questions.length}개 · AI 패널 ${aiPanel.length}곳 · API 호출 ${okCalls}/${requestLog.length} 성공 — 파일을 쓰지 않았습니다.`,
    );
    console.log(`  질문 1위: ${questions.map((q) => `${q.slug}=${q.top[0].name} ${q.top[0].score.toFixed(1)} (${q.top[0].mentioned})`).join(' | ')}`);
    return;
  }

  fs.writeFileSync(outFile, `${JSON.stringify(snapshot, null, 2)}\n`);
  fs.writeFileSync(
    currentPath,
    `${JSON.stringify(
      {
        snapshot: `snapshot-${edition}.json`,
        edition,
        measuredAt,
        methodology,
        stale: false,
        staleNotice: `다음 주 측정을 아직 받지 못했어요. 지금 보이는 것은 ${measuredAt}(${edition}주) 자료입니다.`,
      },
      null,
      2,
    )}\n`,
  );
  console.log(`저장 완료: ${outFile} · API 호출 ${okCalls}/${requestLog.length} 성공 · apiSynced=true`);
}

main().catch((err) => {
  console.error(`스냅샷 수집 실패: ${err.message}`);
  // 핵심 응답 실패 → 기존 스냅샷 유지. current.json이 있으면 stale 표기.
  try {
    const outArg = process.argv.indexOf('--out');
    const dir = path.resolve(process.cwd(), outArg >= 0 ? process.argv[outArg + 1] : 'src/data');
    const currentPath = path.join(dir, 'current.json');
    if (fs.existsSync(currentPath) && !DRY_RUN) {
      const current = JSON.parse(fs.readFileSync(currentPath, 'utf8'));
      current.stale = true;
      current.staleNotice = `최신 측정을 받지 못해 이전 스냅샷(${current.measuredAt ?? current.edition})을 유지합니다.`;
      fs.writeFileSync(currentPath, `${JSON.stringify(current, null, 2)}\n`);
    }
  } catch {
    // 스테일 표기 실패는 무시
  }
  process.exit(1);
});
