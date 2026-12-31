'use client';

import { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { safeNext } from '@/lib/auth/next-path';
import { rememberInBrowser } from '@/lib/auth/remember';
import { BotCheck, useBotGate } from './bot-check';
import { RememberMe, type RememberChoice } from './remember-me';
import { requestLoginLink } from '@/app/(auth)/actions';

interface MagicLinkFormProps extends RememberChoice {
  nextPath?: string;
  email: string;
  onEmail: (value: string) => void;
}

export function MagicLinkForm({ nextPath, email, onEmail, remember, onRemember }: MagicLinkFormProps) {
  const gate = useBotGate();
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);

  const target = useMemo(() => safeNext(nextPath) ?? '', [nextPath]);

  const problems = useFieldErrors();
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    if (problems.check({ email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && 'Geçerli bir e-posta adresi girin.' })) return;
    if (gate.hold(event)) return;
    setIsPending(true);
    rememberInBrowser(remember);

    try {
      if (!(await requestLoginLink(email.trim().toLowerCase(), target, gate.proof))) {
        setMessage({ text: 'Bağlantı gönderilemedi. Birkaç dakika sonra tekrar deneyin.', failed: true });
        return;
      }

      setMessage({
        text: 'Bu e-postayla bir hesap varsa giriş bağlantısı gönderildi. Birkaç dakika içinde gelmezse istenmeyen klasörüne bakın.',
        failed: false,
      });
    } catch {
      setMessage({ text: 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.', failed: true });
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
      <RememberMe remember={remember} onRemember={onRemember} />
      {message ? (
        <p role={message.failed ? 'alert' : 'status'} className={message.failed ? 'field-error text-sm' : 'text-sm text-[var(--main-muted,var(--secondary))]'}>
          {message.text}
        </p>
      ) : null}
      <BotCheck action="magic" cycle={isPending} onToken={gate.setProof} />
      {gate.message}
      <Button type="submit" className="auth-cta w-full" disabled={isPending || gate.waiting}>
        {isPending ? 'Bağlantı gönderiliyor…' : gate.waiting ? 'Güvenlik kontrolü yapılıyor…' : 'Giriş bağlantısı gönder'}
      </Button>
    </form>
  );
}
