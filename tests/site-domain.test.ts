import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const dns = vi.hoisted(() => ({ records: {} as Record<string, string[]> }));
vi.mock('node:dns/promises', () => ({
  Resolver: class {
    setServers() {}
    async resolve(name: string, type: string) {
      const found = dns.records[`${type} ${name}`];
      if (!found) throw new Error('ENODATA');
      return type === 'TXT' ? found.map((text) => [text.slice(0, 20), text.slice(20)]) : found;
    }
  },
}));
vi.mock('@/utils/supabase/admin', async () => { const { from } = await import('./site-db'); return { createAdminClient: () => ({ from }) }; });
vi.mock('@/utils/supabase/server', async () => { const { session } = await import('./site-db'); return { createClient: async () => session() }; });
vi.mock('@/lib/security/rate-limit', () => ({ checkDistributedRateLimit: async () => ({ allowed: (await import('./site-db')).mock.allowed }) }));

import { mock, proFor } from './site-db';
import * as route from '@/app/api/site/domain/route';
import * as visitor from '@/app/avukat-sitesi/[address]/[[...path]]/route';
import { ownHost, type Identity } from '@/lib/site/address';
import { domainProblem, tidyDomain, type DomainState } from '@/lib/site/domain';
import { domainUpkeep } from '@/lib/site/domain.server';
import { siteDraftSchema } from '@/lib/site/draft';
import { mailingContent, newsletterMail } from '@/lib/site/newsletter';
import { liveContent } from '@/lib/site/live.server';
import { middleware } from '@/middleware';

const A = randomUUID(), B = randomUUID(), NAME = 'adaer.av.tr', IP = '216.198.79.1';
const who = (patch: Partial<Identity> = {}): Identity => ({ kind: 'avukat', title: 'Avukat', name: 'Ada Er', bar: 'Ankara Barosu', registry: '12345', office: '', ...patch });
/** Vercel taklidi: projedeki alan adları, DNS'i doğru olanlar ve başka hesapta kayıtlı olanlar. */
const host = { list: new Map<string, { redirect?: string }>(), pointed: new Set<string>(), foreign: new Set<string>(), down: 0, calls: [] as string[] };
const site = siteDraftSchema.parse({ name: 'Ada Er', bar: 'Ankara Barosu', registry: '12345', phone: '0312' });
const rows = () => mock.tables.lawyer_site_domains ?? [];
const row = (owner: string | null = A) => rows().find((item) => item.owner === owner)!;
const as = (id: string) => { mock.user = { id, email: 'a@example.test' }; };
const send = async (method: 'GET' | 'POST' | 'DELETE', name?: string) => {
  const response = await route[method](new Request('http://x/api/site/domain', { method, body: name === undefined ? undefined : JSON.stringify({ name }) }));
  return { status: response.status, ...((await response.json()) as DomainState & { error?: string }) };
};
const visit = (address: string, path = '/') =>
  visitor.GET(new Request('https://x' + path, { headers: { 'x-lexlieu-site': address } }), { params: Promise.resolve({ address, path: path.split('?')[0].split('/').filter(Boolean) }) });
const point = (owner = A) => { host.pointed.add(NAME); host.pointed.add('www.' + NAME); dns.records['TXT _lexlieu.' + NAME] = ['lexlieu=' + row(owner).token]; };

beforeEach(() => {
  Object.assign(mock, { role: 'lawyer', broken: {}, clock: 0, allowed: true });
  const people = [[A, 'adaer'], [B, 'ada-er']] as const;
  const version = { [A]: randomUUID(), [B]: randomUUID() };
  mock.tables = {
    pro_members: proFor(A, B),
    lawyer_sites: people.map(([owner, address]) => ({ owner, address, online: true, published: version[owner], draft: site, revision: 1 })),
    lawyer_site_versions: people.map(([owner]) => ({ id: version[owner], owner, site })),
    lawyer_site_checks: people.map(([owner]) => ({ owner, approved: who(), approved_at: 'x', blocked_at: null, request: null })),
  };
  as(A);
  dns.records = {};
  Object.assign(host, { list: new Map(), pointed: new Set(), foreign: new Set(), down: 0, calls: [] });
  vi.stubEnv('LAWYER_SITES_OPEN', 'true');
  vi.stubEnv('SITE_DOMAIN_KEY', 'k');
  vi.stubEnv('SITE_DOMAIN_PROJECT', 'prj');
  vi.stubGlobal('fetch', async (input: URL, init: RequestInit) => {
    const { pathname } = new URL(input);
    host.calls.push(`${init.method} ${pathname}`);
    const json = (status: number, body: object) => Response.json(body, { status });
    if (host.down) return json(host.down, { error: { code: 'x' } });
    if (pathname === '/v10/projects/prj/domains') {
      const { name, redirect } = JSON.parse(String(init.body));
      if (host.list.has(name)) return json(409, { error: { code: 'domain_already_in_use' } });
      if (name === 'er.av.tr') return json(400, { error: { code: 'invalid_domain' } });
      host.list.set(name, { redirect });
      return json(200, { name });
    }
    const config = pathname.match(/^\/v6\/domains\/(.+)\/config$/);
    if (config) return json(200, { misconfigured: !host.pointed.has(config[1]), recommendedIPv4: [{ rank: 2, value: ['76.76.21.21'] }, { rank: 1, value: [IP] }], recommendedCNAME: [{ rank: 1, value: 'abc.vercel-dns-017.com.' }] });
    const [, name, verify] = pathname.match(/^\/v9\/projects\/prj\/domains\/([^/]+)(\/verify)?$/)!;
    if (!host.list.has(name)) return json(404, {});
    if (init.method === 'DELETE') return host.list.delete(name), json(200, {});
    const foreign = host.foreign.has(name);
    if (verify) return foreign ? json(400, {}) : json(200, { verified: true });
    return json(200, { verified: !foreign, ...(foreign && { verification: [{ type: 'TXT', domain: `_vercel.${NAME}`, value: `vc-domain-verify=${name},1` }] }) });
  });
});

