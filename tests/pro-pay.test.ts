import { createHmac, randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/utils/supabase/admin', async () => { const { from } = await import('./site-db'); return { createAdminClient: () => ({ from }) }; });
vi.mock('@/utils/supabase/server', async () => { const { session } = await import('./site-db'); return { createClient: async () => session() }; });
vi.mock('@/lib/security/rate-limit', () => ({ checkDistributedRateLimit: async () => ({ allowed: (await import('./site-db')).mock.allowed }) }));
import { mock, proFor } from './site-db';
import * as pro from '@/app/api/pro/route';
import * as checkout from '@/app/api/pro/checkout/route';
import * as form from '@/app/api/pro/form/route';
import * as callback from '@/app/api/pro/callback/route';
import * as webhook from '@/app/api/pro/webhook/route';
import * as admin from '@/app/api/pro/admin/route';
import * as visitor from '@/app/avukat-sitesi/[address]/[[...path]]/route';
import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';
import { editLimit, questionLimit } from '@/lib/hukuk-ai/limits';
import { billingSchema, proUntil, taxNumber, unusedAmount } from '@/lib/pro';
import { proUpkeep } from '@/lib/pro-pay.server';
import { freeDraft, proOnly, siteDraftSchema } from '@/lib/site/draft';

const [A, B] = [randomUUID(), randomUUID()];
const DAY = 86_400_000, MONTH = 30 * DAY;
/** Taklit ödeme hizmeti: imzayı denetler, aboneliği ve dönemleri tutar. */
const pay = { subs: new Map<string, any>(), tokens: new Map<string, any>(), price: 790, down: false, calls: [] as string[] };
const order = (from: number, orderStatus: string, price = 790) => ({ referenceCode: randomUUID(), price, startPeriod: from, endPeriod: from + MONTH, orderStatus });
async function service(address: string, init: RequestInit) {
  const url = new URL(address), text = String(init.body ?? ''), headers = init.headers as Record<string, string>;
  if (pay.down) throw new Error('down');
  const sign = createHmac('sha256', 'gizli').update(headers['x-iyzi-rnd'] + url.pathname + text).digest('hex');
  expect(headers.Authorization).toBe('IYZWSv2 ' + Buffer.from(`apiKey:anahtar&randomKey:${headers['x-iyzi-rnd']}&signature:${sign}`).toString('base64'));
  const path = url.pathname.replace('/v2/subscription/', '');
  pay.calls.push(`${init.method} ${path.replace(/[0-9a-f-]{36}/, '*')}`);
  const ok = (data: object) => Response.json({ status: 'success', data });
  const body = text ? JSON.parse(text) : {};
  const [kind, id, action] = path.split('/');
  if (kind === 'pricing-plans') return ok({ price: pay.price, currencyCode: 'TRY', paymentInterval: 'MONTHLY', paymentIntervalCount: 1 });
  if (id === 'initialize' || action === 'initialize') {
    const token = randomUUID();
    pay.tokens.set(token, { body, subscription: null });
    return Response.json({ status: 'success', token, checkoutFormContent: '<script>/*form*/</script>' });
  }
  if (kind === 'checkoutform') {
    const subscription = pay.tokens.get(id)?.subscription;
    return subscription ? ok({ referenceCode: subscription, customerReferenceCode: 'musteri', subscriptionStatus: pay.subs.get(subscription).status }) : Response.json({ status: 'failure', errorCode: '1' });
  }
  if (kind === 'operation') {
    for (const sub of pay.subs.values()) for (const item of sub.orders) if (item.referenceCode === body.referenceCode && sub.goodCard) { item.orderStatus = 'SUCCESS'; sub.status = 'ACTIVE'; }
    return ok({});
  }
  const sub = pay.subs.get(id);
  if (!sub) return Response.json({ status: 'failure', errorCode: '2' });
  if (action === 'cancel') { sub.status = 'CANCELED'; return ok({}); }
  return ok({ items: [{ subscriptionStatus: sub.status, orders: sub.orders }] });
}
/** Müşteri kart formunu doldurdu. */
function fill(id: string, start = Date.now()) {
  const row = mock.tables.pro_checkouts.find((item) => item.id === id)!;
  const subscription = randomUUID();
  pay.subs.set(subscription, { status: 'ACTIVE', orders: [order(start + MONTH, 'WAITING'), order(start, 'SUCCESS')] });
  pay.tokens.get(row.token).subscription = subscription;
  return subscription;
}
const as = (id: string | null) => { mock.user = id ? { id, email: 'ada@example.test' } : null; };
const url = (path: string) => 'https://lexlieu.test/api/pro' + path;
const BILL = { name: 'Ada', surname: 'Er', phone: '0532 111 22 33', tax: '10000000146', city: 'Ankara', address: 'Örnek Sokak No 1 Çankaya' };
const send = (body: object, owner = A) => checkout.POST(new Request(url('/checkout?owner=' + owner), { method: 'POST', body: JSON.stringify(body) }));
const start = async () => ((await (await send({ plan: 'aylik', billing: BILL, accept: true })).json()) as { id: string }).id;
const back = async (id: string) => (await callback.POST(new Request(url('/callback?id=' + id), { method: 'POST', body: 'token=sahte' }))).headers.get('location');
const state = async () => (await pro.GET(new Request(url('')))).json();
const end = (now = false) => pro.DELETE(new Request(url(`?owner=${A}${now ? '&hemen=1' : ''}`), { method: 'DELETE' }));
const member = () => mock.tables.pro_members.find((row) => row.owner === A)!;
const hook = (subscription: string) => webhook.POST(new Request(url('/webhook'), { method: 'POST', body: JSON.stringify({ subscriptionReferenceCode: subscription, iyziEventType: 'subscription.order.success' }) }));

beforeEach(() => {
  vi.stubGlobal('fetch', service);
  for (const [key, value] of Object.entries({ PRO_PAY_KEY: 'anahtar', PRO_PAY_SECRET: 'gizli', PRO_PAY_API: 'https://api.iyzipay.com', PRO_PLAN_MONTHLY: 'plan-ay', PRO_PLAN_YEARLY: 'plan-yil', PRO_SELLER_NAME: 'Satıcı', PRO_SELLER_ADDRESS: 'Adres', PRO_SELLER_TAX: 'Vergi', PRO_SELLER_PHONE: '0312', PRO_SELLER_EMAIL: 'satici@example.test', LAWYER_SITES_OPEN: 'true' })) vi.stubEnv(key, value);
  Object.assign(pay, { subs: new Map(), tokens: new Map(), price: 790, down: false, calls: [] });
  Object.assign(mock, { role: 'lawyer', tables: {}, broken: {}, clock: Math.floor((Date.now() - +new Date(2026, 0, 1)) / 1000), allowed: true });
  as(A);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('kimlik ve vergi numarası, telefon ve fatura alanları denetlenir', () => {
  // Resmî örnek biçim: son hane önceki dokuzdan hesaplanır.
  const vkn = (nine: string) => { const sum = [...nine].reduce((total, digit, i) => { const t = (Number(digit) + 9 - i) % 10; const r = (t * 2 ** (9 - i)) % 9; return total + (t !== 0 && r === 0 ? 9 : r); }, 0); return nine + ((10 - (sum % 10)) % 10); };
  for (const nine of ['123456789', '000000001', '999999999', '482015736', '070000000']) {
    expect(taxNumber(vkn(nine)), nine).toBe(true);
    expect(taxNumber(nine + ((Number(vkn(nine)[9]) + 1) % 10))).toBe(false);
  }
  expect([taxNumber('10000000146'), taxNumber('10000000147'), taxNumber('0000000000'.slice(1)), taxNumber('')]).toEqual([true, false, false, false]);
  expect(billingSchema.parse(BILL)).toMatchObject({ phone: '5321112233', office: '' });
  expect(billingSchema.safeParse({ ...BILL, tax: vkn('123456789') }).success).toBe(false);
  expect(billingSchema.safeParse({ ...BILL, tax: vkn('123456789'), office: 'Çankaya' }).success).toBe(true);
  expect(billingSchema.safeParse({ ...BILL, phone: '0312 111 22 33' }).success).toBe(false);
});
it('hak süresi ödeme, üç günlük ek süre ve hediye süreye göre hesaplanır', () => {
  const now = Date.now(), at = (days: number) => new Date(now + days * DAY).toISOString();
  const row = (status: 'aktif' | 'iptal', paid: number | null, gift: number | null = null) => proUntil({ status, paid_until: paid === null ? null : at(paid), gift_until: gift === null ? null : at(gift) }, now);
  expect(row('aktif', -2)).toBe(at(1));
  expect(row('aktif', -4)).toBeNull();
  expect(row('iptal', -0.1)).toBeNull();
  expect(row('iptal', 5)).toBe(at(5));
  expect(row('iptal', -9, 2)).toBe(at(2));
  expect(unusedAmount(790, at(-15), at(15), now)).toBe(395);
  expect(unusedAmount(790, at(-31), at(-1), now)).toBe(0);
});
it('yapay zekâ haklarında yöneticinin düşük sınırı Pro için de geçerlidir', () => {
  expect([questionLimit(1000), questionLimit(1000, true), questionLimit(3, true), questionLimit(0, true), editLimit(false), editLimit(true)]).toEqual([10, 100, 3, 0, 15, 60]);
});

it('satın alma: Pro yalnız ödeme hizmeti onaylayınca açılır', async () => {
  const id = await start();
  expect(await state()).toMatchObject({ pro: false, waiting: true });
  const page = await (await form.GET(new Request(url('/form?id=' + id)))).text();
  expect(page).toContain('/*form*/');
  // Form doldurulmadan dönüş adresi çağrılsa da Pro açılmaz.
  expect(await back(id)).toBe('https://lexlieu.test/dashboard/pro?odeme=bekliyor');
  expect((await state()).pro).toBe(false);
  fill(id);
  expect(await back(id)).toBe('https://lexlieu.test/dashboard/pro?odeme=tamam');
  expect(await back(id)).toBe('https://lexlieu.test/dashboard/pro?odeme=tamam');
  expect(await state()).toMatchObject({ pro: true, plan: 'aylik', status: 'aktif', waiting: false, payments: [{ amount: 790 }], refund: null });
  expect(mock.tables.pro_payments).toHaveLength(1);
  expect(mock.tables.pro_payments[0].billing).toMatchObject({ tax: '10000000146', email: 'ada@example.test' });
  const terms = await (await pro.GET(new Request(url('?sozlesme=1')))).text();
  expect(terms).toContain('Ada Er');
  expect(terms).toContain('790 ₺');
  expect((await form.GET(new Request(url('/form?id=' + id)))).status).toBe(303);
  expect((await send({ plan: 'aylik', billing: BILL, accept: true })).status).toBe(409);
});
it('başkasının formu açılmaz, müvekkil ve eksik bilgi reddedilir, fiyat tutmazsa ödeme açılmaz', async () => {
  const id = await start();
  as(B);
  expect((await form.GET(new Request(url('/form?id=' + id)))).status).toBe(303);
  expect((await send({ plan: 'aylik', billing: BILL, accept: true }, A)).status).toBe(409);
  as(A);
  expect((await send({ plan: 'aylik', billing: BILL })).status).toBe(400);
  expect((await send({ plan: 'toString', billing: BILL, accept: true })).status).toBe(400);
  expect(await (await send({ plan: 'aylik', billing: { ...BILL, tax: '1' }, accept: true })).json()).toMatchObject({ field: 'tax' });
  pay.price = 79;
  expect((await send({ plan: 'aylik', billing: BILL, accept: true })).status).toBe(503);
  mock.role = 'client';
  expect((await send({ plan: 'aylik', billing: BILL, accept: true })).status).toBe(403);
});
it('ayar eksikse satış kapalıdır; deneme ortamında yalnız yönetici satın alabilir', async () => {
  vi.stubEnv('PRO_SELLER_TAX', '');
  expect(await state()).toMatchObject({ open: false, seller: null });
  expect((await send({ plan: 'aylik', billing: BILL, accept: true })).status).toBe(403);
  vi.stubEnv('PRO_SELLER_TAX', 'x');
  vi.stubEnv('PRO_PAY_API', 'https://sandbox-api.iyzipay.com');
  expect(await state()).toMatchObject({ open: false, test: false });
  mock.tables.lawyer_site_admins = [{ owner: A }];
  expect(await state()).toMatchObject({ open: true, test: true });
});
it('iki sekmede iki ödeme: ikincisi durdurulur ve iade listesine yazılır', async () => {
  const first = await start(), second = await start();
  fill(first);
  const extra = fill(second);
  expect([await back(first), await back(second)].map((item) => item!.split('=')[1])).toEqual(['tamam', 'cift']);
  expect(pay.subs.get(extra).status).toBe('CANCELED');
  expect(member().subscription).not.toBe(extra);
  expect(mock.tables.pro_refunds).toMatchObject([{ subscription: extra, amount: 790, reason: 'cift' }]);
  expect(await state()).toMatchObject({ pro: true, refund: { amount: 790, done: false } });
});
it('yenileme bildirimi gerçek durumu okutur, sahte bildirim bir şey değiştirmez', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const id = await start(), subscription = fill(id);
  await back(id);
  const before = member().paid_until;
  await hook(subscription);
  expect(member().paid_until).toBe(before);
  vi.setSystemTime(Date.now() + MONTH + 1000);
  const next = pay.subs.get(subscription).orders.find((item: any) => item.orderStatus === 'WAITING');
  next.orderStatus = 'SUCCESS';
  pay.down = true;
  expect((await hook(subscription)).status).toBe(503);
  pay.down = false;
  expect((await hook(subscription)).status).toBe(200);
  expect(Date.parse(member().paid_until)).toBe(next.endPeriod);
  expect(mock.tables.pro_payments).toHaveLength(2);
  expect(mock.tables.pro_payments[1].billing).toMatchObject({ name: 'Ada' });
  expect((await hook(randomUUID())).status).toBe(200);
  expect((await hook('../x')).status).toBe(400);
});
it('ödenmeyen yenileme: üç gün sonra Pro biter, kart değişince ödeme yeniden denenir', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const id = await start(), subscription = fill(id);
  await back(id);
  const sub = pay.subs.get(subscription);
  sub.status = 'UNPAID';
  sub.orders.find((item: any) => item.orderStatus === 'WAITING').orderStatus = 'FAILED';
  vi.setSystemTime(Date.now() + MONTH + DAY);
  expect(await proUpkeep(Date.now() + 10_000)).toBe(true);
  expect(await state()).toMatchObject({ pro: true, status: 'odenmedi' });
  vi.setSystemTime(Date.now() + 3 * DAY);
  expect(await state()).toMatchObject({ pro: false, status: 'odenmedi' });
  const card = ((await (await send({ kart: true })).json()) as { id: string }).id;
  expect(await back(card)).toContain('kart-tamam');
  expect((await state()).pro).toBe(false);
  const again = ((await (await send({ kart: true })).json()) as { id: string }).id;
  sub.goodCard = true;
  await back(again);
  expect(await state()).toMatchObject({ pro: true, status: 'aktif' });
  expect(mock.tables.pro_payments).toHaveLength(2);
});
it('dönem sonunda bitirme: ödenen süre kullanılır, yeniden çekim olmaz', async () => {
  const id = await start(), subscription = fill(id);
  await back(id);
  expect(await (await end()).json()).toMatchObject({ pro: true, status: 'iptal', refund: null });
  expect(pay.subs.get(subscription).status).toBe('CANCELED');
  // Sonradan fikir değiştirip hemen de bitirebilir.
  expect(await (await end(true)).json()).toMatchObject({ pro: false, refund: { done: false } });
});
it('hemen bitirme: Pro kapanır, kullanılmayan günler iadeye yazılır ve yeniden alınabilir', async () => {
  const id = await start(), subscription = fill(id, Date.now() - 15 * DAY);
  await back(id);
  pay.down = true;
  expect((await end(true)).status).toBe(503);
  expect((await state()).pro).toBe(true);
  pay.down = false;
  expect(await (await end(true)).json()).toMatchObject({ pro: false, refund: { amount: 395 } });
  await hook(subscription);
  expect((await state()).pro).toBe(false);
  expect((await end(true)).status).toBe(409);
  const next = await start();
  fill(next);
  expect(await back(next)).toContain('tamam');
  expect((await state()).pro).toBe(true);
});
it('günlük iş: silinen hesabın aboneliğini bitirir, yarım kalan girişimin kimlik bilgisini siler', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const id = await start(), subscription = fill(id);
  await back(id);
  member().owner = null;
  mock.tables.pro_checkouts.push({ id: randomUUID(), owner: A, kind: 'satin', plan: 'aylik', amount: 790, token: 'yok', created_at: new Date(Date.now() - 3 * DAY).toISOString(), result: null });
  expect(await proUpkeep(Date.now() + 10_000)).toBe(true);
  expect(pay.subs.get(subscription).status).toBe('CANCELED');
  expect(mock.tables.pro_checkouts.map((row) => row.id)).toEqual([id]);
});
it('ödeme dönüşü ve bildirimi oturumsuz geçer, diğer uçlar geçmez', async () => {
  for (const path of ['callback', 'webhook']) {
    const response = await middleware(new NextRequest(`https://lexlieu.vercel.app/api/pro/${path}`, { method: 'POST', headers: { host: 'lexlieu.vercel.app' } }));
    expect([response.status, response.headers.get('x-middleware-next')]).toEqual([200, '1']);
  }
});
it('yönetici işlerini yalnız yönetici görür; hediye süre yalnız onaylı avukata verilir', async () => {
  const act = (body: object) => admin.POST(new Request(url('/admin'), { method: 'POST', body: JSON.stringify(body) }));
  expect((await admin.GET()).status).toBe(404);
  expect((await act({ action: 'gift', id: B, months: 3 })).status).toBe(404);
  mock.tables.lawyer_site_admins = [{ owner: A }];
  expect((await act({ action: 'gift', id: B, months: 3 })).status).toBe(409);
  mock.tables.lawyer_site_checks = [{ owner: B, approved: { name: 'x' } }];
  expect((await act({ action: 'gift', id: B, months: 3 })).status).toBe(200);
  as(B);
  expect(await state()).toMatchObject({ pro: true, gift: true, status: null });
  as(A);
  await act({ action: 'gift', id: B, months: 0 });
  as(B);
  expect((await state()).pro).toBe(false);
});

