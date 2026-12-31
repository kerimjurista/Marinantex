'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { rememberInBrowser } from '@/lib/auth/remember';
import { safeNext } from '@/lib/auth/next-path';
import { createClient as createSupabaseClient } from '@/utils/supabase/client';

interface GoogleAuthButtonProps {
  nextPath?: string;
  className?: string;
  /** Seçeneğin olmadığı ekranlarda verilmez; cihazdaki son tercih geçerli kalır. */
  remember?: boolean;
}

export function GoogleAuthButton({ nextPath, className, remember }: GoogleAuthButtonProps) {
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const target = useMemo(() => safeNext(nextPath) ?? '', [nextPath]);

  // Google'dan geri dönülünce tarayıcı sayfayı eski hâliyle açabilir; düğme kilitli kalmasın.
  useEffect(() => {
    const back = (event: PageTransitionEvent) => event.persisted && setIsPending(false);
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);

  async function handleGoogleLogin() {
    setMessage(null);
    setIsPending(true);
    let leaving = false;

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
      if (remember !== undefined) rememberInBrowser(remember);
      const supabase = createSupabaseClient();
      const origin = window.location.origin;
      const redirectUrl = new URL('/auth/callback', origin);

      if (target) {
        redirectUrl.searchParams.set('next', target);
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
      } else leaving = true;
    } catch {
      setMessage('Google ile giriş başlatılamadı. E-posta bağlantısını kullanabilir veya üye olmadan devam edebilirsiniz.');
    } finally {
      // Tarayıcı Google'a giderken düğme yeniden basılabilir olmasın.
      if (!leaving) setIsPending(false);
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
        {isPending ? 'Google’a yönlendiriliyor…' : 'Google ile devam et'}
      </Button>
      {message ? (
        <p role="alert" className="mt-2 text-sm text-[var(--warning)]">
          {message}
        </p>
      ) : null}
    </div>
  );
}
