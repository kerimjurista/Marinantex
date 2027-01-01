import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const state = vi.hoisted(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://fixture.invalid');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'fixture');
  // Canlıda açık; kapalı sayılırsa menüdeki Araç Sihirbazı aşağıdaki denetimden kaçar.
  vi.stubEnv('NEXT_PUBLIC_FEATURE_ARAC_SIHIRBAZI', 'true');
  return { signed: false, role: '', provider:'google', verified:true };
});
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: null } }),
      getUser: async () => ({
        data: {
          user: state.signed
            ? { id: 'example', email_confirmed_at: state.verified ? '2026-01-01':null, identities: [{ provider: state.provider }] }
            : null,
        },
      }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: state.role ? { role: state.role } : null }) }),
      }),
    }),
  }),
}));
import { middleware } from '@/middleware';
import { NAV_GROUPS, OFFICE_ONLY } from '@/components/layout/workspace-nav';
import { localNext } from '@/lib/page-routes';
import { TOOLS } from '@/lib/arac-sihirbazi/registry';
const NAV_HREFS = (): string[] => NAV_GROUPS.flatMap((group) => group.items.map((item) => item.href));
const get = (path: string) => middleware(new NextRequest('https://fixture.invalid' + path));
beforeEach(() => {
  state.signed = false;
  state.role = '';state.provider='google';state.verified=true;
});
it.each(['/demo', '/visitor'])('retires %s', async (path) =>
  expect((await get(path)).headers.get('location')).toBe('https://fixture.invalid/'),
);
it.each([
  '/dashboard',
  '/dashboard/calendar',
  '/dashboard/clients',
  '/dashboard/cases',
  '/dashboard/tasks',
  '/tools/udf',
])('limits %s to local records when signed out', async (path) =>
  expect((await get(path)).headers.get('x-middleware-request-x-lexlieu-local')).toBe('anonymous'),
);
it('keeps Google visitors on the same paths without bureau APIs', async () => {
  state.signed = true;
  expect((await get('/dashboard')).headers.get('x-middleware-request-x-lexlieu-local')).toBe('member');
  expect((await get('/api/dashboard/clients')).status).toBe(401);
});
it('retains lawyer access and client portal separation', async () => {
  state.signed = true;
  state.role = 'lawyer';
  const response = await get('/dashboard');
  expect(response.status).toBe(200);
  expect(response.headers.get('x-middleware-request-x-lexlieu-local')).toBeNull();
  state.role = 'client';
  expect((await get('/dashboard')).headers.get('location')).toBe('https://fixture.invalid/portal');
});
it.each([true, false])('exposes all visitor products without office APIs signed=%s', async (signed) => {
  state.signed = signed;
  for (const group of NAV_GROUPS)
    for (const item of group.items) {
      const res = await get(item.href);
      if (OFFICE_ONLY.includes(item.href)) {
        // Misafire gösterilmez, adresi elle yazılsa da açılmaz.
        expect(res.headers.get('x-middleware-request-x-lexlieu-local'), item.href).toBeNull();
        continue;
      }
      expect(res.headers.get('x-middleware-request-x-lexlieu-local'), item.href).toBe(
        signed ? 'member' : 'anonymous',
      );
    }
  expect((await get('/api/dashboard/news/stream')).status).toBe(200);
  for (const path of [
    '/api/dashboard/cases',
    '/api/dashboard/clients',
    '/api/dashboard/invites',
    '/api/hukuk-ai/chat',
  ])
    expect((await get(path)).status).toBe(401);
  expect((await get('/api/hukuk-ai/workspace')).status).toBe(signed ? 200 : 401);
  expect((await get('/api/visitor/noblerai')).status).toBe(signed ? 403 : 200);
});

