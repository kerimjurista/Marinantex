import type { CSSProperties } from 'react';
import { LegalPage, MissingSite } from '@/components/site/legal';
import { SiteView } from '@/components/site/site-view';
import { SITE_HEADER, siteUrl } from '@/lib/site/address';
import { SITE_POLICY } from '@/lib/site/policy';
import { liveContent, livePhoto, liveSite, siteDocument, siteMeta, siteStyle, type SiteDocument } from '@/lib/site/live.server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Ön bellek kısa tutulur: yayından kaldırılan site en geç bir dakika içinde kapanır.
const CACHE = 'public, max-age=0, s-maxage=60, must-revalidate';
const SAFE = {
  'Content-Security-Policy': SITE_POLICY,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};
async function html(page: SiteDocument, status = 200) {
  const live = status === 200;
  return new Response(await siteDocument(page), {
    status,
    headers: { ...SAFE, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': live ? CACHE : 'no-store', ...(page.index ? {} : { 'X-Robots-Tag': 'noindex' }) },
  });
}

/** middleware.ts avukat adreslerini buraya yönlendirir. Oturum ve çerez okunmaz. */
export async function GET(request: Request, { params }: { params: Promise<{ address: string; path?: string[] }> }) {
  const { address, path = [] } = await params;
  const style = (key = '', palette = 0) => siteStyle(key, palette) as CSSProperties;
  const missing = (home: boolean) => html({ title: 'Sayfa bulunamadı', body: <MissingSite style={style()} home={home} /> }, 404);
  try {
    // Uygulamanın kendi adresinden açılamaz; böylece bir avukat sitesi Lexlieu sayfası gibi gösterilemez.
    if (request.headers.get(SITE_HEADER) !== address) return new Response(null, { status: 404 });
    const site = await liveSite(address);
    if (!site) return await missing(false);
    const { draft } = site;
    const route = path.join('/');

    if (path[0] === 'foto' && path.length === 2) {
      const image = await livePhoto(site, path[1]);
      return image
        ? new Response(new Uint8Array(image), { headers: { ...SAFE, 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=300, s-maxage=60' } })
        : new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    if (route === 'robots.txt') return new Response(`User-agent: *\nAllow: /\nSitemap: ${siteUrl(address)}/sitemap.xml\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': CACHE } });
    if (route === 'sitemap.xml')
      return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${siteUrl(address)}/</loc></url></urlset>`, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE } });

    const content = liveContent(draft);
    const meta = siteMeta(address, content);
    const look = { design: draft.design, palette: draft.palette };
    if (route === '') return await html({ ...meta, ...look, index: true, body: <SiteView content={content} {...look} live /> });
    if (route === 'yasal-uyari' || route === 'gizlilik') {
      const lawyer = `${draft.title} ${draft.name}`;
      return await html({ title: `${route === 'gizlilik' ? 'Gizlilik' : 'Yasal uyarı'} | ${meta.title}`, ...look, body: <LegalPage content={content} style={style(draft.design, draft.palette)} page={route} lawyer={lawyer} /> });
    }
    return await missing(true);
  } catch (error) {
    console.error('Avukat sitesi açılamadı', error instanceof Error ? error.message : (error as { code?: string })?.code);
    return new Response('Site şu anda açılamıyor. Biraz sonra yeniden deneyin.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '30' } });
  }
}
