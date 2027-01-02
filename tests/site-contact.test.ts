import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/utils/supabase/admin', async () => { const { from } = await import('./site-db'); return { createAdminClient: () => ({ from, auth: { admin: { getUserById: async () => ({ data: { user: { email: 'avukat@example.test' } } }) } } }) }; });
vi.mock('@/utils/supabase/server', async () => { const { session } = await import('./site-db'); return { createClient: async () => session() }; });
vi.mock('@/lib/security/rate-limit', () => ({ checkDistributedRateLimit: async () => ({ allowed: (await import('./site-db')).mock.allowed }) }));
import { from, mock, proFor } from './site-db';
import * as messages from '@/app/api/site/messages/route';
import * as visitor from '@/app/avukat-sitesi/[address]/[[...path]]/route';
import { scenePlace } from '@/components/site/premium';
import { siteForm, sitePath } from '@/lib/site/address';
import { mapHref, whatsappHref } from '@/lib/site/content';
import { contactUpkeep } from '@/lib/site/contact.server';
import { DESIGNS } from '@/lib/site/designs';
import { draftContent, draftProblems, siteDraftSchema } from '@/lib/site/draft';
import { siteNotifications } from '@/lib/site/notifications.server';
import { dropUnusedPhotos } from '@/lib/site/store.server';

const [A, B, SCENE] = [randomUUID(), randomUUID(), randomUUID()];
const draft = (patch: object = {}) => siteDraftSchema.parse({ name: 'Ada Er', bar: 'Ankara Barosu', registry: '1', phone: '0312 000 00 00', address: 'Kızılay Mah. 1. Sok. No: 5', city: 'Çankaya, Ankara', whatsapp: '0532 000 00 00', form: true, scene: SCENE, en: { on: true, about: 'English' }, ...patch });
const publish = (patch: object = {}) => { const site = draft(patch); mock.tables.lawyer_site_versions[0].site = site; mock.tables.lawyer_sites[0].draft = site; };
const context = (path: string) => ({ params: Promise.resolve({ address: 'adaer', path: path.split('/').filter(Boolean) }) });
const get = (path: string) => visitor.GET(new Request('https://adaer.lexlieu.com' + path, { headers: { 'x-lexlieu-site': 'adaer' } }), context(path));
const send = (fields: Record<string, string>, path = '/iletisim') => visitor.POST(new Request('https://adaer.lexlieu.com' + path, { method: 'POST', headers: { 'x-lexlieu-site': 'adaer' }, body: new URLSearchParams(fields) }), context(path));
const FULL = { ad: 'Ziya Ziyaretçi', eposta: 'Ziya@Example.test', telefon: '', mesaj: 'Kira sözleşmem hakkında görüşmek istiyorum.', onay: 'evet' };
const rows = () => mock.tables.lawyer_site_messages ?? [];
const api = (method: 'GET' | 'PATCH' | 'DELETE', id = '', body?: object) => messages[method](new Request(`https://x/api/site/messages?owner=${mock.user!.id}&id=${id}`, { method, body: body && JSON.stringify(body) }));

