'use client';

import { useState } from 'react';
import Link from 'next/link';
import { GoogleAuthButton } from '@/components/auth/google-auth-button';
import { LoginForm } from '@/components/auth/login-form';
import { MagicLinkForm } from '@/components/auth/magic-link-form';

interface LoginRoleSwitcherProps {
  nextPath?: string;
  errorMessage?: string | null;
}

/** Tek ana yol e-posta ve şifredir; şifresi olmayan üye aynı alandan giriş bağlantısı ister. */
export function LoginRoleSwitcher({ nextPath, errorMessage }: LoginRoleSwitcherProps) {
  const [byLink, setByLink] = useState(false);
  const [email, setEmail] = useState('');
  const noblerai = nextPath === '/tools/hukuk-ai';

  return (
    <div className="space-y-5">
      {errorMessage ? (
        <p role="alert" className="field-error text-sm">
          {errorMessage}
        </p>
      ) : null}

      {byLink ? (
        <MagicLinkForm nextPath={nextPath} email={email} onEmail={setEmail} />
      ) : (
        <LoginForm nextPath={nextPath} email={email} onEmail={setEmail} />
      )}
      <button type="button" className="auth-link" onClick={() => setByLink((on) => !on)}>
        {byLink ? 'Şifreyle giriş yap' : 'Şifrem yok, e-postama giriş bağlantısı gönder'}
      </button>

      <div className="auth-or">veya</div>
      <GoogleAuthButton nextPath={nextPath} />

      <div className="auth-foot">
        <p>
          Hesabınız yok mu?{' '}
          <Link href={noblerai ? '/signup?switch=1&next=/tools/hukuk-ai' : '/signup?switch=1'}>Ücretsiz üye ol</Link>
        </p>
        <Link href={noblerai ? '/tools/hukuk-ai' : '/dashboard'}>Üye olmadan devam et</Link>
      </div>
    </div>
  );
}
