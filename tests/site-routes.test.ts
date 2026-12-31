import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it, vi } from 'vitest';
import { MAX_VERSIONS, profileDraft, type SiteDraft } from '@/lib/site/draft';

type Row = Record<string, any>;
const mock = vi.hoisted(() => ({ user: null as Row | null, role: 'lawyer' as string, tables: {} as Record<string, Row[]>, broken: {} as Record<string, string>, clock: 0, allowed: true }));

/** Tabloları bellekte tutan küçük taklit: yalnız bu uçların kullandığı sorgular. */
function from(name: string) {
  const tests: ((row: Row) => boolean)[] = [];
  let action = 'select', value: Row = {}, columns = '';
  const run = (): { data: any; error: any } => {
    if (mock.broken[name]) return { data: null, error: { code: mock.broken[name] } };
    const table = (mock.tables[name] ??= []);
    if (action === 'upsert') {
      const row = table.find((item) => item.owner === value.owner);
      if (row) Object.assign(row, value);
      else table.push({ ...value });
      return { data: null, error: null };
    }
    if (action === 'insert') {
      if (name === 'lawyer_sites' && table.some((row) => row.owner === value.owner)) return { data: null, error: { code: '23505' } };
      const row: Row = { id: randomUUID(), created_at: new Date(2026, 0, 1, 0, 0, mock.clock++).toISOString(), ...(name === 'lawyer_sites' ? { revision: 1, published: null } : {}), ...value };
      table.push(row);
      return { data: [row], error: null };
    }
    const hit = table.filter((row) => tests.every((test) => test(row)));
    if (action === 'update') hit.forEach((row) => Object.assign(row, value));
    if (action === 'delete') mock.tables[name] = table.filter((row) => !hit.includes(row));
    const json = columns.match(/^photo:(\w+)->>photo$/);
    return { data: json ? hit.map((row) => ({ photo: row[json[1]]?.photo })) : hit.map((row) => ({ ...row })), error: null };
  };
  const one = async () => { const { data, error } = run(); return { data: data?.[0] ?? null, error }; };
  const query: any = {
    select: (text = '') => ((columns = text), query),
    insert: (row: Row) => ((action = 'insert'), (value = structuredClone(row)), query),
    upsert: (row: Row) => ((action = 'upsert'), (value = structuredClone(row)), query),
    update: (row: Row) => ((action = 'update'), (value = structuredClone(row)), query),
    delete: () => ((action = 'delete'), query),
    eq: (key: string, wanted: unknown) => (tests.push((row) => row[key] === wanted), query),
    in: (key: string, wanted: unknown[]) => (tests.push((row) => wanted.includes(row[key])), query),
    order: (key: string) => ({ then: (ok: any, no: any) => Promise.resolve(run()).then((r) => ({ ...r, data: r.data?.sort((a: Row, b: Row) => (a[key] < b[key] ? 1 : -1)) })).then(ok, no) }),
    maybeSingle: one,
    single: one,
    then: (ok: any, no: any) => Promise.resolve(run()).then(ok, no),
  };
  return query;
}
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: () => ({ from }) }));
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: mock.user }, error: null }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { full_name: 'Ada Er', role: mock.role, bureau_id: null }, error: null }) }) }) }),
  }),
}));

vi.mock('@/lib/security/rate-limit', () => ({ checkDistributedRateLimit: async () => ({ allowed: mock.allowed }) }));

import * as check from '@/app/api/site/check/route';
import * as approvals from '@/app/api/site/approvals/route';
import * as site from '@/app/api/site/route';
import * as photo from '@/app/api/site/photo/route';
import * as publish from '@/app/api/site/publish/route';

const A = randomUUID(), B = randomUUID(), TAB = randomUUID();
const url = (path = '', query = '') => `http://x/api/site${path}?${query}`;
const put = (draft: unknown, revision: number, editor = TAB, query = '') => site.PUT(new Request(url('', query), { method: 'PUT', body: JSON.stringify({ draft, revision, editor }) }));
const store = (revision: number) => publish.POST(new Request(url('/publish'), { method: 'POST', body: JSON.stringify({ revision }) }));
const as = (id: string) => { mock.user = { id, email: 'a@example.test' }; };
let draft: SiteDraft;

