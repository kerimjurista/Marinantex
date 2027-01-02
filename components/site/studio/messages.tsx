'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { Mail, Phone, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { formatDateTimeTR } from '@/lib/date';
import type { SiteMessage } from '@/lib/site/contact';
import { mailHref, phoneHref } from '@/lib/site/content';
import { cn } from '@/lib/utils';
import { SiteTabs } from './tabs';
import { useSiteDraft } from './use-draft';

const box = 'space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5';
const action = 'inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold [overflow-wrap:anywhere]';

/** Ziyaretçilerin sitedeki formla yazdıkları. Yanıt Lexlieu'den değil, avukatın kendi e-postasından veya telefonundan verilir. */
export function SiteMessages() {
  const { status, account, state } = useSiteDraft();
  const owner = state?.remote ? (account?.id ?? null) : null;
  const [list, setList] = useState<SiteMessage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState('');
  const [removing, setRemoving] = useState<SiteMessage | null>(null);
  useEffect(() => {
    if (!owner) return;
    fetch('/api/site/messages?owner=' + owner, { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error();
      setList(((await response.json()) as { messages: SiteMessage[] }).messages);
    }).catch(() => setFailed(true));
  }, [owner]);

  if (status === 'blocked') return <p className={box}>Mesajları avukat kendi hesabından okur. Asistan hesabında bu ekran açılmaz.</p>;
  if (status === 'error' || failed) return <section className={box}><p role="alert">Mesajlar alınamadı. Bağlantınızı kontrol edin.</p><Button variant="outline" size="sm" onClick={() => location.reload()}>Yeniden dene</Button></section>;
  if (state && !owner)
    return (
      <div className="space-y-5"><SiteTabs />
        <section className={box}><h2 className="text-lg font-semibold">Mesajlar</h2>
          {account ? <p>Mesajlar hesapta saklanır. Hesapta saklama henüz açık değil.</p> : <p>Sitenizden mesaj almak için <a className="font-semibold underline" href="/signup?switch=1">ücretsiz üye olun</a>.</p>}
        </section>
      </div>
    );
  if (!state || !list) return <div role="status" aria-label="Mesajlar yükleniyor" className="h-80 animate-pulse rounded-2xl bg-[var(--border)]" />;

  async function send(message: SiteMessage, init: RequestInit, error: string) {
    setNote('');
    try {
      const response = await fetch(`/api/site/messages?owner=${owner}&id=${message.id}`, init);
      if (!response.ok) throw new Error();
      return true;
    } catch {
      setNote(error);
      return false;
    }
  }
  async function mark(message: SiteMessage) {
    if (await send(message, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ read: !message.read }) }, 'Mesaj güncellenemedi. Tekrar deneyin.'))
      setList((rows) => rows && rows.map((row) => (row.id === message.id ? { ...row, read: !message.read } : row)));
  }
  async function remove(message: SiteMessage) {
    setRemoving(null);
    if (await send(message, { method: 'DELETE' }, 'Mesaj silinemedi. Tekrar deneyin.')) setList((rows) => rows && rows.filter((row) => row.id !== message.id));
  }
  const unread = list.filter((row) => !row.read).length;

  return (
    <div className="space-y-5">
      <SiteTabs />
      {note && <p role="alert" className="text-sm text-[var(--error)]">{note}</p>}
      {!state.draft.form && (
        <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">Sitenizde iletişim formu kapalı. <Link className="font-semibold underline" href={'/dashboard/site?adim=bilgiler&bolum=iletisim' as Route}>İletişim bölümünde açıp</Link> siteyi yayınlayın.</p>
      )}
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">Mesajlar{unread > 0 && ` (${unread} okunmamış)`}</h2>
        <p className="text-sm text-[var(--secondary)]">Yanıtı kendi e-postanızdan veya telefonunuzdan verirsiniz. Mesajlar bir yıl sonra kendiliğinden silinir.</p>
      </header>
      {list.length === 0 ? <p className={box}>Henüz mesaj yok.</p> : (
        <ul className="space-y-3">
          {list.map((message) => {
            const [mail, phone] = [message.email && mailHref(message.email), message.phone && phoneHref(message.phone)];
            return (
              <li key={message.id} className={cn(box, !message.read && 'border-l-4 border-l-[var(--primary)]')}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <h3 className="font-semibold [overflow-wrap:anywhere]">{message.name}{!message.read && <span className="ml-2 text-sm font-semibold text-[var(--primary)]">Yeni</span>}</h3>
                  <time dateTime={message.at} className="text-sm text-[var(--secondary)]">{formatDateTimeTR(message.at)}</time>
                </div>
                <p className="max-w-prose whitespace-pre-wrap [overflow-wrap:anywhere]">{message.message}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {mail && <a className={action} href={mail}><Mail size={16} aria-hidden />{message.email}</a>}
                  {phone && <a className={action} href={phone}><Phone size={16} aria-hidden />{message.phone}</a>}
                  <Button size="sm" variant="ghost" aria-label={`${message.read ? 'Okunmadı yap' : 'Okundu yap'}: ${message.name}`} onClick={() => void mark(message)}>{message.read ? 'Okunmadı yap' : 'Okundu yap'}</Button>
                  <Button size="icon" variant="ghost" aria-label={`Sil: ${message.name}`} onClick={() => setRemoving(message)}><Trash2 size={17} aria-hidden /></Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {removing && (
        <ConfirmDialog title="Mesaj silinsin mi?" action="Mesajı sil" cancel={() => setRemoving(null)} confirm={() => void remove(removing)}>
          <p>{removing.name} tarafından yazılan mesaj ve iletişim bilgisi silinir. Bu işlem geri alınamaz.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
