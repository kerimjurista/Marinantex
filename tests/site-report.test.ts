import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/utils/supabase/admin', async () => { const { from } = await import('./site-db'); return { createAdminClient: () => ({ from }) }; });
vi.mock('@/utils/supabase/server', async () => { const { session } = await import('./site-db'); return { createClient: async () => session() }; });
vi.mock('@/lib/security/rate-limit', () => ({ checkDistributedRateLimit: async () => ({ allowed: (await import('./site-db')).mock.allowed }) }));
vi.mock('@/lib/personalization/avatar-image', async (load) => ({ ...(await load<object>()), checkPicture: () => true }));
import { mock, proFor } from './site-db';
import * as approvals from '@/app/api/site/approvals/route';
import * as images from '@/app/api/site/posts/image/route';
import * as visitor from '@/app/avukat-sitesi/[address]/[[...path]]/route';
import { siteForm, sitePath } from '@/lib/site/address';
import { siteDraftSchema } from '@/lib/site/draft';
import { reportUpkeep } from '@/lib/site/report.server';

const [A, ADMIN] = [randomUUID(), randomUUID()];
const context = (path: string) => ({ params: Promise.resolve({ address: 'adaer', path: path.split('/').filter(Boolean) }) });
const get = (path: string) => visitor.GET(new Request('https://adaer.lexlieu.com' + path, { headers: { 'x-lexlieu-site': 'adaer' } }), context(path));
const send = (fields: Record<string, string>, path = '/bildir') => visitor.POST(new Request('https://adaer.lexlieu.com' + path, { method: 'POST', headers: { 'x-lexlieu-site': 'adaer' }, body: new URLSearchParams(fields) }), context(path));
const FULL = { neden: 'hak', aciklama: 'Fotoğrafım iznim olmadan kullanılmış.', eposta: 'Kisi@Example.test' };
const act = (body: object) => approvals.POST(new Request('https://x/api/site/approvals', { method: 'POST', body: JSON.stringify(body) }));
const rows = () => mock.tables.lawyer_site_reports ?? [];