beforeEach(() => {
  vi.unstubAllEnvs();
  Object.assign(mock, { role: 'lawyer', tables: {}, broken: {}, clock: 0, allowed: true });
  as(A);
  draft = profileDraft({ name: 'Ada Er', email: null, title: '', about: '', card: {}, office: '', hasPhoto: false } as never);
  Object.assign(draft, { bar: 'Ankara Barosu', registry: '12345', phone: '0312 000 00 00' });
});

it('oturumsuz, müvekkil ve asistan hesabını hiçbir uçta kabul etmez', async () => {
  const calls = [() => site.GET(new Request(url())), () => put(draft, 0), () => store(1), () => publish.GET(new Request(url('/publish', `id=${TAB}`))), () => photo.GET(new Request(url('/photo', `id=${TAB}`))), () => photo.PUT(new Request(url('/photo'), { method: 'PUT', body: 'x' }))];
  for (const role of ['client', 'assistant']) {
    mock.role = role;
    for (const call of calls) expect((await call()).status).toBe(403);
  }
  mock.user = null;
  for (const call of calls) expect((await call()).status).toBe(401);
  expect(Object.values(mock.tables).flat()).toEqual([]);
});

it('taslağı kaydeder; başka sekmenin eski hâli üzerine yazamaz', async () => {
  expect(await (await put(draft, 0)).json()).toEqual({ revision: 1 });
  expect(await (await put({ ...draft, name: 'Ada Er Can' }, 1)).json()).toEqual({ revision: 2 });
  const stale = await put(draft, 1, randomUUID());
  expect([stale.status, (await stale.json()).code]).toEqual([409, 'STALE']);
  expect((await put(draft, 0, randomUUID())).status).toBe(409);
  expect(mock.tables.lawyer_sites[0].draft.name).toBe('Ada Er Can');
  // Yanıtı yolda kaybolan kayıt aynı sekmeden yinelenebilir.
  expect((await put(draft, 1)).status).toBe(200);
});

it('bozuk, fazla uzun veya başka hesaba ait isteği yazmaz', async () => {
  expect((await put({ ...draft, name: 5 }, 0)).status).toBe(400);
  expect((await put(draft, -1)).status).toBe(400);
  expect((await put(draft, 0, 'sekme')).status).toBe(400);
  expect((await put({ ...draft, about: 'a'.repeat(61_000) }, 0)).status).toBe(413);
  expect((await put(draft, 0, TAB, `owner=${B}`)).status).toBe(409);
  expect((await site.PUT(new Request(url(), { method: 'PUT', body: '{' }))).status).toBe(400);
  expect(mock.tables.lawyer_sites ?? []).toEqual([]);
});

it('tablolar yokken taslağın hesapta durmadığını söyler, okuma hatasında boş taslak vermez', async () => {
  mock.broken = { lawyer_sites: 'PGRST205' };
  expect(await (await site.GET(new Request(url()))).json()).toMatchObject({ storage: false, draft: null });
  expect((await (await put(draft, 0)).json()).code).toBe('STORAGE_OFF');
  mock.broken = { lawyer_sites: '57014' };
  expect((await site.GET(new Request(url()))).status).toBe(503);
});

it('sürüm yalnız ekranda görülen taslaktan ve eksiksizse kaydedilir', async () => {
  expect((await store(0)).status).toBe(409);
  await put({ ...draft, name: '' }, 0);
  expect((await store(1)).status).toBe(400);
  await put(draft, 1);
  expect((await store(1)).status).toBe(409);
  const body = await (await store(2)).json();
  expect(body.versions).toHaveLength(1);
  await put({ ...draft, name: 'Başka Ad' }, 2);
  expect((await (await publish.GET(new Request(url('/publish', `id=${body.published}`)))).json()).site.name).toBe('Ada Er');
});

it('en çok on sürüm tutar, yenisi hiç silinmez', async () => {
  await put(draft, 0);
  let last = { published: '', versions: [] as { id: string }[] };
  for (let i = 0; i < MAX_VERSIONS + 3; i++) last = await (await store(1)).json();
  expect(mock.tables.lawyer_site_versions).toHaveLength(MAX_VERSIONS);
  expect(last.versions[0].id).toBe(last.published);
  expect(mock.tables.lawyer_sites[0].published).toBe(last.published);
});

