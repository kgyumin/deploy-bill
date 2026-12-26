import type { APIRoute, GetStaticPaths } from 'astro';
import { kitSnippets } from '../../../lib/kit-snippets';

export function getStaticPaths() {
  return kitSnippets.map((s) => ({ params: { file: s.fileName }, props: { snippet: s } }));
}

export const GET: APIRoute = ({ props }) => {
  const { snippet } = props as { snippet: (typeof kitSnippets)[number] };
  return new Response(snippet.snippet, {
    headers: {
      'Content-Type': snippet.contentType,
      'Content-Disposition': 'inline',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
