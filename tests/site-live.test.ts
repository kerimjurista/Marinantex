import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { addressBases, addressChoices, addressWords, bannedWord, identityOf, sameIdentity, SITE_DOMAIN, siteFont, siteHost, sitePath, type Identity } from '@/lib/site/address';
import { siteDraftSchema } from '@/lib/site/draft';

const supabase = vi.hoisted(() => vi.fn());
vi.mock('@supabase/ssr', () => ({ createServerClient: supabase }));
import { config, middleware } from '@/middleware';

const who = (patch: Partial<Identity> = {}): Identity => ({ kind: 'avukat', title: 'Avukat', name: 'Kerim Can Güzel', bar: 'Ankara Barosu', registry: '12345', office: '', ...patch });

it('adres addan üretilir, Türkçe harfler düzelir', () => {
  expect(addressBases(who())).toEqual(['kerimcanguzel', 'kerim-can-guzel', 'kerimguzel', 'av-kerimcanguzel']);
  expect(addressBases(who({ name: 'Av. ÇAĞRI IŞIK' }))).toEqual(['cagriisik', 'cagri-isik', 'av-cagriisik']);
  expect(addressWords("İnci O'Neil-Âdem Öğüş")).toEqual(['inci', 'oneil', 'adem', 'ogus']);
});
it('alınmış adrese sicil numarası, sonra sıra eklenir', () => {
  expect(addressChoices(who(), new Set(['kerimcanguzel']))[0]).toBe('kerimcanguzel-12345');
  expect(addressChoices(who(), new Set(['kerimcanguzel', 'kerimcanguzel-12345']))[0]).toBe('kerimcanguzel-12345-2');
});
it('büro adında şehir, dava türü ve övgü varsa o ad adrese girmez', () => {
  const office = (name: string, own = 'Ada Er') => addressBases(who({ kind: 'buro', office: name, name: own }));
  expect(office('Akasya Hukuk Bürosu')[0]).toBe('akasyahukuk');
  for (const name of ['Ankara Hukuk Bürosu', 'Boşanma Hukuk', 'En İyi Hukuk', 'Uzman Ceza Hukuk', 'Diyarbakır Hukuk']) expect(office(name)[0], name).toBe('adaer');
  // Soyadı şehir adı olan avukat kendi adını kullanabilir.
  expect(office('Aydın Hukuk Bürosu', 'Ada Aydın')[0]).toBe('aydinhukuk');
  expect(bannedWord('Vanlı Hukuk', [])).toBeNull();
});
it('üretilen her adres geçerlidir; çok kısa, ayrılmış ve fazla uzun adlar elenir', () => {
  for (const name of ['A B', 'Ap I', 'Мария Иванова', 'x'.repeat(80), 'Ma Il', '-- --']) for (const address of addressBases(who({ name }))) expect(address).toMatch(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/);
  expect(addressBases(who({ name: 'Ma Il' }))).not.toContain('mail');
});
it('onaydan sonra değişen kimlik fark edilir, büyük küçük harf ve boşluk fark sayılmaz', () => {
  const draft = siteDraftSchema.parse({ name: 'Ada  Er ', bar: 'Ankara Barosu', registry: '1', office: 'Boş' });
  const base = identityOf(draft);
  expect(base.office).toBe('');
  expect(sameIdentity(base, identityOf({ ...draft, name: 'ADA ER', phone: '0312' }))).toBe(true);
  for (const patch of [{ name: 'Ada Ek' }, { registry: '2' }, { bar: 'İzmir Barosu' }, { title: 'Prof. Dr.' as const }, { kind: 'buro' as const }]) expect(sameIdentity(base, identityOf({ ...draft, ...patch }))).toBe(false);
});
it('sunucu adı doğru ayrılır', () => {
  expect(siteHost('AdaEr.lexlieu.com:443')).toBe('adaer');
  expect(siteHost('lexlieu.com')).toBe('');
  expect(siteHost('www.lexlieu.com')).toBe('');
  for (const host of ['lexlieu.vercel.app', 'localhost:3000', 'adaer.lexlieu.com.kotu.com', 'kotulexlieu.com', null]) expect(siteHost(host)).toBeNull();
  for (const host of ['a.b.lexlieu.com', '-x.lexlieu.com', 'xn--abc.lexlieu.com', 'a_b.lexlieu.com']) expect(siteHost(host)).toBe('-');
});
it('eşleşme kuralları aynı alan adını yazar', () => {
  const source = readFileSync('middleware.ts', 'utf8') + readFileSync('next.config.ts', 'utf8');
  expect(source.split(SITE_DOMAIN.replace('.', '\\\\.') + '|av\\\\.tr').length - 1).toBe(2);
  expect(config.matcher).toHaveLength(2);
});

