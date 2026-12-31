'use server';
import {signupMode} from '@/lib/launch';

import { acceptInvite, pendingInviteRole } from '@/lib/auth/invites.server';
import { personalMember } from '@/lib/security/personal-member';
import { botCheck } from '@/lib/security/bot-check';
import { z } from 'zod';
import { redirect } from 'next/navigation';
import { startPage } from '@/lib/personalization/start-page.server';
import { safeNext } from '@/lib/auth/next-path';
import { localNext } from '@/lib/page-routes';
import { SHORT_SESSION, shortSessionCookie } from '@/lib/auth/remember';
import { cookies, headers } from 'next/headers';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '../../utils/supabase/admin';
import type { ActionResult } from '@/types';
import type { UserRole } from '@/types';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  nextPath: z.string().optional(),
  expectedRole: z.enum(['lawyer', 'assistant', 'client']).optional(),
});

const phoneSchema = z
  .string()
  .trim()
  .min(10)
  .max(40)
  .regex(/^[+0-9()\-\s]+$/)
  .refine((value) => value.replace(/\D/g, '').length >= 10);

const signupSchema = z.object({
  fullName: z.string().min(2).max(120),
  phone: phoneSchema,
  email: z.string().email(),
  password: z.string().min(8),
  inviteToken: z.string().min(16),
  username: z.string().trim().min(3).max(40).regex(/^[a-z0-9._]+$/).optional(),
});

const onboardingSchema = z.object({
  fullName: z.string().min(2).max(120),
  phone: phoneSchema,
  role: z.enum(['lawyer', 'assistant', 'client']),
  nextPath: z.string().optional(),
});

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || 'http://localhost:4000';

async function buildRateLimitKey(scope: string): Promise<string> {
  const headerStore = await headers();
  const forwardedFor = headerStore.get('x-forwarded-for');
  const clientIp =
    forwardedFor?.split(',')[0]?.trim() ??
    headerStore.get('x-real-ip')?.trim() ??
    headerStore.get('cf-connecting-ip')?.trim() ??
    'unknown';

  return `${scope}:${clientIp}`;
}