it('sürümdeki profil fotoğrafı sonradan değişmez, kullanılmayan fotoğraf silinir', async () => {
  mock.tables.user_avatars = [{ owner: A, kind: 'photo', image: 'ZXNraQ==' }];
  const [unused, others] = [randomUUID(), randomUUID()];
  mock.tables.lawyer_site_photos = [{ id: unused, owner: A, image: 'eA==' }, { id: others, owner: B, image: 'eQ==' }];
  await put({ ...draft, photo: 'profil', hidden: [] }, 0);
  await store(1);
  mock.tables.user_avatars[0].image = 'eWVuaQ==';
  const kept = mock.tables.lawyer_site_versions[0].site.photo;
  expect(mock.tables.lawyer_site_photos.map((row) => row.id).sort()).toEqual([kept, others].sort());
  expect(await (await photo.GET(new Request(url('/photo', `id=${kept}`)))).text()).toBe('eski');
});

it('başka üyenin taslağı, sürümü ve fotoğrafı görünmez', async () => {
  mock.tables.user_avatars = [{ owner: A, kind: 'photo', image: 'ZXNraQ==' }];
  await put({ ...draft, photo: 'profil', hidden: [] }, 0);
  const { published } = await (await store(1)).json();
  const image = mock.tables.lawyer_site_versions[0].site.photo;
  as(B);
  expect(await (await site.GET(new Request(url()))).json()).toMatchObject({ draft: null, versions: [], published: null });
  expect((await publish.GET(new Request(url('/publish', `id=${published}`)))).status).toBe(404);
  expect((await photo.GET(new Request(url('/photo', `id=${image}`)))).status).toBe(404);
  expect((await photo.PUT(new Request(url('/photo'), { method: 'PUT', body: '<svg onload=1>' }))).status).toBe(400);
});

const post = (route: { POST: (request: Request) => Promise<Response> }, body: unknown) => route.POST(new Request('http://x/api', { method: 'POST', body: JSON.stringify(body) }));
const row = (name: string, owner = A) => mock.tables[name]?.find((item) => item.owner === owner);
async function approved() {
  vi.stubEnv('LAWYER_SITES_OPEN', 'true');
  await put(draft, 0);
  expect((await post(check, { revision: 1 })).status).toBe(200);
  mock.tables.lawyer_site_admins = [{ owner: B }];
  as(B);
  expect((await post(approvals, { action: 'approve', id: A, code: row('lawyer_site_checks')!.code })).status).toBe(200);
  as(A);
}

it('siteler açılmadan kaydedilen sürüm hiçbir zaman kendiliğinden yayına çıkmaz', async () => {
  await put(draft, 0);
  expect((await store(1)).status).toBe(200);
  expect(row('lawyer_sites')!.online).toBe(false);
  expect((await post(check, { revision: 1 })).status).toBe(403);
});

it('onaysız avukat yayınlayamaz; onaydan sonra yalnız listedeki adresi alır', async () => {
  vi.stubEnv('LAWYER_SITES_OPEN', 'true');
  await put(draft, 0);
  expect((await (await post(publish, { revision: 1, address: 'adaer' })).json()).code).toBe('CHECK');
  expect(mock.tables.lawyer_site_versions ?? []).toEqual([]);
  mock.tables = {};
  await approved();
  for (const address of ['ankaraavukat', 'www', '', undefined]) expect((await (await post(publish, { revision: 1, address })).json()).code).toBe('ADDRESS');
  const body = await (await post(publish, { revision: 1, address: 'adaer' })).json();
  expect(body.status).toMatchObject({ online: true, address: 'adaer', pending: null });
  // Sonraki yayınlarda adres yeniden sorulmaz.
  expect((await post(publish, { revision: 1 })).status).toBe(200);
});

it('adı değişen avukat yeniden onay ister, yayındaki sitesi ve eski onayı bozulmaz', async () => {
  await approved();
  await post(publish, { revision: 1, address: 'adaer' });
  await put({ ...draft, name: 'Başka Avukat' }, 1);
  expect((await (await post(publish, { revision: 2 })).json()).code).toBe('CHECK');
  await post(check, { revision: 2 });
  expect(row('lawyer_site_checks')).toMatchObject({ approved: { name: 'Ada Er' }, request: { name: 'Başka Avukat' } });
  expect(row('lawyer_sites')!.online).toBe(true);
});

