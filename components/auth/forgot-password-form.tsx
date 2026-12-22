'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { BotCheck, needsCheck } from './bot-check';
import { Input } from '@/components/ui/input';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';

interface ForgotPasswordFormProps {
  expectedRole?: 'lawyer' | 'assistant' | 'client';
  nextPath?: string;
  initialEmail?: string;
}

function isSafeNext(nextPath: string | undefined): nextPath is string {
  if (!nextPath) {
    return false;
  }

  return nextPath.startsWith('/') && !nextPath.startsWith('//') && !nextPath.startsWith('/api');
}

export function ForgotPasswordForm({ expectedRole, nextPath, initialEmail = '' }: ForgotPasswordFormProps) {
  const [proof,setProof]=useState('');
  const [email, setEmail] = useState(initialEmail);
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [formStartedAt] = useState(() => Date.now());
  const safeNext = useMemo(() => (isSafeNext(nextPath) ? nextPath : ''), [nextPath]);

  const loginHref = useMemo(() => {
    const query: Record<string, string> = {
      switch: '1',
    };

    if (expectedRole) {
      query.as = expectedRole;
    }
    if (safeNext) {
      query.next = safeNext;
    }

    return {
      pathname: '/login',
      query,
    };
  }, [expectedRole, safeNext]);

  const problems = useFieldErrors();
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setIsPending(true);

    try {
      const normalizedEmail = email.trim().toLowerCase();
      if (problems.check({ email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) && 'Geçerli bir e-posta adresi girin.' })) return;

      const submittedForm = new FormData(event.currentTarget);
      const turnstileToken = String(submittedForm.get('cf-turnstile-response') ?? '').trim();
      const honeypotValue = String(submittedForm.get('website') ?? '');

      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: normalizedEmail,
          expectedRole,
          nextPath: safeNext || undefined,
          honeypot: honeypotValue,
          formStartedAt,
          turnstileToken: turnstileToken || undefined,
        }),
      });

      const payload = (await response.json().catch(() => null)) as { success?: boolean; error?: string; message?: string } | null;
      if (response.status === 429) {
        setMessage(payload?.error ?? 'Kısa sürede çok fazla istek gönderildi. Lütfen daha sonra tekrar deneyin.');
        return;
      }

      if (!response.ok) {
        setMessage(payload?.error ?? 'Bağlantı gönderilemedi. Lütfen tekrar deneyin.');
        return;
      }

      setMessage(payload?.message ?? 'Eğer bu e-posta kayıtlıysa şifre sıfırlama bağlantısı gönderildi.');
    } catch {
      setMessage('Bağlantı gönderilemedi. Lütfen tekrar deneyin.');
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-3">

      <Input aria-label="Kayıtlı e-posta adresiniz" {...problems.field('email')}
        name="email"
        type="email"
        placeholder="Kayıtlı e-posta adresiniz"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        required
      />
      {problems.message('email')}
      <BotCheck action="recovery" cycle={isPending} onToken={setProof} />
      <Input
        name="website"
        type="text"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="pointer-events-none absolute -left-[9999px] top-auto h-0 w-0 border-0 p-0 opacity-0"
      />
      {message ? <p role="status" className="text-sm text-[var(--main-muted,var(--secondary))]">{message}</p> : null}
      <Button type="submit" className="auth-cta w-full" disabled={isPending || (needsCheck && !proof)}>
        {isPending ? 'Gönderiliyor...' : 'Şifre Sıfırlama Linki Gönder'}
      </Button>
      <p className="text-xs text-[var(--main-muted,var(--secondary))]">
        E-postadaki bağlantıdan yeni şifrenizi oluşturabilirsiniz.
      </p>
      <Link href={loginHref} className="inline-flex text-sm font-medium text-[var(--primary)] hover:underline">
        Giriş ekranına dön
      </Link>
    </form>
  );
}
