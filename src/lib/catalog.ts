import snapshotData from '../data/snapshot-2026-52.json';
import currentData from '../data/current.json';
import hostsData from '../data/hosts.json';
import fxData from '../data/fx.json';
import opsData from '../data/ops-checklist.json';
import type { Host, HostPlan, Scenario } from './settle.ts';
import { flattenPlans } from './settle.ts';

/* ------------------------------------------------------------------ */
/* 타입                                                                */
/* ------------------------------------------------------------------ */

export interface CategoryEntry {
  rank: number;
  brandId: string;
  name: string;
  score: number;
  entitySlug: string;
}

export interface QuestionTopEntry {
  rank: number;
  brandId: string;
  name: string;
  mentioned?: string;
  score: number;
  ci?: number;
}

export interface AiAnswer {
  service: string;
  model: string;
  weight: number;
  mentions: string[];
  excluded: string[];
  citations: string[];
}

export interface Question {
  slug: string;
  title: string;
  url: string;
  questionIndex: number;
  brandCount: number;
  summary: string;
  top: QuestionTopEntry[];
  aiAnswers: AiAnswer[];
  trend?: { weeks: string[]; rows: Record<string, (number | null)[]> };
  citations: { source: string; count: number; ais: string[] }[];
}

export interface OpsItem {
  id: number;
  key: string;
  title: string;
  short: string;
  question: string;
  risk: string;
  riskLevel: '높음' | '중간' | '낮음';
  weight: number;
  how: string;
  basis: string;
}

export interface AuditMetric {
  label: string;
  short: string;
  total: number;
  per: Record<string, number>;
}

export interface AuditEvidence {
  metric: string;
  questionSlug: string;
  service: string;
  model: string;
  excerpt: string;
}

export interface AnswerAudit {
  ruleVersion: string;
  totalAnswers: number;
  questionCount: number;
  metrics: Record<string, AuditMetric>;
  subKeywords: Record<string, { label: string; total: number }>;
  perQuestion: Record<string, { title: string; answers: number; metrics: Record<string, number>; services: string[] }>;
  evidence: AuditEvidence[];
  notes: string[];
}

export interface Snapshot {
  meta: {
    source: string;
    edition: string;
    measuredAt: string;
    methodology: string;
    fetchedAt: string;
    fetchedVia: string;
    apiSynced: boolean;
    note: string;
    categoryKey: string;
    categoryName: string;
    categoryUrl: string;
    questionCount: number;
    brandCount: number;
    aiPanel: string[];
    measuredLabel: string;
  };
  category: {
    url: string;
    editionUrl: string;
    top: CategoryEntry[];
    aiMentions: {
      period: string;
      maxAnswers: number;
      columns: string[];
      rows: Record<string, number[]>;
    };
    history: { weeks: string[]; rows: Record<string, number[]> };
    citations: { note: string; top: { rank: number; source: string; count: number }[] };
  };
  questions: Question[];
  answerAudit: AnswerAudit;
}

/* ------------------------------------------------------------------ */
/* 데이터                                                              */
/* ------------------------------------------------------------------ */

export const snapshot = snapshotData as unknown as Snapshot;
export const answerAudit = snapshot.answerAudit;
export const current = currentData;
export const hosts = (hostsData as unknown as { hosts: Host[]; checkedAt: string; note: string }).hosts;
export const hostsMeta = { checkedAt: hostsData.checkedAt, note: hostsData.note };
export const fx = fxData;
export const ops = opsData as unknown as {
  title: string;
  basisNote: string;
  items: OpsItem[];
  selfOpsByType: Record<string, number[]>;
  platformHandlesByType: Record<string, number[]>;
};

export const GENRANK_ORIGIN = 'https://www.genrank.com';

export function genrankEntityUrl(slug: string): string {
  return `${GENRANK_ORIGIN}/ko-kr/e/${slug}`;
}

export function genrankQuestionUrl(slug: string): string {
  return `${GENRANK_ORIGIN}/ko-kr/q/${slug}`;
}

export function genrankCategoryUrl(): string {
  return snapshot.category.url;
}

/* ------------------------------------------------------------------ */
/* 경로 helpers (GitHub Pages base 경로 대응)                          */
/* ------------------------------------------------------------------ */

const RAW_BASE = import.meta.env.BASE_URL || '/';
const BASE = RAW_BASE.endsWith('/') ? RAW_BASE : `${RAW_BASE}/`;

export function url(path: string): string {
  const clean = path.replace(/^\/+/, '');
  return `${BASE}${clean}`;
}

export const siteBase = BASE;

/* ------------------------------------------------------------------ */
/* 브랜드 ↔ 호스트 연결                                                */
/* ------------------------------------------------------------------ */

export function brandByBrandId(brandId: string | null): CategoryEntry | null {
  if (!brandId) return null;
  return snapshot.category.top.find((b) => b.brandId === brandId) ?? null;
}

/** 질문별 브랜드 순위 (top10 안에 없으면 null) */
export function questionRankFor(question: Question, brandId: string | null): QuestionTopEntry | null {
  if (!brandId) return null;
  return question.top.find((t) => t.brandId === brandId) ?? null;
}

