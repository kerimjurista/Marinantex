'use client';

import { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { BotCheck, useBotGate } from './bot-check';
import { requestLoginLink } from '@/app/(auth)/actions';

interface MagicLinkFormProps {
  nextPath?: string;
  email: string;
  onEmail: (value: string) => void;
}

function isSafeNext(nextPath: string | undefined): nextPath is string {
  if (!nextPath) {
    return false;
  }

  return nextPath.startsWith('/') && !nextPath.startsWith('//') && !nextPath.startsWith('/api');
}

export function MagicLinkForm({ nextPath, email, onEmail }: MagicLinkFormProps) {
  const gate = useBotGate();
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const safeNext = useMemo(() => (isSafeNext(nextPath) ? nextPath : ''), [nextPath]);

  const problems = useFieldErrors();
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    if (problems.check({ email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && 'Geçerli bir e-posta adresi girin.' })) return;
    if (gate.hold(event)) return;
    setIsPending(true);

    try {
      if (!(await requestLoginLink(email.trim().toLowerCase(), safeNext, gate.proof))) {
        setMessage('Güvenlik kontrolü veya istek sınırı nedeniyle bağlantı gönderilemedi. Tekrar deneyin.');
        return;
      }

      setMessage('Eğer hesabınız mevcutsa giriş bağlantısı e-posta adresinize gönderildi.');
    } catch {
      setMessage('Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.');
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form ref={gate.form} noValidate onSubmit={handleSubmit} onChange={gate.cancel} className="space-y-4">
      <div>
        <label htmlFor="link-email" className="mb-1.5 block text-sm font-semibold">E-posta</label>
        <Input id="link-email" {...problems.field('email')}
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => onEmail(e.target.value)}
          required
        />
        {problems.message('email')}
      </div>
      {message ? <p role="status" className="text-sm text-[var(--main-muted,var(--secondary))]">{message}</p> : null}
      <BotCheck action="magic" cycle={isPending} onToken={gate.setProof} />
      {gate.message}
      <Button type="submit" className="auth-cta w-full" disabled={isPending || gate.waiting}>
        {isPending ? 'Bağlantı gönderiliyor…' : gate.waiting ? 'Güvenlik kontrolü yapılıyor…' : 'Giriş bağlantısı gönder'}
      </Button>
    </form>
  );
}
