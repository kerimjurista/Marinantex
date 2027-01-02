'use client';

import { useRef, useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';

const button = 'inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--on-primary,#fff)] disabled:opacity-60';

export function SiteGate({ signedIn }: { signedIn: boolean }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function enter(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!code.trim()) { setError('Parolayı yazın.'); input.current?.focus(); return; }
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/site/giris', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
      // Tam yenileme: önceden alınmış kilitli sayfalar da düşer.
      if (response.ok) return location.reload();
      setError(((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Parola denetlenemedi. Tekrar deneyin.');
    } catch {
      setError('Bağlantı kurulamadı. Tekrar deneyin.');
    }
    setBusy(false);
    input.current?.select();
  }
  return (
    <section className="mx-auto mt-6 w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-sm sm:mt-16 sm:p-8">
      <Lock size={28} aria-hidden className="text-[var(--primary)]" />
      <h1 className="mt-4 text-xl font-semibold">Web sitem <small className="ml-1 rounded border px-1.5 align-middle text-xs font-medium">Beta</small></h1>
      <p className="mt-2 text-sm">Bu bölüm henüz deneniyor ve şimdilik parolayla açılıyor.</p>
      {signedIn ? (
        <form onSubmit={enter} className="mt-5 space-y-3" noValidate>
          <label htmlFor="site-parola" className="block text-sm font-medium">Parola</label>
          <input ref={input} id="site-parola" type="password" autoComplete="off" maxLength={60} value={code} onChange={(event) => setCode(event.target.value)}
            aria-invalid={Boolean(error)} aria-describedby={error ? 'site-parola-hata' : undefined}
            className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base" />
          {error && <p id="site-parola-hata" role="alert" className="text-sm font-medium text-[var(--error)]">{error}</p>}
          <button type="submit" disabled={busy} className={button}>{busy ? 'Bakılıyor…' : 'Gir'}</button>
        </form>
      ) : <a className={`${button} mt-5`} href="/login?switch=1">Önce giriş yapın</a>}
    </section>
  );
}
