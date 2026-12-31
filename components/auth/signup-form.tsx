'use client';
import { BotCheck, needsCheck } from './bot-check';

import { useActionState, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Route } from 'next';
import { Input } from '@/components/ui/input';
import { useEarlyText } from '@/lib/auth/use-early-text';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { signupAction } from '@/app/(auth)/actions';
import type { ActionResult } from '@/types';

const initialState: ActionResult<{ redirectTo: string } | { notice: string }> = {
  success: false,
};

const USERNAME_PATTERN = /^[a-z0-9._]+$/;
const PHONE_PATTERN = /^[+0-9()\-\s]{10,40}$/;

function getPasswordStrength(password: string): { label: string; tone: string } {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-ZÇĞİÖŞÜ]/.test(password)) score += 1;
  if (/[a-zçğıöşü]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9çğıöşüÇĞİÖŞÜ]/.test(password)) score += 1;

  if (score <= 2) {
    return { label: 'Şifre gücü: Zayıf', tone: 'text-[var(--warning)]' };
  }
  if (score === 3 || score === 4) {
    return { label: 'Şifre gücü: Orta', tone: 'text-[var(--accent)]' };
  }
  return { label: 'Şifre gücü: Güçlü', tone: 'text-[var(--success)]' };
}

interface SignupFormProps {
  inviteToken: string;
  prefilledEmail?: string;
  prefilledFullName?: string;
  prefilledUsername?: string;
}

export function SignupForm({ inviteToken, prefilledEmail, prefilledFullName, prefilledUsername }: SignupFormProps) {
  const [proof,setProof] = useState('');
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(signupAction, initialState);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  useEarlyText('password', setPassword);
  useEarlyText('confirmPassword', setConfirmPassword);
  const problems = useFieldErrors();

  const normalizedPrefilledUsername = (prefilledUsername ?? '').trim().toLowerCase();
  const hasPrefilledUsername = normalizedPrefilledUsername.length > 0;
  const passwordStrength = useMemo(() => getPasswordStrength(password), [password]);

  useEffect(() => {
    if (state.success && state.data && 'redirectTo' in state.data) {
      router.push(state.data.redirectTo as Route);
      router.refresh();
    }
  }, [router, state]);

  if (state.success && state.data && 'notice' in state.data)
    return <p role="status" className="text-sm">{state.data.notice}</p>;

  return (
    <form
      action={formAction}
      noValidate
      className="space-y-3"
      onSubmit={(event) => {
        const formData = new FormData(event.currentTarget);
        const phoneValue = String(formData.get('phone') ?? '');
        const username = String(formData.get('username') ?? '');
        if (
          problems.check({
            fullName: String(formData.get('fullName') ?? '').trim().length < 2 && 'Ad soyad en az 2 karakter olmalı.',
            email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(formData.get('email') ?? '').trim()) && 'Geçerli bir e-posta adresi girin.',
            username:
              username && (username.length < 3 || !USERNAME_PATTERN.test(username)) &&
              'Kullanıcı adı en az 3 karakter olmalı; yalnızca a-z, 0-9, nokta ve alt çizgi içerebilir.',
            phone: !PHONE_PATTERN.test(phoneValue)
              ? 'Telefon alanını +90 5XX XXX XX XX formatında girin.'
              : phoneValue.replace(/\D/g, '').length < 10 && 'Telefon numarası en az 10 rakam içermelidir.',
            password: password.length < 8 && 'Şifre en az 8 karakter olmalıdır.',
            confirm: password !== confirmPassword && 'Şifre tekrarı uyuşmuyor.',
          })
        ) event.preventDefault();
      }}
    >
      <Input aria-label="Ad Soyad" {...problems.field('fullName')}
        name="fullName"
        placeholder="Ad Soyad"
        required
        minLength={2}
        maxLength={120}
        defaultValue={prefilledFullName ?? ''}
      />
      {problems.message('fullName')}
      <Input aria-label="E-posta" {...problems.field('email')}
        name="email"
        type="email"
        placeholder="E-posta"
        required
        defaultValue={prefilledEmail ?? ''}
        readOnly={Boolean(prefilledEmail)}
      />
      {problems.message('email')}
      {prefilledEmail ? <p className="text-xs text-[var(--main-muted,var(--secondary))]">Davet e-postası otomatik dolduruldu.</p> : null}
      <Input aria-label="Kullanıcı adı" {...problems.field('username')}
        name="username"
        placeholder="Kullanıcı adı (opsiyonel)"
        minLength={3}
        maxLength={40}
        pattern={USERNAME_PATTERN.source}
        defaultValue={normalizedPrefilledUsername}
        readOnly={hasPrefilledUsername}
      />
      {problems.message('username')}
      {hasPrefilledUsername ? <p className="text-xs text-[var(--main-muted,var(--secondary))]">Davet kullanıcı adı otomatik dolduruldu.</p> : null}
      <Input aria-label="Telefon" {...problems.field('phone')}
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="Telefon (örn: +90 5XX XXX XX XX)"
        pattern={PHONE_PATTERN.source}
        required
        minLength={10}
        maxLength={40}
      />
      {problems.message('phone')}
      <p className="text-xs text-[var(--main-muted,var(--secondary))]">Doğrulama ve dosya iletişimi için telefon alanı zorunludur.</p>
      <Input aria-label="Şifre" {...problems.field('password')}
        name="password"
        type="password"
        placeholder="Şifre"
        required
        minLength={8}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      {problems.message('password')}
      {password.length > 0 ? <p className={`text-xs ${passwordStrength.tone}`}>{passwordStrength.label}</p> : null}
      <Input aria-label="Şifre (tekrar)" {...problems.field('confirm')}
        name="confirmPassword"
        type="password"
        placeholder="Şifre (tekrar)"
        required
        minLength={8}
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
      />
      {problems.message('confirm')}
      <input type="hidden" name="inviteToken" value={inviteToken} />

      {state.error ? <p role="alert" className="field-error text-sm">{state.error}</p> : null}

      <BotCheck action="signup" cycle={state} onToken={setProof} />
      <Button type="submit" className="auth-cta w-full" disabled={isPending || (needsCheck && !proof)}>
        {isPending ? 'Kaydediliyor…' : 'Kayıt Ol'}
      </Button>
    </form>
  );
}
