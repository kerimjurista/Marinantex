'use client';

import { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { BotCheck, needsCheck } from './bot-check';
import { requestLoginLink } from '@/app/(auth)/actions';

interface MagicLinkFormProps {
  nextPath?: string;
}

function isSafeNext(nextPath: string | undefined): nextPath is string {
  if (!nextPath) {
    return false;
  }

  return nextPath.startsWith('/') && !nextPath.startsWith('//') && !nextPath.startsWith('/api');
}

export function MagicLinkForm({ nextPath }: MagicLinkFormProps) {
  const [proof, setProof] = useState('');
  const [email, setEmail] = useState('');
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const safeNext = useMemo(() => (isSafeNext(nextPath) ? nextPath : ''), [nextPath]);

  const problems = useFieldErrors();
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    if (problems.check({ email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && 'Geçerli bir e-posta adresi girin.' })) return;
    setIsPending(true);

    try {
      if (!(await requestLoginLink(email.trim().toLowerCase(), safeNext, proof))) {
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
    <form noValidate onSubmit={handleSubmit} className="space-y-3">
      <Input aria-label="E-posta" {...problems.field('email')}
        name="email"
        type="email"
        placeholder="E-posta"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
      />
      {problems.message('email')}
      {message ? <p role="status" className="text-sm text-[var(--main-muted,var(--secondary))]">{message}</p> : null}
      <BotCheck action="magic" cycle={isPending} onToken={setProof} />
      <Button type="submit" className="w-full" disabled={isPending || (needsCheck && !proof)}>
        {isPending ? 'Bağlantı gönderiliyor...' : 'Giriş bağlantısı gönder'}
      </Button>
      <p className="text-xs text-[var(--main-muted,var(--secondary))]">
        Mevcut hesabınızın e-posta adresini kullanın.
      </p>
    </form>
  );
}