it('yapıştırılan adres sadeleşir, yalnız adı geçen av.tr adresi kabul edilir', () => {
  for (const text of [' https://www.AdaEr.av.tr/iletisim?x=1 ', 'ADAER.AV.TR.', 'adaer.av.tr:443', 'WWW.ADAER.AV.TR']) expect(tidyDomain(text)).toBe(NAME);
  for (const name of ['adaer.av.tr', 'ada-er.av.tr', 'avadaer.av.tr', 'erhukuk.av.tr']) expect(domainProblem(name, who()), name).toBeNull();
  for (const name of ['adaer.com', 'adaer.com.tr', 'av.tr', 'www.adaer.av.tr', 'a.adaer.av.tr', 'adaer.av.tr.kotu.com', '-adaer.av.tr', 'ada--er.av.tr', 'xn--ada-er.av.tr', 'ada er.av.tr', '', '../adaer.av.tr']) expect(domainProblem(name, who()), name).toMatch(/biçiminde/);
  expect(domainProblem('çağrı.av.tr', who({ name: 'Çağrı Işık' }))).toMatch(/Türkçe harfli/);
  expect(domainProblem('mehmetoz.av.tr', who())).toMatch(/geçmiyor/);
  for (const name of ['ankara-adaer.av.tr', 'adaerbosanma.av.tr', 'eniyi-adaer.av.tr']) expect(domainProblem(name, who()), name).toMatch(/Reklam yasağı/);
  expect(domainProblem('adaaydin.av.tr', who({ name: 'Ada Aydın' }))).toBeNull();
  const office = who({ kind: 'buro', office: 'Akasya Hukuk Bürosu' });
  expect(domainProblem('akasyahukuk.av.tr', office)).toBeNull();
  // "hukuk" gibi ortak sözcük tek başına büronun adı sayılmaz.
  expect(domainProblem('baskahukuk.av.tr', office)).toMatch(/geçmiyor/);
});

it('anahtar yoksa bölüm kapalıdır; oturumsuz ve asistan hesabı giremez', async () => {
  vi.stubEnv('SITE_DOMAIN_KEY', '');
  expect(await send('GET')).toMatchObject({ status: 200, ready: false, domain: null });
  expect((await send('POST', NAME)).status).toBe(403);
  expect(await domainUpkeep(Date.now() + 1000)).toBe(true);
  vi.stubEnv('SITE_DOMAIN_KEY', 'k');
  mock.role = 'assistant';
  for (const method of ['GET', 'POST', 'DELETE'] as const) expect((await send(method, method === 'POST' ? NAME : undefined)).status).toBe(403);
  mock.user = null;
  expect((await send('GET')).status).toBe(401);
  expect(host.calls).toEqual([]);
});

it('yayında olmayan, onaysız veya kapatılmış site adres bağlayamaz', async () => {
  mock.tables.lawyer_sites[0].online = false;
  expect((await send('POST', NAME)).status).toBe(409);
  mock.tables.lawyer_sites[0].online = true;
  mock.tables.lawyer_site_checks[0].blocked_at = 'x';
  expect((await send('POST', NAME)).status).toBe(403);
  mock.tables.lawyer_site_checks[0].blocked_at = null;
  mock.allowed = false;
  expect((await send('POST', NAME)).status).toBe(429);
  expect(rows()).toEqual([]);
  expect(host.calls).toEqual([]);
});

