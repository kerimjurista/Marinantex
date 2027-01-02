'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { DraftFinding } from '@/lib/site/ad-check';
import type { SiteStatus } from '@/lib/site/address';
import { readDraft, type DraftProblem, type SiteDraft } from '@/lib/site/draft';
import { timeZone } from '@/lib/date';
import { PaletteChoice } from './design-step';
import { Findings } from './fields';
import { OwnDomain } from './own-domain';
import { ProNote } from './pro-note';
import { PublishPanel } from './publish-panel';
import type { Version } from './use-draft';

const card = 'space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5';
const when = (at: string) => new Date(at).toLocaleString('tr-TR', { timeZone, day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function ReviewStep({ draft, pro, lost, problems, findings, versions, published, owner, remote, site, act, change, refresh, fix }: {
  draft: SiteDraft;
  pro: boolean;
  /** Taslakta olup ücretsiz sitede görünmeyecekler. */
  lost: string[];
  problems: DraftProblem[];
  findings: DraftFinding[];
  versions: Version[];
  published: string | null;
  owner: string | null;
  remote: boolean;
  site: SiteStatus | null;
  act: (kind: 'publish' | 'check' | 'close', address?: string) => Promise<string | null>;
  change: (patch: Partial<SiteDraft>) => void;
  /** Yayın durumunu sunucudan yeniden okur. */
  refresh: () => void;
  /** Bilgiler adımındaki alana götürür. */
  fix: (field: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [back, setBack] = useState<Version | null>(null);
  const [asking, setAsking] = useState<{ address?: string } | null>(null);
  const open = Boolean(site?.open);

  async function run(kind: 'publish' | 'check' | 'close', done: string, address?: string) {
    setAsking(null);
    setBusy(true);
    setMessage(null);
    const error = await act(kind, address);
    setBusy(false);
    setMessage(error ? { text: error, error: true } : { text: done });
  }
  const store = (address?: string) => run('publish', open ? 'Siteniz yayınlandı. Değişiklik ziyaretçilere en geç bir dakika içinde görünür.' : 'Bu hâli kaydedildi. Taslağı değiştirseniz de kayıtlı sürüm aynı kalır.', address);
  const ask = (address?: string) => (findings.length ? setAsking({ address }) : void store(address));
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
      {!pro && lost.length > 0 && (
        <ProNote>
          <p className="font-semibold">Ücretsiz sitede görünmeyecekler</p>
          <ul className="my-2 list-disc space-y-1 pl-5">{lost.map((item) => <li key={item}>{item[0].toLocaleUpperCase('tr') + item.slice(1)}</li>)}</ul>
          <p>Hepsi saklanır. Pro üyelik açılınca kendiliğinden görünür.</p>
        </ProNote>
      )}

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
        <h2 className="text-lg font-semibold">{open ? 'Yayın' : 'Kayıtlı sürüm'}</h2>
        {!open && <p className="text-sm text-[var(--secondary)]">Siteler henüz ziyaretçilere açık değil. Şimdi beğendiğiniz hâli kaydedebilirsiniz.</p>}
        {!remote ? (
          <p className="text-sm">{owner ? 'Hesapta saklama henüz açık değil. Taslağınız bu tarayıcıda duruyor.' : <>Taslağınız yalnız bu tarayıcıda duruyor. Hesabınıza kaydetmek için <a className="font-semibold underline" href="/signup?switch=1">ücretsiz üye olun</a>.</>}</p>
        ) : (
          <>
            {open && site ? (
              <PublishPanel status={site} draft={draft} ready={!problems.length} busy={busy} publish={ask}
                send={() => void run('check', 'Bilgileriniz onaya gönderildi.')} takeDown={() => void run('close', 'Siteniz yayından kaldırıldı.')} />
            ) : (
              <Button disabled={busy || problems.length > 0} className="disabled:opacity-50" onClick={() => ask()}>{busy ? 'Bekleyin…' : 'Bu hâlini kaydet'}</Button>
            )}
            {problems.length > 0 && <p className="text-sm">Önce yukarıdaki eksikleri tamamlayın.</p>}
          </>
        )}
        {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'text-sm text-[var(--error)]' : 'text-sm font-medium'}>{message.text}</p>}
        {versions.length > 0 && (
          <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)] text-sm">
            {versions.map((version) => (
              <li key={version.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{when(version.at)}{version.id === published && <strong className="ml-2">{site?.online ? 'Yayında' : 'Son kayıt'}</strong>}</span>
                <Button size="sm" variant="ghost" disabled={busy} aria-label={`Bu sürüme dön: ${when(version.at)}`} onClick={() => setBack(version)}>Bu sürüme dön</Button>
              </li>
            ))}
          </ul>
        )}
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

      {pro && (
        <section className={card}>
          <h2 className="text-lg font-semibold">Renk</h2>
          <div className="-mx-4 -mb-4"><PaletteChoice draft={draft} change={change} /></div>
        </section>
      )}

      {open && remote && owner && site && <OwnDomain owner={owner} online={site.online} fallback={site.address} pro={pro} changed={refresh} />}

      {back && (
        <ConfirmDialog title="Eski sürüme dönülsün mü?" action="Bu sürüme dön" destructive={false} cancel={() => setBack(null)} confirm={() => void restore(back)}>
          <p>{when(back.at)} tarihli sürüm taslağınızın yerine geçer. Taslakta kaydetmediğiniz değişiklikler silinir.</p>
        </ConfirmDialog>
      )}
      {asking && (
        <ConfirmDialog title={`${findings.length} uyarı var`} action={open ? 'Yine de yayınla' : 'Yine de kaydet'} destructive={false} cancelLabel="Metne dön" cancel={() => { setAsking(null); fix(findings[0].field); }} confirm={() => void store(asking.address)}>
          <p>Metninizde reklam yasağına aykırı görünebilecek ifadeler duruyor.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
