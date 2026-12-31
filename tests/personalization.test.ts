import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({ user: vi.fn(), profile: vi.fn(), from: vi.fn(), rpc: vi.fn() }));
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: mocked.user },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocked.profile }) }) }),
  }),
}));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: () => ({ from: mocked.from, rpc: mocked.rpc }) }));

import { DELETE, GET as GET_PHOTO, PUT } from '@/app/api/profile/avatar/route';
import { GET, PATCH } from '@/app/api/profile/me/route';
import { NAV_GROUPS, personalNav } from '@/components/layout/workspace-nav';
import { effectiveTheme } from '@/components/theme/theme-settings-provider';
import { checkAvatar, cropRect } from '@/lib/personalization/avatar-image';
import {
  AVATAR_COLORS, COVERS, DEFAULT_PERSONALIZATION, START_PAGES, callName, greeting, initials, readPersonalization,
} from '@/lib/personalization/settings';
import { startPage } from '@/lib/personalization/start-page.server';
import { knownPage, SOCIAL_OPEN } from '@/lib/page-routes';
import { ACCENTS, THEME_PRESETS, WORKSPACE_LIGHT_PRIMARY } from '@/lib/theme/theme-presets';

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

function table(result: { data?: unknown; error?: unknown } = {}) {
  const filters: Record<string, unknown> = {};
  const answer = { data: null, error: null, ...result };
  const chain: Record<string, unknown> = {};
  for (const name of ['select', 'delete', 'abortSignal', 'in']) chain[name] = vi.fn(() => chain);
  chain.upsert = vi.fn(() => chain);
  chain.eq = vi.fn((key: string, value: unknown) => ((filters[key] = value), chain));
  chain.maybeSingle = vi.fn(async () => answer);
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(answer).then(resolve);
  return { chain, filters };
}
/** Başlık ve boyut bölümü gerçek, içeriği dolgu olan JPEG. */
function jpeg({ width = 320, height = 320, exif = false, size = 400 } = {}) {
  const head = [0xff, 0xd8, 0xff, exif ? 0xe1 : 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0];
  return new Uint8Array([...head, ...new Array(size).fill(0), 0xff, 0xd9]);
}
const me = (body: unknown, query = '') => new Request('http://x/api/profile/me' + query, { method: 'PATCH', body: JSON.stringify(body) });
const photo = (body: Uint8Array, query = '') => new Request('http://x/api/profile/avatar' + query, { method: 'PUT', body: body as BodyInit });

beforeEach(() => {
  vi.clearAllMocks();
  mocked.user.mockResolvedValue({ data: { user: { id: ME, email: 'a@b.c', user_metadata: {} } }, error: null });
  mocked.profile.mockResolvedValue({ data: { full_name: 'Ayşe Nur Işık', role: 'lawyer', bureau_id: 'büro' }, error: null });
  mocked.from.mockImplementation(() => table().chain);
  mocked.rpc.mockResolvedValue({ data: {}, error: null });
});

describe('tercihler', () => {
  it('bozuk bir alan diğerlerini silmez', () => {
    const read = readPersonalization({ cover: 'yok', pinned: ['/tools/udf'], title: 'Av.', startPage: 'https://kotu.example' });
    expect(read).toEqual({ ...DEFAULT_PERSONALIZATION, pinned: ['/tools/udf'], title: 'Av.' });
    expect(readPersonalization(null)).toEqual(DEFAULT_PERSONALIZATION);
  });
  it('baş harfleri ve hitabı Türkçe kurar', () => {
    expect([initials('ismail çelik'), initials('Ayşe Nur Işık'), initials(''), initials('deniz')]).toEqual(['İÇ', 'AI', '?', 'D']);
    expect(callName({ displayName: '' }, 'Ayşe Nur Işık')).toBe('Ayşe Nur');
    expect(callName({ displayName: 'Hocam' }, 'Ayşe Işık')).toBe('Hocam');
    expect([4, 5, 12, 18, 23].map(greeting)).toEqual(['İyi akşamlar', 'Günaydın', 'İyi günler', 'İyi akşamlar', 'İyi akşamlar']);
  });
  it('sabitlenen sayfayı başa taşır, gizleneni çıkarır, hiçbirini yinelemez', () => {
    const groups = personalNav({ pinned: ['/tools/udf', '/yok'], hidden: ['/dashboard/news'] });
    expect(groups[0]).toMatchObject({ label: 'Sabitlediklerim', items: [{ href: '/tools/udf' }] });
    const hrefs = groups.flatMap((group) => group.items.map((item) => item.href));
    expect(hrefs).not.toContain('/dashboard/news');
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs.length).toBe(NAV_GROUPS.flatMap((group) => [...group.items]).length - 1);
    expect(personalNav(DEFAULT_PERSONALIZATION).map((group) => group.label)).toEqual(NAV_GROUPS.map((group) => group.label));
  });
  it('LexWoow kapalıyken menüde yoktur; açılınca yalnız büro hesabının menüsündedir', () => {
    const hrefs = (office: boolean) => personalNav(DEFAULT_PERSONALIZATION, office).flatMap((group) => group.items.map((item) => item.href as string));
    expect(hrefs(true).includes('/social')).toBe(SOCIAL_OPEN);
    expect(hrefs(false)).not.toContain('/social');
    expect(knownPage('/social')).toBe(SOCIAL_OPEN);
  });
  it('açılış sayfaları gerçekten vardır', () => {
    for (const page of START_PAGES) expect(knownPage(page.href), page.href).toBe(true);
  });
  it('açılış sayfasını okur, okunamazsa genel bakışı açar', async () => {
    mocked.from.mockReturnValue(table({ data: { settings: { startPage: '/tools/udf' } } }).chain);
    expect(await startPage(ME)).toBe('/tools/udf');
    mocked.from.mockImplementation(() => { throw new Error('kapalı'); });
    expect(await startPage(ME)).toBe('/dashboard');
  });
  it('cihazla aynı seçiliyken temayı cihaz belirler', () => {
    expect(effectiveTheme({ theme: 'reading-mode', followSystem: true }, true)).toBe('dark-mode');
    expect(effectiveTheme({ theme: 'reading-mode', followSystem: true }, false)).toBe('reading-mode');
    expect(effectiveTheme({ theme: 'dark-mode', followSystem: true }, false)).toBe('light-mode');
    expect(effectiveTheme({ theme: 'dark-mode', followSystem: false }, false)).toBe('dark-mode');
  });
});

