import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/utils/supabase/admin', async () => { const { from } = await import('./site-db'); return { createAdminClient: () => ({ from, auth: { admin: { getUserById: async () => ({ data: { user: { email: 'avukat@example.test' } } }) } } }) }; });
vi.mock('@/utils/supabase/server', async () => { const { session } = await import('./site-db'); return { createClient: async () => session() }; });
vi.mock('@/lib/security/rate-limit', () => ({ checkDistributedRateLimit: async () => ({ allowed: true }) }));
import { from, mock, proFor } from './site-db';
import * as visitor from '@/app/avukat-sitesi/[address]/[[...path]]/route';
import { checkDraft } from '@/lib/site/ad-check';
import { sitePath } from '@/lib/site/address';
import { draftContent, draftProblems, freeDraft, proOnly, readDraft, siteDraftSchema, unpublished } from '@/lib/site/draft';
import { arrange, blocks, extraSlug, MAX_EXTRA_TEXT, webHref } from '@/lib/site/extras';
import { findHelp, firstHelp, HELP } from '@/lib/site/help';
import { dropUnusedPhotos } from '@/lib/site/store.server';
import { PARTS, partOf } from '@/components/site/studio/sections';

const [A, IMAGE, OLD] = [randomUUID(), randomUUID(), randomUUID()];
const own = (id: string, kind: string, title: string, rest: object = {}) => ({ id: id.repeat(8), kind, title, slug: kind === 'sayfa' ? 'vekalet' : '', text: 'Giriş.\n## Ara\n- Bir\n- İki', ...rest });
const draft = (patch: object = {}) => siteDraftSchema.parse({
  name: 'Ada Er', bar: 'Ankara Barosu', registry: '1', phone: '0312 000 00 00', email: 'ada@ornek.test', about: 'Merhaba', areas: [{ name: 'Kira hukuku' }], careerMail: 'ik@ornek.test',
  jobs: [{ title: 'Stajyer avukat', type: 'Yasal staj', until: '2099-01-01' }, { title: 'Geçmiş ilan', until: '2020-01-01' }, { title: 'Associate', lang: 'en' }],
  extras: [own('a', 'sayfa', 'Vekâlet', { image: IMAGE }), own('b', 'bolum', 'Çalışma saatleri'), own('c', 'baglanti', 'Baro', { href: 'www.ankarabarosu.org.tr' }), own('d', 'bolum', 'Gizli bölüm', { on: false })], ...patch,
});
const publish = (patch: object = {}) => { const site = draft(patch); mock.tables.lawyer_site_versions[0].site = site; mock.tables.lawyer_sites[0].draft = site; };
const get = async (path: string) => {
  const response = await visitor.GET(new Request('https://adaer.lexlieu.com' + path, { headers: { 'x-lexlieu-site': 'adaer' } }), { params: Promise.resolve({ address: 'adaer', path: path.split('/').filter(Boolean) }) });
  return { status: response.status, html: await response.text() };
};
const menuOf = (html: string) => [...(/<div class="ls-links">(.*?)<\/div>/.exec(html)?.[1] ?? '').matchAll(/>([^<]+)<\/a>/g)].map(([, label]) => label);

beforeEach(() => {
  vi.stubEnv('LAWYER_SITES_OPEN', 'true');
  const version = randomUUID();
  Object.assign(mock, { role: 'lawyer', broken: {}, clock: 0, user: { id: A, email: 'a@example.test' } });
  mock.tables = {
    pro_members: proFor(A), lawyer_sites: [{ owner: A, address: 'adaer', online: true, published: version }], lawyer_site_versions: [{ id: version, owner: A }],
    lawyer_site_checks: [{ owner: A, approved: { name: 'Ada Er' }, approved_at: 'x', blocked_at: null }],
    lawyer_site_photos: [IMAGE, OLD].map((id) => ({ id, owner: A, image: 'ZXNraQ==', created_at: '2026-01-01' })),
  };
  publish();
});
afterEach(() => vi.unstubAllEnvs());

