'use client';

import { useState } from 'react';
import Link from 'next/link';
import { GoogleAuthButton } from '@/components/auth/google-auth-button';
import { LoginForm } from '@/components/auth/login-form';
import { MagicLinkForm } from '@/components/auth/magic-link-form';
import { Tabs } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';

interface LoginRoleSwitcherProps {
  nextPath?: string;
  errorMessage?: string | null;
}

export function LoginRoleSwitcher({ nextPath, errorMessage }: LoginRoleSwitcherProps) {
  const [inviteToken, setInviteToken] = useState('');

  const signupHref = inviteToken.trim()
    ? {
        pathname: '/signup',
        query: {
          invite: inviteToken.trim(),
        },
      }
    : '/signup';

  return (
    <div className="space-y-4">
      <div className="text-center">
        <h1 className="text-xl font-semibold">Hesabınıza giriş yapın</h1>
        <p className="mt-1 text-sm">Büronuzun çalışma alanına erişin.</p>
      </div>
      {errorMessage ? (
        <div className="rounded-[var(--radius-xs)] border border-[color-mix(in_srgb,var(--warning),white_62%)] bg-[color-mix(in_srgb,var(--warning),var(--surface)_90%)] p-3 text-sm text-[color-mix(in_srgb,var(--warning),var(--text)_35%)]">
          {errorMessage}
        </div>
      ) : null}

      <div className="space-y-4">
        <GoogleAuthButton nextPath={nextPath} />
        <Link href={nextPath === '/tools/hukuk-ai' ? '/tools/hukuk-ai' : '/dashboard'} className="block rounded-xl border border-[var(--border)] px-4 py-2.5 text-center text-sm font-medium hover:underline">
          Üye olmadan devam et
        </Link>

        <div className="flex items-center gap-3 text-xs uppercase tracking-[0.08em] text-[var(--main-muted,var(--secondary))]">
          <span className="h-px flex-1 bg-[var(--main-border,var(--border))]" />
          veya
          <span className="h-px flex-1 bg-[var(--main-border,var(--border))]" />
        </div>

        <Tabs animate={false}
          items={[
            {
              value: 'password',
              label: 'Şifre ile',
              content: <LoginForm nextPath={nextPath} />,
            },
            {
              value: 'magic',
              label: 'E-posta bağlantısı',
              content: <MagicLinkForm nextPath={nextPath} />,
            },
          ]}
        />
      </div>

      <Link className="block text-center text-sm font-semibold underline underline-offset-4"
        href={nextPath === '/tools/hukuk-ai' ? '/signup?switch=1&next=/tools/hukuk-ai' : '/signup?switch=1'}>
        Ücretsiz üye ol
      </Link>
      <details className="space-y-2 rounded-[var(--radius-xs)] border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),transparent_10%)] p-3">
        <summary className="cursor-pointer text-sm font-medium">Büro daveti kullan</summary>
        <p className="text-xs text-[var(--main-muted,var(--secondary))]">
          Kayıt için davet kodunu girin ve <span className="font-semibold">Kayıt Ol</span> seçeneğine geçin.
        </p>
        <div className="flex gap-2">
          <Input aria-label="Davet kodu"
            value={inviteToken}
            onChange={(event) => setInviteToken(event.target.value)}
            placeholder="Davet kodu"
            className="h-10"
          />
          <Link
            href={signupHref}
            className="auth-cta inline-flex h-10 min-w-28 items-center justify-center rounded-[var(--radius-xs)] px-3 text-sm font-semibold"
          >
            Kayıt Ol
          </Link>
        </div>
      </details>
      <Link href="/" className="block text-center text-sm underline underline-offset-4">
        Ana sayfaya dön
      </Link>
    </div>
  );
}
