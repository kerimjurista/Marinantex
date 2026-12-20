'use client';
import { BotCheck, needsCheck } from './bot-check';

import { useActionState, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Route } from 'next';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { signupAction } from '@/app/(auth)/actions';
import type { ActionResult } from '@/types';

const initialState: ActionResult<{ redirectTo: string }> = {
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
  const [localError, setLocalError] = useState<string | null>(null);

  const normalizedPrefilledUsername = (prefilledUsername ?? '').trim().toLowerCase();
  const hasPrefilledUsername = normalizedPrefilledUsername.length > 0;
  const passwordStrength = useMemo(() => getPasswordStrength(password), [password]);

  useEffect(() => {
    if (state.success && state.data?.redirectTo) {
      router.push(state.data.redirectTo as Route);
      router.refresh();
    }
  }, [router, state]);

  return (
    <form
      action={formAction}
      className="space-y-3"
      onSubmit={(event) => {
        setLocalError(null);

        const formData = new FormData(event.currentTarget);
        const phoneValue = String(formData.get('phone') ?? '');
        if (!PHONE_PATTERN.test(phoneValue)) {
          event.preventDefault();
          setLocalError('Telefon alanını +90 5XX XXX XX XX formatında girin.');
          return;
        }
        const phoneDigits = phoneValue.replace(/\D/g, '');
        if (phoneDigits.length < 10) {
          event.preventDefault();
          setLocalError('Telefon numarası en az 10 rakam içermelidir.');
          return;
        }

        if (password !== confirmPassword) {
          event.preventDefault();
          setLocalError('Şifre tekrarı uyuşmuyor.');
        }
      }}
    >
      <Input
        name="fullName"
        placeholder="Ad Soyad"
        required
        minLength={2}
        maxLength={120}
        defaultValue={prefilledFullName ?? ''}
      />
      <Input
        name="email"
        type="email"
        placeholder="E-posta"
        required
        defaultValue={prefilledEmail ?? ''}
        readOnly={Boolean(prefilledEmail)}
      />
      {prefilledEmail ? <p className="text-xs text-[var(--main-muted,var(--secondary))]">Davet e-postası otomatik dolduruldu.</p> : null}
      <Input
        name="username"
        placeholder="Kullanıcı adı (opsiyonel)"
        minLength={3}
        maxLength={40}
        pattern={USERNAME_PATTERN.source}
        defaultValue={normalizedPrefilledUsername}
        readOnly={hasPrefilledUsername}
      />
      {hasPrefilledUsername ? <p className="text-xs text-[var(--main-muted,var(--secondary))]">Davet kullanıcı adı otomatik dolduruldu.</p> : null}
      <Input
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
      <p className="text-xs text-[var(--main-muted,var(--secondary))]">Doğrulama ve dosya iletişimi için telefon alanı zorunludur.</p>
      <Input
        name="password"
        type="password"
        placeholder="Şifre"
        required
        minLength={8}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      {password.length > 0 ? <p className={`text-xs ${passwordStrength.tone}`}>{passwordStrength.label}</p> : null}
      <Input
        name="confirmPassword"
        type="password"
        placeholder="Şifre (tekrar)"
        required
        minLength={8}
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
      />
      <input type="hidden" name="inviteToken" value={inviteToken} />

      {localError ? <p className="text-sm text-[var(--warning)]">{localError}</p> : null}
      {state.error ? <p className="text-sm text-[var(--warning)]">{state.error}</p> : null}

      <div className="flex flex-wrap items-center gap-3">
        {needsCheck && (
          <div className="min-w-0 flex-[1_1_300px]">
            <BotCheck action="signup" cycle={state} onToken={setProof} />
          </div>
        )}
        <Button type="submit" className="auth-cta flex-[1_0_6rem]" disabled={isPending || (needsCheck && !proof)}>
          {isPending ? 'Kaydediliyor…' : 'Kayıt Ol'}
        </Button>
      </div>
    </form>
  );
}
