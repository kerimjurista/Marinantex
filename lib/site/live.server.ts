import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ReactNode } from 'react';
import { createAdminClient } from '@/utils/supabase/admin';
import { isPro } from '@/lib/pro.server';
import { siteUrl } from './address';
import { barLine, fullName, type SiteContent } from './content';
import { sitePage, type Lang } from './words';
import { colors, designOf, FONTS, fontStack, PALETTES } from './designs';
import { draftContent, freeDraft, PHOTO_ID, readDraft, type SiteDraft } from './draft';

/** Siteler ziyaretçiye bu ortam değişkeniyle açılır; kapatılınca bütün siteler birden kapanır. */
export const siteOpen = () => process.env.LAWYER_SITES_OPEN === 'true';

/** `url`: sitenin asıl adresi. Çalışan bir av.tr adresi varsa odur, yoksa lexlieu.com altındaki adres. */
export type LiveSite = { owner: string; draft: SiteDraft; address: string; url: string; /** Değilse taslak ücretsiz hâline indirilmiştir; yazı ve ekip de görünmez. */ pro: boolean };

/** Avukatın kendi adresinin sahibi. Yalnız sahipliği gösterilmiş adres site açar. */
async function domainOwner(name: string): Promise<string | null> {
  const { data, error } = await createAdminClient().from('lawyer_site_domains').select('owner, proved_at').eq('name', name);
  if (error) throw error;
  return (data as { owner: string | null; proved_at: string | null }[]).find((row) => row.owner && row.proved_at)?.owner ?? null;
}
/** Bağlı ve şu an çalışan av.tr adresi. Okunamazsa site lexlieu.com adresinde açılmayı sürdürür. */
export async function liveDomain(owner: string): Promise<string | null> {
  const { data, error } = await createAdminClient().from('lawyer_site_domains').select('name, live').eq('owner', owner).maybeSingle();
  return !error && data?.live ? (data.name as string) : null;
}

/** `place`: lexlieu.com altındaki ad ya da avukatın kendi av.tr adresi. Yalnız yayında, onaylı ve kapatılmamış site döner. Kapalı olmasının nedeni ziyaretçiye söylenmez. */
export async function liveSite(place: string): Promise<LiveSite | null> {
  if (!siteOpen()) return null;
  const db = createAdminClient();
  const found = place.includes('.') ? await domainOwner(place) : null;
  if (place.includes('.') && !found) return null;
  const site = await db.from('lawyer_sites').select('owner, address, published').eq(found ? 'owner' : 'address', found ?? place).eq('online', true).maybeSingle();
  if (site.error) throw site.error;
  if (!site.data?.published || !site.data.address) return null;
  const owner = site.data.owner as string;
  const address = site.data.address as string;
  const [check, version, domain, pro] = await Promise.all([
    db.from('lawyer_site_checks').select('approved_at, blocked_at').eq('owner', owner).maybeSingle(),
    db.from('lawyer_site_versions').select('site').eq('owner', owner).eq('id', site.data.published).maybeSingle(),
    liveDomain(owner),
    isPro(owner),
  ]);
  if (check.error ?? version.error) throw check.error ?? version.error;
  const draft = readDraft(version.data?.site);
  return draft && check.data?.approved_at && !check.data.blocked_at ? { owner, draft: pro ? draft : freeDraft(draft), address, pro, url: pro && domain ? `https://${domain}` : siteUrl(address) } : null;
}

/** Avukatın bıraktığı eski adres, sitesi yayındaysa bugünkü adresine gider. */
export async function movedSite(address: string): Promise<LiveSite | null> {
  if (!siteOpen() || address.includes('.')) return null;
  const db = createAdminClient();
  const old = await db.from('lawyer_site_old_addresses').select('owner').eq('address', address).maybeSingle();
  if (old.error || !old.data) return null;
  const site = await db.from('lawyer_sites').select('address').eq('owner', old.data.owner).maybeSingle();
  return site.data?.address && site.data.address !== address ? liveSite(site.data.address as string) : null;
}

/** Yalnız yayındaki sürümün fotoğrafı; taslaktaki veya eski sürümdeki fotoğraf istenemez. */
export async function livePhoto({ owner, draft }: LiveSite, id: string): Promise<Uint8Array | null> {
  if (!PHOTO_ID.test(id) || (draft.scene !== id && (draft.photo !== id || draft.hidden.includes('photo')))) return null;
  const { data, error } = await createAdminClient().from('lawyer_site_photos').select('image').eq('owner', owner).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? new Uint8Array(Buffer.from(data.image as string, 'base64')) : null;
}

