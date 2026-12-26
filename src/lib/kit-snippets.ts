/**
 * 다음 동작 키트 — 배포 유형별 기본 보안 헤더 설정 스니펫(/kit/ 탭 + /kit/files/* 정적 파일).
 * 모든 값은 비밀값이 아닌 공개 설정값이며 개인정보를 담지 않습니다.
 */

export interface KitSnippet {
  slug: string;
  tabLabel: string;
  fileName: string;
  contentType: string;
  appliesTo: string;
  summary: string;
  note: string;
  snippet: string;
}

const CSP =
  "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

export const kitSnippets: KitSnippet[] = [
  {
    slug: 'vercel-json',
    tabLabel: 'Vercel',
    fileName: 'vercel.json',
    contentType: 'application/json; charset=utf-8',
    appliesTo: 'Vercel 프로젝트 루트의 vercel.json',
    summary: 'Vercel은 프로젝트 루트의 vercel.json "headers"로 모든 응답에 보안 헤더를 붙일 수 있습니다.',
    note: '이미 vercel.json이 있으면 headers 배열만 합치세요. JSON에는 주석을 넣을 수 없습니다. CSP의 style-src \'unsafe-inline\'은 인라인 스타일을 쓰는 정적 사이트에서 필요하며, 인라인 스타일이 없다면 지워도 됩니다.',
    snippet: `{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Strict-Transport-Security", "value": "max-age=63072000; includeSubDomains; preload" },
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "Permissions-Policy", "value": "camera=(), microphone=(), geolocation=(), payment=()" },
        { "key": "Content-Security-Policy", "value": "${CSP}" }
      ]
    }
  ]
}
`,
  },
  {
    slug: 'headers-file',
    tabLabel: '_headers (Netlify·Cloudflare Pages)',
    fileName: '_headers',
    contentType: 'text/plain; charset=utf-8',
    appliesTo: 'Netlify 또는 Cloudflare Pages의 배포 산출물 루트(_headers)',
    summary: 'Netlify와 Cloudflare Pages는 빌드 출력 폴더 루트의 _headers 파일을 그대로 읽어 모든 경로에 헤더를 붙입니다.',
    note: '파일 이름은 확장자 없는 _headers 입니다. Astro를 쓴다면 public/_headers 에 두면 dist 루트로 복사됩니다. 들여쓰기는 스페이스 2칸, 경로는 /* 입니다.',
    snippet: `/*
  Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Content-Security-Policy: ${CSP}
`,
  },
  {
    slug: 'netlify-toml',
    tabLabel: 'netlify.toml',
    fileName: 'netlify.toml',
    contentType: 'text/plain; charset=utf-8',
    appliesTo: 'Netlify 프로젝트 루트의 netlify.toml',
    summary: 'netlify.toml의 [[headers]] 블록으로 빌드 설정과 함께 헤더를 관리합니다. _headers 파일과 둘 중 하나만 쓰면 됩니다.',
    note: '이미 netlify.toml이 있으면 [[headers]] 블록만 추가하세요. Netlify가 _headers 파일과 netlify.toml을 모두 보면 둘 다 적용될 수 있으니 한쪽으로 정리하세요.',
    snippet: `[[headers]]
  for = "/*"
  [headers.values]
    Strict-Transport-Security = "max-age=63072000; includeSubDomains; preload"
    X-Content-Type-Options = "nosniff"
    Referrer-Policy = "strict-origin-when-cross-origin"
    X-Frame-Options = "DENY"
    Permissions-Policy = "camera=(), microphone=(), geolocation=(), payment=()"
    Content-Security-Policy = "${CSP}"
`,
  },
  {
    slug: 'nginx-security-headers',
    tabLabel: 'Nginx (VPS)',
    fileName: 'nginx-security-headers.conf',
    contentType: 'text/plain; charset=utf-8',
    appliesTo: '직접 관리하는 VPS의 Nginx (server 블록 안에 include)',
    summary: 'VPS·클라우드에서 Nginx를 직접 관리한다면 이 스니펫을 server 블록에 include합니다.',
    note: 'add_header는 하위 location에 add_header가 하나라도 있으면 상속되지 않습니다. location마다 헤더를 다시 적지 말고 server 레벨에서 include하세요. 항상 붙이려고 always를 붙였습니다. 이 경우 보안 12항목 중 TLS·방화벽·OS 패치·모니터링도 직접 챙겨야 합니다.',
    snippet: `# /etc/nginx/snippets/security-headers.conf
# server { include /etc/nginx/snippets/security-headers.conf; ... }
add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header X-Frame-Options "DENY" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()" always;
add_header Content-Security-Policy "${CSP}" always;
`,
  },
];

export const githubPagesKit = {
  slug: 'github-pages',
  tabLabel: 'GitHub Pages (제약)',
  fileName: 'github-pages-alternative.md',
  appliesTo: 'GitHub Pages 프로젝트 사이트',
  summary: 'GitHub Pages는 응답 헤더를 사용자가 바꿀 수 없습니다. GitHub Pages로 배포 중이라면 아래 대안 중 하나를 고르세요.',
  note: 'GitHub Pages는 호스팅 서버에 _headers·vercel.json 같은 설정을 읽지 않으므로 HSTS·X-Frame-Options·X-Content-Type-Options·Permissions-Policy를 응답 헤더로 붙일 수 없습니다.',
  options: [
    'Cloudflare를 앞에 두기: 도메인 트래픽을 Cloudflare로 프록시(주황색 구름)하고 Response Header Transform Rule로 위 6개 헤더를 붙입니다. 무료 요금제에서 가능하며 별도 서버는 필요 없습니다.',
    '호스팅 이전: 정적 사이트라면 Cloudflare Pages(_headers 지원)·Netlify(_headers·netlify.toml)·Vercel(vercel.json)로 옮기면 위 스니펫을 그대로 씁니다. /reversal/ 에서 세 곳 모두 기본 조건 0원입니다.',
    'HTML meta로 할 수 있는 것만: CSP는 <meta http-equiv="Content-Security-Policy" content="...">, Referrer-Policy는 <meta name="referrer" content="strict-origin-when-cross-origin">로 일부 설정할 수 있지만 HSTS·X-Frame-Options·X-Content-Type-Options·Permissions-Policy는 meta로 설정할 수 없습니다.',
    '현실적 순서: 무료 호스팅의 제약을 인정하고 관리자 계정 2FA·의존성 점검·비밀값 분리·백업(저장소)·모니터링·개인정보 처리방침(보안 12항목 중 나머지)을 먼저 챙깁니다.',
  ],
};
