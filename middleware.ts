import { ownHost, SITE_HEADER, SITE_IP, siteFont, siteForm, siteHost, sitePath, siteQuery } from '@/lib/site/address';
import { knownPage, localPage } from '@/lib/page-routes';
import { verifyAndRead } from '@/lib/security/early-read';
import { personalMember } from '@/lib/security/personal-member';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from '@/types/database';

type UserRole = Database['public']['Enums']['user_role'];

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

function isAuthRoute(pathname: string): boolean {
  return pathname.startsWith('/login') || pathname === '/signup';
}

function isPasswordRecoveryRoute(pathname: string): boolean {
  return pathname === '/forgot-password' || pathname === '/reset-password';
}

function isApiRoute(pathname: string): boolean {
  return pathname.startsWith('/api/');
}

function isPublicRoute(pathname: string): boolean {
  return (
    pathname === '/' ||
    pathname === '/api/health' ||
    isAuthRoute(pathname) ||
    isPasswordRecoveryRoute(pathname) ||
    pathname.startsWith('/auth') ||
    pathname === '/shared' ||
    pathname.startsWith('/shared/')
  );
}

function isDashboardRoute(pathname: string): boolean {
  return (
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/tools') ||
    pathname.startsWith('/cases') ||
    pathname.startsWith('/office') ||
    pathname === '/social' ||
    pathname.startsWith('/post/') ||
    pathname.startsWith('/profile/')
  );
}

function isPortalRoute(pathname: string): boolean {
  return pathname.startsWith('/portal');
}

function getHomeRouteByRole(role: UserRole): '/dashboard' | '/portal' {
  return role === 'client' ? '/portal' : '/dashboard';
}

function withSecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  response.headers.set('x-frame-options', 'DENY');
  response.headers.set('x-content-type-options', 'nosniff');
  return response;
}

/** Avukat sitelerinin sunucu adı: oturum okunmaz, izin verilen birkaç yol dışında her şey 404 döner. */
function lawyerSite(request: NextRequest, address: string): NextResponse {
  const { pathname } = request.nextUrl;
  if (!address) return NextResponse.redirect('https://lexlieu.vercel.app/', 307);
  const form = request.method === 'POST' && siteForm(pathname);
  if (request.method !== 'GET' && request.method !== 'HEAD' && !form) return new NextResponse(null, { status: 405 });
  if (siteFont(pathname)) return NextResponse.next();
  const target = request.nextUrl.clone();
  target.pathname = `/avukat-sitesi/${address}${sitePath(pathname) ? pathname.replace(/\/$/, '') : '/yok'}`;
  if (!siteQuery(pathname)) target.search = '';
  // Ziyaretçinin gönderdiği çerez ve kimlik bilgisi siteye geçirilmez.
  const headers = new Headers({ [SITE_HEADER]: address, host: request.headers.get('host') ?? '' });
  if (form) {
    headers.set('content-type', request.headers.get('content-type') ?? '');
    headers.set(SITE_IP, (request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? '').trim());
  }
  return NextResponse.rewrite(target, { request: { headers } });
}