const read = (file: string) => readFileSync(path.join(process.cwd(), 'components/site', file), 'utf8');
let sheets: { rules: string; faces: { family: string; css: string }[] } | null = null;
/** Sayfaya yalnız kullanılan yazı tipleri yazılır. */
function styles(used: readonly string[]): string {
  sheets ??= {
    rules: (read('site.css') + read('site-premium.css')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '\n'),
    faces: [...(read('site-fonts.css') + readFileSync(path.join(process.cwd(), 'app/typefaces.css'), 'utf8')).matchAll(/@font-face\s*\{[^}]*\}/g)].map(([css]) => ({
      css: css.replace(/\s*\n\s*/g, ' '), family: /font-family:\s*['"]?([^;'"]+)/.exec(css)?.[1].trim() ?? '',
    })),
  };
  const names = used.map((name) => name.replace(/'/g, ''));
  return sheets.faces.filter(({ family }) => names.includes(family)).map(({ css }) => css).join('\n') + sheets.rules;
}

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export type SiteDocument = { title: string; description?: string; canonical?: string; design?: string; palette?: number; index?: boolean; article?: boolean; /** Paylaşılan bağlantıda görünen resmin tam adresi. */ share?: string; lang?: Lang; /** Sayfanın iki dildeki tam adresi. */ languages?: Partial<Record<Lang, string>>; body: ReactNode };
/** Betiksiz, kendi başına duran sayfa. Uygulamanın düzeni, çerez kutusu ve kodu bu sayfaya hiç girmez. */
export async function siteDocument({ title, description, canonical, design: key = '', palette = 0, index = false, article = false, share, lang = 'tr', languages = {}, body }: SiteDocument): Promise<string> {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const design = designOf(key);
  const tones = colors(PALETTES[design.palettes[palette] ?? design.palettes[0]]);
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${tones.ac}"/><circle cx="16" cy="16" r="6" fill="${tones.on}"/></svg>`;
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)}</title>` +
    (description ? `<meta name="description" content="${escape(description)}"><meta property="og:description" content="${escape(description)}">` : '') +
    `<meta property="og:title" content="${escape(title)}"><meta property="og:type" content="${article ? 'article' : 'website'}"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="${tones.bg}">` +
    (share ? `<meta property="og:image" content="${escape(share)}"><meta name="twitter:card" content="summary_large_image">` : '') +
    (canonical ? `<meta property="og:url" content="${escape(canonical)}">` : '') +
    (index ? '' : '<meta name="robots" content="noindex">') +
    (canonical ? `<link rel="canonical" href="${escape(canonical)}">` : '') +
    (languages.tr && languages.en ? Object.entries(languages).map(([code, link]) => `<link rel="alternate" hreflang="${code}" href="${escape(link)}">`).join('') : '') +
    `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(icon)}">` +
    `<style>${styles([FONTS[design.head], FONTS[design.body]])}\nhtml{scroll-behavior:smooth}body{margin:0;background:${tones.bg}}.ls{min-height:100vh}.ls .ls-text{max-width:720px}.ls .ls-text h1{font-size:34px;line-height:1.2;margin:0 0 24px}.ls .ls-text h2{font-size:21px;margin:32px 0 8px}.ls .ls-text p{margin:0 0 12px}.ls .ls-text a{text-decoration:underline;text-underline-offset:3px}@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}</style>` +
    `</head><body>${renderToStaticMarkup(body)}</body></html>`;
}

export const siteStyle = (key: string, palette: number) => {
  const design = designOf(key);
  const tones = colors(PALETTES[design.palettes[palette] ?? design.palettes[0]]);
  return { ...Object.fromEntries(Object.entries(tones).map(([name, value]) => [`--${name}`, value])), '--head': fontStack(design.head), '--body': fontStack(design.body), '--w': design.weight, '--z': 1 };
};

export const liveContent = (draft: SiteDraft, lang: Lang = 'tr'): SiteContent => draftContent(draft, null, '/foto/', lang);
/** Arama sonucunda yalnız kimlik görünür; anahtar sözcük, uzmanlık veya şehir sıralaması için söz eklenmez. */
export const siteMeta = (url: string, content: SiteContent) => ({
  title: fullName(content),
  description: [fullName(content), barLine(content)].filter(Boolean).join(', '),
  canonical: url + sitePage('home', content.lang),
  share: `${url}/paylas${content.lang === 'en' ? '-en' : ''}.png`,
});
