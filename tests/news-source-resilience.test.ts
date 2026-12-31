import { it, expect, vi, afterEach } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('@/lib/config/env.server', () => ({ serverEnv: {} }));
vi.mock('@/lib/ai/model-provider', () => ({ resolveLegalModelWithFallback: vi.fn() }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it('returns available source health without a second round of requests when one feed hangs', async () => {
  vi.stubEnv('NEWS_GEMINI_SUMMARY', 'false');
  const { buildDashboardNewsPayload } = await import('@/lib/news/live-stream');
  vi.useFakeTimers();
  const request = vi.fn(async (url: string) => {
    if (url.includes('resmigazete.gov.tr')) return new Promise<Response>(() => {});
    if (url.includes('tbmm.gov.tr')) throw Error('offline');
    return new Response('<rss><channel></channel></rss>');
  });
  vi.stubGlobal('fetch', request);
  const result = buildDashboardNewsPayload({ activeCases: [] });
  await vi.advanceTimersByTimeAsync(4000);
  const news = await result;
  expect(news.sources.some((source) => source.success)).toBe(true);
  expect(news.sources.some((source) => !source.success)).toBe(true);
  expect(request.mock.calls.filter(([url]) => url.includes('resmigazete.gov.tr'))).toHaveLength(1);
  expect(news.items).toEqual([]);
});
import { publishable, isRecentPublication } from '../lib/news/publication';
it('accepts news articles but excludes social sources, homepages and stale badges',()=>{
 const source={sourceId:'example',sourceUrl:'https://example.org',link:'https://news.google.com/rss/articles/abc'};
 expect(publishable(source)).toBe(true);
 for(const link of ['https://x.com/a','https://mobile.twitter.com/a','javascript:alert(1)',source.sourceUrl])
   expect(publishable({...source,link})).toBe(false);
 expect(publishable({...source,sourceId:'x-twitter'})).toBe(false);
 const now=Date.parse('2026-12-20T00:00:00Z');
 expect(isRecentPublication('2026-12-19',now)).toBe(true);
 expect(isRecentPublication('2026-11-01',now)).toBe(false);
 expect(isRecentPublication('2026-12-22',now)).toBe(false);
});
import { publicationDate } from '../lib/news/publication';
it('does not invent publication times for malformed feeds',()=>{
 expect(publicationDate('')).toBeNull();
 expect(publicationDate('tarih yok')).toBeNull();
 expect(publicationDate('2026-12-20T01:00:00+03:00')).toBe('2026-12-19T22:00:00.000Z');
});
import { outdatedPage } from '../lib/news/publication';
it('rejects old pages that the search service dates as new',()=>{
 const page={title:'7599 sayılı Kanun',link:'https://www.resmigazete.gov.tr/eskiler/2026/12/20261210-1.htm',publishedAt:'2026-12-21T15:27:45Z'};
 expect(outdatedPage(page)).toBe(false);
 expect(outdatedPage({...page,link:'https://www.resmigazete.gov.tr/08.01.2026'})).toBe(true);
 expect(outdatedPage({...page,title:'Şiir yarışması 2016',link:'https://barobirlik.org.tr/a'})).toBe(true);
 expect(outdatedPage({...page,title:'2027 bütçe kanunu',link:'https://www.tbmm.gov.tr/a'})).toBe(false);
});
it('shows the new badge for one day only',()=>{
 const now=Date.parse('2026-12-22T12:00:00Z');
 expect(isRecentPublication('2026-12-21T13:00:00Z',now,1)).toBe(true);
 expect(isRecentPublication('2026-12-21T11:00:00Z',now,1)).toBe(false);
});

it('keeps empty or mostly unresolved scans out of the shared cache', async () => {
  const { isShareable } = await import('@/lib/news/live-stream');
  const rawItems = [{}, {}] as unknown as Parameters<typeof isShareable>[0]['rawItems'];
  expect(isShareable({ rawItems: [], unresolved: 0 })).toBe(false);
  expect(isShareable({ rawItems, unresolved: 3 })).toBe(false);
  expect(isShareable({ rawItems, unresolved: 2 })).toBe(true);
});
