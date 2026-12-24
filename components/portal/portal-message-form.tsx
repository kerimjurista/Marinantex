'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { useFieldErrors } from '@/components/ui/field-errors';

export function PortalMessageForm({ cases, initialCaseId }: { cases: { id: string; title: string }[]; initialCaseId: string }) {
  const router = useRouter();
  const [caseId, setCaseId] = useState(initialCaseId);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [notice, setNotice] = useState('');
  const problems = useFieldErrors();

  // Sayfaya geri dönünce büronun yeni yanıtı görünür.
  useEffect(() => {
    const refresh = () => router.refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [router]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (problems.check({ message: !message.trim() && 'Mesajınızı yazın.' })) return;
    setSending(true);
    setNotice('');
    try {
      const response = await fetch('/api/portal/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, caseId: caseId || null }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error);
      }
      setMessage('');
      setNotice('Mesajınız büronuza iletildi.');
      startRefresh(() => router.refresh());
    } catch (error) {
      setNotice((error instanceof Error && error.message) || 'Mesaj gönderilemedi. Tekrar deneyin.');
    } finally {
      setSending(false);
    }
  }

  return (
    <form noValidate onSubmit={send} className="space-y-3">
      {cases.length > 0 && (
        <label className="block text-sm">
          Hangi dosya hakkında?
          <select
            value={caseId}
            onChange={(event) => setCaseId(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border bg-[var(--surface)] px-3"
          >
            <option value="">Genel</option>
            {cases.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block text-sm">
        Mesajınız
        <textarea
          {...problems.field('message')}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={4000}
          className="mt-1 min-h-28 w-full rounded-lg border bg-[var(--surface)] p-3 text-base"
        />
      </label>
      {problems.message('message')}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm">
          {notice}
        </p>
        <Button type="submit" disabled={sending || refreshing}>
          {sending ? 'Gönderiliyor…' : 'Gönder'}
        </Button>
      </div>
    </form>
  );
}
