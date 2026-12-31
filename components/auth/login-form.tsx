'use client';
import { BotCheck, useBotGate } from './bot-check';
import { RememberMe, type RememberChoice } from './remember-me';

import { useActionState, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Route } from 'next';
import { Input } from '@/components/ui/input';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { loginAction } from '@/app/(auth)/actions';
import type { ActionResult } from '@/types';

interface LoginFormProps extends RememberChoice {
  nextPath?: string;
  email: string;
  onEmail: (value: string) => void;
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

export function LoginForm({ nextPath, email: emailValue, onEmail, remember, onRemember }: LoginFormProps) {
  const gate = useBotGate();
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(loginAction, initialState);
  const submittedCredentialsRef = useRef<{ email: string; password: string } | null>(null);
  const redirectedRef = useRef(false);
  const [passwordValue, setPasswordValue] = useState('');
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const problems = useFieldErrors();
  // Sunucu hatası bilgilerle ilgiliyse iki alana da bağlanır ve odak e-postaya döner.
  const wrongLogin = /şifre/i.test(state.error ?? '');
  const field = (name: string) => {
    const own = problems.field(name);
    return !own['aria-invalid'] && wrongLogin && !isPending
      ? { ...own, 'aria-invalid': true, 'aria-describedby': 'login-error' }
      : own;
  };
  useEffect(() => {
    if (/şifre/i.test(state.error ?? '')) document.querySelector<HTMLElement>('form [name="email"]')?.focus();
  }, [state]);

  // Sayfa hazır olmadan yazılan veya tarayıcının doldurduğu bilgi ilk çizimde silinmesin.
  const { form } = gate;
  useLayoutEffect(() => {
    const typed = (name: string) => form.current?.querySelector<HTMLInputElement>(`[name="${name}"]`)?.value;
    const email = typed('email');
    const password = typed('password');
    if (email) onEmail(email);
    if (password) setPasswordValue(password);
  }, [form, onEmail]);
  // Giriş başarılıysa yeni sayfa açılana kadar düğme kilitli kalır.
  const busy = isPending || state.success;

  const forgotPasswordHref = (nextPath ? `/forgot-password?next=${encodeURIComponent(nextPath)}` : '/forgot-password') as Route;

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
      ref={gate.form}
      action={formAction}
      noValidate
      className="grid gap-4"
      onChange={gate.cancel}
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
        if (gate.hold(event)) return;
        submittedCredentialsRef.current = { email, password };
      }}
    >
      <div>
        <label htmlFor="login-email" className="mb-1.5 block text-sm font-semibold">E-posta</label>
        <Input
          id="login-email"
          name="email"
          {...field('email')}
          type="email"
          autoComplete="username"
          value={emailValue}
          onChange={(event) => onEmail(event.target.value)}
          required
        />
        {problems.message('email')}
      </div>
      <div className="relative">
        <label htmlFor="login-password" className="mb-1.5 block text-sm font-semibold">Şifre</label>
        <div className="relative">
          <Input
            name="password"
            {...field('password')}
            id="login-password"
            autoComplete="current-password"
            type={isPasswordVisible ? 'text' : 'password'}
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
            aria-label={isPasswordVisible ? 'Şifreyi gizle' : 'Şifreyi göster'}
            className="absolute inset-y-1 right-1 rounded-md px-3 text-sm font-semibold hover:underline"
          >
            {isPasswordVisible ? 'Gizle' : 'Göster'}
          </button>
        </div>
        {problems.message('password')}
        {capsLockOn ? (
          <p className="mt-1 text-sm text-[var(--warning)]">Caps Lock açık olabilir, şifrenizi kontrol edin.</p>
        ) : null}
        {/* Etiketle aynı satırda görünür; klavyede şifreden sonra gelir. */}
        <Link href={forgotPasswordHref} className="absolute -top-1 right-0 py-1 text-sm underline underline-offset-4">
          Şifremi unuttum
        </Link>
      </div>
      <RememberMe remember={remember} onRemember={onRemember} />
      <input type="hidden" name="nextPath" value={nextPath ?? ''} />

      {state.error ? (
        <p id="login-error" role="alert" className="field-error text-sm">
          {state.error}
        </p>
      ) : null}
      {/* Görünmeyen güvenlik kutusu düğmenin üstünde boşluk bırakmasın. */}
      <div>
        <BotCheck action="login" cycle={state} onToken={gate.setProof} />
        {gate.message}
        <Button type="submit" className="auth-cta w-full" disabled={busy || gate.waiting}>
          {busy ? 'Giriş yapılıyor…' : gate.waiting ? 'Güvenlik kontrolü yapılıyor…' : 'Giriş yap'}
        </Button>
      </div>
    </form>
  );
}
