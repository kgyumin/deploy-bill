#!/usr/bin/env node
/**
 * GenRank API v2 주간 스냅샷 수집 스크립트 (빌드/배치 시점 전용)
 *
 * - API 키는 환경변수 GENRANK_API_KEY(또는 로컬 .env)에서만 읽고, 출력 JSON에는 절대 남기지 않습니다.
 * - CORS 헤더가 없는 API이므로 브라우저가 아니라 여기(서버/CI)에서만 호출합니다.
 * - 429를 받으면 Retry-After 헤더가 가리키는 초만큼 기다린 뒤 재시도합니다(즉시 재시도 금지).
 * - 요청 사이 2초 간격, 필드 화이트리스트로 정규화합니다.
 *
 * 사용법:
 *   GENRANK_API_KEY=grk_... node scripts/fetch_genrank.mjs
 *   node scripts/fetch_genrank.mjs --dry-run      # 파일 쓰지 않고 요약만 출력
 *   node scripts/fetch_genrank.mjs --force        # 같은 주차여도 다시 쓰기
 *   node scripts/fetch_genrank.mjs --out src/data
 *
 * GenRank.com API v2 문서: https://www.genrank.com/api/v2/docs.md (v2.13.1)
 * 쓰는 경로:
 *   GET /runs?language=ko
 *   GET /categories/services-hosting?language=ko
 *   GET /categories/services-hosting/rankings?language=ko&limit=50
 *   GET /categories/services-hosting/history?language=ko&weeks=9&top=15
 *   GET /questions/{slug}/results?language=ko            (질문 5개)
 *   GET /entities/{id}/overview?language=ko               (상위 브랜드)
 *   GET /models?language=ko
 *   GET /methodology?language=ko
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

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
      throw new Error(`GenRank API ${res.status} — ${pathname} ${body.slice(0, 200)}`);
    }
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
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9가-힣-]/g, '')
    .slice(0, 40);
}

function normalizeBrandRow(row) {
  const entity = row.entity ?? row.brand ?? row;
  const name = pick(entity, ['name', 'display_name', 'label'], '');
  const entitySlug = pick(entity, ['slug', 'key', 'entity_slug'], null);
  const id = pick(entity, ['id', 'entity_id', 'brand_id'], entitySlug ?? slugifyName(name));
  return {
    rank: Number(pick(row, ['rank', 'position', 'current_rank'], 0)) || null,
    entityId: String(id),
    brandId: slugifyName(name),
    name,
    score: Number(pick(row, ['score', 'genrank_score', 'value'], 0)) || 0,
    mentioned: pick(row, ['mentioned', 'mentions', 'mention_count'], null),
    ci: pick(row, ['ci', 'ci95', 'confidence_interval'], null),
    entitySlug: entitySlug ?? slugifyName(name),
    previousRank: pick(row, ['previous_rank', 'prev_rank'], null),
  };
}

function findFirstCompletedRun(runsJson) {
  const runs = asArray(runsJson);
  const done = runs.filter((r) => {
    const status = String(pick(r, ['status', 'state'], '')).toLowerCase();
    return status === '' || status === 'completed' || status === 'done' || status === 'published';
  });
  return done[0] ?? runs[0] ?? null;
}

function editionOfRun(run) {
  if (!run) return null;
  const edition = pick(run, ['edition', 'week', 'week_key', 'label', 'period'], null);
  if (edition) {
    const m = /(\d{4})[-/]?(\d{1,2})/.exec(String(edition));
    if (m) return `${m[1]}-${String(Number(m[2])).padStart(2, '0')}`;
  }
  const measured = pick(run, ['measured_at', 'measuredAt', 'published_at', 'completed_at', 'date'], null);
  if (measured) {
    const d = new Date(measured);
    if (!Number.isNaN(d.getTime())) return isoWeek(d);
  }
  return null;
}

function isoWeek(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-${String(week).padStart(2, '0')}`;
}

async function main() {
  const key = getKey();
  console.log(`GenRank API v2 스냅샷 수집 시작 — ${API_BASE} (language=${LANGUAGE})`);

  const runs = await apiGet('/runs', key);
  await sleep(REQUEST_GAP_MS);
  const run = findFirstCompletedRun(runs);
  const edition = editionOfRun(run);
  if (!edition) throw new Error('/runs 응답에서 완료 주차를 찾지 못했습니다. 응답 형식을 확인하세요.');

  const currentPath = path.join(DATA_DIR, 'current.json');
  const current = fs.existsSync(currentPath) ? JSON.parse(fs.readFileSync(currentPath, 'utf8')) : null;
  if (current && current.edition === edition && !FORCE) {
    console.log(`새 측정이 없습니다 — 현재 스냅샷 ${edition} 유지. (강제로 다시 쓰려면 --force)`);
    return;
  }

  const measuredAt = pick(run, ['measured_at', 'measuredAt', 'date', 'published_at'], null);
  const methodology = pick(run, ['methodology_version', 'methodology', 'method_version'], null);

  const steps = [
    ['category', `/categories/${CATEGORY_KEY}`],
    ['rankings', `/categories/${CATEGORY_KEY}/rankings?limit=50`],
    ['history', `/categories/${CATEGORY_KEY}/history?weeks=9&top=15`],
    ...QUESTION_SLUGS.map((s) => [`q:${s}`, `/questions/${s}/results`]),
    ['models', '/models'],
    ['methodology', '/methodology'],
  ];

  const data = {};
  let failed = 0;
  for (const [name, p] of steps) {
    try {
      data[name] = await apiGet(p, key);
      console.log(`  ok  ${name.padEnd(36)} ${p}`);
    } catch (err) {
      failed += 1;
      console.warn(`  err ${name}: ${err.message}`);
      data[name] = null;
    }
    await sleep(REQUEST_GAP_MS);
  }

  if (!data.rankings) {
    // 핵심 데이터 실패 → 기존 스냅샷 유지, stale 표기
    if (current) {
      current.stale = true;
      if (!DRY_RUN) fs.writeFileSync(currentPath, `${JSON.stringify(current, null, 2)}\n`);
    }
    throw new Error('순위 응답을 받지 못해 스냅샷을 갱신하지 않았습니다. 기존 스냅샷을 유지합니다.');
  }

  const rankings = asArray(data.rankings).map(normalizeBrandRow).filter((r) => r.name);
  const top = rankings.filter((r) => r.rank != null && r.rank <= 20);
  const extras = rankings.filter((r) => r.rank != null && r.rank > 20 && r.rank <= 50);

  const questions = QUESTION_SLUGS.map((slug) => {
    const json = data[`q:${slug}`];
    if (!json) return null;
    const rows = asArray(json).map(normalizeBrandRow).filter((r) => r.name);
    const qTitle = pick(json, ['question', 'title', 'question_title'], null) || pick(json, ['question', 'title'], slug);
    return {
      slug,
      title: typeof qTitle === 'string' ? qTitle : pick(qTitle, ['title', 'text'], slug),
      url: `https://www.genrank.com/ko-kr/q/${slug}`,
      questionIndex: pick(json, ['question_index', 'index_score', 'score'], 0) ?? 0,
      brandCount: pick(json, ['brand_count', 'entity_count'], rows.length),
      summary: '',
      top: rows.filter((r) => r.rank != null && r.rank <= 10),
      aiAnswers: [],
      citations: [],
    };
  }).filter(Boolean);

  const historyRows = asArray(data.history).map((row) => {
    const name = pick(row, ['name', 'entity_name', 'brand'], '');
    const weeks = asArray(pick(row, ['weeks', 'history', 'points', 'series'], [])).map((pt) => ({
      week: pick(pt, ['week', 'edition', 'label'], null),
      rank: pick(pt, ['rank', 'position'], null),
    }));
    return { name, weeks };
  }).filter((r) => r.name && r.weeks.length);

  const weekKeys = Array.from(new Set(historyRows.flatMap((r) => r.weeks.map((w) => w.week)).filter(Boolean)));
  const history = {
    weeks: weekKeys,
    rows: Object.fromEntries(
      historyRows.map((r) => [slugifyName(r.name), weekKeys.map((wk) => r.weeks.find((w) => w.week === wk)?.rank ?? null)]),
    ),
  };

  const snapshot = scrub({
    meta: {
      source: 'GenRank.com',
      edition,
      measuredAt: measuredAt ? String(measuredAt).slice(0, 10) : null,
      methodology: methodology ? String(methodology).replace(/^v/, '') : 'unknown',
      fetchedAt: new Date().toISOString(),
      fetchedVia: 'api-v2',
      apiSynced: true,
      note: `GenRank API v2 스냅샷 (GET /runs, /categories/${CATEGORY_KEY}, /rankings, /history, /questions/{slug}/results, /models, /methodology). API 키는 저장하지 않았습니다.`,
      categoryKey: CATEGORY_KEY,
      categoryName: pick(data.category, ['name', 'title'], '호스팅, 클라우드 및 도메인'),
      categoryUrl: `https://www.genrank.com/ko-kr/c/${CATEGORY_KEY}`,
      questionCount: questions.length,
      brandCount: pick(data.category, ['brand_count', 'entity_count'], rankings.length),
      aiPanel: asArray(data.models).map((m) => pick(m, ['name', 'label', 'display_name'], '')).filter(Boolean),
      measuredLabel: `${edition}주 · ${measuredAt ? String(measuredAt).slice(0, 10) : ''} 측정 · 방법론 v${methodology ? String(methodology).replace(/^v/, '') : 'unknown'}`,
    },
    category: {
      url: `https://www.genrank.com/ko-kr/c/${CATEGORY_KEY}`,
      editionUrl: `https://www.genrank.com/ko-kr/w/${edition}/c/${CATEGORY_KEY}`,
      top: [...top, ...extras],
      aiMentions: { period: '', maxAnswers: 20, columns: [], rows: {} },
      history,
      citations: { note: 'API matrix·graph 연동 후 채움', top: [] },
    },
    questions,
  });

  const outFile = path.join(DATA_DIR, `snapshot-${edition}.json`);
  if (DRY_RUN) {
    console.log(`[dry-run] ${edition}: 브랜드 ${rankings.length}곳 · 질문 ${questions.length}개 · 실패 ${failed}건 — 파일을 쓰지 않았습니다.`);
    return;
  }
  fs.writeFileSync(outFile, `${JSON.stringify(snapshot, null, 2)}\n`);
  fs.writeFileSync(
    currentPath,
    `${JSON.stringify(
      {
        snapshot: `snapshot-${edition}.json`,
        edition,
        measuredAt: snapshot.meta.measuredAt,
        methodology: snapshot.meta.methodology,
        stale: failed > 0,
        staleNotice:
          failed > 0
            ? `일부 응답(${failed}건)을 받지 못해 저장된 ${edition} 자료 일부가 비어 있을 수 있습니다.`
            : `${edition} 측정을 아직 받지 못했어요. 지금 보이는 것은 ${current?.edition ?? edition} 자료입니다.`,
      },
      null,
      2,
    )}\n`,
  );
  console.log(`저장 완료: ${outFile} · 실패 ${failed}건 · stale=${failed > 0}`);
  if (failed > 0 && current) {
    // 실패가 있는데 파일을 새로 쓴 경우에도 경고만 남기고 종료 코드 0 유지(배포는 계속)
    console.warn('일부 단계 실패 — 스테일 배지가 켜집니다.');
  }
}

main().catch((err) => {
  console.error(`스냅샷 수집 실패: ${err.message}`);
  process.exit(1);
});
