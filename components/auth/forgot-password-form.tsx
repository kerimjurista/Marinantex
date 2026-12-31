'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { BotCheck, needsCheck } from './bot-check';
import { Input } from '@/components/ui/input';
import { safeNext } from '@/lib/auth/next-path';
import { requestPasswordReset } from '@/app/(auth)/actions';
import { useEarlyText } from '@/lib/auth/use-early-text';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';

interface ForgotPasswordFormProps {
  expectedRole?: 'lawyer' | 'assistant' | 'client';
  nextPath?: string;
  initialEmail?: string;
}

export function ForgotPasswordForm({ expectedRole, nextPath, initialEmail = '' }: ForgotPasswordFormProps) {
  const [proof,setProof]=useState('');
  const [email, setEmail] = useState(initialEmail);
  useEarlyText('email', setEmail);
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [formStartedAt] = useState(() => Date.now());
  const target = useMemo(() => safeNext(nextPath) ?? '', [nextPath]);

  const loginHref = useMemo(() => {
    const query: Record<string, string> = {
      switch: '1',
    };

    if (expectedRole) {
      query.as = expectedRole;
    }
    if (target) {
      query.next = target;
    }

    return {
      pathname: '/login',
      query,
    };
  }, [expectedRole, target]);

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

      const payload = await requestPasswordReset({
        email: normalizedEmail,
        expectedRole,
        nextPath: target || undefined,
        honeypot: honeypotValue,
        formStartedAt,
        turnstileToken: turnstileToken || undefined,
      });

      if (!payload.success) {
        setMessage(payload.error ?? 'Bağlantı gönderilemedi. Lütfen tekrar deneyin.');
        return;
      }

      setMessage(payload.message ?? 'Eğer bu e-posta kayıtlıysa şifre sıfırlama bağlantısı gönderildi.');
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
