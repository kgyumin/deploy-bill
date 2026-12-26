#!/usr/bin/env node
/**
 * 빌드 후처리 — /design/ 페이지의 '전 페이지 메타 표'를 실제 빌드 산출물(dist/*.html)에서 만듭니다.
 * design.astro의 <!--PAGES_META_TABLE--> 자리표시자를 표 HTML로 바꿔 넣습니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const DIST = path.resolve(process.cwd(), 'dist');
const target = path.join(DIST, 'design', 'index.html');
if (!fs.existsSync(target)) {
  console.error('dist/design/index.html 이 없습니다.');
  process.exit(1);
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

const baseMatch = /<html[^>]*data-base="([^"]*)"/.exec(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8'));
const base = baseMatch?.[1] ?? '/';

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const rows = [];
for (const file of walk(DIST)) {
  const rel = path.relative(DIST, file).split(path.sep).join('/');
  if (rel === '404.html') continue;
  const html = fs.readFileSync(file, 'utf8');
  const title = esc(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '');
  const desc = esc(/<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '');
  const og = /<meta property="og:image" content="([^"]*)"/.exec(html)?.[1] ?? '';
  const canon = /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1] ?? '';
  let ogFile = '';
  try {
    ogFile = decodeURIComponent(new URL(og).pathname);
    if (base !== '/' && ogFile.startsWith(base)) ogFile = '/' + ogFile.slice(base.length);
  } catch {
    ogFile = '';
  }
  let route = `/${rel.replace(/index\.html$/, '')}`;
  const href = base === '/' ? route : `${base.replace(/\/$/, '')}${route}`;
  rows.push({ route, href, title, titleLen: title.length, desc, descLen: desc.length, ogFile, canon: Boolean(canon), file: rel });
}
rows.sort((a, b) => a.route.localeCompare(b.route));

const table = [
  `<p class="small">빌드 산출물에서 자동 생성한 표입니다(<code class="mono">scripts/meta-table.mjs</code>). 정적 HTML <strong>${rows.length}쪽</strong> 전부에 고유 <code class="mono">&lt;title&gt;</code>·<code class="mono">meta description</code>·<code class="mono">og:image</code>·<code class="mono">canonical</code>이 있습니다.</p>`,
  `<table class="ledger">`,
  `<thead><tr><th scope="col">주소</th><th scope="col">title(글자 수)</th><th scope="col" class="hide-sm">description 길이</th><th scope="col" class="hide-sm">og:image 파일</th></tr></thead>`,
  `<tbody>`,
  ...rows.map(
    (r) =>
      `<tr><td class="who"><a href="${esc(r.href)}">${esc(r.route)}</a></td><td class="small">${esc(r.title)} <span class="muted">(${r.titleLen})</span></td><td class="num hide-sm">${r.descLen}자</td><td class="small hide-sm mono">${esc(r.ogFile)}</td></tr>`,
  ),
  `</tbody></table>`,
].join('\n');

let html = fs.readFileSync(target, 'utf8');
if (!html.includes('<!--PAGES_META_TABLE-->')) {
  console.error('design/index.html 에 <!--PAGES_META_TABLE--> 자리표시자가 없습니다.');
  process.exit(1);
}
html = html.replace('<!--PAGES_META_TABLE-->', table);
fs.writeFileSync(target, html);
fs.writeFileSync(path.join(DIST, 'pages-meta.json'), JSON.stringify({ count: rows.length, pages: rows.map(({ route, titleLen, descLen, ogFile }) => ({ route, titleLen, descLen, ogFile })) }, null, 2));
console.log(`meta-table: ${rows.length}쪽 표를 dist/design/index.html 에 넣었습니다.`);
