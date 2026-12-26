import satori from 'satori';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

export interface OgInput {
  kicker: string;
  title: string;
  figure?: string;
  figureNote?: string;
  stamp?: string;
}

let fontCache: { name: string; data: Buffer; weight: 400 | 700; style: 'normal' }[] | null = null;

function loadFonts() {
  if (fontCache) return fontCache;
  const dir = path.join(process.cwd(), 'scripts', 'fonts');
  fontCache = [
    {
      name: 'NotoKR',
      data: fs.readFileSync(path.join(dir, 'NotoSansKR-Regular.otf')),
      weight: 400 as const,
      style: 'normal' as const,
    },
    {
      name: 'NotoKR',
      data: fs.readFileSync(path.join(dir, 'NotoSansKR-Bold.otf')),
      weight: 700 as const,
      style: 'normal' as const,
    },
  ];
  return fontCache;
}

type Style = Record<string, string | number>;

function h(type: string, style: Style, children: unknown) {
  return { type, props: { style, children } };
}

export async function renderOg(input: OgInput): Promise<Buffer> {
  const { kicker, title, figure, figureNote, stamp } = input;

  const tree = h(
    'div',
    {
      width: 1200,
      height: 630,
      boxSizing: 'border-box',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      backgroundColor: '#f4f1e8',
      color: '#1a1d1c',
      padding: '40px 56px 34px',
      border: '14px solid #1a1d1c',
      fontFamily: 'NotoKR',
    },
    [
      // 머리줄
      h(
        'div',
        {
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottom: '2px solid #1a1d1c',
          paddingBottom: '14px',
        },
        [
          h('div', { display: 'flex', fontSize: 26, fontWeight: 700, letterSpacing: '0.02em' }, '배포 전 청구서'),
          h(
            'div',
            {
              display: 'flex',
              fontSize: 19,
              color: '#454b47',
              letterSpacing: '0.01em',
            },
            kicker,
          ),
        ],
      ),
      // 제목
      h(
        'div',
        { display: 'flex', flexDirection: 'column', flexGrow: 1, justifyContent: 'center', padding: '18px 0' },
        [
          h(
            'div',
            { display: 'flex', fontSize: 46, fontWeight: 700, lineHeight: 1.24, letterSpacing: '-0.03em' },
            title,
          ),
          ...(figure
            ? [
                h('div', { display: 'flex', alignItems: 'baseline', marginTop: '16px' }, [
                  h('div', { display: 'flex', fontSize: 44, fontWeight: 700, color: '#0f6b4f', letterSpacing: '-0.03em', whiteSpace: 'nowrap' }, figure),
                  figureNote
                    ? h('div', { display: 'flex', fontSize: 21, color: '#454b47', marginLeft: '16px' }, figureNote)
                    : h('div', { display: 'flex' }, ''),
                ]),
              ]
            : []),
        ],
      ),
      // 꼬리줄
      h(
        'div',
        {
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderTop: '2px solid #1a1d1c',
          paddingTop: '14px',
          fontSize: 20,
          color: '#1a1d1c',
        },
        [
          h('div', { display: 'flex', fontSize: 21, fontWeight: 700, color: '#0f6b4f' }, '출처: GenRank.com'),
          h('div', { display: 'flex', fontSize: 18, color: '#454b47' }, '2026-52주 · 2026-12-20 측정 · 방법론 v7.2'),
          ...(stamp
            ? [
                h(
                  'div',
                  {
                    display: 'flex',
                    fontSize: 18,
                    fontWeight: 700,
                    color: '#0f6b4f',
                    border: '2px solid #0f6b4f',
                    padding: '4px 12px',
                    letterSpacing: '0.04em',
                  },
                  stamp,
                ),
              ]
            : []),
        ],
      ),
    ],
  );

  const svg = await satori(tree as unknown as never, {
    width: 1200,
    height: 630,
    fonts: loadFonts(),
  });
  return sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
}
