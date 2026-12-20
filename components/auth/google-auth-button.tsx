'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { createClient as createSupabaseClient } from '@/utils/supabase/client';

interface GoogleAuthButtonProps {
  nextPath?: string;
  className?: string;
}

function isSafeNext(nextPath: string | undefined): nextPath is string {
  if (!nextPath) {
    return false;
  }

  return nextPath.startsWith('/') && !nextPath.startsWith('//') && !nextPath.startsWith('/api');
}

export function GoogleAuthButton({ nextPath, className }: GoogleAuthButtonProps) {
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const safeNext = useMemo(() => (isSafeNext(nextPath) ? nextPath : ''), [nextPath]);

  async function handleGoogleLogin() {
    setMessage(null);
    setIsPending(true);

    try {
      const settings = await fetch(new URL('/auth/v1/settings', process.env.NEXT_PUBLIC_SUPABASE_URL), {
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '' },
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      if (!settings.ok) throw new Error('Auth settings unavailable');
      if (!(await settings.json()).external?.google) {
        setMessage('Google ile giriş şu an kapalı. Şifrenizle veya e-posta bağlantısıyla devam edebilirsiniz.');
        return;
      }
      const supabase = createSupabaseClient();
      const origin = window.location.origin;
      const redirectUrl = new URL('/auth/callback', origin);

      if (safeNext) {
        redirectUrl.searchParams.set('next', safeNext);
      }

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUrl.toString(),
          queryParams: { prompt: 'select_account' },
        },
      });

      if (error) {
        setMessage('Google ile giriş başlatılamadı. E-posta bağlantısını kullanabilir veya üye olmadan devam edebilirsiniz.');
      }
    } catch {
      setMessage('Google ile giriş başlatılamadı. E-posta bağlantısını kullanabilir veya üye olmadan devam edebilirsiniz.');
    } finally {
      setIsPending(false);
    }
  }

  return (
    <div className={className}>
      <Button
        type="button"
        variant="outline"
        className="auth-alt-cta w-full"
        onClick={handleGoogleLogin}
        disabled={isPending}
      >
        <Image src="/brand/google-g-logo.png" alt="" width={20} height={20} aria-hidden="true" />
        {isPending ? 'Google yönlendiriliyor...' : 'Google ile devam et'}
      </Button>
      {message ? (
        <p role="alert" className="mt-2 text-sm text-[var(--warning)]">
          {message}
        </p>
      ) : null}
    </div>
  );
}
