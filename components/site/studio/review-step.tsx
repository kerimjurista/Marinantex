'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { DraftFinding } from '@/lib/site/ad-check';
import { readDraft, SITE_OPEN, type DraftProblem, type SiteDraft } from '@/lib/site/draft';
import { timeZone } from '@/lib/date';
import { PaletteChoice } from './design-step';
import { Findings } from './details-step';
import type { Version } from './use-draft';

const card = 'space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5';
const when = (at: string) => new Date(at).toLocaleString('tr-TR', { timeZone, day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function ReviewStep({ draft, problems, findings, versions, published, owner, remote, publish, change, fix }: {
  draft: SiteDraft;
  problems: DraftProblem[];
  findings: DraftFinding[];
  versions: Version[];
  published: string | null;
  owner: string | null;
  remote: boolean;
  publish: () => Promise<string | null>;
  change: (patch: Partial<SiteDraft>) => void;
  /** Bilgiler adımındaki alana götürür. */
  fix: (field: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [back, setBack] = useState<Version | null>(null);
  const [asking, setAsking] = useState(false);

  async function store() {
    setAsking(false);
    setBusy(true);
    setMessage(null);
    const error = await publish();
    setBusy(false);
    setMessage(error ? { text: error, error: true } : { text: SITE_OPEN ? 'Siteniz yayınlandı.' : 'Bu hâli kaydedildi. Taslağı değiştirseniz de kayıtlı sürüm aynı kalır.' });
  }
  async function restore(version: Version) {
    setBack(null);
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/site/publish?owner=${owner}&id=${version.id}`, { cache: 'no-store' });
      const site = response.ok ? readDraft(((await response.json()) as { site: unknown }).site) : null;
      if (!site) throw new Error();
      change(site);
      setMessage({ text: `${when(version.at)} sürümü taslağa alındı.` });
    } catch {
      setMessage({ text: 'Sürüm alınamadı. Tekrar deneyin.', error: true });
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <section className={card}>
        <h2 className="text-lg font-semibold">Renk</h2>
        <div className="-mx-4 -mb-4"><PaletteChoice draft={draft} change={change} /></div>
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">Eksikler</h2>
        {problems.length ? (
          <ul className="space-y-2 text-sm">
            {problems.map((problem) => (
              <li key={problem.field + problem.text} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 flex-1 basis-48">{problem.text}</span>
                <Button size="sm" variant="outline" onClick={() => fix(problem.field)}>Düzelt</Button>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm">Gerekli bilgiler tamam.</p>}
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">Reklam yasağı kontrolü</h2>
        {findings.length > 0 ? <Findings items={findings} /> : <p className="text-sm">Metinlerinizde bilinen bir ifadeye rastlanmadı.</p>}
        {findings.length > 0 && <Button size="sm" variant="outline" onClick={() => fix(findings[0].field)}>Metni düzelt</Button>}
        <p className="text-sm text-[var(--secondary)]">
          Bu kontrol yalnız sık görülen ifadeleri arar. Uyarı çıkmaması sitenin uygun olduğunu garanti etmez, sorumluluk avukattadır.{' '}
          <a className="underline" href="https://www.mevzuat.gov.tr/mevzuatmetin/yonetmelik/7.5.8111.pdf" target="_blank" rel="noreferrer">Reklam Yasağı Yönetmeliği</a>
        </p>
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">{SITE_OPEN ? 'Yayın' : 'Kayıtlı sürüm'}</h2>
        {!SITE_OPEN && <p className="text-sm text-[var(--secondary)]">Siteler henüz ziyaretçilere açık değil. Şimdi beğendiğiniz hâli kaydedebilirsiniz.</p>}
        {!remote ? (
          <p className="text-sm">{owner ? 'Hesapta saklama henüz açık değil. Taslağınız bu tarayıcıda duruyor.' : <>Taslağınız yalnız bu tarayıcıda duruyor. Hesabınıza kaydetmek için <a className="font-semibold underline" href="/signup?switch=1">ücretsiz üye olun</a>.</>}</p>
        ) : (
          <>
            <Button disabled={busy || problems.length > 0} className="disabled:opacity-50" onClick={() => (findings.length ? setAsking(true) : void store())}>
              {busy ? 'Bekleyin…' : SITE_OPEN ? 'Yayınla' : 'Bu hâlini kaydet'}
            </Button>
            {problems.length > 0 && <p className="text-sm">Önce yukarıdaki eksikleri tamamlayın.</p>}
          </>
        )}
        {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'text-sm text-[var(--error)]' : 'text-sm font-medium'}>{message.text}</p>}
        {versions.length > 0 && (
          <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)] text-sm">
            {versions.map((version) => (
              <li key={version.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{when(version.at)}{version.id === published && <strong className="ml-2">{SITE_OPEN ? 'Yayında' : 'Son kayıt'}</strong>}</span>
                <Button size="sm" variant="ghost" disabled={busy} aria-label={`Bu sürüme dön: ${when(version.at)}`} onClick={() => setBack(version)}>Bu sürüme dön</Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {back && (
        <ConfirmDialog title="Eski sürüme dönülsün mü?" action="Bu sürüme dön" destructive={false} cancel={() => setBack(null)} confirm={() => void restore(back)}>
          <p>{when(back.at)} tarihli sürüm taslağınızın yerine geçer. Taslakta kaydetmediğiniz değişiklikler silinir.</p>
        </ConfirmDialog>
      )}
      {asking && (
        <ConfirmDialog title={`${findings.length} uyarı var`} action={SITE_OPEN ? 'Yine de yayınla' : 'Yine de kaydet'} destructive={false} cancelLabel="Metne dön" cancel={() => { setAsking(false); fix(findings[0].field); }} confirm={() => void store()}>
          <p>Metninizde reklam yasağına aykırı görünebilecek ifadeler duruyor.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