it('Pro bitince site ücretsiz hâline döner, hiçbir şey silinmez, Pro açılınca geri gelir', async () => {
  const site = siteDraftSchema.parse({ kind: 'buro', name: 'Ada Er', office: 'Akasya Hukuk', bar: 'Ankara Barosu', registry: '1', phone: '0312 000 00 00', design: 'boslar', career: 'Başvuru metni', newsletter: true, en: { on: true, about: 'English' } });
  expect(proOnly(site, { team: 1 })).toEqual(expect.arrayContaining(['ekibiniz', 'e-bülten aboneliği', 'İngilizce sürüm']));
  expect(proOnly(freeDraft(site))).toEqual([]);
  const version = randomUUID();
  const identity = { kind: 'buro', title: site.title, name: 'Ada Er', bar: 'Ankara Barosu', registry: '1', office: 'Akasya Hukuk' };
  mock.tables = {
    lawyer_sites: [{ owner: A, address: 'adaer', online: true, published: version, draft: site }], lawyer_site_versions: [{ id: version, owner: A, site }],
    lawyer_site_checks: [{ owner: A, approved: identity, approved_at: 'x', blocked_at: null }],
    lawyer_site_posts: [{ id: randomUUID(), owner: A, slug: 'kira', live: { title: 'Kira yazısı', type: 'Makale', lang: 'tr', body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Metin' }] }] } }, live_date: '2026-01-01', live_revision: 1 }],
    pro_members: proFor(A),
  };
  const kept = JSON.stringify([mock.tables.lawyer_sites, mock.tables.lawyer_site_posts]);
  const open = async (path: string[] = []) => visitor.GET(new Request('https://adaer.lexlieu.com/' + path.join('/'), { headers: { 'x-lexlieu-site': 'adaer' } }) as never, { params: Promise.resolve({ address: 'adaer', path }) } as never);
  const full = await (await open()).text();
  expect(full).not.toContain('Lexlieu ile hazırlandı');
  expect(full).toContain('kariyer');
  mock.tables.pro_members[0].gift_until = '2020-01-01T00:00:00.000Z';
  const free = await (await open()).text();
  expect(free).toContain('Lexlieu ile hazırlandı');
  expect(free).toContain('Kira yazısı');
  expect((await open(['yayinlar', 'kira'])).status).toBe(200);
  for (const word of ['kariyer', 'Başvuru metni', '/bulten', 'hreflang']) expect(free, word).not.toContain(word);
  for (const path of [['kariyer'], ['en'], ['bulten']]) expect((await open(path)).status, path.join('/')).toBe(404);
  expect(JSON.stringify([mock.tables.lawyer_sites, mock.tables.lawyer_site_posts])).toBe(kept);
  mock.tables.pro_members[0].gift_until = '2099-01-01T00:00:00.000Z';
  expect(await (await open()).text()).toBe(full);
});
