'use client';

import { useState } from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Select } from '@/components/ui/select';
import { identityOf, sameIdentity, siteUrl, type SiteStatus } from '@/lib/site/address';
import { fullName } from '@/lib/site/content';
import type { SiteDraft } from '@/lib/site/draft';

type Props = {
  status: SiteStatus;
  draft: SiteDraft;
  /** Eksik bilgi kalmadı. */
  ready: boolean;
  busy: boolean;
  publish: (address?: string) => void;
  send: () => void;
  takeDown: () => void;
};

/** Yayın adımları: baro kaydı onayı, adres, yayınla, yayından kaldır. */
export function PublishPanel({ status, draft, ready, busy, publish, send, takeDown }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const identity = identityOf(draft);
  const { address, url, online, pending, approved, choices } = status;
  const allowed = approved && sameIdentity(approved, identity);
  const waiting = pending && sameIdentity(pending.identity, identity);
  const options = address && !choices.includes(address) ? [address, ...choices] : choices;
  const chosen = picked && options.includes(picked) ? picked : (address ?? options[0] ?? '');

  return (
    <div className="space-y-4 text-sm">
      {status.admin && <p><Link className="font-semibold underline" href={'/dashboard/site/onaylar' as Route}>Site onayları</Link></p>}
      {online && url && (
        <div className="space-y-2 rounded-xl border border-[var(--primary)] p-4">
          <p className="font-semibold">Siteniz yayında</p>
          <a className="inline-flex items-center gap-1.5 break-all font-medium underline" href={url} target="_blank" rel="noreferrer">{url.slice(8)}<ExternalLink size={15} aria-label="yeni sekmede açılır" className="shrink-0" /></a>
          <div><Button size="sm" variant="outline" disabled={busy} onClick={() => setClosing(true)}>Yayından kaldır</Button></div>
        </div>
      )}
      {status.blocked !== null ? (
        <p role="alert">Siteniz yönetici tarafından kapatıldı.{status.blocked && ` Neden: ${status.blocked}`}</p>
      ) : allowed ? (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="site-adres" className="font-medium">{url && address && url !== siteUrl(address) ? 'Yedek adresiniz' : 'Sitenizin adresi'}</label>
            <Select id="site-adres" value={chosen} disabled={busy} onChange={(event) => setPicked(event.target.value)}>
              {options.map((option) => <option key={option} value={option}>{siteUrl(option).slice(8)}</option>)}
            </Select>
            {online && chosen !== address && <p>Yayınlayınca eski adresiniz yenisine yönlenir.</p>}
          </div>
          <Button disabled={busy || !ready || !chosen} className="disabled:opacity-50" onClick={() => publish(chosen)}>{busy ? 'Bekleyin…' : online ? 'Değişiklikleri yayınla' : 'Yayınla'}</Button>
        </div>
      ) : waiting ? (
        <div role="status" className="space-y-2 rounded-xl border border-[var(--border)] p-4">
          <p className="font-semibold">Baro kaydınız onay bekliyor</p>
          <p>Sizi baronuzda kayıtlı telefon numarasından arayıp bu kodu soracağız:</p>
          <p className="text-2xl font-semibold tracking-[0.2em]" aria-label={`Onay kodu ${[...pending.code].join(' ')}`}>{pending.code}</p>
          <p className="text-[var(--secondary)]">Biz sormadan kimseyle paylaşmayın.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {status.note && <p role="alert" className="rounded-lg border-l-4 border-[var(--error)] px-3 py-2">Onaylanmadı. Neden: {status.note}</p>}
          <p>
            {approved ? 'Onaylanan kimlik veya baro bilgileriniz değişti. Bu hâliyle yayınlamak için yeniden onay gerekir.' : 'Siteyi yalnız baro kaydı doğrulanmış avukat yayınlayabilir. Şu bilgiler kontrol edilir:'}
            {online && ' Yayındaki siteniz bu sırada açık kalır.'}
          </p>
          <p className="font-medium">{[identity.office, fullName({ kind: 'avukat', title: identity.title, name: identity.name }), identity.bar, identity.registry && `Sicil No: ${identity.registry}`].filter(Boolean).join(', ')}</p>
          <Button disabled={busy || !ready} className="disabled:opacity-50" onClick={send}>{busy ? 'Bekleyin…' : 'Onaya gönder'}</Button>
        </div>
      )}
      {closing && (
        <ConfirmDialog title="Site yayından kaldırılsın mı?" action="Yayından kaldır" cancel={() => setClosing(false)} confirm={() => { setClosing(false); takeDown(); }}>
          <p>Site en geç bir dakika içinde ziyaretçilere kapanır. Taslağınız ve adresiniz sizde kalır, istediğinizde yeniden yayınlarsınız.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