export async function middleware(request: NextRequest) {
  const own = ownHost(request.headers.get('host'));
  if (own?.www && own.name !== '-') return NextResponse.redirect(`https://${own.name}${request.nextUrl.pathname}${request.nextUrl.search}`, 308);
  if (own) return lawyerSite(request, own.name);
  const address = siteHost(request.headers.get('host'));
  if (address !== null) return lawyerSite(request, address);
  request.headers.delete(SITE_HEADER);
  request.headers.delete(SITE_IP);
  request.headers.delete('x-lexlieu-local');
  request.headers.delete('x-lexlieu-member');
  let response = withSecurityHeaders(
    NextResponse.next({
      request,
    }),
  );

  const { pathname } = request.nextUrl;
  if (pathname === '/api/senecea' || pathname.startsWith('/api/senecea/')) {
    return withSecurityHeaders(NextResponse.json({ error: 'Bu hizmet kapatıldı.' }, { status: 410 }));
  }
  if (/^\/(tour|fonts|brand|hukuk-ai|yazim|mevzuat)\//.test(pathname)) return response;
  if (['/', '/bilgi', '/robots.txt', '/sitemap.xml'].includes(pathname)) {
    response.headers.delete('X-Robots-Tag');
    return response;
  }
  if (pathname === '/sayfa-bulunamadi' || pathname === '/manifest.webmanifest') return response;
  if (pathname === '/api/noblerai/challenge' && request.method === 'GET') {
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
  // Günlük çöp kutusu temizliği; oturumu yoktur, yetkisini kendi denetler.
  if (pathname === '/api/cron/document-trash' && request.method === 'GET') return response;
  // Ödeme hizmetinin dönüşü ve bildirimi oturum çerezi taşımaz; ikisi de sonucu hizmetten okur, gelen değere güvenmez.
  if (/^\/api\/pro\/(callback|webhook)$/.test(pathname)) return response;
  if (!/^\/(api|auth|assets|mail-workspace|mail|_next)(\/|$)/.test(pathname) &&
      !knownPage(pathname.replace(/%20/g, ' '))) {
    const target = request.nextUrl.clone();
    target.pathname = '/sayfa-bulunamadi';
    target.search = '';
    return withSecurityHeaders(NextResponse.rewrite(target, { status: 404 }));
  }
  if (pathname === '/demo' || pathname === '/visitor')
    return withSecurityHeaders(NextResponse.redirect(new URL('/', request.url)));
  // Only audited local pages and isolated visitor endpoints are exposed.
  const localView = localPage(pathname);
  const visitorApi =
    pathname === '/api/visitor/noblerai' ||
    pathname === '/api/hukuk-ai/edit' ||
    (request.method === 'GET' && (pathname === '/api/dashboard/news/stream' || pathname === '/api/profile/me'));
  function localResponse(mode: 'anonymous' | 'member') {
    const headers = new Headers(request.headers);
    headers.set('x-lexlieu-local', mode);
    if (mode === 'member' && user) headers.set('x-lexlieu-member', user.id);
    const result = withSecurityHeaders(NextResponse.next({ request: { headers } }));
    result.headers.set('Cache-Control', 'private, no-store');
    for (const cookie of response.cookies.getAll()) result.cookies.set(cookie);
    return result;
  }
  if (!supabaseUrl || !supabaseAnonKey) {
    return withSecurityHeaders(new NextResponse('Oturum hizmeti kullanılamıyor.', { status: 503 }));
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));

        response = withSecurityHeaders(
          NextResponse.next({
            request,
          }),
        );

        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const { user, read } = await verifyAndRead(supabase.auth, (id) => supabase.from('profiles').select('role').eq('id', id).maybeSingle());

  if (pathname === '/mail' || pathname.startsWith('/mail/')) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = pathname.replace(/^\/mail/, '/dashboard/mail');
    return withSecurityHeaders(NextResponse.redirect(redirectUrl));
  }

  const isSwitchAccountFlow = request.nextUrl.searchParams.get('switch') === '1';

  if (!user) {
    if (localView || visitorApi) return localResponse('anonymous');
    if (isPublicRoute(pathname)) {
      return response;
    }

    if (isApiRoute(pathname)) {
      return withSecurityHeaders(
        NextResponse.json({ error: 'Oturum bulunamadı.', error_code: 'AUTH_REQUIRED' }, { status: 401 }),
      );
    }

    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = '';
    loginUrl.searchParams.set('next', `${pathname}${request.nextUrl.search}`);
    return withSecurityHeaders(NextResponse.redirect(loginUrl));
  }

  // Şifre bağlantısı oturum açar; bürosuz üye de yeni şifresini yazabilmelidir.
  if (isPasswordRecoveryRoute(pathname)) return response;

  // The callback verifies the OAuth code before reading the new user's profile.
  if ((pathname === '/api/issue-report' && request.method === 'POST') || pathname === '/auth/callback' || (isAuthRoute(pathname) && isSwitchAccountFlow)) return response;

  const { data: profile, error: profileError } = await read();

  if (profileError) {
    return withSecurityHeaders(new NextResponse('Profil şu anda doğrulanamıyor.', { status: 503 }));
  }
  if (!profile) {
    if (pathname === '/api/visitor/noblerai')
      return NextResponse.json({ error: 'Hesabınızla devam edin.' }, { status: 403 });
    if (pathname === '/api/dashboard/profile/storage' && request.method === 'GET' && personalMember(user))
      return localResponse('member');
    if ((visitorApi || pathname === '/api/profile/me' || pathname === '/api/profile/avatar') && personalMember(user))
      return localResponse('member');
    if (
      (pathname === '/api/hukuk-ai/workspace' || pathname === '/api/hukuk-ai/saved') &&
      personalMember(user)
    )
      return localResponse('member');
    if (/^\/api\/(pro(\/(checkout|form))?|site(\/(photo|publish|check|approvals|posts(\/(publish|image))?|team(\/photo)?|newsletter|domain))?)$/.test(pathname) && personalMember(user)) return localResponse('member');
    if (pathname.startsWith('/onboarding')) {
      return response;
    }

    if (isApiRoute(pathname)) {
      return withSecurityHeaders(
        NextResponse.json({ error: 'Profil bulunamadı.', error_code: 'PROFILE_REQUIRED' }, { status: 401 }),
      );
    }

    if (personalMember(user)) {
      if (localView) return localResponse('member');
      return withSecurityHeaders(NextResponse.redirect(new URL('/dashboard', request.url)));
    }
    const onboardingUrl = request.nextUrl.clone();
    onboardingUrl.pathname = '/onboarding';
    onboardingUrl.searchParams.set('next', `${pathname}${request.nextUrl.search}`);
    return withSecurityHeaders(NextResponse.redirect(onboardingUrl));
  }

  const role = profile.role as UserRole;

  if (isAuthRoute(pathname)) {
    if (isSwitchAccountFlow) {
      return response;
    }

    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = getHomeRouteByRole(role);
    redirectUrl.search = '';
    return withSecurityHeaders(NextResponse.redirect(redirectUrl));
  }

  if (pathname === '/api/hukuk-ai/saved' && role === 'client') return withSecurityHeaders(NextResponse.json({}, {status:403}));
  if (isDashboardRoute(pathname) && role === 'client') {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = getHomeRouteByRole(role);
    redirectUrl.search = '';
    return withSecurityHeaders(NextResponse.redirect(redirectUrl));
  }

  if (isPortalRoute(pathname) && role !== 'client') {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = getHomeRouteByRole(role);
    redirectUrl.search = '';
    return withSecurityHeaders(NextResponse.redirect(redirectUrl));
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
    // Avukat adreslerinde dosyalar dahil her istek buradan geçer. Ad, lib/site/address.ts içindeki SITE_DOMAIN ile aynıdır; av.tr, avukatın kendi adresidir.
    { source: '/:path*', has: [{ type: 'host', value: '(?:.*\\.)?(?:lexlieu\\.com|av\\.tr)' }] },
  ],
};