export function questionBySlug(slug: string): Question | undefined {
  return snapshot.questions.find((q) => q.slug === slug);
}

export function hostBySlug(id: string): Host | undefined {
  return hosts.find((h) => h.id === id);
}

export function hostByName(name: string): Host {
  const h = hosts.find((x) => x.name === name);
  if (!h) throw new Error(`host not found: ${name}`);
  return h;
}

/** 호스트에 연결된 모든 플랜 (HostPlan) */
export function hostPlans(host: Host): HostPlan[] {
  return flattenPlans([host]);
}

export const verifiedHosts = hosts.filter((h) => h.pricingStatus === 'verified' && h.plans.length > 0);
export const unverifiedHosts = hosts.filter((h) => h.pricingStatus === 'unverified' || h.plans.length === 0);

/* ------------------------------------------------------------------ */
/* 시나리오 프리셋                                                     */
/* ------------------------------------------------------------------ */

export interface StackPreset {
  slug: string;
  name: string;
  moment: string;
  description: string;
  overrides: Partial<Scenario>;
}

export interface TrafficPreset {
  slug: string;
  label: string;
  bandwidthGB: number;
  description: string;
  /** 대역폭 대신 방문 수로 직접 지정하는 프리셋(바이럴 등) */
  visitsPerMonth?: number;
  presetNote?: string;
}

