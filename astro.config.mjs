// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// GitHub Pages(프로젝트 페이지) 무료 호스팅 호환:
//   SITE_URL=https://<github-user>.github.io
//   BASE_PATH=/<repo-name>
// 로컬 프리뷰는 기본값(site=https://deploy-bill.github.io, base=/)으로 그대로 동작합니다.
const site = process.env.SITE_URL || 'https://deploy-bill.github.io';
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  output: 'static',
  site,
  base,
  trailingSlash: 'ignore',
  integrations: [
    sitemap({
      filter: (page) => !page.includes('/og/') && !page.endsWith('.png'),
    }),
  ],
  build: {
    format: 'directory',
  },
  compressHTML: true,
});
