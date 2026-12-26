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
check(htmlFiles.length >= 45, `정적 HTML 페이지 ${htmlFiles.length}개 (>=45 목표)`);

// sitemap
const sitemapIdx = path.join(DIST, 'sitemap-index.xml');
const sitemapFiles = files.filter((f) => /sitemap.*\.xml$/.test(f));
let sitemapUrls = 0;
for (const f of sitemapFiles) {
  const xml = fs.readFileSync(f, 'utf8');
  sitemapUrls += (xml.match(/<loc>/g) || []).length;
}
check(fs.existsSync(sitemapIdx), 'sitemap-index.xml 존재');
check(sitemapUrls >= 45, `sitemap URL ${sitemapUrls}개 (>=45)`);
check(files.some((f) => rel(f) === 'robots.txt'), 'robots.txt 생성');
const robots = path.join(DIST, 'robots.txt');
if (fs.existsSync(robots)) {
  const txt = fs.readFileSync(robots, 'utf8');
  check(/Allow:\s*\//.test(txt) && /Sitemap:/.test(txt), 'robots.txt Allow + Sitemap');
}

// 핵심 페이지 첫 HTML 검사 (fetch 없이 파일 그대로)
console.log('\n[2] 첫 HTML(JS 없이) 핵심 숫자·출처 표기');
const contentChecks = [
  ['index.html', ['출처: GenRank.com', '2026-52', '카페24', '167.4', 'Vercel', '0원', '보안', '2026-12-20 측정']],
  ['calc/index.html', ['월 청구액', 'Dothome', 'Vercel', '보안']],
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
  ['sources/index.html', ['출처와 기준일', 'genrank.com', '1338.19']],
  ['method/index.html', ['1024', '10%', '부가세']],
  ['week/2026-52/index.html', ['2026-52', '출처: GenRank.com', '측정 스냅샷']],
  ['states/empty/index.html', ['빈 결과']],
  ['states/slow/index.html', ['연결이 느립니다']],
  ['states/error/index.html', ['429', 'Retry-After']],
  ['states/stale/index.html', ['스테일']],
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

console.log(`\n결과: ${failures.length === 0 ? 'PASS' : `FAIL (${failures.length}건)`}${warnings.length ? ` · 경고 ${warnings.length}` : ''}`);
if (failures.length) {
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
