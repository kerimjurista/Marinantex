'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { localNext } from '@/lib/page-routes';
import { GoogleAuthButton } from '@/components/auth/google-auth-button';
import { LoginForm } from '@/components/auth/login-form';
import { MagicLinkForm } from '@/components/auth/magic-link-form';

interface LoginRoleSwitcherProps {
  nextPath?: string;
  remembered: boolean;
  errorMessage?: string | null;
}

/** Tek ana yol e-posta ve şifredir; şifresi olmayan üye aynı alandan giriş bağlantısı ister. */
export function LoginRoleSwitcher({ nextPath, remembered, errorMessage }: LoginRoleSwitcherProps) {
  const [byLink, setByLink] = useState(false);
  const [email, setEmail] = useState('');
  const [remember, setRemember] = useState(remembered);
  const target = localNext(nextPath);

  return (
    <div className="login-panel space-y-5">
      {errorMessage ? (
        <p role="alert" className="field-error text-sm">
          {errorMessage}
        </p>
      ) : null}

      {byLink ? (
        <MagicLinkForm remember={remember} onRemember={setRemember} nextPath={nextPath} email={email} onEmail={setEmail} />
      ) : (
        <LoginForm remember={remember} onRemember={setRemember} nextPath={nextPath} email={email} onEmail={setEmail} />
      )}
      <button type="button" className="auth-link" onClick={() => setByLink((on) => !on)}>
        {byLink ? 'Şifreyle giriş yap' : 'Şifrem yok, e-postama giriş bağlantısı gönder'}
      </button>

      <div className="auth-or">veya</div>
      <GoogleAuthButton nextPath={nextPath} remember={remember} />

      <div className="auth-foot">
        <p>
          Hesabınız yok mu?{' '}
          <Link href={(target ? `/signup?switch=1&next=${encodeURIComponent(target)}` : '/signup?switch=1') as Route}>Ücretsiz üye ol</Link>
        </p>
        <Link prefetch={false} href={(target ?? '/dashboard') as Route}>Üye olmadan devam et</Link>
      </div>
    </div>
  );
}
