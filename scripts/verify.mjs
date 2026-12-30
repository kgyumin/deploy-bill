#!/usr/bin/env node
/**
 * 빌드 산출물(dist/) 검증 스크립트 — `npm run build` 마지막 단계
 * 1) 정적 HTML 개수·sitemap URL 수
 * 2) JS 없이 첫 HTML에 핵심 숫자·"출처: GenRank.com"·측정주가 들어 있는지
 * 3) 페이지별 <title>·meta description·og:image 존재와 중복 여부
 * 4) 내부 링크·OG 이미지 실제 파일 존재 여부
 * 5) API 키(grk_) 노출 0건, 그라데이션 CSS 0건, noindex는 404만
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const DIST = path.resolve(process.cwd(), 'dist');
const failures = [];
const warnings = [];
const check = (ok, msg) => {
  if (ok) console.log(`  ok   ${msg}`);
  else {
    console.log(`  FAIL ${msg}`);
    failures.push(msg);
  }
};

if (!fs.existsSync(DIST)) {
  console.error('dist/ 가 없습니다. 먼저 astro build 를 실행하세요.');
  process.exit(1);
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const files = walk(DIST);
const htmlFiles = files.filter((f) => f.endsWith('.html'));
const rel = (f) => path.relative(DIST, f).split(path.sep).join('/');
// GitHub Pages 프로젝트 페이지(BASE_PATH=/deploy-bill) 빌드에서도 og:image·링크 경로를 dist 기준으로 비교
const baseMatch = /<html[^>]*data-base="([^"]*)"/.exec(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8'));
const base = baseMatch?.[1] ?? '/';

console.log(`\n[1] 페이지 수 — HTML ${htmlFiles.length}개 · 전체 파일 ${files.length}개`);
check(htmlFiles.length >= 60, `정적 HTML 페이지 ${htmlFiles.length}개 (>=60 목표)`);

// sitemap
const sitemapIdx = path.join(DIST, 'sitemap-index.xml');
const sitemapFiles = files.filter((f) => /sitemap.*\.xml$/.test(f));
let sitemapUrls = 0;
for (const f of sitemapFiles) {
  const xml = fs.readFileSync(f, 'utf8');
  sitemapUrls += (xml.match(/<loc>/g) || []).length;
}
check(fs.existsSync(sitemapIdx), 'sitemap-index.xml 존재');
check(sitemapUrls >= 60, `sitemap URL ${sitemapUrls}개 (>=60)`);
check(files.some((f) => rel(f) === 'robots.txt'), 'robots.txt 생성');
const robots = path.join(DIST, 'robots.txt');
if (fs.existsSync(robots)) {
  const txt = fs.readFileSync(robots, 'utf8');
  check(/Allow:\s*\//.test(txt) && /Sitemap:/.test(txt), 'robots.txt Allow + Sitemap');
}

// 핵심 페이지 첫 HTML 검사 (fetch 없이 파일 그대로)
console.log('\n[2] 첫 HTML(JS 없이) 핵심 숫자·출처 표기');
const contentChecks = [
  ['index.html', ['출처: GenRank.com', '2026-52', '카페24', '167.4', 'Vercel', '0원', '보안', '2026-12-20 측정', '첫 화면 실측', 'AI 답변 30편 해부', '19', '8', '2', '1', '18→8위 (+10)', '20→15위 (+5)', '3→10위 (-7)', '6위→밖', 'GitHub Pages', '+47', '−17', '매주 월 07:00 .ics', '/audit/', '/weekly/', '/reversal/', '1인 개발자·예비 창업자', '바이럴 스트레스 테스트', '내 조건·청구서 저장함', '분기별 요금 점검 .ics', 'data-bill-save', '다시 오는 이유', '무료 함정', '월 $0 표기 15개', '512회', '14.0배', '/free-traps/', '청구서 부검표', 'AI 말 믿고 올렸다가 터진 청구서', '첫 배포 전날 밤, 트래픽 터지면 얼마 나올까?', '개인 블로그', '사이드 오픈', 'SNS 떡상', 'HN/커뮤니티 1면', '교차 부검', 'GenRank API v2', 'apiSynced: true', '호출 경로 11종', '19/30', '13/30', '3·1·0', '20,766원', '86,424원', '217,741원', '95,015원', '226,331원', '바로 실행하기', '영수증 PNG 저장', '조건 링크 복사', 'Cloudflare Pages 공식 요금', '내 저장함에 보관', '분기 점검 .ics', 'GenRank 원문', 'scenario=sns&v=200000&mb=2', 'detail-calc' ]],
  ['free-traps/index.html', ['무료 함정', '월 $0 표기 15개', '실제 0원', '512회', '2,560회', '7,680회', '14.00배', '20,766원', '17,329원', '8,543원', '5,455원', '1,653원', '51/55', '출처: GenRank.com', '19', '8', '2', '13']],
  ['sources/index.html', ['Authorization: Bearer', 'X-API-Key', '/categories/services-hosting/history?weeks=9&amp;top=15', '/questions/{slug}/results', 'language=ko']], 
  ['calc/index.html', ['월 청구액', 'Dothome', 'Vercel', '보안', '내 조건·청구서 저장함', '분기별 요금 점검 .ics', 'data-bill-save', 'data-save-plan']],
  ['c/services-hosting/index.html', ['출처: GenRank.com', '167.4', '53.1', '18.0', '2026-12-20 측정']],
  ['q/hosting-best-general-2/index.html', ['Cafe24', '83.0', '23/24', '출처: GenRank.com', '저렴한 웹호스팅 추천해 줘']],
  ['q/hosting-best-general-3/index.html', ['Vultr', '51.8', 'Oracle Cloud']],
  ['host/vercel/index.html', ['Vercel', '100GB', '20', '출처: GenRank.com']],
  ['host/cafe24/index.html', ['Cafe24', '167.4', '450원']],
  ['host/dothome/index.html', ['Dothome', '15GB', '60원/GB']],
  ['host/ionos/index.html', ['IONOS', 'Essential', '$4', '무제한']],
  ['host/aws/index.html', ['Lightsail', '$3.5', '0.13', 'Free plan']],
  ['host/gcp/index.html', ['e2-micro', '$6.11', '0.12']],
  ['host/azure/index.html', ['Static Web Apps', '13.14', '0.12']],
  ['host/ncp/index.html', ['Micro-g1', '13,000원', '85,120원', '100원']],
  ['host/render/index.html', ['Static Site', '750', '0.15']],
  ['host/railway/index.html', ['Hobby', '$5', '0.05']],
  ['host/flyio/index.html', ['Machine', '2.19', '0.04']],
  ['vs/vercel-vs-cloudflare-pages/index.html', ['Cloudflare Pages', 'Vercel', '100GB']],
  ['ops/index.html', ['보안', 'TLS', '비밀값', '12항목']],
  ['sources/index.html', ['출처와 기준일', 'genrank.com', '1338.19', 'Authorization: Bearer']],
  ['method/index.html', ['1024', '10%', '부가세']],
  ['week/2026-52/index.html', ['2026-52', '출처: GenRank.com', '측정 스냅샷']],
  ['states/empty/index.html', ['빈 결과']],
  ['states/slow/index.html', ['연결이 느립니다']],
  ['states/error/index.html', ['429', 'Retry-After']],
  ['states/stale/index.html', ['스테일']],
  ['audit/index.html', ['30편', '19', '8', '2', '출처: GenRank.com', '2026-52', '문맥 미검증', '키워드']],
  ['design/index.html', ['390', '스크린샷', '디자인과 만듦새', '출처: GenRank.com', 'meta-table.mjs', '저장함·차액 비교', 'mobile-390-saved.png']],
  ['kit/index.html', ['vercel.json', '_headers', 'netlify.toml', 'nginx-security-headers.conf', 'GitHub Pages', '.md', '1080×1350', '?v=']],
  ['weekly/index.html', ['2026-51', '2026-52', 'Dothome', 'Oracle Cloud', '.ics', '출처: GenRank.com']],
  ['reversal/index.html', ['반전 지수', 'GitHub Pages', '+47', 'Vercel', '+19', 'Gabia', '−17', 'Cafe24', '−8', '출처: GenRank.com']],
  ['traffic/viral-100k/index.html', ['하루 5만 명', '195.3GB', '차단', 'Cloudflare Pages', '11,901원', '97.7%']],
  ['q/hosting-best-general-2/index.html', ['AI 답변 해부', '이 질문 답변']],
];
for (const [file, needles] of contentChecks) {
  const full = path.join(DIST, file);
  if (!fs.existsSync(full)) {
    check(false, `${file} 존재`);
    continue;
  }
  const html = fs.readFileSync(full, 'utf8');
  const missing = needles.filter((n) => !html.includes(n));
  check(missing.length === 0, `${file} — ${missing.length === 0 ? `${needles.length}개 문자열 확인` : `누락: ${missing.join(', ')}`}`);
}

// meta 검사
console.log('\n[3] 페이지별 title·description·og:image·canonical·JSON-LD');
const titles = new Map();
const descs = new Map();
const missingMeta = [];
const missingOg = [];
const noOgImageFile = [];
const noJsonLd = [];
const noindexPages = [];
let emojiFree = true;
const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

for (const file of htmlFiles) {
  const r = rel(file);
  const html = fs.readFileSync(file, 'utf8');
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
  const desc = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '';
  const og = /<meta property="og:image" content="([^"]*)"/.exec(html)?.[1] ?? '';
  const canon = /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1] ?? '';
  if (!title) missingMeta.push(`${r}: title`);
  if (!desc) missingMeta.push(`${r}: description`);
  if (!og) missingOg.push(`${r}`);
  if (!canon) missingMeta.push(`${r}: canonical`);
  if (r !== '404.html' && !/application\/ld\+json/.test(html)) noJsonLd.push(r);
  if (/<meta name="robots" content="noindex/.test(html)) noindexPages.push(r);
  if (emojiRe.test(html)) emojiFree = false;
  titles.set(title, (titles.get(title) || 0) + 1);
  descs.set(desc, (descs.get(desc) || 0) + 1);
  if (og) {
    try {
      let p = decodeURIComponent(new URL(og).pathname);
      if (base !== '/' && p.startsWith(base)) p = '/' + p.slice(base.length);
      const ogFile = path.join(DIST, p.replace(/^\/+/, ''));
      if (!fs.existsSync(ogFile)) noOgImageFile.push(`${r} → ${p}`);
    } catch {
      noOgImageFile.push(`${r} → ${og}`);
    }
  }
}
check(missingMeta.length === 0, `title/description/canonical 누락 ${missingMeta.length}건 ${missingMeta.slice(0, 5).join(' / ')}`);
check(missingOg.length === 0, `og:image 누락 ${missingOg.length}건`);
const dupTitles = [...titles.entries()].filter(([, n]) => n > 1);
check(dupTitles.length === 0, `고유 title (${titles.size}/${htmlFiles.length}) ${dupTitles.slice(0, 3).map(([t]) => t).join(' / ')}`);
const dupDescs = [...descs.entries()].filter(([, n]) => n > 1);
check(dupDescs.length === 0, `고유 description (${descs.size}/${htmlFiles.length})`);
check(noOgImageFile.length === 0, `og:image 파일 존재 (누락 ${noOgImageFile.length}건 ${noOgImageFile.slice(0, 3).join(' / ')})`);
check(noJsonLd.length === 0, `JSON-LD 없음 (${noJsonLd.length}건 ${noJsonLd.slice(0, 3).join(' / ')})`);
check(noindexPages.every((p) => p === '404.html'), `noindex 페이지는 404만 (${noindexPages.join(', ') || '없음'})`);
check(emojiFree, '금지 이모지 문자 0건');

// 내부 링크·OG 파일
console.log('\n[4] 내부 링크·정적 자산');
const broken = [];
const assetBroken = [];
for (const file of htmlFiles) {
  const html = fs.readFileSync(file, 'utf8');
  const hrefs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  for (const href of hrefs) {
    if (!href || href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('#') || href.startsWith('data:')) continue;
    let p = href.split('#')[0].split('?')[0];
    if (!p.startsWith('/')) continue;
    if (base !== '/' && p.startsWith(base)) p = '/' + p.slice(base.length);
    const target = path.join(DIST, p.replace(/^\/+/, ''));
    const exists = (() => {
      if (fs.existsSync(target) && fs.statSync(target).isFile()) return true;
      if (fs.existsSync(path.join(target, 'index.html'))) return true;
      if (fs.existsSync(target + '.html')) return true;
      return false;
    })();
    if (!exists) {
      if (/\.(css|js|png|svg|woff2?)$/.test(p)) assetBroken.push(`${rel(file)} → ${href}`);
      else broken.push(`${rel(file)} → ${href}`);
    }
  }
}
check(broken.length === 0, `깨진 내부 페이지 링크 ${broken.length}건 ${broken.slice(0, 5).join(' | ')}`);
check(assetBroken.length === 0, `깨진 정적 자산 ${assetBroken.length}건 ${assetBroken.slice(0, 5).join(' | ')}`);

// 키 노출·금지 디자인
console.log('\n[5] API 키 노출·금지 디자인');
const allText = files.filter((f) => /\.(html|js|mjs|css|json|xml|txt)$/.test(f)).map((f) => ({ f: rel(f), t: fs.readFileSync(f, 'utf8') }));
const keyHits = allText.filter((x) => /grk_[A-Za-z0-9]{6,}/.test(x.t)).map((x) => x.f);
check(keyHits.length === 0, `grk_ 키 패턴 0건 ${keyHits.join(', ')}`);
const envHits = allText.filter((x) => /GENRANK_API_KEY\s*[:=]\s*['"][^'"]+['"]/.test(x.t)).map((x) => x.f);
check(envHits.length === 0, `API 키 리터럴 0건 ${envHits.join(', ')}`);
const cssFiles = files.filter((f) => f.endsWith('.css'));
const gradientHits = cssFiles.filter((f) => /gradient\(/i.test(fs.readFileSync(f, 'utf8'))).map(rel);
check(gradientHits.length === 0, `CSS gradient() 0건 ${gradientHits.join(', ')}`);
const htmlGradient = allText.filter((x) => x.f.endsWith('.html') && /gradient\(/i.test(x.t)).map((x) => x.f);
check(htmlGradient.length === 0, `HTML 인라인 gradient 0건 ${htmlGradient.join(', ')}`);
const externalImg = allText.filter((x) => x.f.endsWith('.html') && /<img[^>]+src="http/.test(x.t)).map((x) => x.f);
check(externalImg.length === 0, `외부 이미지 <img> 0건 ${externalImg.join(', ')}`);

// 새 기능 산출물·가드레일
console.log('\n[6] 새 기능 산출물·가드레일');
const leftoverPhrase = allText.filter((x) => x.f.endsWith('.html') && x.t.includes('스냅샷 예시 / API 연동 예정')).map((x) => x.f);
check(leftoverPhrase.length === 0, `'스냅샷 예시 / API 연동 예정' 잔존 문구 0건 ${leftoverPhrase.slice(0, 5).join(', ')}`);

const mustExist = [
  'reports/deploy-bill-default.md',
  'kit/files/vercel.json',
  'kit/files/_headers',
  'kit/files/netlify.toml',
  'kit/files/nginx-security-headers.conf',
  'downloads/genrank-weekly-reminder.ics',
  'downloads/monthly-limit-check.ics',
  'pages-meta.json',
];
for (const relPath of mustExist) {
  check(fs.existsSync(path.join(DIST, relPath)), `산출물 ${relPath}`);
}
const screens = files.filter((f) => rel(f).startsWith('screens/') && f.endsWith('.png'));
check(screens.length >= 8, `스크린샷 파일 ${screens.length}장 (>=8)`);

// v8 — GenRank 원문 인라인 링크·부검표·주간 자동 갱신 워크플로
const homeHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
const genrankInline = (homeHtml.match(/https:\/\/www\.genrank\.com\//g) || []).length;
check(genrankInline >= 40, `첫 화면 GenRank 원문 링크 ${genrankInline}개 (>=40 — 자료 옆 인라인)`);
check((homeHtml.match(/data-cross-row=/g) || []).length === 3, '교차 부검 3행 카드');
check((homeHtml.match(/data-autopsy-tab=/g) || []).length === 4, '원클릭 시나리오 탭 4개');
const wfPaths = ['.github/workflows/weekly-genrank-sync.yml', '.github/workflows-template/weekly-genrank-sync.yml'];
check(wfPaths.some((p) => fs.existsSync(path.join(process.cwd(), p))), '주간 자동 갱신 워크플로 weekly-genrank-sync.yml 존재');
for (const cfg of ['deploy.yml', 'ci.yml']) {
  check(fs.existsSync(path.join(process.cwd(), '.github/workflows-template', cfg)), `워크플로 템플릿 ${cfg}`);
}

// answerAudit — 원문(response_text) 대량 노출 없이 파생 카운트 + ≤100자 인용만
const snapPath = path.join(process.cwd(), 'src', 'data', 'snapshot-2026-52.json');
if (fs.existsSync(snapPath)) {
  const snap = JSON.parse(fs.readFileSync(snapPath, 'utf8'));
  const audit = snap.answerAudit;
  check(Boolean(audit), '스냅샷 answerAudit 존재');
  if (audit) {
    check(audit.totalAnswers === 30, `answerAudit.totalAnswers = ${audit.totalAnswers} (30편)`);
    check(audit.metrics.free.total === 19 && audit.metrics.freeAndGb.total === 8 && audit.metrics.gbWithOverage.total === 2 && audit.metrics.opsSecurity.total === 1, 'answerAudit 핵심 4수 (19·8·2·1)');
    check(audit.evidence.every((e) => typeof e.excerpt === 'string' && e.excerpt.length <= 100), `answerAudit 근거 인용 ≤100자 (${audit.evidence.length}개, 최대 ${Math.max(...audit.evidence.map((e) => e.excerpt.length))}자)`);
    check(!/"response_text"\s*:/.test(JSON.stringify(audit)), 'answerAudit에 response_text 원문 키 없음');
  }
}
const metaJson = path.join(DIST, 'pages-meta.json');
if (fs.existsSync(metaJson)) {
  const pm = JSON.parse(fs.readFileSync(metaJson, 'utf8'));
  check(pm.count >= 59, `pages-meta.json ${pm.count}쪽 (404 제외 정적 HTML)`);
  const designHtml = fs.readFileSync(path.join(DIST, 'design', 'index.html'), 'utf8');
  check(!designHtml.includes('<!--PAGES_META_TABLE-->'), 'design 전 페이지 메타 표 자리표시자 치환됨');
}
const mdReport = fs.readFileSync(path.join(DIST, 'reports', 'deploy-bill-default.md'), 'utf8');
check(mdReport.includes('# 배포 전 청구서') && mdReport.includes('출처') && mdReport.includes('상위 5개 적합 플랜'), '기본 보고서 .md 내용 확인');

// [7] v9 — 런타임 상태(빈 결과·지연·실패) · AI 과신 지수 · 오안내 TOP 3 · 관심 스택 · 주간 갱신 실행 코드
console.log('\n[7] v9 런타임 상태·AI 과신 지수·오안내 TOP 3·관심 스택·주간 갱신');
const weeklyPath = path.join(DIST, 'api', 'weekly-status.json');
const hostsIdxPath = path.join(DIST, 'api', 'hosts-index.json');
check(fs.existsSync(weeklyPath), '산출물 api/weekly-status.json (주간 신선도 확인이 fetch)');
check(fs.existsSync(hostsIdxPath), '산출물 api/hosts-index.json (/host/ 검색·필터가 fetch)');
if (fs.existsSync(weeklyPath)) {
  const w = JSON.parse(fs.readFileSync(weeklyPath, 'utf8'));
  check(w.ok === true && Array.isArray(w.editions) && w.editions.includes('2026-52') && w.apiSynced === true && w.source === 'GenRank.com', `weekly-status.json — edition ${w.edition} · editions ${JSON.stringify(w.editions)} · apiSynced ${w.apiSynced}`);
  check(!/grk_/.test(JSON.stringify(w)), 'weekly-status.json 에 API 키 패턴 없음');
}
if (fs.existsSync(hostsIdxPath)) {
  const h = JSON.parse(fs.readFileSync(hostsIdxPath, 'utf8'));
  check(h.ok === true && Array.isArray(h.items) && h.items.length === 20 && h.count === 20, `hosts-index.json — 호스팅 ${h.items?.length}곳`);
  check(h.items.every((it) => typeof it.keywords === 'string' && typeof it.href === 'string' && typeof it.priceLabel === 'string'), 'hosts-index.json 항목 — keywords·href·priceLabel 포함');
}
const v9HomeNeedles = [
  'data-overconfidence',
  '이번 주 AI 과신 지수',
  '13/19 (68%)',
  '한도 기준까지 말한 건 6편뿐',
  'data-misinfo-top3',
  '최악의 무료 오안내 TOP 3',
  'data-misinfo-rank="1"',
  'data-misinfo-rank="2"',
  'data-misinfo-rank="3"',
  'Render — $0라던 Static Site (Hobby), 이 달 20,766원',
  'GCP — $0라던 Always Free e2-micro, 이 달 17,329원',
  'NCP — $0라던 Micro-g1 (첫 1년 무료), 이 달 8,543원',
  'data-watch-panel',
  'data-watch-toggle',
  '관심 스택에 담기',
  '다음 주 재방문 변동 배지',
  'data-freshness',
  'data-freshness-copy',
  'data-freshness-retry',
  'api/weekly-status.json',
  'data-state="loading"',
  'sk-fresh',
];
const v9Missing = v9HomeNeedles.filter((n) => !homeHtml.includes(n));
check(v9Missing.length === 0, `첫 화면 v9 요소 ${v9HomeNeedles.length}종 ${v9Missing.length === 0 ? '확인' : `누락: ${v9Missing.join(', ')}`}`);
check((homeHtml.match(/data-watch-toggle/g) || []).length === 3, '오안내 TOP 3 카드마다 관심 스택 버튼 3개');
check(homeHtml.indexOf('data-overconfidence') < homeHtml.indexOf('<h1'), '과신 지수 바가 첫 화면 최상단(h1 보다 먼저)');
const hostIdxHtml = fs.readFileSync(path.join(DIST, 'host', 'index.html'), 'utf8');
const v9HostNeedles = ['data-host-filter', 'data-host-filter-input', 'data-host-filter-list', 'data-host-filter-retry', 'data-host-filter-reset', 'data-host-filter-copy', 'api/hosts-index.json', 'data-state="loading"'];
const v9HostMissing = v9HostNeedles.filter((n) => !hostIdxHtml.includes(n));
check(v9HostMissing.length === 0, `/host/ 검색·필터 요소 ${v9HostNeedles.length}종 ${v9HostMissing.length === 0 ? '확인' : `누락: ${v9HostMissing.join(', ')}`}`);
check(hostIdxHtml.includes('JS 없이 보는 호스팅 20곳 전체 표'), '/host/ 정적 HTML 폴백 표 유지');
const stateErrHtml = fs.readFileSync(path.join(DIST, 'states', 'error', 'index.html'), 'utf8');
check(stateErrHtml.includes('load-state.ts') && stateErrHtml.includes('fetchJsonState') && stateErrHtml.includes('describeLoadState'), '상태 페이지 — 구현 코드(load-state.ts·fetchJsonState·describeLoadState) 안내');
const jsFiles = files.filter((f) => f.endsWith('.js'));
const jsBlob = jsFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
check(jsBlob.includes('AbortController'), '클라이언트 번들에 AbortController (지연 타임아웃 처리)');
check(jsBlob.includes('api/weekly-status.json') && jsBlob.includes('api/hosts-index.json'), '클라이언트 번들이 실제 fetch 경로 두 개를 부른다');
check(jsBlob.includes('hf-skeleton') && jsBlob.includes('sk sk-name'), '클라이언트 번들에 로딩 스켈레톤(hf-skeleton·sk)');
check(jsBlob.includes('다시 시도') && jsBlob.includes('빈 결과'), '클라이언트 번들에 상태 문구(다시 시도·빈 결과)');
check(jsBlob.includes('deploy-bill:watch:v1'), '클라이언트 번들에 관심 스택 localStorage 키');
const pkgNow = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
check(Boolean(pkgNow.scripts['sync:genrank']) && Boolean(pkgNow.scripts['sync:genrank:weekly']), 'package.json 스크립트 sync:genrank·sync:genrank:weekly');
check(fs.existsSync(path.join(process.cwd(), 'scripts', 'weekly-sync.sh')), 'scripts/weekly-sync.sh (매주 갱신 실행 스크립트)');
const wfTpl = path.join(process.cwd(), '.github', 'workflows-template', 'weekly-genrank-sync.yml');
if (fs.existsSync(wfTpl)) {
  const wfTxt = fs.readFileSync(wfTpl, 'utf8');
  check(wfTxt.includes('npm run sync:genrank') && wfTxt.includes("cron: '0 22 * * 0'") && wfTxt.includes('workflow_dispatch'), '워크플로 weekly-genrank-sync.yml — cron + workflow_dispatch + npm run sync:genrank');
}
const stateShots = files.filter((f) => rel(f).startsWith('screens/') && /state-/.test(rel(f))).map(rel);
if (stateShots.length >= 4) {
  check(true, `v9 상태 스크린샷 ${stateShots.length}장 (loading·slow·error·empty·empty-api·watch)`);
} else {
  console.log(`  warn v9 상태 스크린샷 ${stateShots.length}장 — scripts/measure.py 를 실행해야 dist/screens 에 반영됩니다`);
  warnings.push('v9 상태 스크린샷 부족 — scripts/measure.py 재실행 필요');
}
const readmeText = fs.readFileSync(path.join(process.cwd(), 'README.md'), 'utf8');
for (const needle of ['AbortController', 'fetchJsonState', 'describeLoadState', 'api/weekly-status.json', 'api/hosts-index.json', 'sync:genrank', 'AI 과신 지수', '최악의 무료 오안내 TOP 3', '관심 스택']) {
  check(readmeText.includes(needle), `README v9 문구 — ${needle}`);
}

console.log(`\n결과: ${failures.length === 0 ? 'PASS' : `FAIL (${failures.length}건)`}${warnings.length ? ` · 경고 ${warnings.length}` : ''}`);
if (failures.length) {
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
