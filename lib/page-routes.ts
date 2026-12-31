// Unknown paths are rewritten to a missing route, never passed through to a protected page.
const pages = new Set([
  '/bilgi',
  '/dashboard',
  '/dashboard/calendar',
  '/dashboard/cases',
  '/dashboard/clients',
  '/dashboard/corpus',
  '/dashboard/invites',
  '/dashboard/lounge',
  '/dashboard/mail',
  '/dashboard/news',
  '/dashboard/pro',
  '/dashboard/profile',
  '/dashboard/settings',
  '/dashboard/site',
  '/dashboard/site/onaylar',
  '/dashboard/site/yayinlar',
  '/dashboard/site/ekip',
  '/dashboard/site/bulten',
  '/dashboard/tasks',
  '/dashboard/time-billing',
  '/dashboard/trash',
  '/demo',
  '/forbidden',
  '/forgot-password',
  '/login',
  '/login/asistan',
  '/login/avukat',
  '/login/muvekkil',
  '/lounge',
  '/mail',
  '/messages',
  '/office',
  '/onboarding',
  '/portal',
  '/portal/messages',
  '/portal/profile',
  '/profile',
  '/reset-password',
  '/signup',
  '/social',
  '/tools/arac-sihirbazi',
  '/tools/calculator/execution',
  '/tools/calculator/interest',
  '/tools/calculator/smm',
  '/tools/dilekce-sihirbazi',
  '/tools/hukuk-ai',
  '/tools/kaynak-ictihat-arama',
  '/tools/sure-hesaplayici',
  '/tools/udf',
  // '/tools/senecea',
  // '/tools/senecea1',
  '/visitor',
]);
export function knownPage(path: string) {
  return pages.has(path) || /^\/(dashboard\/(cases|clients)|portal\/cases|messages|profile|post|shared|tools\/arac-sihirbazi)\/[^/]+$/.test(path)
    || /^\/cases\/[^/]+\/(finance|intelligence)$/.test(path);
}

const localPages = new Set([
  '/office',
  '/dashboard/news',
  '/dashboard/time-billing',
  '/dashboard/pro',
  '/dashboard/profile',
  '/dashboard/settings',
  '/dashboard/site',
  '/dashboard/site/onaylar',
  '/dashboard/site/yayinlar',
  '/dashboard/site/ekip',
  '/dashboard/site/bulten',
  '/dashboard/invites',
  '/tools/hukuk-ai',
  '/tools/dilekce-sihirbazi',
  '/tools/kaynak-ictihat-arama',
  '/tools/sure-hesaplayici',
  '/tools/udf',
]);
/** Bürosu olmayan üyenin ve misafirin açabildiği sayfalar. Menüye eklenen sayfa buraya da eklenmezse o hesaplar Genel bakış'a atılır. */
export function localPage(path: string) {
  return localPages.has(path) ||
    /^\/dashboard(?:\/(?:tasks|calendar|(?:cases|clients)(?:\/[a-zA-Z0-9-]+)?))?$/.test(path) ||
    /^\/tools\/arac-sihirbazi(?:\/[a-z0-9-]+)?$/.test(path);
}
/** Bürosuz üyenin girişten sonra döneceği sayfa. İstenen sayfa yoksa ya da açılamıyorsa null: başlangıç sayfası seçilir. */
export function localNext(next: string | null | undefined): string | null {
  if (typeof next !== 'string' || next === '/dashboard') return null;
  return localPage(next.split(/[?#]/)[0]) ? next : null;
}
