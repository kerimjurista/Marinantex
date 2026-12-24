import { personalMember } from '@/lib/security/personal-member';
import { startPage } from '@/lib/personalization/start-page.server';
import { localNext } from '@/lib/page-routes';
import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import type { Database } from '@/types/database';

type UserRole = Database['public']['Enums']['user_role'];

function isKnownRole(value: string | null | undefined): value is UserRole {
  return value === 'lawyer' || value === 'assistant' || value === 'client';
}

function isSafeRedirect(pathname: string | null): pathname is string {
  if (!pathname) {
    return false;
  }

  return !pathname.includes('\\') && pathname.startsWith('/') && !pathname.startsWith('//') && !pathname.startsWith('/api');
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const next = url.searchParams.get('next');
  const expectedRole = url.searchParams.get('as');

  const shouldAttachExpectedRole =
    expectedRole === 'lawyer' || expectedRole === 'assistant' || expectedRole === 'client';

  const error = url.searchParams.get('error');
  const errorDescription = url.searchParams.get('error_description');
  if (error) {
    const redirectUrl = new URL('/login', url.origin);
    if (shouldAttachExpectedRole) {
      redirectUrl.searchParams.set('as', expectedRole);
    }
    if (isSafeRedirect(next)) {
      redirectUrl.searchParams.set('next', next);
    }
    redirectUrl.searchParams.set('error', error);
    if (errorDescription) {
      redirectUrl.searchParams.set('error_description', errorDescription);
    }

    if (process.env.NODE_ENV !== 'production') {
      console.error('[auth/callback] Provider error', { error, errorDescription });
    }

    return NextResponse.redirect(redirectUrl);
  }

  const code = url.searchParams.get('code');

  if (!code) {
    const redirectUrl = new URL('/login', url.origin);
    if (shouldAttachExpectedRole) {
      redirectUrl.searchParams.set('as', expectedRole);
    }
    if (isSafeRedirect(next)) {
      redirectUrl.searchParams.set('next', next);
    }
    redirectUrl.searchParams.set('error', 'missing_code');
    redirectUrl.searchParams.set('error_description', 'Auth callback URL içinde code parametresi bulunamadı.');

    if (process.env.NODE_ENV !== 'production') {
      console.error('[auth/callback] Missing code', { search: url.search });
    }

    return NextResponse.redirect(redirectUrl);
  }

  const supabase = await createClient();

  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

  if (exchangeError) {
    const redirectUrl = new URL('/login', url.origin);
    if (shouldAttachExpectedRole) {
      redirectUrl.searchParams.set('as', expectedRole);
    }
    if (isSafeRedirect(next)) {
      redirectUrl.searchParams.set('next', next);
    }
    redirectUrl.searchParams.set('error', 'exchange_failed');
    redirectUrl.searchParams.set('error_description', exchangeError.message);

    if (process.env.NODE_ENV !== 'production') {
      console.error('[auth/callback] exchangeCodeForSession failed', exchangeError);
    }

    return NextResponse.redirect(redirectUrl);
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    const redirectUrl = new URL('/login', url.origin);
    redirectUrl.searchParams.set('error', 'no_user');
    redirectUrl.searchParams.set('error_description', 'Oturum oluşturuldu ancak kullanıcı okunamadı.');

    if (process.env.NODE_ENV !== 'production') {
      console.error('[auth/callback] getUser failed', userError);
    }

    return NextResponse.redirect(redirectUrl);
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    await supabase.auth.signOut({ scope: 'local' });
    return NextResponse.redirect(new URL('/login?switch=1&error=profile_unavailable', url.origin));
  }
  if (!profile) {
    const normalizedEmail = user.email?.trim().toLowerCase();
    if (!normalizedEmail) {
      await supabase.auth.signOut();
      const redirectUrl = new URL('/login', url.origin);
      redirectUrl.searchParams.set('switch', '1');
      redirectUrl.searchParams.set('error', 'missing_email');
      redirectUrl.searchParams.set('error_description', 'Hesap e-posta doğrulaması yapılamadı.');
      return NextResponse.redirect(redirectUrl);
    }

    const adminSupabase = createAdminClient();
    const inviteLookup = await adminSupabase
      .from('user_invites')
      .select('target_role, expires_at, accepted_at')
      .eq('email', normalizedEmail)
      .order('created_at', { ascending: false })
      .limit(5);

    if (inviteLookup.error) {
      await supabase.auth.signOut({ scope: 'local' });
      return NextResponse.redirect(new URL('/login?switch=1&error=invite_unavailable', url.origin));
    }

    const inviteRows = (inviteLookup.data ?? []).filter((row) => {
      const notExpired = new Date(row.expires_at).getTime() >= Date.now();
      return notExpired && row.accepted_at === null;
    });
    const activeInviteRole = inviteRows.find((row) => isKnownRole(row.target_role))?.target_role;

    if (!activeInviteRole && personalMember(user)) {
      return NextResponse.redirect(new URL(localNext(next) ?? (await startPage(user.id)), url.origin));
    }

    if (!activeInviteRole) {
      await supabase.auth.signOut();
      const redirectUrl = new URL('/login', url.origin);
      redirectUrl.searchParams.set('switch', '1');
      if (shouldAttachExpectedRole) {
        redirectUrl.searchParams.set('as', expectedRole);
      }
      redirectUrl.searchParams.set('error', 'invite_required');
      redirectUrl.searchParams.set(
        'error_description',
        'Bu hesap için aktif davet bulunamadı. Lütfen yöneticinizden davet bağlantısı isteyin.'
      );
      return NextResponse.redirect(redirectUrl);
    }

    if (process.env.NODE_ENV !== 'production') {
      console.error('[auth/callback] missing profile; redirecting to onboarding', profileError);
    }

    const onboardingUrl = new URL('/onboarding', url.origin);
    onboardingUrl.searchParams.set('as', activeInviteRole);
    if (isSafeRedirect(next)) {
      onboardingUrl.searchParams.set('next', next);
    }
    return NextResponse.redirect(onboardingUrl);
  }

  const role = profile.role as UserRole;

  if (expectedRole && expectedRole !== role) {
    const redirectUrl = new URL('/login', url.origin);
    redirectUrl.searchParams.set('switch', '1');
    if (expectedRole === 'lawyer' || expectedRole === 'assistant' || expectedRole === 'client') {
      redirectUrl.searchParams.set('as', expectedRole);
    }
    redirectUrl.searchParams.set('error', 'role_mismatch');
    redirectUrl.searchParams.set(
      'error_description',
      'Bu hesap seçtiğiniz giriş türü ile eşleşmiyor. Lütfen doğru giriş türünü seçin.'
    );

    return NextResponse.redirect(redirectUrl);
  }

  const destination = isSafeRedirect(next) ? next : role === 'client' ? '/portal' : await startPage(user.id);

  return NextResponse.redirect(new URL(destination, url.origin));
}
