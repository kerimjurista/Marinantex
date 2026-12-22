'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useFieldErrors } from '@/components/ui/field-errors';

export function PortalOtpGate() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeSearchParams = searchParams ?? new URLSearchParams();
  const nextPath = safeSearchParams.get('next') ?? '/portal';
  const [sessionId, setSessionId] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const problems = useFieldErrors();

  async function sendOtp() {
    setMessage(null);
    const response = await fetch('/api/portal/otp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    if (!response.ok) {
      setMessage('OTP gönderimi başarısız.');
      return;
    }

    const data = (await response.json()) as { sessionId: string };
    setSessionId(data.sessionId);
    setMessage('OTP gönderildi.');
  }

  async function verifyOtp() {
    setMessage(null);
    if (
      problems.check({
        session: !sessionId.trim() && 'Önce “OTP Gönder” ile kod isteyin.',
        code: !/^\d{6}$/.test(code.trim()) && '6 haneli kodu yazın.',
      })
    )
      return;
    const response = await fetch('/api/portal/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, code }),
    });

    if (!response.ok) {
      problems.check({ code: 'Kod doğrulanamadı. Kodu kontrol edip tekrar deneyin.' });
      return;
    }

    setMessage('Doğrulama başarılı, portala yönlendiriliyorsunuz...');
    router.push(nextPath as Route);
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Portal Güvenlik Doğrulaması (2FA)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button type="button" onClick={sendOtp}>
          OTP Gönder
        </Button>

        <Input aria-label="Oturum kimliği" {...problems.field('session')} value={sessionId} onChange={(e) => setSessionId(e.target.value)} placeholder="Session ID" />
        {problems.message('session')}
        <Input aria-label="6 haneli kod" inputMode="numeric" autoComplete="one-time-code" {...problems.field('code')} value={code} onChange={(e) => setCode(e.target.value)} placeholder="6 haneli kod" maxLength={6} />
        {problems.message('code')}
        <Button type="button" variant="outline" onClick={verifyOtp}>
          OTP Doğrula
        </Button>

        {message ? <p role="status" className="text-sm text-slate-700">{message}</p> : null}
      </CardContent>
    </Card>
  );
}
