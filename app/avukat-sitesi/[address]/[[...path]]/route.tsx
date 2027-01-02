import type { CSSProperties } from 'react';
import { CareerPage, LeavePage, NewsletterPage, NewsletterStep, OwnPage, PersonPage, stepTitle, type FormError, type Step } from '@/components/site/extra-pages';
import { ContactPage, type ContactTyped } from '@/components/site/contact-page';
import { LegalPage, MissingSite } from '@/components/site/legal';
import { PostPage, postPath, PostsPage, type Look } from '@/components/site/posts-page';
import { ReportPage } from '@/components/site/report-page';
import { SiteView } from '@/components/site/site-view';
import { SITE_HEADER, SITE_IP, siteUrl } from '@/lib/site/address';
import { SITE_POLICY } from '@/lib/site/policy';
import { liveContent, livePhoto, liveSite, movedSite, siteDocument, siteMeta, siteStyle, type LiveSite, type SiteDocument } from '@/lib/site/live.server';
import { mailOpen } from '@/lib/site/mail.server';
import { consentText } from '@/lib/site/newsletter';
import { askSubscription, confirmSubscription, leaveNewsletter, senderName } from '@/lib/site/newsletter.server';
import { hasCareer, partName } from '@/lib/site/content';
import { blocks } from '@/lib/site/extras';
import { postsIn, queryString, readQuery } from '@/lib/site/post';
import { bodyImages, excerpt } from '@/lib/site/post-body';
import { findPosts, livePost, livePostImage, livePosts, postImages } from '@/lib/site/posts.server';
import type { ContactError } from '@/lib/site/contact';
import { sendContact } from '@/lib/site/contact.server';
import { sendReport } from '@/lib/site/report.server';
import type { ReportError } from '@/lib/site/report';
import { cardName, withTeam } from '@/lib/site/team';
import { livePeople, livePersonPhoto } from '@/lib/site/team.server';
import { findPage, LANGS, sitePage, words, type FoundPage } from '@/lib/site/words';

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
/** `once`: kişiye özel bağlantıyla açılan veya form yanıtı olan sayfa; hiçbir yerde saklanmaz. */
async function html(page: SiteDocument, status = 200, once = false) {
  return new Response(await siteDocument(page), {
    status,
    headers: { ...SAFE, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': status === 200 && !once ? CACHE : 'no-store', ...(page.index ? {} : { 'X-Robots-Tag': 'noindex' }) },
  });
}
const style = (key = '', palette = 0) => siteStyle(key, palette) as CSSProperties;
const missing = (home: boolean) => html({ title: 'Sayfa bulunamadı', body: <MissingSite style={style()} home={home} /> }, 404);
const broken = (error: unknown) => {
  console.error('Avukat sitesi açılamadı', error instanceof Error ? error.message : (error as { code?: string })?.code);
  return new Response('Site şu anda açılamıyor. Biraz sonra yeniden deneyin.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '30' } });
};
const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

type Context = { params: Promise<{ address: string; path?: string[] }> };
const read = async (request: Request, { params }: Context) => {
  const { address, path = [] } = await params;
  // Uygulamanın kendi adresinden açılamaz; böylece bir avukat sitesi Lexlieu sayfası gibi gösterilemez.
  const own = request.headers.get(SITE_HEADER) === address;
  return { address, path, own, found: findPage('/' + path.join('/')), code: new URL(request.url).searchParams.get('k') ?? '' };
};

/** Sayfaların ortak bilgisi: o dildeki içerik, görünüm ve öteki dildeki eş sayfa. */
async function frame(site: LiveSite, { page, lang, item }: FoundPage) {
  const { draft } = site;
  // Yazılar okunamazsa site yazısız açılır, tümüyle kapanmaz.
  const all = await livePosts(site).catch(() => []);
  const posts = postsIn(all, lang, draft.areas);
  const make = (code: typeof lang) => ({ ...liveContent(draft, code), newsletter: draft.newsletter && mailOpen(), made: !site.pro });
  const content = make(lang);
  const other = lang === 'en' ? 'tr' : 'en';
  const has = !draft.en.on ? false
    : page === 'career' ? hasCareer(make(other))
    : page === 'page' ? false
    : page === 'posts' ? !item && all.some((post) => post.lang === other)
    : page !== 'confirm' && page !== 'leave';
  const paths = has ? Object.fromEntries(LANGS.map((code) => [code, site.url + sitePage(page, code, item)])) : {};
  const look: Look = {
    content, design: draft.design, palette: draft.palette, style: style(draft.design, draft.palette), hasPosts: posts.length > 0,
    alternate: draft.en.on ? (has ? sitePage(page, other, item) : sitePage('home', other)) : undefined,
  };
  const meta = siteMeta(site.url, content);
  const base = { design: draft.design, palette: draft.palette, lang, languages: paths, share: meta.share };
  return { posts, content, look, meta, base, url: site.url + sitePage(page, lang, item) };
}

/** middleware.ts avukat adreslerini buraya yönlendirir. Oturum ve çerez okunmaz. */
export async function GET(request: Request, context: Context) {
  try {
    const { address, path, own, found, code } = await read(request, context);
    if (!own) return new Response(null, { status: 404 });
    // Çıkış bağlantısı, site kapanmış olsa da çalışır.
    if (found?.page === 'leave') return await html({ title: stepTitle('leave', found.lang), lang: found.lang, body: <LeavePage step="leave" lang={found.lang} code={code.slice(0, 60)} style={style()} /> }, 200, true);
    const site = (await liveSite(address)) ?? (await movedSite(address));
    if (!site) return await missing(false);
    // Değiştirilen eski adres yenisine gider. Kendi adresi çalışan avukatın lexlieu.com adresi de ona yönlenir. Kalıcı değildir: av.tr adresi kapanırsa site burada açılmayı sürdürür.
    // Pro bitmişse tersi olur: av.tr adresi ücretsiz siteye gider.
    if (address.includes('.') ? !site.pro : site.url !== siteUrl(address))
      return new Response(null, { status: 307, headers: { Location: site.url + '/' + path.map(encodeURIComponent).join('/') + new URL(request.url).search, 'Cache-Control': code ? 'no-store' : CACHE } });
    const { draft } = site;
    // Ekip Pro üyelikle görünür.
    const office = site.pro && draft.kind === 'buro';

    if (path[0] === 'foto' && path.length === 2) {
      const image = (await livePhoto(site, path[1])) ?? (await livePostImage(site, path[1])) ?? (office ? await livePersonPhoto(site, path[1]) : null);
      return image
        ? new Response(new Uint8Array(image), { headers: { ...SAFE, 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=300, s-maxage=60' } })
        : new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    if (/^paylas(-en)?\.png$/.test(path[0] ?? '') && path.length === 1) {
      const lang = path[0] === 'paylas-en.png' ? 'en' : 'tr';
      if (lang === 'en' && !draft.en.on) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
      const { shareImage } = await import('@/lib/site/share-image.server');
      return new Response(await shareImage(liveContent(draft, lang), draft.design, draft.palette), { headers: { ...SAFE, 'Content-Type': 'image/png', 'Cache-Control': CACHE } });
    }
    if (path[0] === 'robots.txt') return new Response(`User-agent: *\nAllow: /\nSitemap: ${site.url}/sitemap.xml\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': CACHE } });
    if (path[0] === 'sitemap.xml') {
      const posts = (await livePosts(site)).filter((post) => draft.en.on || post.lang === 'tr');
      const people = office ? (await livePeople(site.owner)).people : [];
      const langs = LANGS.filter((lang) => lang === 'tr' || draft.en.on);
      const pages = langs.flatMap((lang) => [
        sitePage('home', lang), ...(posts.some((post) => post.lang === lang) ? [sitePage('posts', lang)] : []), ...(hasCareer(liveContent(draft, lang)) ? [sitePage('career', lang)] : []),
        ...liveContent(draft, lang).extras.filter(({ kind }) => kind === 'sayfa').map(({ slug }) => sitePage('page', lang, slug)),
        ...people.map(({ slug }) => sitePage('team', lang, slug)),
      ]);
      const urls = [...pages, ...posts.map(postPath)].map((page) => `<url><loc>${xml(site.url + page)}</loc></url>`).join('');
      return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE } });
    }
    if (!found || (found.lang === 'en' && !draft.en.on)) return await missing(true);

    const { page, lang, item } = found;
    const { posts, content, look, meta, base, url } = await frame(site, found);
    const t = words(lang);
    const team = async () => (office ? livePeople(site.owner) : { people: [], ownerCard: false });

    if (page === 'home') {
      // Ekip okunamazsa da site açılır.
      const { people, ownerCard } = await team().catch(() => ({ people: [], ownerCard: false }));
      const full = { ...withTeam(content, people, ownerCard), posts };
      return await html({ ...meta, ...base, index: true, body: <SiteView content={full} design={draft.design} palette={draft.palette} live alternate={look.alternate} postHref={postPath} allPosts={posts.length ? sitePage('posts', lang) : undefined} /> });
    }
    if (page === 'posts' && !item) {
      const query = readQuery(new URL(request.url).searchParams);
      const { all, found: hits } = await findPosts(site, query, lang);
      // Süzülmüş görünümler arama motorunda ayrı sayfa olarak yer almaz.
      return await html({ title: `${partName(content, 'posts')} | ${meta.title}`, canonical: url, ...base, index: all.length > 0 && !queryString(query), body: <PostsPage {...look} all={all} found={hits} query={query} /> });
    }
    if (page === 'posts') {
      const slug = item.replace(/\.pdf$/, '');
      const live = await livePost(site, slug, lang);
      if (!live) return await missing(true);
      const link = site.url + sitePage('posts', lang, slug);
      if (item.endsWith('.pdf')) {
        const { postPdf } = await import('@/lib/site/post-pdf.server');
        const file = await postPdf(live, await postImages(site, bodyImages(live.body)), `${meta.title}, ${link.slice(8)}`);
        return new Response(new Uint8Array(file), { headers: { ...SAFE, 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${slug}.pdf"`, 'Cache-Control': CACHE, 'X-Robots-Tag': 'noindex' } });
      }
      const others = posts.filter((post) => post.id !== slug);
      const near = [...others.filter((post) => post.area && post.area === live.post.area), ...others.filter((post) => !post.area || post.area !== live.post.area)].slice(0, 3);
      return await html({
        title: `${live.post.title} | ${meta.title}`, description: live.post.summary || excerpt(live.body), canonical: link, ...base, ...(live.post.cover && { share: site.url + live.post.cover }), index: true, article: true,
        body: <PostPage {...look} slug={slug} {...live} others={near} imageSrc={(id) => `/foto/${id}`} />,
      });
    }
    if (page === 'team') {
      const person = (await team()).people.find(({ slug }) => slug === item);
      if (!person) return await missing(true);
      const name = cardName(person.card, lang);
      const own = new Set([cardName(person.card), cardName(person.card, 'en'), person.card.name.trim()]);
      return await html({ title: `${name} | ${meta.title}`, description: `${name}, ${meta.title}`, canonical: url, ...base, index: true, body: <PersonPage {...look} person={person} posts={posts.filter((post) => own.has(post.author)).slice(0, 12)} /> });
    }
    if (page === 'career') return hasCareer(content) ? await html({ title: `${partName(content, 'career')} | ${meta.title}`, canonical: url, ...base, index: true, body: <CareerPage {...look} /> }) : await missing(true);
    if (page === 'page') {
      const own = content.extras.find(({ kind, slug }) => kind === 'sayfa' && slug === item);
      return own ? await html({ title: `${own.title} | ${meta.title}`, description: blocks(own.text).flatMap((block) => (block.kind === 'p' ? [block.text] : []))[0]?.slice(0, 200), canonical: url, ...base, index: true, body: <OwnPage {...look} page={own} /> }) : await missing(true);
    }
    if (page === 'newsletter') return draft.newsletter ? await html({ title: `${t.newsletter} | ${meta.title}`, canonical: url, ...base, body: <NewsletterPage {...look} open={mailOpen()} consent={consentText(senderName(draft), lang)} /> }) : await missing(true);
    if (page === 'contact') return draft.form ? await html({ title: `${t.write} | ${meta.title}`, canonical: url, ...base, body: <ContactPage {...look} lawyer={`${draft.title} ${draft.name}`} /> }) : await missing(true);
    if (page === 'report') return await html({ title: `${t.report} | ${meta.title}`, ...base, body: <ReportPage {...look} /> });
    if (page === 'confirm') return await html({ title: stepTitle('ask', lang), ...base, body: <NewsletterStep {...look} step="ask" code={code.slice(0, 60)} /> }, 200, true);
    return await html({ title: `${page === 'privacy' ? t.privacy : t.legal} | ${meta.title}`, ...base, body: <LegalPage content={content} style={look.style} alternate={look.alternate} page={page === 'privacy' ? 'privacy' : 'legal'} lawyer={`${draft.title} ${draft.name}`} /> });
  } catch (error) {
    return broken(error);
  }
}

/** Yalnız e-bülten formları, içerik bildirimi ve iletişim formu. Oturum olmadığı için başka bir siteden gönderilen form da ziyaretçinin kendisinin yapabileceğinden fazlasını yapamaz. */
export async function POST(request: Request, context: Context) {
  try {
    const { address, own, found, code } = await read(request, context);
    if (!own || !found) return new Response(null, { status: 404 });
    const { page, lang } = found;
    if (page === 'leave') {
      const step: Step = (await leaveNewsletter(code)) ? 'left' : 'unknown';
      return await html({ title: stepTitle(step, lang), lang, body: <LeavePage step={step} lang={lang} style={style()} /> }, step === 'left' ? 200 : 404, true);
    }
    if (Number(request.headers.get('content-length')) > (page === 'report' || page === 'contact' ? 20_000 : 4_000)) return new Response(null, { status: 413 });
    const site = await liveSite(address);
    if (!site) return await missing(false);
    const { draft } = site;
    const shut = page === 'contact' ? !draft.form : page !== 'report' && !draft.newsletter;
    if (shut || (lang === 'en' && !draft.en.on)) return await missing(true);
    const { look, meta, base } = await frame(site, found);
    if (page === 'contact') {
      const form = await request.formData().catch(() => null);
      if (!form) return new Response(null, { status: 400 });
      const result = await sendContact(site, form, request.headers.get(SITE_IP) ?? '');
      const text = (key: string, max: number) => String(form.get(key) ?? '').slice(0, max);
      const error: ContactError | undefined = result === 'sent' ? undefined : result;
      const typed: ContactTyped = { name: text('ad', 90), email: text('eposta', 120), phone: text('telefon', 30), message: text('mesaj', 2000) };
      return await html({ title: `${words(lang).write} | ${meta.title}`, ...base, body: <ContactPage {...look} lawyer={`${draft.title} ${draft.name}`} sent={!error} error={error} typed={typed} /> }, error ? (error === 'often' ? 429 : 400) : 200, true);
    }
    if (page === 'report') {
      const form = await request.formData().catch(() => null);
      if (!form) return new Response(null, { status: 400 });
      const result = await sendReport(site, form, request.headers.get(SITE_IP) ?? '');
      const text = (key: string, max: number) => String(form.get(key) ?? '').slice(0, max);
      const error: ReportError | undefined = result === 'sent' ? undefined : result;
      return await html({ title: `${words(lang).report} | ${meta.title}`, ...base, body: <ReportPage {...look} sent={!error} error={error} typed={{ reason: text('neden', 20), message: text('aciklama', 2000), email: text('eposta', 120) }} /> }, error ? (error === 'often' ? 429 : 400) : 200, true);
    }
    const tell = (step: Step, status = 200) => html({ title: `${stepTitle(step, lang)} | ${meta.title}`, ...base, body: <NewsletterStep {...look} step={step} /> }, status, true);
    if (page === 'confirm') return (await confirmSubscription(site.owner, code)) ? await tell('done') : await tell('old', 404);
    if (page !== 'newsletter') return new Response(null, { status: 405 });
    const form = await request.formData().catch(() => null);
    if (!form) return new Response(null, { status: 400 });
    const result = await askSubscription(site, form, lang, request.headers.get(SITE_IP) ?? '');
    if (result === 'sent') return await tell('sent');
    const status: Record<FormError, number> = { email: 400, consent: 400, often: 429, full: 409, down: 503 };
    return await html({ title: `${words(lang).newsletter} | ${meta.title}`, ...base, body: <NewsletterPage {...look} open={mailOpen()} consent={consentText(senderName(draft), lang)} error={result} email={String(form.get('eposta') ?? '').slice(0, 120)} /> }, status[result], true);
  } catch (error) {
    return broken(error);
  }
}