it.each([true, false])('opens every document tool without a bureau signed=%s', async (signed) => {
  state.signed = signed;
  expect(NAV_HREFS()).toContain('/tools/arac-sihirbazi');
  for (const tool of TOOLS) {
    const res = await get(`/tools/arac-sihirbazi/${tool.slug}`);
    expect(res.headers.get('location'), tool.slug).toBeNull();
    expect(res.headers.get('x-middleware-request-x-lexlieu-local'), tool.slug).toBe(signed ? 'member' : 'anonymous');
  }
});
it('still sends members away from bureau-only pages', async () => {
  state.signed = true;
  for (const path of ['/dashboard/trash', '/cases/ornek/finance', '/portal'])
    expect((await get(path)).headers.get('location'), path).toBe('https://fixture.invalid/dashboard');
});
it.each([true, false])('tamamlanmamış sayfalar oturumdan bağımsız 404 verir signed=%s', async (signed) => {
  state.signed = signed;
  for (const path of ['/dashboard/mail', '/mail', '/mail/gelen', '/dashboard/corpus', '/dashboard/lounge', '/lounge', '/social', '/post/1', '/messages', '/messages/1', '/profile', '/profile/1', '/cases/ornek/intelligence'])
    expect((await get(path)).status, path).toBe(404);
});
it('returns to the requested address with its query after signing in', async () => {
  const location = new URL((await get('/portal/messages?q=kira')).headers.get('location')!);
  expect(location.pathname).toBe('/login');
  expect(Object.fromEntries(location.searchParams)).toEqual({ next: '/portal/messages?q=kira' });
});
it('keeps the requested page for members only when they can open it', () => {
  for (const next of ['/tools/arac-sihirbazi', '/tools/arac-sihirbazi/pdf-birlestir', '/tools/hukuk-ai', '/dashboard/tasks?record=1'])
    expect(localNext(next)).toBe(next);
  for (const next of [undefined, null, '', '/dashboard', '/dashboard/mail', '/portal', '/api/profile/me', '//kotu.example', 'https://kotu.example', '/\\kotu.example', '/tools/arac-sihirbazi/../../api'])
    expect(localNext(next)).toBeNull();
});

it('requires verification for email members and isolates bureau access',async()=>{
  state.signed=true;
  state.provider='email';
  state.verified=false;
  expect((await get('/api/hukuk-ai/workspace')).status).toBe(401);
  state.verified=true;
  expect((await get('/api/hukuk-ai/workspace')).status).toBe(200);
  expect((await get('/dashboard')).headers.get('x-middleware-request-x-lexlieu-member')).toBe('example');
  expect((await get('/api/dashboard/clients')).status).toBe(401);
});
it('serves public discovery routes and keeps invalid addresses out of login',async()=>{
 for(const path of ['/sitemap.xml','/robots.txt','/bilgi']) {
  const res=await get(path);
  expect(res.status).toBe(200);
  expect(res.headers.has('X-Robots-Tag')).toBe(false);
 }
 for(const path of ['/eksik','/dashboard/eksik']) expect((await get(path)).status).toBe(404);
});
it('does not rewrite its own 404 handler', async()=>{
 const result=await get('/sayfa-bulunamadi');
 expect(result.headers.has('x-middleware-rewrite')).toBe(false);
});
it('opens only the connector address without a session',async()=>{
 const post=(path:string)=>middleware(new NextRequest('https://fixture.invalid'+path,{method:'POST'}));
 expect((await post('/api/mcp')).status).toBe(200);
 for(const path of ['/api/mcp/x','/api/mcpx']) expect((await post(path)).status).toBe(401);
 // Bulunamayan kayıt, uygulamaya bağlayıcının giriş istemediğini bildirir.
 expect((await get('/.well-known/oauth-protected-resource')).status).toBe(404);
});
it('serves the manifest and read-only challenge status without opening private APIs',async()=>{
 expect((await get('/manifest.webmanifest')).status).toBe(200);
 const status=await get('/api/noblerai/challenge');
 expect(status.status).toBe(200);
 expect(status.headers.get('cache-control')).toContain('no-store');
 const post=(path:string)=>middleware(new NextRequest('https://fixture.invalid'+path,{method:'POST'}));
 expect((await post('/api/noblerai/challenge')).status).toBe(401);
 expect((await post('/api/issue-report')).status).toBe(401);
 expect((await post('/api/hukuk-ai/workspace')).status).toBe(401);
 state.signed=true;
 expect((await post('/api/issue-report')).status).toBe(200);
});
