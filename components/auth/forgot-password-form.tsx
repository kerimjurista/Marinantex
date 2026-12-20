'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { BotCheck, needsCheck } from './bot-check';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

interface ForgotPasswordFormProps {
  humanA: number;
  humanB: number;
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

export function ForgotPasswordForm({ humanA, humanB, expectedRole, nextPath, initialEmail = '' }: ForgotPasswordFormProps) {
  const [proof,setProof]=useState('');
  const [email, setEmail] = useState(initialEmail);
  const [humanAnswer, setHumanAnswer] = useState('');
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

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setIsPending(true);

    try {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail) {
        setMessage('Lütfen geçerli bir e-posta adresi girin.');
        return;
      }

      const numericHumanAnswer = Number.parseInt(humanAnswer.trim(), 10);
      if (!Number.isFinite(numericHumanAnswer)) {
        setMessage('İnsan doğrulaması için güvenlik sorusunu yanıtlayın.');
        return;
      }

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
          humanA,
          humanB,
          humanAnswer: numericHumanAnswer,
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
    <form onSubmit={handleSubmit} className="space-y-3">

      <Input
        name="email"
        type="email"
        placeholder="Kayıtlı e-posta adresiniz"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        required
      />
      <div className="space-y-2">
        <label className="block text-xs font-medium text-[var(--main-muted,var(--secondary))]">
          İnsan doğrulaması: {humanA} + {humanB} = ?
        </label>
        <Input
          name="humanAnswer"
          inputMode="numeric"
          pattern="[0-9]*"
          placeholder="Sonucu girin"
          value={humanAnswer}
          onChange={(event) => setHumanAnswer(event.target.value)}
          required
        />
      </div>
      <BotCheck action="recovery" cycle={isPending} onToken={setProof} />
      <Input
        name="website"
        type="text"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="pointer-events-none absolute -left-[9999px] top-auto h-0 w-0 border-0 p-0 opacity-0"
      />
      {message ? <p className="text-sm text-[var(--main-muted,var(--secondary))]">{message}</p> : null}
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