export const baseScenario: Scenario = {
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

export const stacks: StackPreset[] = [
  {
    slug: 'contest-demo',
    name: '공모전 데모',
    moment: '제출 하루 전 밤, 정적 데모 주소를 처음 올릴 때',
    description: '정적 사이트 · 월 방문 5만 · 페이지 2MB(월 약 98GB) · DB 없음 · 1인 · 무료 주소.',
    overrides: { visitsPerMonth: 50000, mbPerVisit: 2, storageGB: 1, needsDb: false, teamMembers: 1 },
  },
  {
    slug: 'static-blog',
    name: '정적 블로그',
    moment: '글을 꾸준히 올리지만 서버는 만지기 싫을 때',
    description: '정적 블로그 · 월 방문 3만 · 페이지 1.5MB(월 약 44GB) · DB 없음 · 1인.',
    overrides: { visitsPerMonth: 30000, mbPerVisit: 1.5, storageGB: 0.5, needsDb: false, teamMembers: 1 },
  },
  {
    slug: 'api-db-sideproject',
    name: 'API+DB 사이드 프로젝트',
    moment: '사이드 프로젝트에 로그인·데이터 저장이 필요해질 때',
    description: 'API+DB · 월 방문 10만 · 응답 0.5MB(월 약 49GB) · DB 필요 · 스토리지 5GB · 1인.',
    overrides: { visitsPerMonth: 100000, mbPerVisit: 0.5, storageGB: 5, needsDb: true, teamMembers: 1 },
  },
  {
    slug: 'small-shop',
    name: '소규모 쇼핑몰',
    moment: '국내 결제·상품 이미지를 올리는 첫 주문을 받을 때',
    description: '쇼핑몰 · 월 방문 30만 · 페이지 2.5MB(월 약 732GB) · DB 필요 · 스토리지 20GB · 2인.',
    overrides: { visitsPerMonth: 300000, mbPerVisit: 2.5, storageGB: 20, needsDb: true, teamMembers: 2 },
  },
  {
    slug: 'team-service',
    name: '팀 서비스',
    moment: '팀원 5명이 함께 배포·운영하는 서비스로 커질 때',
    description: '팀 서비스 · 월 방문 100만 · 페이지 1.5MB(월 약 1.46TB) · DB 필요 · 스토리지 100GB · 5인.',
    overrides: { visitsPerMonth: 1000000, mbPerVisit: 1.5, storageGB: 100, needsDb: true, teamMembers: 5 },
  },
];

export const trafficPresets: TrafficPreset[] = [
  { slug: '10gb', label: '월 10GB', bandwidthGB: 10, description: '월 방문 약 5,120회(페이지 2MB 기준)' },
  { slug: '100gb', label: '월 100GB', bandwidthGB: 100, description: '월 방문 약 5만 1,200회(페이지 2MB 기준)' },
  { slug: '1tb', label: '월 1TB', bandwidthGB: 1024, description: '월 방문 약 52만 4,000회(페이지 2MB 기준)' },
  {
    slug: 'viral-100k',
    label: '바이럴 하루 5만 명',
    bandwidthGB: 195.3,
    visitsPerMonth: 100000,
    description: '월 방문 약 10만 회(기본 5만 + 하루 5만, 페이지 2MB = 195.3GB)',
    presetNote: '기본 조건 5만 회에 하루 5만 명이 몰린 날을 더한 월 10만 방문(195.3GB)',
  },
];

export function scenarioForStack(stack: StackPreset, base: Scenario = baseScenario): Scenario {
  return { ...base, ...stack.overrides };
}

export function trafficVisits(preset: TrafficPreset, mbPerVisit: number): number {
  if (preset.visitsPerMonth != null) return preset.visitsPerMonth;
  return Math.round((preset.bandwidthGB * 1024) / mbPerVisit);
}

export function scenarioForTraffic(preset: TrafficPreset, base: Scenario = baseScenario): Scenario {
  return { ...base, visitsPerMonth: trafficVisits(preset, base.mbPerVisit) };
}

/* ------------------------------------------------------------------ */
/* 비교(vs) 페이지 6쌍                                                 */
/* ------------------------------------------------------------------ */

export interface VersusPair {
  slug: string;
  a: string; // host id
  b: string; // host id
  title: string;
  intro: string;
  aPlanId?: string;
  bPlanId?: string;
}

export const versusPairs: VersusPair[] = [
  {
    slug: 'vercel-vs-cloudflare-pages',
    a: 'vercel',
    b: 'cloudflare',
    aPlanId: 'vercel-hobby',
    bPlanId: 'cf-pages-free',
    title: 'Vercel Hobby vs Cloudflare Pages Free — 둘 다 0원, 한도가 다르다',
    intro: '둘 다 0원이지만 Vercel Hobby는 100GB/월·CDN 100만 요청, Cloudflare Pages는 정적 자산 요청 무제한·대역폭 과금 없음. 트래픽이 터질 때 갈립니다.',
  },
  {
    slug: 'vercel-vs-netlify',
    a: 'vercel',
    b: 'netlify',
    aPlanId: 'vercel-hobby',
    bPlanId: 'netlify-free',
    title: 'Vercel Hobby vs Netlify Free — 무료 티어의 기준이 GB이냐 크레딧이냐',
    intro: 'Vercel은 100GB·100만 요청이 명시돼 있고, Netlify Free는 월 300크레딧 한도입니다. 한도를 넘겼을 때 다음 단계 가격(Pro $20 vs Personal $9)도 다릅니다.',
  },
  {
    slug: 'vultr-vs-digitalocean',
    a: 'vultr',
    b: 'digitalocean',
    aPlanId: 'vultr-burst',
    bPlanId: 'do-basic-512m',
    title: 'Vultr vs DigitalOcean — $2.50 vs $4, 싼 쪽의 포함량은 확인해야 한다',
    intro: 'GenRank 저렴한 클라우드 서버 1위 Vultr는 $2.50/월~, 2위 DigitalOcean은 $4/월에 500GiB 전송 포함. 둘 다 보안 12항목은 전부 직접 해야 합니다.',
  },
  {
    slug: 'oracle-vs-vultr',
    a: 'oracle',
    b: 'vultr',
    aPlanId: 'oracle-always-free',
    bPlanId: 'vultr-burst',
    title: 'Oracle Cloud Always Free vs Vultr — 0원의 대가는 홈 리전·용량·유휴 정지',
    intro: 'Oracle Always Free는 AMD 마이크로 2대 + Ampere A1 2 OCPU·12GB가 0원. 대신 홈 리전 제한과 out of host capacity, 30일 유휴 정지 조건이 붙습니다.',
  },
  {
    slug: 'cafe24-vs-hostinger',
    a: 'cafe24',
    b: 'hostinger',
    aPlanId: 'cafe24-newautobahn',
    bPlanId: 'hostinger-premium',
    title: 'Cafe24 vs Hostinger — GenRank 1위와 3위, 450원 vs $2.99의 함정',
    intro: 'Cafe24는 공식 메인 최저 450원/월~ 표기, Hostinger Premium은 48개월 선불 $2.99/월(갱신 $10.99). 싼 첫 가격만 보면 놓치는 갱신가·약정·사양 차이를 비교합니다.',
  },
  {
    slug: 'github-pages-vs-vercel',
    a: 'github-pages',
    b: 'vercel',
    aPlanId: 'gh-pages-free',
    bPlanId: 'vercel-hobby',
    title: 'GitHub Pages vs Vercel Hobby — 둘 다 100GB, GitHub는 상업 용도 금지',
    intro: '둘 다 0원·100GB지만 GitHub Pages는 소프트 한도(초과 시 차단·안내)이고 상업 거래·SaaS 용도가 금지돼 있습니다. Vercel Hobby는 CDN 요청 100만까지 명시됩니다.',
  },
];

/* ------------------------------------------------------------------ */
/* 사이트 요약 수치 (첫 화면·메타에 사용)                              */
/* ------------------------------------------------------------------ */

export function findCategoryEntry(brandId: string): CategoryEntry | null {
  return snapshot.category.top.find((b) => b.brandId === brandId) ?? null;
}

export const headlineStats = (() => {
  const cafe24 = findCategoryEntry('cafe24')!;
  const hostinger = findCategoryEntry('hostinger')!;
  const vercel = findCategoryEntry('vercel')!;
  const q = questionBySlug('hosting-best-general-2')!;
  const q1 = q.top[0];
  const q2 = q.top[1];
  return {
    cafe24Score: cafe24.score,
    cafe24Rank: cafe24.rank,
    hostingerRank: hostinger.rank,
    vercelRank: vercel.rank,
    vercelScore: vercel.score,
    cheapQuestionTop: q1,
    cheapQuestionSecond: q2,
    cheapQuestionTitle: q.title,
    cheapQuestionSlug: q.slug,
  };
})();
