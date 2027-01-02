import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { profileDraft, unpublished, type SiteDraft } from '@/lib/site/draft';

vi.mock('@/utils/supabase/admin', async () => { const { from } = await import('./site-db'); return { createAdminClient: () => ({ from, auth: { admin: { getUserById: async () => ({ data: { user: { email: 'ada@example.test' } } }) } } }) }; });
vi.mock('@/utils/supabase/server', async () => { const { session } = await import('./site-db'); return { createClient: async () => session() }; });
vi.mock('@/lib/security/rate-limit', () => ({ checkDistributedRateLimit: async () => ({ allowed: true }) }));
import { mock, from, proFor } from './site-db';
import * as site from '@/app/api/site/route';
import * as check from '@/app/api/site/check/route';
import * as publish from '@/app/api/site/publish/route';
import * as approvals from '@/app/api/site/approvals/route';
import * as visitor from '@/app/avukat-sitesi/[address]/[[...path]]/route';
import { siteNotifications } from '@/lib/site/notifications.server';
import { sitePath } from '@/lib/site/address';

const A = randomUUID(), Y = randomUUID(), TAB = randomUUID();
const send = (method: string, body?: unknown) => new Request('http://x/api', { method, body: body ? JSON.stringify(body) : undefined });
const visit = (address: string, path = '/') => visitor.GET(new Request('https://x' + path, { headers: { 'x-lexlieu-site': address } }), { params: Promise.resolve({ address, path: path.split('/').filter(Boolean) }) });
const as = (id: string) => { mock.user = { id, email: 'ada@example.test' }; };
let mails: { to: string[]; subject: string; text: string }[] = [];
let draft: SiteDraft;
let revision = 0;
const save = async () => { revision = (await (await site.PUT(send('PUT', { draft, revision, editor: TAB }))).json()).revision; };
const release = (address?: string) => publish.POST(send('POST', { revision, address }));
const ask = async () => (await (await check.POST(send('POST', { revision }))).json()).status.pending.code as string;
const decide = async (body: object) => { as(Y); const answer = await approvals.POST(send('POST', { id: A, ...body })); as(A); return answer; };

beforeEach(async () => {
  for (const [key, value] of [['LAWYER_SITES_OPEN', 'true'], ['SITE_MAIL_KEY', 'deneme'], ['SITE_MAIL_FROM', 'a@example.test'], ['SITE_REPORT_TO', 'yonetici@example.test']]) vi.stubEnv(key, value);
  mails = [];
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => (mails.push(...JSON.parse(String(init.body))), Response.json({})));
  Object.assign(mock, { role: 'lawyer', broken: {}, clock: 0, tables: { pro_members: proFor(A), lawyer_site_admins: [{ owner: Y }] } });
  as(A);
  revision = 0;
  draft = { ...profileDraft({ name: 'Ada Er', email: null, title: '', about: '', card: {}, office: '', hasPhoto: false } as never), bar: 'Ankara Barosu', registry: '12345', phone: '0312 000 00 00' };
  await save();
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('onay isteği yöneticiye, sonuç avukata haber verilir; kod hiçbir haberde yazmaz', async () => {
  const db = { from } as never;
  const code = await ask();
  expect(mails.map(({ to }) => to)).toEqual([['yonetici@example.test']]);
  expect((await siteNotifications(db, Y, '2020')).map(({ title }) => title)).toEqual(['Site onayı bekliyor']);
  expect(await siteNotifications(db, A, '2020')).toEqual([]);
  await decide({ action: 'reject', note: 'Sicil numarası tutmuyor', sentAt: mock.tables.lawyer_site_checks[0].sent_at });
  expect(mails.at(-1)).toMatchObject({ to: ['ada@example.test'], subject: 'Siteniz onaylanmadı' });
  expect((await siteNotifications(db, A, '2020'))[0]).toMatchObject({ title: 'Siteniz onaylanmadı', detail: 'Sicil numarası tutmuyor' });
  const next = await ask();
  expect((await decide({ action: 'approve', code: next })).status).toBe(200);
  expect(mails.at(-1)).toMatchObject({ to: ['ada@example.test'], subject: 'Baro kaydınız onaylandı' });
  expect((await siteNotifications(db, A, '2020')).map(({ title }) => title)).toEqual(['Baro kaydınız onaylandı']);
  expect(JSON.stringify(mails)).not.toMatch(new RegExp(`${code}|${next}`));
});

it('değişiklik yayınlanınca görünür, ekran o zamana kadar farkı bilir', async () => {
  await decide({ action: 'approve', code: await ask() });
  await release('adaer');
  const state = async () => { const body = await (await site.GET(send('GET'))).json(); return unpublished(body.draft, body.live); };
  expect(await state()).toBe(false);
  draft = { ...draft, phone: '0312 111 11 11' };
  await save();
  expect(await state()).toBe(true);
  expect(await (await visit('adaer')).text()).toContain('000 00 00');
  await release();
  expect(await state()).toBe(false);
  expect(await (await visit('adaer')).text()).toContain('111 11 11');
});

it('eski adres yenisine yönlenir, başkasına verilmez', async () => {
  await decide({ action: 'approve', code: await ask() });
  await release('adaer');
  const body = await (await release('ada-er')).json();
  expect(body.status.choices).toContain('adaer');
  const moved = await visit('adaer', '/gizlilik');
  expect([moved.status, moved.headers.get('location')]).toEqual([307, 'https://ada-er.lexlieu.com/gizlilik']);
  const { freeAddresses } = await import('@/lib/site/store.server');
  expect(await freeAddresses({ db: { from }, id: randomUUID() } as never, mock.tables.lawyer_site_checks[0].approved)).not.toContain('adaer');
  await release('adaer');
  expect((await visit('adaer')).status).toBe(200);
  expect((await visit('ada-er')).status).toBe(307);
  await publish.DELETE(send('DELETE'));
  expect((await visit('ada-er')).status).toBe(404);
});

it('paylaşım resmi vardır; sayfa onu tam adresle gösterir', async () => {
  draft = { ...draft, name: 'Çağrı Işık Şengüloğlu' };
  await save();
  await decide({ action: 'approve', code: await ask() });
  await release(mock.tables.lawyer_sites[0].address ?? (await (await site.GET(send('GET'))).json()).status.choices[0]);
  const address = mock.tables.lawyer_sites[0].address as string;
  expect(await (await visit(address)).text()).toContain(`property="og:image" content="https://${address}.lexlieu.com/paylas.png`);
  const image = await visit(address, '/paylas.png');
  expect(image.headers.get('content-type')).toBe('image/png');
  const bytes = new Uint8Array(await image.arrayBuffer());
  expect([bytes[1], bytes[2], bytes[3]]).toEqual([80, 78, 71]);
  if (process.env.SHARE_OUT) (await import('node:fs')).writeFileSync(process.env.SHARE_OUT, bytes);
  expect((await visit(address, '/paylas-en.png')).status).toBe(404);
  expect(sitePath('/paylas.png') && !sitePath('/paylas-de.png')).toBe(true);
});
