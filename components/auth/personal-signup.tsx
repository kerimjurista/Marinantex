'use client';

import { useState } from 'react';
import Image from 'next/image';
import { BotCheck, needsCheck } from './bot-check';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useEarlyText } from '@/lib/auth/use-early-text';
import { useFieldErrors } from '@/components/ui/field-errors';
import { joinPersonal } from '@/app/(auth)/actions';

export function PersonalSignup({ next }: { next: string }) {
  const problems = useFieldErrors();
  const [email, setEmail] = useState('');
  useEarlyText('email', setEmail);
  const [proof, setProof] = useState('');
  const [busy, setBusy] = useState(false);
  const [cycle, setCycle] = useState(0);
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const disabled = busy || (needsCheck && !proof);
  async function join(method: 'email' | 'google') {
    if (busy || (method === 'email' && disabled)) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await joinPersonal(method, email.trim(), proof, next);
      if (result.kind === 'oauth') {
        window.location.assign(result.url);
        return;
      }
      if (result.kind === 'sent') {
        setSent(true);
        return;
      }
      setMessage(result.message);
    } catch {
      setMessage('Bağlantı kurulamadı. Lütfen yeniden deneyin.');
    } finally {
      setProof('');
      setCycle((n) => n + 1);
      setBusy(false);
    }
  }
  if (sent)
    return (
      <div className="space-y-3" role="status">
        <p className="font-semibold">E-postanızı kontrol edin</p>
        <p className="text-sm">
          {email} adresine gönderilen bağlantıyı bu tarayıcıda açın. Mevcut hesabınız varsa aynı hesapla devam
          edersiniz.
        </p>
        <button type="button" className="text-sm underline" onClick={() => setSent(false)}>
          Başka bir adres kullan
        </button>
      </div>
    );
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (problems.check({ email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && 'Geçerli bir e-posta adresi girin.' })) return;
        void join('email');
      }}
    >
      <label className="block text-sm font-medium">
        E-posta adresi
        <Input
          className="mt-1"
          name="email"
          {...problems.field('email')}
          autoComplete="email"
          type="email"
          required
          maxLength={254}
          value={email}
          disabled={busy}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="ad@ornek.com"
        />
      </label>
      {problems.message('email')}
      {needsCheck && (
        <div>
          {!proof && <p className="mb-2 text-sm" role="status">E-postayla devam etmek için doğrulamayı tamamlayın.</p>}
          <BotCheck action="signup" onToken={setProof} cycle={cycle} />
        </div>
      )}
      <Button type="submit" className="auth-cta w-full" disabled={disabled}>
        {busy ? 'Bekleyin…' : 'Üye ol'}
      </Button>
      {message && (
        <p role="alert" className="field-error text-sm">
          {message}
        </p>
      )}
      <div className="text-center text-xs">veya</div>
      <Button
        type="button"
        variant="outline"
        className="auth-alt-cta w-full"
        disabled={busy}
        onClick={() => void join('google')}
      >
        <Image src="/brand/google-g-logo.png" alt="" width={20} height={20} />
        Google ile devam et
      </Button>
    </form>
  );
}
