import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { checkDraft } from '@/lib/site/ad-check';
import { draftContent, draftProblems, siteDraftSchema } from '@/lib/site/draft';
import { barLabel, findPage, LANGS, sitePage } from '@/lib/site/words';

vi.mock('@/utils/supabase/admin', async () => { const { from } = await import('./site-db'); return { createAdminClient: () => ({ from }) }; });
vi.mock('@/utils/supabase/server', async () => { const { session } = await import('./site-db'); return { createClient: async () => session() }; });
vi.mock('@/lib/security/rate-limit', () => ({ checkDistributedRateLimit: async () => ({ allowed: (await import('./site-db')).mock.allowed }) }));
import { mock, proFor, type Row } from './site-db';
import * as teamApi from '@/app/api/site/team/route';
import * as newsApi from '@/app/api/site/newsletter/route';
import * as visitor from '@/app/avukat-sitesi/[address]/[[...path]]/route';
import { newsletterUpkeep } from '@/lib/site/newsletter.server';

const A = randomUUID(), B = randomUUID(), C = randomUUID(), OFFICE = randomUUID();
const SITE = 'https://adaer.lexlieu.com';
const as = (id: string, role = 'lawyer') => { mock.user = { id, email: 'ada@example.test' }; mock.role = role; };
const post = (route: { POST: (request: Request) => Promise<Response> }, body: object) => route.POST(new Request('http://x/api', { method: 'POST', body: JSON.stringify(body) }));
const saveCard = (site: string, card: object) => teamApi.PUT(new Request('http://x/api', { method: 'PUT', body: JSON.stringify({ site, card }) }));
const context = (path: string) => ({ params: Promise.resolve({ address: 'adaer', path: path.split('?')[0].split('/').filter(Boolean) }) });
const get = (path: string) => visitor.GET(new Request(SITE + path, { headers: { 'x-lexlieu-site': 'adaer' } }), context(path));
const form = (path: string, fields: Record<string, string> = {}) =>
  visitor.POST(new Request(SITE + path, { method: 'POST', headers: { 'x-lexlieu-site': 'adaer', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() }), context(path));
const CARD = { title: 'Avukat', name: 'Efe Kaya', role: 'Ortak', bar: 'Ankara Barosu', registry: '55', about: 'Ticaret hukuku çalışır.', enRole: 'Partner', enAbout: 'Works on commercial law.' };

type Sent = { key: string; mails: { to: string[]; subject: string; text: string; html: string; from: string; headers?: Record<string, string> }[] };
let sent: Sent[] = [];
let answer = 200;
let site: ReturnType<typeof siteDraftSchema.parse>;

beforeEach(() => {
  sent = [];
  answer = 200;
  vi.stubEnv('LAWYER_SITES_OPEN', 'true');
  vi.stubEnv('SITE_MAIL_KEY', 'deneme');
  vi.stubEnv('SITE_MAIL_FROM', 'bulten@example.test');
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    if (answer === 200) sent.push({ key: (init.headers as Record<string, string>)['Idempotency-Key'], mails: JSON.parse(String(init.body)) });
    return Response.json({ name: 'x' }, { status: answer });
  });
  site = siteDraftSchema.parse({
    kind: 'buro', name: 'Ada Er', office: 'Akasya Hukuk Bürosu', bar: 'İstanbul 2 No’lu Barosu', registry: '1', phone: '0312 000 00 00', email: 'ada@example.test', about: 'Türkçe tanıtım.', newsletter: true, career: 'Başvuru e-postayla alınır.',
    areas: [{ name: 'İş hukuku', text: 'Açıklama', enName: 'Labour law' }, { name: 'Kira hukuku', text: 'Açıklama' }], en: { on: true, about: 'English text.' },
  });
  const version = randomUUID();
  Object.assign(mock, {
    broken: {}, clock: 0, allowed: true, bureau: OFFICE,
    tables: {
      pro_members: proFor(A),
      profiles: [A, B, C].map((id, at) => ({ id, full_name: ['Ada Er', 'Efe Kaya', 'Can Su'][at], role: at === 2 ? 'assistant' : 'lawyer', bureau_id: OFFICE })),
      lawyer_sites: [{ owner: A, address: 'adaer', online: true, published: version, draft: site, revision: 1 }],
      lawyer_site_versions: [{ id: version, owner: A, site }],
      lawyer_site_checks: [{ owner: A, approved_at: '2026-01-01', blocked_at: null }],
    },
  });
  as(A);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const row = (member: string) => mock.tables.lawyer_site_team.find((item) => item.member === member)!;
const people = () => mock.tables.lawyer_site_subscribers ?? [];

it('her sayfanın iki dilde ayrı adresi vardır, bilinmeyen adres açılmaz', () => {
  for (const lang of LANGS) for (const page of ['home', 'posts', 'legal', 'privacy', 'career', 'newsletter', 'confirm', 'leave'] as const) expect(findPage(sitePage(page, lang))).toMatchObject({ page, lang });
  expect(findPage('/en/team/efe-kaya')).toEqual({ page: 'team', lang: 'en', item: 'efe-kaya' });
  for (const path of ['/EN', '/de', '/ekip', '/ekip/a/b', '/en/ekip/a', '/bulten/x']) expect(findPage(path), path).toBeNull();
  expect(barLabel('İstanbul 2 No’lu Barosu', 'en')).toBe('Istanbul No. 2 Bar Association');
});

it('İngilizce sürüme çevrilmemiş bölüm sızmaz', async () => {
  const content = draftContent(site, null, '/foto/', 'en');
  expect(content.areas.map((area) => area.name)).toEqual(['Labour law']);
  expect(content.career).toEqual([]);
  const page = await (await get('/en')).text();
  expect(page).toContain('<html lang="en">');
  expect(page).toContain('English text.');
  for (const text of ['Türkçe tanıtım', 'Kira hukuku', 'Açıklama', 'Faaliyet', 'İletişim', 'Başvuru']) expect(page, text).not.toContain(text);
  expect(page).toContain(`hreflang="tr" href="${SITE}/"`);
  expect((await get('/en/careers')).status).toBe(404);
  expect((await get('/kariyer')).status).toBe(200);
  site.en.on = false;
  expect((await get('/en')).status).toBe(404);
  expect(await (await get('/')).text()).not.toContain('hreflang');
});

it('İngilizce metin de reklam yasağına göre denetlenir', () => {
  for (const text of ['We are one of the best law firms.', 'A LEADING LAW OFFICE', 'I am an expert in tax law.', 'We are specialists.', 'High success rate', 'Free consultation']) {
    site.en.about = text;
    expect(checkDraft(site).filter((item) => item.field === 'en'), text).toHaveLength(1);
  }
  site.en.about = 'The office works on labour law and tenancy law.';
  expect(checkDraft(site).filter((item) => item.field === 'en')).toEqual([]);
  expect(draftProblems({ ...site, en: { ...site.en, about: '' }, areas: [] }).some((item) => item.field === 'en')).toBe(true);
});

it('üye kendi bilgisini onaylamadan sitede görünmez; site sahibi yalnız gördüğü hâli ekler', async () => {
  expect((await saveCard(A, CARD)).status).toBe(200); // Kendi kartı.
  as(B);
  expect((await saveCard(A, CARD)).status).toBe(404); // Davet yok.
  as(A);
  await post(teamApi, { action: 'invite', member: B });
  expect((await post(teamApi, { action: 'show', member: B })).status).toBe(409);
  as(B);
  expect((await saveCard(A, CARD)).status).toBe(200);
  expect((await get('/ekip/efe-kaya')).status).toBe(404);
  as(A);
  const seen = row(B).card_id;
  as(B);
  await saveCard(A, { ...CARD, role: 'Danışman' });
  as(A);
  expect((await post(teamApi, { action: 'show', member: B, cardId: seen })).status).toBe(409);
  expect((await post(teamApi, { action: 'show', member: B, cardId: row(B).card_id })).status).toBe(200);
  const slug = row(B).slug;
  const page = await (await get('/ekip/' + slug)).text();
  expect(page).toContain('Av. Efe Kaya');
  expect(page).toContain('Danışman');
  const english = await (await get('/en/team/' + slug)).text();
  expect(english).toContain('Works on commercial law.');
  expect(english).not.toContain('Ticaret hukuku çalışır');
  expect(await (await get('/')).text()).toContain('/ekip/' + slug);
  // Sonraki değişiklik kendiliğinden yayına çıkmaz.
  as(B);
  await saveCard(A, { ...CARD, role: 'Yeni görev' });
  expect(await (await get('/ekip/' + slug)).text()).not.toContain('Yeni görev');
  // Onayı geri çekmek siteden hemen kaldırır, fotoğrafı ve bilgiyi siler.
  await post(teamApi, { action: 'decline', site: A });
  expect((await get('/ekip/' + slug)).status).toBe(404);
  expect(row(B)).toMatchObject({ card: null, shown: null, image: null, shown_image: null });
});

it('bürodan ayrılan sitede kalmaz, başka bürodan kişi davet edilemez, asistan ekip kuramaz', async () => {
  await post(teamApi, { action: 'invite', member: B });
  as(B);
  await saveCard(A, CARD);
  as(A);
  await post(teamApi, { action: 'show', member: B, cardId: row(B).card_id });
  expect((await get('/ekip/efe-kaya')).status).toBe(200);
  mock.tables.profiles[1].bureau_id = randomUUID();
  expect((await get('/ekip/efe-kaya')).status).toBe(404);
  expect((await post(teamApi, { action: 'invite', member: B })).status).toBe(403);
  as(C, 'assistant');
  expect((await post(teamApi, { action: 'invite', member: C })).status).toBe(403);
  as(C, 'client');
  expect((await teamApi.GET(new Request('http://x/api'))).status).toBe(403);
});

const ask = (email = 'Okur@Example.test', path = '/bulten') => form(path, { eposta: email, onay: 'evet' });
const code = (mail: Sent) => mail.mails[0].text.match(/\?k=([0-9a-f-]{36})/)![1];
async function subscribe(email: string, path = '/bulten') {
  await ask(email, path);
  expect((await form(`${path}/${path === '/bulten' ? 'onay' : 'confirm'}?k=${code(sent.at(-1)!)}`)).status).toBe(200);
}

it('abonelik ancak e-postadaki bağlantı onaylanınca başlar', async () => {
  expect((await form('/bulten', { eposta: 'okur@example.test' })).status).toBe(400);
  expect((await ask('yanlış')).status).toBe(400);
  expect(sent).toEqual([]);
  expect((await ask()).status).toBe(200);
  expect(people()).toMatchObject([{ email: 'okur@example.test', confirmed_at: null }]);
  const key = code(sent[0]);
  // Bağlantıyı açmak yetmez; e-posta denetleyen programlar da bağlantıları açar.
  const open = await get('/bulten/onay?k=' + key);
  expect([open.status, open.headers.get('cache-control'), open.headers.get('x-robots-tag')]).toEqual([200, 'no-store', 'noindex']);
  expect(people()[0].confirmed_at).toBeNull();
  expect((await form('/bulten/onay?k=' + key)).status).toBe(200);
  expect(people()[0].confirmed_at).toBeTruthy();
  expect((await form('/bulten/onay?k=' + key)).status).toBe(404);
  // Zaten abone olana bir daha yazılmaz, ekranda da fark belli olmaz.
  expect((await ask()).status).toBe(200);
  expect(sent).toHaveLength(1);
});

it('süresi geçmiş onay, doldurulmuş gizli alan ve kapalı hizmet abonelik başlatmaz', async () => {
  await ask();
  people()[0].asked_at = new Date(Date.now() - 8 * 86_400_000).toISOString();
  expect((await form('/bulten/onay?k=' + code(sent[0]))).status).toBe(404);
  await form('/bulten', { eposta: 'robot@example.test', onay: 'evet', web: 'x' });
  expect(people()).toHaveLength(1);
  vi.stubEnv('SITE_MAIL_KEY', '');
  expect((await ask('b@example.test')).status).toBe(503);
  expect(await (await get('/')).text()).not.toContain('href="/bulten"');
  mock.allowed = false;
  vi.stubEnv('SITE_MAIL_KEY', 'x');
  expect((await ask('b@example.test')).status).toBe(429);
});

const mailing = (patch: object = {}) => ({ lang: 'tr', subject: 'Ocak gelişmeleri', intro: 'Merhaba.', posts: [], ...patch });
it('bülten yalnız onaylı ve o dildeki abonelere gider; çıkan bir daha almaz', async () => {
  await subscribe('bir@example.test');
  await subscribe('iki@example.test');
  await subscribe('en@example.test', '/en/newsletter');
  await ask('onaysiz@example.test');
  sent = [];
  const id = randomUUID();
  const result = await post(newsApi, { action: 'send', id, mailing: mailing() });
  expect([result.status, (await result.json()).progress]).toEqual([200, 'done']);
  const mails = sent.flatMap((item) => item.mails);
  expect(mails.map((mail) => mail.to[0]).sort()).toEqual(['bir@example.test', 'iki@example.test']);
  for (const mail of mails) {
    expect(mail.html).toContain('Abonelikten çık');
    expect(mail.text).toContain('Istanbul'.replace('I', 'İ'));
    expect(mail.headers!['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  }
  // Aynı isteğin yinelenmesi ve ikinci bülten.
  mock.tables.lawyer_site_mailings[0].created_at = new Date().toISOString();
  expect((await post(newsApi, { action: 'send', id, mailing: mailing() })).status).toBe(200);
  expect((await post(newsApi, { action: 'send', id: randomUUID(), mailing: mailing() })).status).toBe(409);
  expect(sent).toHaveLength(1);
  expect((await post(newsApi, { action: 'send', id: randomUUID(), mailing: mailing({ lang: 'en', subject: 'January' }) })).status).toBe(200);
  // Çıkış, site kapalıyken de çalışır.
  mock.tables.lawyer_sites[0].online = false;
  const leave = mails[0].headers!['List-Unsubscribe'].slice(1, -1).slice(SITE.length);
  expect((await get(leave)).status).toBe(200);
  expect(people().filter((person) => person.left_at)).toHaveLength(0);
  expect((await form(leave, { 'List-Unsubscribe': 'One-Click' })).status).toBe(200);
  mock.tables.lawyer_sites[0].online = true;
  mock.tables.lawyer_site_mailings.forEach((item) => { item.created_at = '2026-01-01T00:00:00Z'; });
  sent = [];
  await post(newsApi, { action: 'send', id: randomUUID(), mailing: mailing() });
  expect(sent.flatMap((item) => item.mails.map((mail) => mail.to[0]))).toEqual([mails[1].to[0]]);
});

it('yarım kalan gönderim aynı anahtarla sürer, kimseye iki kez gitmez', async () => {
  mock.tables.lawyer_site_subscribers = Array.from({ length: 150 }, (_, at) => ({ id: randomUUID(), owner: A, email: `k${at}@example.test`, lang: 'tr', token: randomUUID(), confirmed_at: '2026-01-01', left_at: null, asked_at: '2026-01-01' }));
  const id = randomUUID();
  answer = 429;
  expect((await (await post(newsApi, { action: 'send', id, mailing: mailing() })).json()).progress).toBe('limit');
  answer = 200;
  expect((await (await post(newsApi, { action: 'next', id })).json()).progress).toBe('more');
  expect(await newsletterUpkeep()).toBe(true);
  expect(sent.map((item) => [item.key.slice(-2), item.mails.length])).toEqual([['-0', 100], ['-1', 50]]);
  expect(new Set(sent.flatMap((item) => item.mails.map((mail) => mail.to[0]))).size).toBe(150);
  expect(mock.tables.lawyer_site_mailings[0].finished_at).toBeTruthy();
  // Başka avukat bu gönderimi sürdüremez.
  as(B);
  sent = [];
  mock.tables.lawyer_site_mailings[0].finished_at = null;
  await post(newsApi, { action: 'next', id });
  expect(sent).toEqual([]);
});

it('günlük bakım süresi dolan istekleri siler, tablo yokken hata vermez', async () => {
  await ask();
  await subscribe('kalan@example.test');
  people()[0].asked_at = '2020-01-01T00:00:00Z';
  expect(await newsletterUpkeep()).toBe(true);
  expect(people().map((person: Row) => person.email)).toEqual(['kalan@example.test']);
  mock.broken.lawyer_site_subscribers = 'PGRST205';
  expect(await newsletterUpkeep()).toBe(true);
});
