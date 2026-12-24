'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Route } from 'next';
import { Input } from '@/components/ui/input';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { passwordErrorMessage, recoverySession } from '@/lib/auth/messages';
import { createClient as createSupabaseClient } from '@/utils/supabase/client';

interface ResetPasswordFormProps {
  expectedRole?: 'lawyer' | 'assistant' | 'client';
  nextPath?: string;
}

function isSafeNext(nextPath: string | undefined): nextPath is string {
  if (!nextPath) {
    return false;
  }

  return nextPath.startsWith('/') && !nextPath.startsWith('//') && !nextPath.startsWith('/api');
}

function getPasswordStrength(password: string): { label: string; tone: string } {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-ZÇĞİÖŞÜ]/.test(password)) score += 1;
  if (/[a-zçğıöşü]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9çğıöşüÇĞİÖŞÜ]/.test(password)) score += 1;

  if (score <= 2) return { label: 'Şifre gücü: Zayıf', tone: 'text-[var(--warning)]' };
  if (score <= 4) return { label: 'Şifre gücü: Orta', tone: 'text-[var(--accent)]' };
  return { label: 'Şifre gücü: Güçlü', tone: 'text-[var(--success)]' };
}

export function ResetPasswordForm({ expectedRole, nextPath }: ResetPasswordFormProps) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [capsLockOn, setCapsLockOn] = useState(false);

  const safeNext = useMemo(() => (isSafeNext(nextPath) ? nextPath : ''), [nextPath]);

  const loginHref = useMemo<Route>(() => {
    const params = new URLSearchParams();
    params.set('switch', '1');
    if (expectedRole) {
      params.set('as', expectedRole);
    }
    if (safeNext) {
      params.set('next', safeNext);
    }

    return `/login?${params.toString()}` as Route;
  }, [expectedRole, safeNext]);
  const passwordStrength = useMemo(() => getPasswordStrength(password), [password]);

  useEffect(() => {
    const recovery = recoverySession(window.location.hash);
    // Tek kullanımlık anahtarlar adres çubuğunda ve geçmişte kalmaz.
    if (recovery) window.history.replaceState(null, '', window.location.pathname + window.location.search);
    const supabase = createSupabaseClient();
    let isMounted = true;
    // Bağlantı işlenene kadar tarayıcıdaki başka oturumun şifresi değiştirilemez.
    let settled = !recovery;

    void (recovery ? supabase.auth.setSession(recovery) : supabase.auth.getSession())
      .then(({ data }) => {
        settled = true;
        if (isMounted) {
          setHasSession(Boolean(data.session));
        }
      })
      .catch(() => {
        if (isMounted) {
          setHasSession(false);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isMounted || !settled) return;
      setHasSession(Boolean(session));
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const problems = useFieldErrors();
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);

    if (
      problems.check({
        password: password.length < 8 && 'Şifre en az 8 karakter olmalıdır.',
        confirm: password !== confirmPassword && 'Şifre tekrarı uyuşmuyor.',
      })
    ) return;

    setIsPending(true);

    try {
      const supabase = createSupabaseClient();
      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        setMessage(passwordErrorMessage(error.code));
        return;
      }

      setMessage('Şifreniz güncellendi. Giriş ekranına yönlendiriliyorsunuz...');
      setTimeout(() => {
        router.push(loginHref);
        router.refresh();
      }, 900);
    } catch {
      setMessage('Şifre güncellenemedi. Lütfen tekrar deneyin.');
    } finally {
      setIsPending(false);
    }
  }

  if (hasSession === false) {
    return (
      <div className="space-y-3">
        <p className="rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),transparent_6%)] p-3 text-sm text-[var(--main-muted,var(--secondary))]">
          Şifre yenileme bağlantısı geçersiz veya süresi dolmuş olabilir. E-postadaki yeni bağlantı ile tekrar deneyin.
        </p>
        <Link href="/forgot-password" className="inline-flex text-sm font-medium text-[var(--primary)] hover:underline">
          Yeni şifre bağlantısı iste
        </Link>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-3">
      <Input aria-label="Yeni şifre" {...problems.field('password')}
        name="password"
        type="password"
        placeholder="Yeni şifre"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        onKeyUp={(event) => setCapsLockOn(event.getModifierState('CapsLock'))}
        onKeyDown={(event) => setCapsLockOn(event.getModifierState('CapsLock'))}
        minLength={8}
        required
      />
      {problems.message('password')}
      {password.length > 0 ? <p className={`text-xs ${passwordStrength.tone}`}>{passwordStrength.label}</p> : null}
      <Input aria-label="Yeni şifre (tekrar)" {...problems.field('confirm')}
        name="confirmPassword"
        type="password"
        placeholder="Yeni şifre (tekrar)"
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
        onKeyUp={(event) => setCapsLockOn(event.getModifierState('CapsLock'))}
        onKeyDown={(event) => setCapsLockOn(event.getModifierState('CapsLock'))}
        minLength={8}
        required
      />
      {problems.message('confirm')}
      {capsLockOn ? <p className="text-xs text-[var(--warning)]">Caps Lock açık olabilir, şifrenizi kontrol edin.</p> : null}
      {message ? <p role="status" className="text-sm text-[var(--main-muted,var(--secondary))]">{message}</p> : null}
      <Button type="submit" className="auth-cta w-full" disabled={isPending || hasSession === null}>
        {isPending ? 'Güncelleniyor...' : 'Şifreyi Güncelle'}
      </Button>
      <Link href={loginHref} className="inline-flex text-sm font-medium text-[var(--primary)] hover:underline">
        Giriş ekranına dön
      </Link>
    </form>
  );
}