beforeEach(() => {
  vi.stubEnv('LAWYER_SITES_OPEN', 'true');
  const version = randomUUID();
  Object.assign(mock, { role: 'lawyer', broken: {}, clock: 0, allowed: true, user: { id: A, email: 'a@example.test' } });
  mock.tables = {
    pro_members: proFor(A), lawyer_sites: [{ owner: A, address: 'adaer', online: true, published: version }], lawyer_site_versions: [{ id: version, owner: A }],
    lawyer_site_checks: [{ owner: A, approved: { name: 'Ada Er' }, approved_at: 'x', blocked_at: null }],
    lawyer_site_photos: [{ id: SCENE, owner: A, image: 'ZXNraQ==', created_at: '2026-01-01' }],
  };
  publish();
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('WhatsApp ve harita bağlantısı yalnız geçerli bilgiden kurulur', () => {
  for (const phone of ['0532 000 00 00', '532 000 00 00', '+90 532 000 00 00', '0090 532 000 00 00', '905320000000']) expect(whatsappHref(phone), phone).toBe('https://wa.me/905320000000');
  expect(whatsappHref('+49 30 1234567')).toBe('https://wa.me/49301234567');
  for (const phone of ['', '444 0 000', '532', 'javascript:alert(1)']) expect(whatsappHref(phone), phone).toBeNull();
  expect(decodeURIComponent(mapHref(draft())!)).toMatch(/query=Kızılay Mah\. 1\. Sok\. No: 5, Çankaya, Ankara$/);
  expect(mapHref({ address: 'A Sok. Çankaya ANKARA', city: 'Çankaya, Ankara' })).not.toContain('%2C');
  expect(mapHref({ address: '', city: 'Ankara' })).toBeNull();
  expect(draftProblems(draft({ whatsapp: '12' })).map(({ field }) => field)).toEqual(['whatsapp']);
});
it('bağlantılar, form ve giriş fotoğrafı yayındaki sitede görünür; gizlenen veya kapatılan görünmez', async () => {
  const html = await (await get('/')).text();
  for (const part of ['https://wa.me/905320000000', 'google.com/maps/search/', 'href="/iletisim"', `src="/foto/${SCENE}"`]) expect(html).toContain(part);
  expect(await (await get('/en')).text()).toContain('href="/en/contact"');
  expect((await get('/foto/' + SCENE)).status).toBe(200);
  expect(await (await get('/gizlilik')).text()).toContain('İletişim formu');
  publish({ form: false, scene: null, hidden: ['whatsapp', 'address'] });
  const closed = await (await get('/')).text();
  for (const part of ['wa.me', 'google.com', '/iletisim', SCENE]) expect(closed).not.toContain(part);
  expect((await get('/foto/' + SCENE)).status).toBe(404);
  expect([(await get('/iletisim')).status, (await send(FULL)).status, rows().length]).toEqual([404, 404, 0]);
  expect(await (await get('/gizlilik')).text()).not.toContain('İletişim formu');
});
it('mesaj saklanır; eksik, onaysız, sık ve robot gönderimi saklanmaz, yazılanlar geri gelir', async () => {
  for (const path of ['/iletisim', '/en/contact']) expect([sitePath(path), siteForm(path), (await get(path)).status]).toEqual([true, true, 200]);
  const answer = await send(FULL);
  expect([answer.status, answer.headers.get('cache-control')]).toEqual([200, 'no-store']);
  expect(await answer.text()).toContain('Mesajınız gönderildi');
  expect(rows()).toMatchObject([{ owner: A, name: FULL.ad, email: 'ziya@example.test', phone: null, message: FULL.mesaj }]);
  expect((await send({ ...FULL, web: 'x' })).status).toBe(200);
  const wrong = await send({ ...FULL, eposta: '', mesaj: '<b>merhaba dünya</b>' });
  expect(wrong.status).toBe(400);
  expect(await wrong.text()).toContain('&lt;b&gt;merhaba');
  for (const bad of [{ ad: 'x' }, { eposta: 'olmaz' }, { telefon: '12' }, { mesaj: 'kısa' }, { onay: '' }]) expect((await send({ ...FULL, ...bad })).status).toBe(400);
  mock.allowed = false;
  expect((await send(FULL)).status).toBe(429);
  expect(rows()).toHaveLength(1);
});
it('haber e-postası avukata gider, mesajı taşımaz; gönderilemezse mesaj yine saklanır', async () => {
  const sent: string[] = [];
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => { sent.push(String(init.body)); return Response.json({}); });
  await send(FULL);
  expect(sent).toHaveLength(0);
  vi.stubEnv('SITE_MAIL_KEY', 'x');
  vi.stubEnv('SITE_MAIL_FROM', 'a@example.test');
  await send(FULL);
  expect(sent[0]).toContain('avukat@example.test');
  for (const secret of ['Kira', 'Ziya', 'ziya']) expect(sent[0]).not.toContain(secret);
  vi.stubGlobal('fetch', async () => { throw new Error('ağ'); });
  expect((await send(FULL)).status).toBe(200);
  expect(rows()).toHaveLength(3);
});
it('mesajı yalnız sahibi görür, okundu yapar ve siler; bildirim okununca kalkar', async () => {
  await send(FULL);
  const id = rows()[0].id as string;
  const news = async (user: string) => (await siteNotifications({ from } as never, user, '2020')).map(({ title }) => title).filter((title) => title.includes('mesaj'));
  expect([await news(A), await news(B)]).toEqual([['Sitenizden yeni mesaj'], []]);
  mock.user = { id: B, email: 'b@example.test' };
  expect(await (await api('GET')).json()).toEqual({ storage: true, messages: [] });
  await api('DELETE', id);
  await api('PATCH', id, { read: true });
  mock.user = { id: A, email: 'a@example.test' };
  expect(await (await api('GET')).json()).toMatchObject({ messages: [{ id, name: FULL.ad, read: false }] });
  mock.role = 'assistant';
  expect((await api('GET')).status).toBe(403);
  mock.role = 'lawyer';
  expect((await api('PATCH', id, { read: true })).status).toBe(200);
  expect(await news(A)).toEqual([]);
  expect((await api('DELETE', 'x')).status).toBe(400);
  expect((await api('DELETE', id)).status).toBe(200);
  expect(rows()).toHaveLength(0);
});
it('bir yılı dolan mesaj silinir', async () => {
  await send(FULL);
  rows()[0].created_at = new Date().toISOString();
  rows().push({ ...rows()[0], id: randomUUID(), created_at: '2020-01-01T00:00:00.000Z' });
  expect(await contactUpkeep()).toBe(true);
  expect(rows()).toHaveLength(1);
});
it('kullanılan ve az önce yüklenen fotoğraf temizlikte silinmez', async () => {
  const [old, fresh] = [randomUUID(), randomUUID()];
  mock.tables.lawyer_site_photos.push({ id: old, owner: A, created_at: '2026-01-01' }, { id: fresh, owner: A, created_at: new Date().toISOString() });
  await dropUnusedPhotos({ db: { from }, id: A } as never, []);
  expect(mock.tables.lawyer_site_photos.map((row) => row.id)).toEqual([SCENE, fresh]);
});
it('giriş fotoğrafı 42 tasarımın her birinde ekranın söylediği yerde durur', async () => {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const { SiteView } = await import('@/components/site/site-view');
  for (const photo of [null, randomUUID()])
    for (const { key } of DESIGNS) {
      const content = draftContent(draft({ photo }), null, '/foto/');
      const html = renderToStaticMarkup(createElement(SiteView, { content, design: key }));
      const at = html.indexOf(SCENE);
      const place = at < 0 ? null : at < html.indexOf('</header>') ? 'hero' : 'about';
      expect(place, `${key} ${Boolean(photo)}`).toBe(scenePlace(key, content));
    }
});
