'use client';
import { BotCheck, needsCheck } from './bot-check';

import { useActionState, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Route } from 'next';
import type { UrlObject } from 'url';
import { Input } from '@/components/ui/input';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { loginAction } from '@/app/(auth)/actions';
import type { ActionResult } from '@/types';

interface LoginFormProps {
  nextPath?: string;
}

const initialState: ActionResult<{ redirectTo: string }> = {
  success: false,
};

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || 'http://localhost:4000';
const API_TENANT_SLUG = process.env.NEXT_PUBLIC_API_TENANT_SLUG?.trim() || '';

async function bridgeApiSession(input: { email: string; password: string }): Promise<void> {
  if (!API_TENANT_SLUG) return;

  await fetch(`${API_BASE_URL}/auth/login`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: input.email,
      password: input.password,
      tenantSlug: API_TENANT_SLUG,
    }),
  });
}

export function LoginForm({ nextPath }: LoginFormProps) {
  const [proof,setProof] = useState('');
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(loginAction, initialState);
  const submittedCredentialsRef = useRef<{ email: string; password: string } | null>(null);
  const redirectedRef = useRef(false);
  const [emailValue, setEmailValue] = useState('');
  const [passwordValue, setPasswordValue] = useState('');
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const problems = useFieldErrors();
  // Sunucu hatası bilgilerle ilgiliyse iki alana da bağlanır ve odak e-postaya döner.
  const wrongLogin = /şifre|e-posta/i.test(state.error ?? '');
  const field = (name: string) => {
    const own = problems.field(name);
    return !own['aria-invalid'] && wrongLogin && !isPending
      ? { ...own, 'aria-invalid': true, 'aria-describedby': 'login-error' }
      : own;
  };
  useEffect(() => {
    if (/şifre|e-posta/i.test(state.error ?? '')) document.querySelector<HTMLElement>('form [name="email"]')?.focus();
  }, [state]);

  const forgotPasswordHref: UrlObject = { pathname: '/forgot-password', query: { next: nextPath } };

  useEffect(() => {
    const redirectTo = state.data?.redirectTo;
    if (!state.success || !redirectTo || redirectedRef.current) return;

    let cancelled = false;
    const finalizeLogin = async () => {
      const submitted = submittedCredentialsRef.current;
      if (submitted) {
        try {
          await bridgeApiSession(submitted);
        } catch {
          // Supabase oturumunu bozma: API cookie bridge best-effort calisir.
        }
      }

      if (cancelled) return;
      redirectedRef.current = true;
      router.push(redirectTo as Route);
      router.refresh();
    };

    void finalizeLogin();
    return () => {
      cancelled = true;
    };
  }, [router, state]);

  return (
    <form
      action={formAction}
      noValidate
      className="space-y-3"
      onSubmit={(event) => {
        const formData = new FormData(event.currentTarget);
        const email = String(formData.get('email') ?? '').trim();
        const password = String(formData.get('password') ?? '');
        if (
          problems.check({
            email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && 'Geçerli bir e-posta adresi girin.',
            password: !password && 'Şifrenizi girin.',
          })
        ) {
          event.preventDefault();
          return;
        }
        submittedCredentialsRef.current = { email, password };
      }}
    >
      <Input
        name="email"
        {...field('email')}
        type="email"
        aria-label="E-posta"
        autoComplete="username"
        placeholder="E-posta"
        value={emailValue}
        onChange={(event) => setEmailValue(event.target.value)}
        required
      />
      {problems.message('email')}
      <div className="space-y-2">
        <div className="relative">
          <Input
            name="password"
            {...field('password')}
            aria-label="Şifre"
            autoComplete="current-password"
            type={isPasswordVisible ? 'text' : 'password'}
            placeholder="Şifre"
            required
            minLength={1}
            className="pr-24"
            value={passwordValue}
            onChange={(event) => setPasswordValue(event.target.value)}
            onKeyUp={(event) => {
              setCapsLockOn(event.getModifierState('CapsLock'));
            }}
            onKeyDown={(event) => {
              setCapsLockOn(event.getModifierState('CapsLock'));
            }}
          />
          <button
            type="button"
            onClick={() => setIsPasswordVisible((prev) => !prev)}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-xs font-semibold text-[var(--main-muted,var(--secondary))] transition-colors hover:bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),var(--primary)_8%)] hover:text-[var(--main-text,var(--text))]"
          >
            {isPasswordVisible ? 'Gizle' : 'Göster'}
          </button>
        </div>
        {problems.message('password')}
        {capsLockOn ? (
          <p className="text-xs text-[var(--warning)]">Caps Lock açık olabilir, şifrenizi kontrol edin.</p>
        ) : null}
      </div>
      <div className="flex justify-end">
        <Link href={forgotPasswordHref} className="text-xs font-medium text-[var(--primary)] hover:underline">
          Şifremi unuttum
        </Link>
      </div>
      <input type="hidden" name="nextPath" value={nextPath ?? ''} />

      {state.error ? (
        <p id="login-error" role="alert" className="field-error text-sm">
          {state.error}
        </p>
      ) : null}
      <BotCheck action="login" cycle={state} onToken={setProof} />
      <Button type="submit" className="auth-cta w-full" disabled={isPending || (needsCheck && !proof)}>
        {isPending ? 'Giriş yapılıyor...' : 'Giriş Yap'}
      </Button>
    </form>
  );
}