it('onay kodu listede görünmez, yanlış veya eski kod onaylamaz, aynı istek kodu değiştirmez', async () => {
  vi.stubEnv('LAWYER_SITES_OPEN', 'true');
  await put(draft, 0);
  await post(check, { revision: 1 });
  const old = row('lawyer_site_checks')!.code as string;
  await post(check, { revision: 1 });
  expect(row('lawyer_site_checks')!.code).toBe(old);
  await put({ ...draft, registry: '777' }, 1);
  await post(check, { revision: 2 });
  mock.tables.lawyer_site_admins = [{ owner: B }];
  as(B);
  const list = await (await approvals.GET()).text();
  expect(list).toContain('777');
  expect(list).not.toContain(row('lawyer_site_checks')!.code);
  if (row('lawyer_site_checks')!.code !== old) expect((await post(approvals, { action: 'approve', id: A, code: old })).status).toBe(409);
  expect(row('lawyer_site_checks')!.approved).toBeUndefined();
});

it('onay ekranı yönetici olmayana kapalıdır, avukat kendini onaylayamaz', async () => {
  vi.stubEnv('LAWYER_SITES_OPEN', 'true');
  await put(draft, 0);
  await post(check, { revision: 1 });
  expect((await approvals.GET()).status).toBe(404);
  expect((await post(approvals, { action: 'approve', id: A, code: row('lawyer_site_checks')!.code })).status).toBe(404);
  mock.user = null;
  expect((await approvals.GET()).status).toBe(401);
});

it('ret nedeni avukata görünür; kapatılan site engel kalkınca kendiliğinden açılmaz', async () => {
  await approved();
  await post(publish, { revision: 1, address: 'adaer' });
  as(B);
  expect((await post(approvals, { action: 'block', id: A, note: 'x' })).status).toBe(400);
  expect((await post(approvals, { action: 'block', id: A, note: 'Şikâyet geldi' })).status).toBe(200);
  as(A);
  expect((await (await site.GET(new Request(url()))).json()).status).toMatchObject({ online: false, blocked: 'Şikâyet geldi' });
  expect((await (await post(publish, { revision: 1 })).json()).code).toBe('BLOCKED');
  as(B);
  await post(approvals, { action: 'unblock', id: A });
  expect(row('lawyer_sites')!.online).toBe(false);
  as(A);
  await put({ ...draft, registry: '777' }, 1);
  await post(check, { revision: 2 });
  as(B);
  expect((await post(approvals, { action: 'reject', id: A, note: 'Sicil bulunamadı', sentAt: row('lawyer_site_checks')!.sent_at })).status).toBe(200);
  as(A);
  expect((await (await site.GET(new Request(url()))).json()).status).toMatchObject({ note: 'Sicil bulunamadı', pending: null, approved: { registry: '12345' } });
});

it('yayından kaldırınca taslak, sürüm ve adres kalır; başkasının adresi alınamaz', async () => {
  await approved();
  mock.tables.lawyer_sites.push({ owner: B, address: 'adaer' });
  expect((await (await post(publish, { revision: 1, address: 'adaer' })).json()).code).toBe('ADDRESS');
  const body = await (await post(publish, { revision: 1, address: 'adaer-12345' })).json();
  expect(body.status.address).toBe('adaer-12345');
  const closed = await (await publish.DELETE(new Request(url('/publish'), { method: 'DELETE' }))).json();
  expect(closed.status).toMatchObject({ online: false, address: 'adaer-12345' });
  expect(mock.tables.lawyer_site_versions).toHaveLength(1);
});

it('sık onay isteği ve kod denemesi durdurulur', async () => {
  vi.stubEnv('LAWYER_SITES_OPEN', 'true');
  await put(draft, 0);
  await post(check, { revision: 1 });
  const { code } = row('lawyer_site_checks')!;
  mock.allowed = false;
  mock.tables.lawyer_site_admins = [{ owner: A }];
  expect((await post(approvals, { action: 'approve', id: A, code })).status).toBe(429);
  await put({ ...draft, registry: '777' }, 1);
  expect((await post(check, { revision: 2 })).status).toBe(429);
});
