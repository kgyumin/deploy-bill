import { url, siteBase } from './catalog.ts';

export type JsonLd = Record<string, unknown>;

export function absoluteUrl(path: string): string {
  const site = (import.meta.env.SITE as string | undefined) ?? 'https://deploy-bill.github.io';
  let p = path || '/';
  // base 경로(예: /deploy-bill)가 끝 슬래시 유무와 관계없이 이미 붙어 있으면 한 번만 남긴다.
  // (홈 페이지의 Astro.url.pathname이 '/deploy-bill'처럼 끝 슬래시 없이 올 때 '/deploy-bill/deploy-bill'이 되던 문제)
  const baseNoSlash = siteBase.replace(/\/+$/, '');
  if (baseNoSlash && (p === baseNoSlash || p.startsWith(`${baseNoSlash}/`))) {
    p = p.slice(baseNoSlash.length) || '/';
  }
  const withBase = url(p);
  const origin = site.endsWith('/') ? site.slice(0, -1) : site;
  return `${origin}${withBase}`;
}

export function ogImageUrl(slug: string): string {
  return absoluteUrl(`/og/${slug}.png`);
}

export function breadcrumbLd(items: { name: string; path: string }[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: absoluteUrl(it.path),
    })),
  };
}

export function webAppLd(name: string, description: string, path: string): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name,
    description,
    url: absoluteUrl(path),
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Any',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' },
    inLanguage: 'ko-KR',
    isAccessibleForFree: true,
  };
}

export function faqLd(items: { q: string; a: string }[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((it) => ({
      '@type': 'Question',
      name: it.q,
      acceptedAnswer: { '@type': 'Answer', text: it.a },
    })),
  };
}

export function datasetLd(name: string, description: string, path: string, measuredAt: string): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name,
    description,
    url: absoluteUrl(path),
    temporalCoverage: '2026-12-20',
    dateModified: measuredAt,
    creator: { '@type': 'Organization', name: 'GenRank.com', url: 'https://www.genrank.com' },
    license: 'https://www.genrank.com/terms',
    isBasedOn: 'https://www.genrank.com/ko-kr/c/services-hosting',
  };
}