it('kayıtlar girilmeden site açılmaz; girilince açılır ve eski adres yönlenir', async () => {
  dns.records['A ' + NAME] = ['10.0.0.1'];
  dns.records['AAAA ' + NAME] = ['2001:db8::1'];
  const first = await send('POST', 'https://www.adaer.av.tr');
  expect(first.domain).toMatchObject({ name: NAME, proved: false, live: false, was: false });
  expect(first.domain!.records).toMatchObject([
    { type: 'A', host: '@', value: IP, ok: false, wrong: ['A 10.0.0.1', 'AAAA 2001:db8::1'] },
    { type: 'CNAME', host: 'www', value: 'abc.vercel-dns-017.com', ok: false },
    { type: 'TXT', host: '_lexlieu', value: 'lexlieu=' + row().token, ok: false },
  ]);
  expect(host.list.get('www.' + NAME)).toEqual({ redirect: NAME });
  expect((await visit(NAME)).status).toBe(404);
  expect((await visit('adaer')).status).toBe(200);
  // Yalnız yönlendirme yetmez: adresin avukata ait olduğu da görülmeli.
  host.pointed.add(NAME);
  expect((await send('GET')).domain).toMatchObject({ proved: false, live: false });
  expect((await visit(NAME)).status).toBe(404);
  point();
  expect((await send('GET')).domain).toMatchObject({ proved: true, live: true, www: true });

  const own = await visit(NAME);
  expect(own.status).toBe(200);
  expect(await own.text()).toContain('<link rel="canonical" href="https://adaer.av.tr/">');
  expect(await (await visit(NAME, '/robots.txt')).text()).toContain('https://adaer.av.tr/sitemap.xml');
  expect(await (await visit(NAME, '/sitemap.xml')).text()).not.toContain('lexlieu.com');
  for (const [path, to] of [['/', '/'], ['/gizlilik', '/gizlilik'], ['/yayinlar?q=kira', '/yayinlar?q=kira']]) {
    const moved = await visit('adaer', path);
    expect([moved.status, moved.headers.get('location')]).toEqual([307, 'https://adaer.av.tr' + to]);
  }
  // Eski e-postalardaki çıkış bağlantısı yönlenmeden çalışır.
  expect((await visit('adaer', '/bulten/cik?k=' + randomUUID())).status).toBe(200);
  expect((await visit('ada-er')).status).toBe(200);
});

it('adresin ayarı bozulursa site lexlieu.com adresine döner, düzelince yeniden açılır', async () => {
  await send('POST', NAME);
  point();
  await send('GET');
  host.pointed.clear();
  expect(await domainUpkeep(Date.now() + 5000)).toBe(true);
  expect(row().live).toBe(false);
  expect((await visit('adaer')).status).toBe(200);
  expect((await send('GET')).domain).toMatchObject({ live: false, was: true });
  host.pointed.add(NAME);
  await domainUpkeep(Date.now() + 5000);
  expect((await visit('adaer')).status).toBe(307);
  // Hizmete ulaşılamaması ayarın bozulduğu anlamına gelmez.
  for (const status of [500, 401, 429]) {
    host.down = status;
    expect(await domainUpkeep(Date.now() + 5000)).toBe(false);
    expect((await send('GET')).status).toBe(503);
    expect(row().live).toBe(true);
  }
});

it('aynı adı taşıyan başka avukat adresi kapamaz; adres el değiştirirse yeni sahibi alır', async () => {
  await send('POST', NAME);
  as(B);
  expect((await send('POST', NAME)).status).toBe(200);
  as(A);
  point();
  await send('GET');
  as(B);
  expect((await send('GET')).domain).toMatchObject({ proved: false, live: false });
  expect(await (await visit(NAME)).text()).toContain('adaer.av.tr');
  expect(row(A).live).toBe(true);
  // İkisinin kodu birden duruyorsa ilk sahibi kalır.
  dns.records['TXT _lexlieu.' + NAME].push('lexlieu=' + row(B).token);
  expect((await send('GET')).domain!.proved).toBe(false);
  dns.records['TXT _lexlieu.' + NAME] = ['lexlieu=' + row(B).token];
  expect((await send('GET')).domain).toMatchObject({ proved: true, live: true });
  expect(row(A)).toMatchObject({ proved_at: null, live: false });
  // Birinin kaldırması, adresi kullanan ötekini etkilemez.
  as(A);
  await send('DELETE');
  expect(host.list.has(NAME)).toBe(true);
  expect((await visit(NAME)).status).toBe(200);
});

