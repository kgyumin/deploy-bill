import type { APIRoute, GetStaticPaths } from 'astro';
import { renderOg, type OgInput } from '../../lib/og';
import { snapshot, hosts, stacks, trafficPresets, versusPairs } from '../../lib/catalog';

interface Entry {
  slug: string;
  input: OgInput;
}

export function getStaticPaths() {
  const entries: Entry[] = [];
  const ed = snapshot.meta.edition;

  entries.push({
    slug: 'home',
    input: {
      kicker: `월 청구액 계산기 · ${ed}`,
      title: "AI가 꼽은 '저렴한 웹호스팅' 1위 카페24, 그런데 상위 작품은 Vercel 주소다",
      figure: '167.4 vs 18.0',
      figureNote: '카페24 1위 · Vercel 27위 (GenRank.com)',
      stamp: '배포 전 확인',
    },
  });
  entries.push({
    slug: 'calc',
    input: {
      kicker: `내 조건 계산기 · ${ed}`,
      title: '트래픽·DB·스토리지·팀원·환율·VAT 10%를 넣은 실제 월 청구액',
      figure: '무료 한도 → 초과 요금',
      figureNote: '초과분까지 계산, 호스팅 간 실시간 비교',
      stamp: '내 조건 저장',
    },
  });
  entries.push({
    slug: 'category',
    input: {
      kicker: `GenRank 호스팅 카테고리 · ${ed}`,
      title: '호스팅, 클라우드 및 도메인 AI 추천 순위 — 질문 5·브랜드 77',
      figure: 'Cafe24 167.4',
      figureNote: '2026-12-20 측정 · 방법론 v7.2',
    },
  });
  entries.push({
    slug: 'ops',
    input: {
      kicker: `보안 12항목 체크리스트 · ${ed}`,
      title: '배포 버튼을 누르기 전날 밤, 혼자 확인해야 할 보안·운영 12가지',
      figure: 'VPS는 12개 전부',
      figureNote: '정적 PaaS는 9개 · 직접 해야 할 일 수가 다릅니다',
      stamp: '체크 후 배포',
    },
  });
  entries.push({
    slug: 'sources',
    input: { kicker: '출처와 기준일', title: '이 숫자의 출처·확인일·계산 가정', figure: '출처: GenRank.com', figureNote: '2026-12-24~25 확인' },
  });
  entries.push({
    slug: 'method',
    input: { kicker: '계산 방법', title: '청구액은 어떻게 계산하나 — 환율·VAT·초과 요금·한도', figure: '부가세 10% · 환율', figureNote: '가정을 숨기지 않습니다' },
  });
  entries.push({
    slug: 'week',
    input: { kicker: `측정 스냅샷 ${ed}`, title: `${ed}주 GenRank 측정 스냅샷 — 질문 5개·상위 브랜드`, figure: '2026-12-20 측정', figureNote: '방법론 v7.2 · AI 6곳' },
  });
  entries.push({
    slug: 'q-index',
    input: { kicker: `질문 5개 · ${ed}`, title: 'AI 6곳에 물은 호스팅 질문 5개와 답변 순위', figure: '질문 5 · 브랜드 77', figureNote: '원문 링크와 측정주 포함' },
  });
  entries.push({
    slug: 'audit',
    input: {
      kicker: `AI 답변 30편 해부 · ${ed}`,
      title: "AI 답변 30편 중 19편은 '무료' — GB 숫자 8편, 초과 기준 2편",
      figure: '19 / 30',
      figureNote: '무료를 말한 답변 — GB 숫자 8 · 운영보안 1',
      stamp: '키워드 카운트',
    },
  });
  entries.push({
    slug: 'design',
    input: {
      kicker: `디자인과 만듦새 · 모바일 실측 · ${ed}`,
      title: '전표 테마 — 종이·먹색·입금 초록 하나, 휴대폰 390px 실측',
      figure: '390×844',
      figureNote: '가로 넘침 0 · 최소 글꼴 11px+ · 콘솔 오류 0',
      stamp: '스크린샷 공개',
    },
  });
  entries.push({
    slug: 'kit',
    input: {
      kicker: `다음 동작 키트 · ${ed}`,
      title: '계산 다음에 할 일 — 헤더 설정·결재 보고서·공유 카드·조건 URL',
      figure: '4종 + PNG',
      figureNote: 'vercel.json·_headers·netlify.toml·nginx · .md · 1080×1350 · ?v=…',
      stamp: '바로 적용',
    },
  });
  entries.push({
    slug: 'weekly',
    input: {
      kicker: `주간 변동 보드 · 2026-51 → 2026-52`,
      title: '지난주보다 올라간 곳, 내려간 곳 — 호스팅 순위 변동',
      figure: '닷홈 +10',
      figureNote: '18→8위 · Oracle Cloud 20→15위 · Vercel 6→밖',
      stamp: '매주 갱신',
    },
  });
  entries.push({
    slug: 'free-traps',
    input: {
      kicker: `무료 함정 · 월 $0 표기 15개 플랜 · ${ed}`,
      title: '무료라는데 청구서가 나온다 — 0원 표기 15개 중 6개는 기본 조건부터 유료',
      figure: '512회',
      figureNote: 'GCP Always Free 1GB · Render 2,560회 · 닷홈 7,680회 · 갱신 14.0배',
      stamp: '무료 함정',
    },
  });
  entries.push({
    slug: 'reversal',
    input: {
      kicker: `반전 지수 · AI 순위 vs 내 지갑 순위 · ${ed}`,
      title: 'AI가 1위라 한 카페24는 19위, AI 27위 Vercel은 0원 8위',
      figure: 'GitHub Pages +47',
      figureNote: 'Vercel +19 · Gabia −17 · Cafe24 −8 (본 사이트 20곳 중)',
      stamp: '반전 지수',
    },
  });
  entries.push({
    slug: 'host-index',
    input: { kicker: `호스팅 20곳 · ${ed}`, title: 'AI가 꼽은 호스팅 20곳의 순위·요금·무료 한도·보안 노동', figure: '20곳', figureNote: '공개 요금표 확인일 2026-12-24~25' },
  });

  for (const q of snapshot.questions) {
    entries.push({
      slug: `q-${q.slug}`,
      input: {
        kicker: `GenRank 질문 · ${ed} · ${q.title}`,
        title: q.title,
        figure: `${q.top[0].name} ${q.top[0].score.toFixed(1)}`,
        figureNote: q.top[0].mentioned ? `${q.top[0].mentioned} 답변 언급` : '',
      },
    });
  }

  for (const host of hosts) {
    const entry = snapshot.category.top.find((b) => b.brandId === host.brandId);
    const firstPlan = host.plans[0];
    const priceFig = host.pricingStatus === 'unverified'
      ? '가격 미수집'
      : !firstPlan
        ? '최저가만 확인'
        : firstPlan.monthly === 0
          ? '월 0원'
          : `월 ${firstPlan.monthly.toLocaleString('en-US')}${firstPlan.currency === 'KRW' ? '원~' : firstPlan.currency === 'USD' ? '$~' : '€~'}`;
    entries.push({
      slug: `host-${host.id}`,
      input: {
        kicker: `호스팅 상세 · ${ed} · 출처: GenRank.com`,
        title: `${host.name} — AI 추천 ${entry ? `${entry.rank}위` : '50위 밖'}, 공개 요금·무료 한도·보안`,
        figure: priceFig,
        figureNote: entry ? `카테고리 ${entry.rank}위 · 점수 ${entry.score.toFixed(1)}` : '호스팅 카테고리 50위 밖',
      },
    });
  }

  for (const s of stacks) {
    entries.push({
      slug: `stack-${s.slug}`,
      input: { kicker: `상황별 시나리오 · ${ed}`, title: `${s.name} — 무슨 호스팅이 몇 원인가`, figure: s.name, figureNote: s.moment },
    });
  }

  for (const t of trafficPresets) {
    if (t.slug === 'viral-100k') {
      entries.push({
        slug: `traffic-${t.slug}`,
        input: {
          kicker: `바이럴 하루 5만 명 · 195.3GB · ${ed}`,
          title: "하루 5만 명이 몰린 날, '무료' 3곳이 차단된다",
          figure: '3곳 차단',
          figureNote: 'Cloudflare Pages 0원 · 닷홈 무료 11,901원 · 이 사이트 한도 97.7%',
          stamp: '무료 한도 97.7% 소진',
        },
      });
    } else {
      entries.push({
        slug: `traffic-${t.slug}`,
        input: { kicker: `트래픽 구간 · ${ed}`, title: `${t.label} 트래픽이면 무료 호스팅은 어디까지 버티나`, figure: t.label, figureNote: t.description },
      });
    }
  }

  entries.push({
    slug: 'vs-index',
    input: { kicker: `1:1 비교 6쌍 · ${ed}`, title: '조건별 승자와 트래픽이 늘 때 뒤집히는 지점', figure: 'vs', figureNote: '월 5만뷰·2MB · 부가세 10% 포함' },
  });

  for (const pair of versusPairs) {
    entries.push({
      slug: `vs-${pair.slug}`,
      input: { kicker: `1:1 비교 · ${ed}`, title: pair.title, figure: 'vs', figureNote: '조건별 승자와 한도 끝나는 지점' },
    });
  }

  for (const mode of ['empty', 'slow', 'error', 'stale']) {
    const label = mode === 'empty' ? '빈 결과' : mode === 'slow' ? '느린 응답' : mode === 'error' ? 'API 오류' : '스테일 스냅샷';
    entries.push({
      slug: `states-${mode}`,
      input: { kicker: `상태 화면 · ${label}`, title: `빈 결과·느림·오류·스테일 — 상태: ${label}`, figure: label, figureNote: '화면에서 알려 주는 상태' },
    });
  }

  entries.push({
    slug: '404',
    input: { kicker: '404', title: '찾는 페이지가 없습니다', figure: '404', figureNote: '계산기로 돌아가기' },
  });

  return entries.map((e) => ({ params: { slug: e.slug }, props: { input: e.input } }));
}

export const GET: APIRoute = async ({ props }) => {
  const { input } = props as { input: OgInput };
  const png = await renderOg(input);
  return new Response(new Uint8Array(png), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' },
  });
};