describe('renkler', () => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
  };
  it('her vurgu rengi her temada okunur', () => {
    for (const { light: day, dark: night } of Object.values(ACCENTS)) {
      for (const theme of ['light-mode', 'young-mode', 'reading-mode'] as const) expect(contrast(day, THEME_PRESETS[theme].bg)).toBeGreaterThan(4.5);
      expect(contrast(day, '#ffffff')).toBeGreaterThan(4.5);
      expect(contrast(night, THEME_PRESETS['dark-mode'].surface)).toBeGreaterThan(4.5);
      expect(contrast(night, '#0b1326')).toBeGreaterThan(4.5);
    }
  });
  it('kapak ve harf zemininde beyaz yazı okunur', () => {
    const colors = [...Object.values(COVERS).flatMap((cover) => cover.background.match(/#\w{6}/g)!), ...Object.values(AVATAR_COLORS).map((color) => color.hex)];
    for (const color of colors) expect(contrast(color, '#ffffff'), color).toBeGreaterThan(4.5);
  });
  it('CSS değerleri listeyle aynıdır', () => {
    const css = readFileSync('app/globals.css', 'utf8');
    expect(css).toContain(`html[data-theme=light-mode] .lex-workspace{--bg:#f3f6f4;--primary:${WORKSPACE_LIGHT_PRIMARY};`);
    for (const [name, accent] of Object.entries(ACCENTS)) {
      expect(css).toContain(`html[data-accent='${name}'] { --accent-day: ${accent.light}; --accent-night: ${accent.dark}; }`);
    }
  });
});

describe('fotoğraf', () => {
  it('yalnızca küçük, kare ve EXIF taşımayan JPEG alır', () => {
    expect(checkAvatar(jpeg())).toBe(true);
    expect(checkAvatar(jpeg({ exif: true }))).toBe(false);
    expect(checkAvatar(jpeg({ width: 4000, height: 4000 }))).toBe(false);
    expect(checkAvatar(jpeg({ width: 320, height: 200 }))).toBe(false);
    expect(checkAvatar(jpeg({ size: 250_000 }))).toBe(false);
    expect(checkAvatar(jpeg({ width: 1600, height: 400 }), 'cover')).toBe(true);
    expect(checkAvatar(jpeg(), 'cover')).toBe(false);
    expect(checkAvatar(new TextEncoder().encode('<svg onload="alert(1)">'.padEnd(300)))).toBe(false);
  });
  it('kırpma alanı görselin dışına çıkmaz', () => {
    expect(cropRect(400, 200, { zoom: 1, x: 0, y: 0 })).toEqual({ side: 200, tall: 200, left: 100, top: 0 });
    expect(cropRect(400, 200, { zoom: 2, x: 1, y: 1 })).toEqual({ side: 100, tall: 100, left: 300, top: 100 });
    expect(cropRect(400, 200, { zoom: 2, x: -1, y: -1 })).toEqual({ side: 100, tall: 100, left: 0, top: 0 });
    expect(cropRect(1000, 800, { zoom: 1, x: 0, y: 1 }, 4)).toEqual({ side: 1000, tall: 250, left: 0, top: 550 });
  });
  it('fotoğrafı oturumdaki kişi adına kaydeder', async () => {
    const { chain } = table();
    mocked.from.mockReturnValue(chain);
    const response = await PUT(photo(jpeg(), '?owner=' + ME));
    const { version } = await response.json();
    expect(response.status).toBe(200);
    expect(chain.upsert).toHaveBeenCalledWith(expect.objectContaining({ owner: ME, version }));
    expect((await PUT(photo(jpeg({ exif: true })))).status).toBe(400);
  });
  it('sekme eski hesapta kaldıysa yeni hesaba yazmaz', async () => {
    const query = '?owner=' + OTHER;
    const all = [await PUT(photo(jpeg(), query)), await PATCH(me({ cover: 'gece' }, query)), await DELETE(new Request('http://x/' + query, { method: 'DELETE' }))];
    expect(all.map((response) => response.status)).toEqual([409, 409, 409]);
    expect(mocked.from).not.toHaveBeenCalled();
    expect(mocked.rpc).not.toHaveBeenCalled();
  });
  it('kapağı istek başkasını gösterse de yalnızca sahibinden okur', async () => {
    const images = table({ data: { image: Buffer.from(jpeg()).toString('base64') } });
    mocked.from.mockReturnValue(images.chain);
    await GET_PHOTO(new Request('http://x/api/profile/avatar?kind=cover&user=' + OTHER));
    expect(images.filters).toEqual({ owner: ME, kind: 'cover' });
  });
  it('avukat fotoğrafını bütün bürolara, asistanınkini yalnızca kendi bürosuna verir', async () => {
    const image = Buffer.from(jpeg()).toString('base64');
    const ask = (user: string) => GET_PHOTO(new Request('http://x/api/profile/avatar?user=' + user));
    const world = (role: string | null, bureau_id = 'büro', is_private = false) => {
      const profiles = table({ data: role && { id: OTHER, role, bureau_id, is_private } });
      mocked.from.mockImplementation((name: string) => (name === 'profiles' ? profiles.chain : table({ data: { image } }).chain));
    };
    const status = async () => (await ask(OTHER)).status;
    world('assistant');
    expect(await status()).toBe(200);
    world('assistant', 'başka');
    expect(await status()).toBe(404);
    // Büro dışına fotoğraf yalnız LexWoow açıkken verilir.
    world('lawyer', 'başka');
    expect(await status()).toBe(SOCIAL_OPEN ? 200 : 404);
    world('lawyer');
    expect(await status()).toBe(200);
    world('lawyer', 'başka', true);
    expect(await status()).toBe(404);
    world('client');
    expect(await status()).toBe(404);
    world(null);
    expect(await status()).toBe(404);
    expect((await ask('x')).status).toBe(400);
    world('lawyer');
    mocked.profile.mockResolvedValue({ data: { full_name: 'M', role: 'client', bureau_id: 'büro' }, error: null });
    expect(await status()).toBe(404);
    expect((await ask(ME)).headers.get('content-type')).toBe('image/jpeg');
  });
});

describe('profil ucu', () => {
  it('oturumsuz ve doğrulanmamış hesabı ayırır', async () => {
    expect(await (await GET(new Request('http://x', { headers: { 'x-lexlieu-local': 'anonymous' } }))).json()).toEqual({ member: false });
    expect(mocked.user).not.toHaveBeenCalled();
    mocked.profile.mockResolvedValue({ data: null, error: null });
    expect((await GET(new Request('http://x'))).status).toBe(403);
    mocked.user.mockResolvedValue({ data: { user: null }, error: null });
    expect((await PATCH(me({}))).status).toBe(401);
  });
  it('tablolar kurulmadıysa bunu bildirir, geçici hatada varsayılan döndürmez', async () => {
    mocked.from.mockImplementation(() => table({ error: { code: 'PGRST205' } }).chain);
    expect(await (await GET(new Request('http://x'))).json()).toMatchObject({ member: true, name: 'Ayşe Nur Işık', storage: false });
    mocked.from.mockImplementation(() => table({ error: { code: '57014' } }).chain);
    expect((await GET(new Request('http://x'))).status).toBe(503);
  });
  it('yalnızca tanınan alanları kaydeder', async () => {
    expect((await PATCH(me({ cover: 'orman' }))).status).toBe(200);
    expect(mocked.rpc).toHaveBeenCalledWith('save_personalization', { p_owner: ME, p_patch: { cover: 'orman' } });
    for (const bad of [{ role: 'lawyer' }, { startPage: '//kotu.example' }, { pinned: ['javascript:alert(1)'] }, { about: 'a'.repeat(161) }, []])
      expect((await PATCH(me(bad))).status).toBe(400);
    expect(mocked.rpc).toHaveBeenCalledTimes(1);
  });
});