it('kaldırınca site o anda çekilir; barındırma kaydı silinemezse günlük iş tamamlar', async () => {
  await send('POST', NAME);
  point();
  await send('GET');
  expect((await send('POST', 'ada-er.av.tr')).status).toBe(409);
  host.down = 500;
  expect(await send('DELETE')).toMatchObject({ status: 200, domain: null });
  expect((await visit(NAME)).status).toBe(404);
  expect((await visit('adaer')).status).toBe(200);
  expect(rows()).toHaveLength(1);
  host.down = 0;
  await domainUpkeep(Date.now() + 5000);
  expect(rows()).toEqual([]);
  expect(host.list.size).toBe(0);
  // Silinen hesabın kaydı da günlük işte temizlenir.
  await send('POST', NAME);
  row().owner = null;
  await domainUpkeep(Date.now() + 5000);
  expect(host.list.size).toBe(0);
});

it('başka hizmette kullanılan adres için ek kayıt istenir; eklenemeyen adres kaydedilmez', async () => {
  host.foreign.add(NAME);
  const { domain } = await send('POST', NAME);
  expect(domain!.records.at(-1)).toMatchObject({ type: 'TXT', host: '_vercel', value: `vc-domain-verify=${NAME},1`, ok: false });
  point();
  expect((await send('GET')).domain!.live).toBe(false);
  host.foreign.clear();
  expect((await send('GET')).domain!.live).toBe(true);
  await send('DELETE');
  expect((await send('POST', 'er.av.tr')).status).toBe(409);
  expect(rows()).toEqual([]);
});

it('kapatılan veya yayından kaldırılan site kendi adresinde de açılmaz', async () => {
  await send('POST', NAME);
  point();
  await send('GET');
  mock.tables.lawyer_sites[0].online = false;
  expect((await visit(NAME)).status).toBe(404);
  mock.tables.lawyer_sites[0].online = true;
  mock.tables.lawyer_site_checks[0].blocked_at = 'x';
  expect((await visit(NAME)).status).toBe(404);
});

it('adres tablosu okunamazsa lexlieu.com adresindeki site açık kalır', async () => {
  mock.broken.lawyer_site_domains = 'PGRST205';
  expect((await visit('adaer')).status).toBe(200);
  expect((await visit(NAME)).status).toBe(503);
  expect(await send('GET')).toMatchObject({ status: 200, ready: false });
  expect(await domainUpkeep(Date.now() + 5000)).toBe(true);
});

it('av.tr sunucusunda uygulama açılmaz, www yalın adrese gider', async () => {
  expect(ownHost('WWW.AdaEr.av.tr:443')).toEqual({ name: NAME, www: true });
  expect(ownHost('www.av.tr')).toEqual({ name: 'www.av.tr', www: false });
  for (const name of ['a.b.av.tr', '.av.tr', 'a_b.av.tr']) expect(ownHost(name)?.name).toBe('-');
  for (const name of ['lexlieu.vercel.app', 'adaer.lexlieu.com', 'adaer.av.tr.kotu.com', 'kotuav.tr', null]) expect(ownHost(name)).toBeNull();
  const go = (name: string, path: string, init = {}) => middleware(new NextRequest(`https://${name}${path}`, { headers: { host: name, cookie: 'a=1', 'x-lexlieu-site': 'baska' }, ...init }));
  const home = await go(NAME, '/');
  expect(home.headers.get('x-middleware-rewrite')).toBe('https://adaer.av.tr/avukat-sitesi/adaer.av.tr');
  expect(home.headers.get('x-middleware-request-x-lexlieu-site')).toBe(NAME);
  expect(home.headers.get('x-middleware-override-headers')).not.toContain('cookie');
  for (const path of ['/dashboard', '/api/site/domain', '/login', '/avukat-sitesi/baska']) expect((await go(NAME, path)).headers.get('x-middleware-rewrite')).toMatch(/\/adaer\.av\.tr\/yok$/);
  const www = await go('www.' + NAME, '/yayinlar?q=a');
  expect([www.status, www.headers.get('location')]).toEqual([308, 'https://adaer.av.tr/yayinlar?q=a']);
});

it('bültende yazı bağlantısı kendi adrese, çıkış bağlantısı hep lexlieu.com adresine gider', () => {
  const content = mailingContent(liveContent(site), 'Av. Ada Er', { url: 'https://adaer.av.tr', address: 'adaer' }, '', [{ id: 'yazi', type: 'Makale', title: 'Yazı', summary: '', date: '2026-12-01', lang: 'tr' } as never]);
  const mail = newsletterMail(content, { to: 'a@b.co', subject: 'x', lang: 'tr', token: 't' });
  expect(mail.html).toContain('https://adaer.av.tr/yayinlar/yazi');
  expect(mail.leave).toBe('https://adaer.lexlieu.com/bulten/cik?k=t');
});