it('eklenen sayfa kendi adresinde açılır, bölüm ana sayfada, bağlantı menüde durur', async () => {
  const home = await get('/');
  expect(menuOf(home.html)).toEqual(['Hakkımda', 'Faaliyet alanları', 'Vekâlet', 'Çalışma saatleri', 'Baro', 'Kariyer', 'İletişim']);
  expect(home.html).toContain('href="https://www.ankarabarosu.org.tr/" rel="nofollow noopener noreferrer"');
  expect(home.html).toContain('id="x-bbbbbbbb"');
  expect(home.html).not.toContain('Gizli bölüm');
  const page = await get('/sayfa/vekalet');
  expect(page.status).toBe(200);
  for (const part of ['<h1 class="ls-title">Vekâlet</h1>', '<h2>Ara</h2>', '<li>Bir</li>', `/foto/${IMAGE}`]) expect(page.html).toContain(part);
  expect((await get('/foto/' + IMAGE)).status).toBe(200);
  expect((await get('/sitemap.xml')).html).toContain('/sayfa/vekalet</loc>');
  for (const path of ['/sayfa/yok', '/en/page/vekalet', '/sayfa']) expect((await get(path)).status, path).toBe(404);
  expect([sitePath('/sayfa/vekalet'), sitePath('/sayfa'), sitePath('/sayfa/../x')]).toEqual([true, false, false]);
});
it('kariyer sayfasında süresi geçen ve öteki dildeki ilan görünmez, metin yokken de ilanla açılır', async () => {
  publish({ career: '' });
  const { status, html } = await get('/kariyer');
  expect(status).toBe(200);
  for (const part of ['Stajyer avukat', 'Yasal staj', '1 Ocak 2099', 'mailto:ik@ornek.test']) expect(html).toContain(part);
  for (const part of ['Geçmiş ilan', 'Associate']) expect(html).not.toContain(part);
  publish({ career: '', jobs: [{ title: 'Geçmiş ilan', until: '2020-01-01' }] });
  expect((await get('/kariyer')).status).toBe(404);
});
it('menüde sıra, ad ve gizleme yayındaki siteye yansır', async () => {
  publish({ menu: { order: ['contact', 'x-bbbbbbbb', 'areas', 'about'], quiet: ['career', 'x-aaaaaaaa'], names: { areas: 'Çalışma konuları' } } });
  const { html } = await get('/');
  expect(menuOf(html)).toEqual(['İletişim', 'Çalışma saatleri', 'Baro', 'Çalışma konuları', 'Hakkımda']);
  expect(html.indexOf('id="x-bbbbbbbb"')).toBeLessThan(html.indexOf('id="areas"'));
  expect(html.indexOf('id="areas"')).toBeLessThan(html.indexOf('id="about"'));
  expect(html).toContain('<h2>Çalışma konuları</h2>');
  // Menüden çıkarılan sayfanın bağlantısı altta kalır.
  expect(html.slice(html.indexOf('ls-foot'))).toContain('href="/sayfa/vekalet"');
});
it('ücretsiz sitede ayrı sayfa ve kariyer kapanır, bölüm ve bağlantı kalır', async () => {
  mock.tables.pro_members = [];
  const { html } = await get('/');
  expect(menuOf(html)).toEqual(['Hakkımda', 'Faaliyet alanları', 'Çalışma saatleri', 'Baro', 'İletişim']);
  expect((await get('/sayfa/vekalet')).status).toBe(404);
  expect((await get('/kariyer')).status).toBe(404);
  expect(proOnly(draft())).toEqual(expect.arrayContaining(['kariyer sayfası', 'eklediğiniz sayfalar']));
  expect(freeDraft(draft()).extras.map(({ kind }) => kind)).toEqual(['bolum', 'baglanti', 'bolum']);
});
it('tehlikeli veya bozuk bağlantı siteye girmez', () => {
  for (const bad of ['', 'javascript:alert(1)', 'data:text/html,x', 'ornek', 'http://a b.com', 'https://ad:sifre@ornek.com', 'mailto:a@b.com']) expect(webHref(bad), bad).toBeNull();
  expect(webHref('www.ornek.com/a?b=1')).toBe('https://www.ornek.com/a?b=1');
  const bad = draft({ extras: [own('c', 'baglanti', 'Kötü', { href: 'javascript:alert(1)' })] });
  expect(draftContent(bad).extras).toEqual([]);
  expect(draftProblems(bad).map(({ field }) => field)).toEqual(['x-cccccccc']);
});
it('eksik ve doldurulmamış parça yayından önce söylenir, gizlenen parça engel olmaz', () => {
  const problems = (extra: object, patch: object = {}) => draftProblems(draft({ extras: [extra], ...patch })).map(({ field }) => field);
  expect(problems(own('b', 'bolum', ''))).toEqual(['x-bbbbbbbb']);
  expect(problems(own('b', 'bolum', 'Saatler', { text: '- Pazartesi: [saatleri yazın]' }))).toEqual(['x-bbbbbbbb']);
  expect(problems(own('b', 'bolum', '', { on: false }))).toEqual([]);
  expect(problems(own('b', 'bolum', 'Saatler'), { careerMail: 'ik' })).toEqual(['careerMail']);
});
it('reklam yasağı kontrolü sayfa, ilan ve bölüm adlarına da bakar', () => {
  const fields = checkDraft(draft({ extras: [own('a', 'sayfa', 'Biz', { text: 'En iyi avukat biziz.' })], jobs: [{ title: 'Avukat', text: 'Ödüllü büromuz' }], menu: { names: { team: 'Uzman kadro' } } })).map(({ field }) => field);
  expect(fields).toEqual(expect.arrayContaining(['x-aaaaaaaa', 'career', 'menu']));
});
it('kullanılan sayfa fotoğrafı silinmez, kullanılmayan silinir; eski taslak okunur', async () => {
  await dropUnusedPhotos({ db: { from }, id: A } as never, []);
  expect(mock.tables.lawyer_site_photos.map(({ id }) => id)).toEqual([IMAGE]);
  const old = readDraft({ name: 'Ada Er', career: 'Metin' })!;
  expect([old.extras, old.jobs, old.menu]).toEqual([[], [], { order: [], quiet: [], names: {} }]);
  expect(unpublished(old, { site: readDraft({ name: 'Ada Er', career: 'Metin' })!, fromProfile: false })).toBe(false);
  expect(unpublished(draft(), { site: draft({ menu: { quiet: ['about'] } }), fromProfile: false })).toBe(true);
  expect(siteDraftSchema.safeParse({ extras: [own('a', 'sayfa', 'x', { text: 'a'.repeat(MAX_EXTRA_TEXT + 1) })] }).success).toBe(false);
});
it('metin blokları, sıralama ve adres üretimi', () => {
  expect(blocks('a\n\n- b\n- c\n### d')).toEqual([{ kind: 'p', text: 'a' }, { kind: 'ul', items: ['b', 'c'] }, { kind: 'h', text: 'd' }]);
  expect(arrange(['a', 'b', 'c', 'd'], (item) => item, ['c', 'a'])).toEqual(['c', 'd', 'a', 'b']);
  expect([extraSlug('Sık Sorulan Sorular', []), extraSlug('Ücret', ['ucret']), extraSlug('!!!', [])]).toEqual(['sik-sorulan-sorular', 'ucret-2', 'sayfa']);
});
it('yardımcı, günlük sözcüklerle sorulan soruyu bulur ve var olan bölüme götürür', () => {
  const first = (question: string) => findHelp(question)[0]?.id;
  for (const [question, id] of [
    ['kariyer sayfası nasıl olacak', 'kariyer'], ['menüdeki isimleri değiştirmek istiyorum', 'menu'], ['instagram hesabımı ekleyebilir miyim', 'baglanti'], ['sitem neden güncellenmiyor', 'guncelle'],
    ['rengi degistir', 'tasarim'], ['telefon numaramı gizlemek istiyorum', 'gizle'], ['kaç para', 'pro'], ['stajyer ilanı', 'kariyer'], ['siteyi nasıl yayınlarım', 'yayin'], ['önceki sürüme geri dön', 'surum'],
  ]) expect(first(question), question).toBe(id);
  expect(findHelp('ihtiyati tedbir itiraz')).toEqual([]);
  expect(findHelp('nasıl')).toEqual([]);
  const parts = PARTS.map(({ id }) => id as string);
  for (const { id, go } of HELP) { const part = /bolum=(\w+)/.exec(go?.href ?? '')?.[1]; if (part) expect(parts, id).toContain(part); }
  for (const part of [...parts, 'tasarim', 'onizleme', 'bilinmeyen']) expect(firstHelp(part).every(Boolean)).toBe(true);
  for (const { field } of draftProblems(siteDraftSchema.parse({ kind: 'buro', en: { on: true } }))) expect(parts).toContain(partOf(field));
});
