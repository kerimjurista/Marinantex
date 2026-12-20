import { sensitive, sanitize } from './context';
import type { Source } from './context';
export async function lookup(q: string, signal: AbortSignal): Promise<Source[]> {
  const api = process.env.HUKUK_AI_JURISUPRA_URL,
    token = process.env.HUKUK_AI_JURISUPRA_TOKEN;
  if (!api?.startsWith('https://') || !token) return [];
  try {
    const r = await fetch(api, {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: q.slice(0, 180), entityTypes: ['ARTICLE'] }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(2400)]),
    });
    if (!r.ok) return [];
    const data = await r.json();
    return (data.items || data.data?.items || [])
      .filter(
        (x: Record<string, string>) =>
          x.entityType === 'ARTICLE' &&
          x.lawId &&
          x.articleId &&
          x.snippet &&
          x.lawShortName &&
          !sensitive(x.snippet) &&
          x.snippet === sanitize(x.snippet),
      )
      .slice(0, 3)
      .map((x: Record<string, string>) => ({
        title: x.lawShortName + ' ' + (x.articleNoDisplay || ''),
        snippet: x.snippet.slice(0, 800).replace(/<[^>]*>/g, ''),
        url:
          'https://jurisupra.vercel.app/laws/' +
          encodeURIComponent(x.lawId) +
          '/articles/' +
          encodeURIComponent(x.articleId),
      }));
  } catch {
    return [];
  }
}