beforeEach(() => {
  vi.stubEnv('LAWYER_SITES_OPEN', 'true');
  const site = siteDraftSchema.parse({ name: 'Ada Er', bar: 'Ankara Barosu', registry: '1', phone: '0312 000 00 00', en: { on: true, about: 'English' } });
  const version = randomUUID();
  Object.assign(mock, { role: 'lawyer', broken: {}, clock: 0, allowed: true, user: { id: ADMIN, email: 'y@example.test' } });
  mock.tables = {
    pro_members: proFor(A), lawyer_site_admins: [{ owner: ADMIN }],
    lawyer_sites: [{ owner: A, address: 'adaer', online: true, published: version, draft: site }], lawyer_site_versions: [{ id: version, owner: A, site }],
    lawyer_site_checks: [{ owner: A, approved: { name: 'Ada Er' }, approved_at: 'x', blocked_at: null }],
  };
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('bildirim sayfası her sitede vardır ve her sayfanın altından açılır', async () => {
  for (const path of ['/bildir', '/en/report']) expect([sitePath(path), siteForm(path)]).toEqual([true, true]);
  for (const path of ['/', '/yasal-uyari', '/bildir']) expect(await (await get(path)).text(), path).toContain('href="/bildir"');
  expect(await (await get('/en')).text()).toContain('href="/en/report"');
  mock.tables.pro_members = [];
  expect((await get('/bildir')).status).toBe(200);
  expect((await send(FULL)).status).toBe(200);
});
it('bildirim saklanır; eksik, sık ve robot gönderimi saklanmaz, yazılan metin geri gelir', async () => {
  const answer = await send(FULL);
  expect(answer.headers.get('cache-control')).toBe('no-store');
  expect(await answer.text()).toContain('Bildiriminiz alındı');
  expect(rows()).toMatchObject([{ owner: A, address: 'adaer.lexlieu.com', reason: 'hak', email: 'kisi@example.test', message: FULL.aciklama }]);
  expect((await send({ ...FULL, web: 'x' })).status).toBe(200);
  const wrong = await send({ ...FULL, neden: 'toString', aciklama: '<b>merhaba dünya</b>' });
  expect(wrong.status).toBe(400);
  expect(await wrong.text()).toContain('&lt;b&gt;merhaba');
  expect((await send({ ...FULL, aciklama: 'kısa' })).status).toBe(400);
  expect((await send({ ...FULL, eposta: 'olmaz' })).status).toBe(400);
  mock.allowed = false;
  expect((await send(FULL)).status).toBe(429);
  expect(rows()).toHaveLength(1);
});
it('yönetici bildirimi görür, siteyi kapatır ve listeden çıkarır; site sahibi göremez', async () => {
  await send(FULL);
  expect(await (await approvals.GET()).json()).toMatchObject({ reports: [{ reason: 'hak' }] });
  expect((await act({ action: 'block', id: A, note: 'Ziyaretçi bildirimi' })).status).toBe(200);
  expect((await get('/')).status).toBe(404);
  expect((await send(FULL)).status).toBe(404);
  await act({ action: 'reviewed', id: rows()[0].id });
  expect(await (await approvals.GET()).json()).toMatchObject({ reports: [] });
  mock.user = { id: A, email: 'a@example.test' };
  expect((await approvals.GET()).status).toBe(404);
  mock.user = { id: ADMIN, email: 'y@example.test' };
  mock.broken.lawyer_site_reports = '57014';
  expect(await (await approvals.GET()).json()).toMatchObject({ reports: null });
});
it('haber e-postası bildirimin metnini taşımaz; kapanan bildirim bir yıl sonra silinir', async () => {
  const sent: string[] = [];
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => { sent.push(String(init.body)); return Response.json({}); });
  for (const [key, value] of [['SITE_MAIL_KEY', 'x'], ['SITE_MAIL_FROM', 'a@example.test'], ['SITE_REPORT_TO', 'yonetici@example.test']]) vi.stubEnv(key, value);
  await send(FULL);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain('yonetici@example.test');
  expect(sent[0]).not.toContain('Fotoğrafım');
  rows().push({ ...rows()[0], id: randomUUID(), closed_at: '2020-01-01T00:00:00.000Z' });
  expect(await reportUpkeep()).toBe(true);
  expect(rows()).toHaveLength(1);
});
it('bir hesap veritabanını görselle dolduramaz', async () => {
  mock.user = { id: A, email: 'a@example.test' };
  mock.tables.lawyer_site_post_images = Array.from({ length: 500 }, () => ({ id: randomUUID(), owner: A, post: randomUUID() }));
  const response = await images.PUT(new Request(`https://x/api/site/posts/image?owner=${A}&yazi=${randomUUID()}`, { method: 'PUT', body: 'x' }));
  expect(response.status).toBe(409);
  expect(mock.tables.lawyer_site_post_images).toHaveLength(500);
});
it('deneme döneminde yalnız davetli hesap yayınlar; liste boşsa herkese açıktır', async () => {
  const { openFor } = await import('@/lib/site/store.server');
  expect(openFor('a@example.test')).toBe(true);
  vi.stubEnv('LAWYER_SITES_TRIAL', 'A@example.test, b@example.test');
  expect([openFor('a@example.test'), openFor('B@Example.test'), openFor('c@example.test'), openFor(null)]).toEqual([true, true, false, false]);
  vi.stubEnv('LAWYER_SITES_OPEN', '');
  expect(openFor('a@example.test')).toBe(false);
  vi.stubEnv('LAWYER_SITES_OPEN', 'true');
  const publish = await import('@/app/api/site/publish/route');
  const check = await import('@/app/api/site/check/route');
  Object.assign(mock.tables.lawyer_sites[0], { online: false, revision: 1 });
  mock.user = { id: A, email: 'c@example.test' };
  const body = () => ({ method: 'POST', body: JSON.stringify({ revision: 1 }) });
  expect((await check.POST(new Request('https://x/api/site/check?owner=' + A, body()))).status).toBe(403);
  expect((await publish.POST(new Request('https://x/api/site/publish?owner=' + A, body()))).status).toBe(200);
  expect(mock.tables.lawyer_sites[0].online).toBe(false);
});