const visit = (path: string, init: { method?: string; headers?: Record<string, string> } = {}) =>
  middleware(new NextRequest('https://adaer.lexlieu.com' + path, { method: init.method, headers: { host: 'adaer.lexlieu.com', ...init.headers } }));
it('avukat adresinde uygulamanın hiçbir sayfası ve hizmeti açılmaz, oturum okunmaz', async () => {
  for (const path of ['/login', '/dashboard', '/dashboard/cases/1.png', '/api/site', '/api/site/photo?id=1', '/api/health', '/portal', '/auth/callback', '/_next/static/chunks/main.js', '/shared/x', '/avukat-sitesi/baska', '/foto/../api', '//evil', '/bilgi', '/tour/a.png']) {
    const response = await visit(path);
    expect(response.headers.get('x-middleware-rewrite'), path).toMatch(/\/avukat-sitesi\/adaer\/yok$/);
  }
  for (const [path, to] of [['/', ''], ['/gizlilik', '/gizlilik'], ['/robots.txt', '/robots.txt']]) expect((await visit(path)).headers.get('x-middleware-rewrite')).toBe('https://adaer.lexlieu.com/avukat-sitesi/adaer' + to);
  expect((await visit('/', { method: 'POST' })).status).toBe(405);
  expect(supabase).not.toHaveBeenCalled();
});
it('çerez ve sahte başlık siteye geçmez; uygulama adresinden site açılmaz', async () => {
  const response = await visit('/', { headers: { cookie: 'a=1', authorization: 'x', 'x-lexlieu-site': 'baska' } });
  expect(response.headers.get('x-middleware-request-x-lexlieu-site')).toBe('adaer');
  expect(response.headers.get('x-middleware-override-headers')?.split(',').sort()).toEqual(['host', 'x-lexlieu-site']);
  const app = await middleware(new NextRequest('https://lexlieu.vercel.app/avukat-sitesi/adaer', { headers: { host: 'lexlieu.vercel.app', 'x-lexlieu-site': 'adaer' } }));
  expect(app.status).toBe(404);
});
it('form yalnız e-bülten sayfalarında kabul edilir, onay kodu ve ziyaretçi adresi siteye geçer', async () => {
  const send = (path: string) => visit(path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-real-ip': '203.0.113.9', cookie: 'a=1' } });
  for (const path of ['/bulten', '/en/newsletter/leave?k=1', '/bulten/onay?k=1']) {
    const response = await send(path);
    expect(response.headers.get('x-middleware-rewrite')).toBe('https://adaer.lexlieu.com/avukat-sitesi/adaer' + path);
    expect(response.headers.get('x-middleware-request-x-lexlieu-ip')).toBe('203.0.113.9');
    expect(response.headers.get('x-middleware-override-headers')).not.toContain('cookie');
  }
  for (const path of ['/', '/gizlilik', '/en/publications', '/api/site/newsletter']) expect((await send(path)).status, path).toBe(405);
  expect((await visit('/gizlilik?k=1')).headers.get('x-middleware-rewrite')).not.toContain('k=');
  expect((await visit('/en/publications?q=kira')).headers.get('x-middleware-rewrite')).toContain('?q=kira');
});
it('yalnız site yolları ve yazı tipleri açıktır', () => {
  for (const path of ['/', '/yasal-uyari', '/sitemap.xml', '/foto/11111111-1111-4111-8111-111111111111']) expect(sitePath(path)).toBe(true);
  for (const path of ['/foto/1', '/yasal-uyari/x', '/fonts/site/x.txt']) expect(sitePath(path)).toBe(false);
  expect(siteFont('/fonts/site/cormorant-latin.woff2')).toBe(true);
  expect(siteFont('/fonts/site/LICENSE-archivo.txt')).toBe(false);
});