async function bridgeApiLogout(): Promise<void> {
  const cookieHeader = (await headers()).get('cookie');
  if (!cookieHeader) return;

  try {
    await fetch(`${API_BASE_URL}/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
      },
      cache: 'no-store',
    });
  } catch {
    // Supabase cikisini bozma: API cookie temizligi best-effort calisir.
  }
}

function isSafeRedirect(pathname: string | undefined): pathname is string {
  if (!pathname) {
    return false;
  }

  return safeNext(pathname) !== null;
}

export async function loginAction(
  _previousState: ActionResult<{ redirectTo: string }> | undefined,
  formData: FormData
): Promise<ActionResult<{ redirectTo: string }>> {
  try {
    const payload = loginSchema.safeParse({
      email: formData.get('email'),
      password: formData.get('password'),
      nextPath: formData.get('nextPath') ?? undefined,
      expectedRole: formData.get('expectedRole') ?? undefined,
    });

    if (!payload.success) {
      return { success: false, error: 'Lütfen geçerli e-posta ve şifre girin.' };
    }

    const normalizedEmail = payload.data.email.trim().toLowerCase();
    if (!(await botCheck(formData.get('cf-turnstile-response'), 'login')))
      return { success: false, error: 'Güvenlik kontrolü başarısız. Tekrar deneyin.' };
    const loginRateLimit = await checkDistributedRateLimit({
      key: await buildRateLimitKey(`auth-login:${normalizedEmail}`),
      limit: 12,
      windowMs: 5 * 60 * 1000,
      prefix: 'marinantex:auth:login',
    });

    if (!loginRateLimit.allowed) {
      return { success: false, error: 'Çok fazla giriş denemesi yaptınız. Lütfen birkaç dakika sonra tekrar deneyin.' };
    }

    // Tercih, oturum çerezleri yazılmadan önce belli olmalı.
    const cookieStore = await cookies();
    if (formData.get('remember')) cookieStore.delete(SHORT_SESSION);
    else cookieStore.set(SHORT_SESSION, '1', { ...shortSessionCookie, secure: process.env.NODE_ENV === 'production' });
    const supabase = await createClient();

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password: payload.data.password,
    });

    if (authError || !authData.user) {
      const error = authError?.code === 'email_not_confirmed'
        ? 'Giriş için e-posta adresinizi doğrulayın.'
        : authError?.status === 429
          ? 'Çok fazla deneme yapıldı. Bir süre sonra tekrar deneyin.'
          : authError?.code === 'invalid_credentials'
            ? 'E-posta veya şifre hatalı.'
            : 'Giriş hizmetine ulaşılamadı. Lütfen daha sonra tekrar deneyin.';
      return { success: false, error };
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', authData.user.id)
      .single();

    if (profileError && profileError.code !== 'PGRST116') {
      await supabase.auth.signOut({ scope: 'local' });
      return { success: false, error: 'Giriş doğrulandı ancak profil yüklenemedi. Lütfen tekrar deneyin.' };
    }
    if (!profile) {
      // Davetini henüz kullanmamış kişi kişisel alana değil, büro kaydını tamamlamaya gider.
      const invitedRole = await pendingInviteRole(createAdminClient(), normalizedEmail);
      if (!invitedRole && personalMember(authData.user))
        return { success: true, data: { redirectTo: localNext(payload.data.nextPath) ?? (await startPage(authData.user.id)) } };
      const redirectTo = `/onboarding?next=${encodeURIComponent(
        isSafeRedirect(payload.data.nextPath) ? payload.data.nextPath : '/dashboard'
      )}${invitedRole ? `&as=${invitedRole}` : ''}`;
      return { success: true, data: { redirectTo } };
    }

    if (payload.data.expectedRole && profile.role !== payload.data.expectedRole) {
      await supabase.auth.signOut({ scope: 'local' });
      const roleLabel =
        payload.data.expectedRole === 'lawyer'
          ? 'avukat'
          : payload.data.expectedRole === 'assistant'
            ? 'asistan'
            : 'müvekkil';
      return {
        success: false,
        error: `Bu hesap ${roleLabel} girişi için uygun değil. Lütfen doğru giriş tipini seçin.`,
      };
    }

    const redirectTo = isSafeRedirect(payload.data.nextPath)
      ? payload.data.nextPath
      : profile.role === 'client'
        ? '/portal'
        : await startPage(authData.user.id);

    return { success: true, data: { redirectTo } };
  } catch {
    return { success: false, error: 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.' };
  }
}

export async function signupAction(
  _previousState: ActionResult<{ redirectTo: string } | { notice: string }> | undefined,
  formData: FormData
): Promise<ActionResult<{ redirectTo: string } | { notice: string }>> {
  try {
    if(signupMode()==='closed')return {success:false,error:'Yeni kayıtlar geçici olarak kapalı.'};
    const payload = signupSchema.safeParse({
      fullName: formData.get('fullName'),
      phone: formData.get('phone'),
      email: formData.get('email'),
      password: formData.get('password'),
      inviteToken: formData.get('inviteToken'),
      username: formData.get('username') || undefined,
    });

    if (!payload.success) {
      return { success: false, error: 'Lütfen ad-soyad, telefon, e-posta ve şifre alanlarını kontrol edin.' };
    }

    const normalizedEmail = payload.data.email.trim().toLowerCase();
    if (!(await botCheck(formData.get('cf-turnstile-response'), 'signup')))
      return { success: false, error: 'Güvenlik kontrolü başarısız. Tekrar deneyin.' };
    const signupRateLimit = await checkDistributedRateLimit({
      key: await buildRateLimitKey(`auth-signup:${normalizedEmail}`),
      limit: 6,
      windowMs: 15 * 60 * 1000,
      prefix: 'marinantex:auth:signup',
    });

    if (!signupRateLimit.allowed) {
      return { success: false, error: 'Kısa sürede çok fazla kayıt denemesi yapıldı. Lütfen daha sonra tekrar deneyin.' };
    }

    const supabase = await createClient();
    const adminSupabase = createAdminClient();

    const inviteResult = await adminSupabase
      .from('user_invites')
      .select('id, email, full_name, username, target_role, expires_at, accepted_at, invited_client_id')
      .eq('token', payload.data.inviteToken)
      .single();

    const inviteResultFallback =
      inviteResult.error?.code === '42703'
        ? await adminSupabase
            .from('user_invites')
            .select('id, email, target_role, expires_at, accepted_at')
            .eq('token', payload.data.inviteToken)
            .single()
        : inviteResult;

    const invite = inviteResultFallback.data;
    const inviteError = inviteResultFallback.error;

    if (inviteError || !invite) {
      return { success: false, error: 'Davet bulunamadı. Lütfen yöneticiden yeni davet isteyin.' };
    }

    const inviteExpired = new Date(invite.expires_at).getTime() < Date.now();
    if (invite.accepted_at || inviteExpired) {
      return { success: false, error: 'Davet süresi dolmuş veya daha önce kullanılmış.' };
    }

    if (invite.email.toLowerCase() !== normalizedEmail) {
      return { success: false, error: 'Bu e-posta adresi ile bu davet eşleşmiyor.' };
    }

    const inviteUsername = ('username' in invite ? invite.username : null) ?? null;
    const submittedUsername = payload.data.username?.trim().toLowerCase() ?? null;

    if (inviteUsername && submittedUsername && inviteUsername !== submittedUsername) {
      return { success: false, error: 'Davet için tanımlı kullanıcı adı değiştirilemez.' };
    }

    const resolvedUsername = inviteUsername ?? submittedUsername;

    const origin = process.env.VERCEL_ENV === 'production' ? 'https://lexlieu.vercel.app' : (await headers()).get('origin');
    const { data: signupData, error: signupError } = await supabase.auth.signUp({
      email: normalizedEmail,
      password: payload.data.password,
      options: {
        data: {
          full_name: payload.data.fullName,
        },
        ...(origin ? { emailRedirectTo: new URL('/auth/callback', origin).href } : {}),
      },
    });

    const existingAccount = 'Bu e-postayla bir hesap zaten var. Giriş yapın; davetiniz girişten sonra tamamlanır.';
    if (signupError) {
      return {
        success: false,
        error:
          signupError.code === 'user_already_exists'
            ? existingAccount
            : signupError.code === 'weak_password'
              ? 'Şifre çok zayıf. Daha uzun, harf ve rakam içeren bir şifre seçin.'
              : 'Kayıt işlemi başarısız oldu.',
      };
    }

    if (!signupData.user || !signupData.session) {
      // Var olan hesapta Supabase kimliksiz bir kullanıcı döndürür ve e-posta göndermez.
      if (signupData.user?.identities?.length === 0) return { success: false, error: existingAccount };
      return {
        success: true,
        data: {
          notice: `${normalizedEmail} adresine doğrulama bağlantısı gönderdik. Bağlantıyı bu tarayıcıda açın; büro kaydınız ardından tamamlanır.`,
        },
      };
    }

    const role: UserRole = invite.target_role as UserRole;

    const profileUpsert = await supabase
      .from('profiles')
      .upsert({
        id: signupData.user.id,
        full_name: payload.data.fullName,
        phone: payload.data.phone,
        username: resolvedUsername,
        role,
        avatar_url: null,
      })
      .select('id')
      .single();

    const profileUpsertFallback =
      profileUpsert.error?.code === '42703'
        ? await supabase
            .from('profiles')
            .upsert({
              id: signupData.user.id,
              full_name: payload.data.fullName,
              phone: payload.data.phone,
              role,
              avatar_url: null,
            })
            .select('id')
            .single()
        : profileUpsert;

    const profileInsertError = profileUpsertFallback.error;

    if (profileInsertError) {
      if (profileInsertError.code === '23505') {
        return { success: false, error: 'Bu kullanıcı adı kullanımda. Lütfen farklı bir kullanıcı adı deneyin.' };
      }
      return { success: false, error: 'Hesap oluşturuldu ancak profil kaydı tamamlanamadı.' };
    }

    if (!(await acceptInvite(adminSupabase, { inviteId: invite.id, userId: signupData.user.id, role, email: normalizedEmail })))
      return { success: false, error: 'Hesabınız açıldı ancak büroya bağlanamadı. Lütfen yöneticinizle iletişime geçin.' };

    const redirectTo = role === 'client' ? '/portal' : '/dashboard';

    return { success: true, data: { redirectTo } };
  } catch {
    return { success: false, error: 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.' };
  }
}

export async function logoutAction(): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient();

    await bridgeApiLogout();
    const { error } = await supabase.auth.signOut();

    if (error) {
      return { success: false, error: 'Çıkış işlemi başarısız oldu.' };
    }

    return { success: true, data: null };
  } catch {
    return { success: false, error: 'Beklenmeyen bir hata oluştu.' };
  }
}

export async function logoutAndRedirectAction(): Promise<void> {
  await logoutAction();
  redirect('/login');
}

export async function completeOnboardingAction(
  _previousState: ActionResult<{ redirectTo: string }> | undefined,
  formData: FormData
): Promise<ActionResult<{ redirectTo: string }>> {
  try {
    const payload = onboardingSchema.safeParse({
      fullName: formData.get('fullName'),
      phone: formData.get('phone'),
      role: formData.get('role'),
      nextPath: formData.get('nextPath') ?? undefined,
    });

    if (!payload.success) {
      return { success: false, error: 'Lütfen ad-soyad, telefon ve rol bilgisini girin.' };
    }

    const onboardingRateLimit = await checkDistributedRateLimit({
      key: await buildRateLimitKey('auth-onboarding'),
      limit: 10,
      windowMs: 15 * 60 * 1000,
      prefix: 'marinantex:auth:onboarding',
    });
    if (!onboardingRateLimit.allowed) {
      return { success: false, error: 'Kısa sürede çok fazla deneme yaptınız. Lütfen daha sonra tekrar deneyin.' };
    }

    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return { success: false, error: 'Oturum doğrulanamadı. Lütfen tekrar giriş yapın.' };
    }

    const role: UserRole = payload.data.role;
    const normalizedEmail = user.email?.trim().toLowerCase();
    if (!normalizedEmail) {
      return { success: false, error: 'Hesap e-posta bilgisi doğrulanamadı. Lütfen tekrar giriş yapın.' };
    }

    const adminSupabase = createAdminClient();
    const inviteLookup = await adminSupabase
      .from('user_invites')
      .select('id, email, target_role, expires_at, accepted_at, accepted_by')
      .eq('email', normalizedEmail)
      .eq('target_role', role)
      .order('created_at', { ascending: false })
      .limit(5);

    const inviteLookupFallback =
      inviteLookup.error?.code === '42703'
        ? await adminSupabase
            .from('user_invites')
            .select('id, email, target_role, expires_at, accepted_at')
            .eq('email', normalizedEmail)
            .eq('target_role', role)
            .order('created_at', { ascending: false })
            .limit(5)
        : inviteLookup;

    const inviteRows = (inviteLookupFallback.data ?? []) as Array<{
      id: string;
      email: string;
      target_role: UserRole;
      expires_at: string;
      accepted_at: string | null;
      accepted_by?: string | null;
    }>;
    const inviteError = inviteLookupFallback.error;

    if (inviteError || inviteRows.length === 0) {
      return { success: false, error: 'Bu hesap için aktif davet bulunamadı. Lütfen yöneticiniz ile iletişime geçin.' };
    }

    let hasExpiredInvite = false;
    let hasUsedInvite = false;
    const invite = inviteRows.find((row) => {
      const inviteExpired = new Date(row.expires_at).getTime() < Date.now();
      if (inviteExpired) {
        hasExpiredInvite = true;
        return false;
      }

      const acceptedBy = row.accepted_by ?? null;
      if (acceptedBy && acceptedBy !== user.id) {
        hasUsedInvite = true;
        return false;
      }

      if (row.accepted_at && acceptedBy !== user.id) {
        hasUsedInvite = true;
        return false;
      }

      return true;
    });

    if (!invite) {
      if (hasUsedInvite) {
        return { success: false, error: 'Bu davet başka bir hesap tarafından kullanılmış.' };
      }
      if (hasExpiredInvite) {
        return { success: false, error: 'Davet süresi dolmuş. Lütfen yeni davet bağlantısı isteyin.' };
      }
      return { success: false, error: 'Bu hesap için aktif davet bulunamadı. Lütfen yöneticiniz ile iletişime geçin.' };
    }

    const { error: profileInsertError } = await supabase.from('profiles').upsert({
      id: user.id,
      full_name: payload.data.fullName,
      phone: payload.data.phone,
      role,
      avatar_url: null,
    });

    if (profileInsertError) {
      return { success: false, error: 'Profil kaydı tamamlanamadı. Lütfen tekrar deneyin.' };
    }

    if (!(await acceptInvite(adminSupabase, { inviteId: invite.id, userId: user.id, role, email: normalizedEmail })))
      return { success: false, error: 'Profiliniz açıldı ancak büroya bağlanamadı. Lütfen yöneticinizle iletişime geçin.' };

    if (role === 'lawyer') {
      const { data: existingCases } = await supabase
        .from('cases')
        .select('id')
        .eq('lawyer_id', user.id)
        .limit(1);

      let demoCaseId = existingCases?.[0]?.id ?? null;

      if (!demoCaseId) {
        const { data: createdCase } = await supabase
          .from('cases')
          .insert({
            title: 'Demo Dosya (Örnek)',
            lawyer_id: user.id,
            client_id: null,
            status: 'open',
          })
          .select('id')
          .single();

        demoCaseId = createdCase?.id ?? null;
      }

      if (demoCaseId) {
        const { data: existingUpdates } = await supabase
          .from('case_updates')
          .select('id')
          .eq('case_id', demoCaseId)
          .limit(1);

        if (!existingUpdates || existingUpdates.length === 0) {
          await supabase.from('case_updates').insert({
            case_id: demoCaseId,
            message:
              'Hoş geldiniz! Bu örnek güncelleme, müvekkil portalında (paylaşım açıldığında) görünecek formatı temsil eder.',
            is_public_to_client: true,
            created_by: user.id,
          });
        }
      }
    }

    const defaultRedirect = role === 'client' ? '/portal' : '/dashboard';
    const redirectTo = isSafeRedirect(payload.data.nextPath) ? payload.data.nextPath : defaultRedirect;
    return { success: true, data: { redirectTo } };
  } catch {
    return { success: false, error: 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.' };
  }
}

export async function requestLoginLink(email: string, next: string, proof: string) {
  if (!z.string().email().max(254).safeParse(email).success || !(await botCheck(proof, 'magic')))
    return false;
  const limit = await checkDistributedRateLimit({
    key: await buildRateLimitKey('auth-link'),
    limit: 6,
    windowMs: 600000,
    prefix: 'marinantex:auth:link',
  });
  if (!limit.allowed) return false;
  const origin = process.env.VERCEL_ENV === 'production'
    ? 'https://lexlieu.vercel.app'
    : (await headers()).get('origin');
  if (!origin || !/^https:\/\/lexlieu\.vercel\.app$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
    return false;
  const callback = new URL('/auth/callback', origin);
  const target = safeNext(next);
  if (target) callback.searchParams.set('next', target);
  const client = await createClient();
  const { error } = await client.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: callback.href, shouldCreateUser: false },
  });
  // Servise hiç ulaşılamadıysa "gönderildi" denmez. Diğer hatalar hesabın olup olmadığını belli edeceği için söylenmez.
  return !(error && isAuthRetryableFetchError(error));
}

/**
 * Şifresini unutanın oturumu yoktur; API yolları oturumsuz isteği reddettiği için form buradan gider.
 * Güvenlik kontrolü, bot tuzağı ve istek sınırları aynı işlevin içinde uygulanır.
 */
export async function requestPasswordReset(input: {
  email: string;
  expectedRole?: string;
  nextPath?: string;
  honeypot?: string;
  formStartedAt?: number;
  turnstileToken?: string;
}): Promise<{ success: boolean; error?: string; message?: string }> {
  const incoming = new Headers(await headers());
  const origin = process.env.VERCEL_ENV === 'production' ? 'https://lexlieu.vercel.app' : incoming.get('origin');
  if (!origin) return { success: false, error: 'Bağlantı gönderilemedi. Lütfen tekrar deneyin.' };
  incoming.delete('content-length');
  incoming.set('content-type', 'application/json');
  const { POST } = await import('@/app/api/auth/forgot-password/route');
  const response = await POST(
    new Request(new URL('/api/auth/forgot-password', origin), { method: 'POST', headers: incoming, body: JSON.stringify(input) }),
  );
  return response.json();
}

export async function joinPersonal(method: 'google' | 'email', email: string, proof: string, next: string) {
  if(signupMode()!=='open')return {kind:'blocked',message:'Açık kayıt şu anda kullanılamıyor.'} as const;
  if (method !== 'google' && (method !== 'email' || !z.string().email().max(254).safeParse(email).success))
    return { kind: 'error', message: 'Geçerli bir e-posta adresi girin.' } as const;
  if (method === 'email' && !(await botCheck(proof, 'signup')))
    return { kind: 'blocked', message: 'Güvenlik kontrolü başarısız. Tekrar deneyin.' } as const;
  const limit = await checkDistributedRateLimit({
    key: await buildRateLimitKey('personal-signup'),
    limit: 6, windowMs: 600000, prefix: 'lexlieu:personal-signup',
  });
  if (!limit.allowed)
    return { kind: 'limited', message: 'Çok fazla deneme yapıldı. Lütfen daha sonra tekrar deneyin.' } as const;
  const origin = process.env.VERCEL_ENV === 'production' ? 'https://lexlieu.vercel.app' : (await headers()).get('origin');
  if (!origin || !/^(https:\/\/lexlieu\.vercel\.app|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(origin))
    return { kind: 'error', message: 'Üyelik sayfasını Lexlieu üzerinden açın.' } as const;
  const url = new URL('/auth/callback', origin);
  const target = localNext(next);
  if (target) url.searchParams.set('next', target);
  const client = await createClient();
  if (method === 'google') {
    const { data,error } = await client.auth.signInWithOAuth({
      provider: 'google', options: { redirectTo: url.href, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    });
    if (!error && data.url) return { kind: 'oauth', url: data.url } as const;
    return { kind:'error',message:'Google bağlantısı kurulamadı. E-posta ile deneyin.' } as const;
  }
  const { error } = await client.auth.signInWithOtp({
    email: email.toLowerCase(), options: { shouldCreateUser: true, emailRedirectTo: url.href },
  });
  if (error) return { kind: 'error', message: error.status === 429
    ? 'E-posta gönderim sınırına ulaşıldı. Daha sonra tekrar deneyin veya Google ile devam edin.'
    : 'E-posta bağlantısı gönderilemedi. Google ile devam edebilirsiniz.' } as const;
  return { kind: 'sent' } as const;
}
