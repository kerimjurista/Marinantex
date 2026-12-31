'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { siteUrl } from '@/lib/site/address';
import type { DomainRecord, DomainState } from '@/lib/site/domain';
import { ProNote } from './pro-note';

const link = 'font-medium underline';

function CopyValue({ label, value, done }: { label: string; value: string; done: (text: string) => void }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div className="flex items-center gap-2">
      <dt className="w-12 shrink-0 text-[var(--secondary)]">{label}</dt>
      <dd className="flex min-w-0 flex-1 items-center gap-2">
        <span className="min-w-0 flex-1 break-all font-mono text-[13px]">{value}</span>
        <Button size="sm" variant="ghost" className="shrink-0" aria-label={`${label} kopyala: ${value}`}
          onClick={() => navigator.clipboard.writeText(value).then(() => { setCopied(true); done('Kopyalandı.'); }, () => done('Kopyalanamadı. Değeri seçip elle kopyalayın.'))}>
          {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        </Button>
      </dd>
    </div>
  );
}

function RecordCard({ record, name, done }: { record: DomainRecord; name: string; done: (text: string) => void }) {
  return (
    <li className="space-y-2 rounded-xl border border-[var(--border)] p-3">
      <p className="flex flex-wrap items-center justify-between gap-2">
        <strong>{record.type} kaydı{record.host === 'www' && ', www ile yazanlar için'}</strong>
        <span className={record.ok ? 'font-medium' : 'text-[var(--secondary)]'}>{record.ok ? 'Tamam' : 'Bekleniyor'}</span>
      </p>
      <dl className="space-y-1">
        <CopyValue label="Ad" value={record.host} done={done} />
        <CopyValue label="Değer" value={record.value} done={done} />
      </dl>
      {record.wrong.length > 0 && (
        <p className="border-l-4 border-[var(--error)] pl-3">{record.host === '@' ? name : record.full} için başka kayıt var, silin: <span className="break-all font-mono text-[13px]">{record.wrong.join(', ')}</span></p>
      )}
    </li>
  );
}

/** Avukatın kendi av.tr adresini siteye bağlaması: adresi yaz, kayıtları gir, denetle. */
export function OwnDomain({ owner, online, fallback, pro, changed }: { owner: string; online: boolean; fallback: string | null; pro: boolean; changed: () => void }) {
  const [state, setState] = useState<DomainState | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  /** Hizmet hiç yanıt vermediyse bölüm gösterilir ama denetleme yeniden denenir. */
  const [failed, setFailed] = useState(false);

  const call = useCallback(async (method: 'GET' | 'POST' | 'DELETE', body?: object): Promise<DomainState | string> => {
    try {
      const response = await fetch('/api/site/domain?owner=' + owner, { method, cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
      const answer = (await response.json()) as DomainState & { error?: string };
      return response.ok ? answer : (answer.error ?? 'İşlem yapılamadı.');
    } catch {
      return 'Bağlantı kurulamadı. İnternetinizi kontrol edip yeniden deneyin.';
    }
  }, [owner]);

  useEffect(() => {
    let gone = false;
    void call('GET').then((answer) => {
      if (gone) return;
      if (typeof answer === 'string') setFailed(true);
      else setState(answer);
    });
    return () => { gone = true; };
  }, [call]);

  async function run(method: 'GET' | 'POST' | 'DELETE', tell: (next: DomainState) => string, body?: object) {
    setRemoving(false);
    setBusy(true);
    setMessage(null);
    const answer = await call(method, body);
    setBusy(false);
    if (typeof answer === 'string') return setMessage({ text: answer, error: true });
    setFailed(false);
    if (answer.domain?.live !== state?.domain?.live) changed();
    setState(answer);
    setMessage({ text: tell(answer) });
  }
  const result = (next: DomainState) =>
    next.domain?.live ? 'Bağlantı kuruldu. Siteniz artık bu adreste açılıyor.' : 'Kayıtlar henüz tamam görünmüyor. Yeni girdiyseniz yayılması birkaç saat sürebilir.';

  if (failed ? false : !state?.ready) return null;
  const domain = state?.domain;
  const spare = fallback ? siteUrl(fallback).slice(8) : '';
  const records = domain && (
    <>
      <ul className="space-y-2">{domain.records.map((record) => <RecordCard key={record.type + record.full + record.value} record={record} name={domain.name} done={(text) => setMessage({ text })} />)}</ul>
      <p>Panel adın tamamını isterse <span className="break-all font-mono text-[13px]">_lexlieu.{domain.name}</span> gibi yazın. E-posta kullanıyorsanız MX kayıtlarına dokunmayın.</p>
    </>
  );

  return (
    <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm">
      <h2 className="text-lg font-semibold">Kendi av.tr adresiniz</h2>
      {failed ? (
        <>
          <p role="alert">Adres bilgisi alınamadı. Yayındaki siteniz bundan etkilenmez.</p>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void run('GET', () => '')}>Yeniden dene</Button>
        </>
      ) : domain ? (
        <>
          {domain.live ? (
            <>
              <a className={`inline-flex items-center gap-1.5 break-all ${link}`} href={`https://${domain.name}`} target="_blank" rel="noreferrer">{domain.name}<ExternalLink size={15} aria-label="yeni sekmede açılır" className="shrink-0" /></a>
              {pro && <p>Siteniz bu adreste {online ? 'açılıyor' : 'açılacak, şu an yayında değil'}.{spare && ` ${spare} adresini yazanlar da buraya yönlenir.`}</p>}
              {!pro && <ProNote><p>Bağlantınız duruyor ama kendi adresiniz Pro ile açılır. Şimdilik bu adresi yazanlar {spare || 'ücretsiz adresinize'} sayfasına yönlenir.</p></ProNote>}
              {!domain.www && <p>www.{domain.name} henüz bağlı değil. Kayıtlardaki CNAME satırını da girin.</p>}
              <details><summary className="cursor-pointer font-medium">Kayıtları göster</summary><div className="mt-3 space-y-3">{records}</div></details>
            </>
          ) : (
            <>
              <p className="break-all font-semibold">{domain.name}</p>
              <p role={domain.was ? 'alert' : undefined}>
                {domain.was ? `Adresinizin bağlantısı kopmuş. Süresinin dolmadığını ve aşağıdaki kayıtların durduğunu kontrol edin.${online && spare ? ` Siteniz bu sırada ${spare} adresinde açık.` : ''}`
                  : 'Adresi aldığınız firmanın panelinde DNS ayarlarını açın ve şu kayıtları ekleyin:'}
              </p>
              {records}
              <p className="text-[var(--secondary)]">Her gün kendiliğinden denetlenir, kayıtlar tamamlanınca adres açılır.</p>
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} variant={domain.live ? 'outline' : 'default'} onClick={() => void run('GET', result)}>{busy ? 'Denetleniyor…' : 'Şimdi denetle'}</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setRemoving(true)}>Bağlantıyı kaldır</Button>
          </div>
        </>
      ) : (
        <>
          <p>av.tr adresiniz varsa siteniz orada açılabilir. Adres sizin adınıza kayıtlı kalır.{spare && ` ${spare} da oraya yönlenir.`}</p>
          {!pro ? <ProNote><p>Kendi adresinizi bağlamak için Pro üyelik gerekir.</p></ProNote> : online ? (
            <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void run('POST', () => 'Adres eklendi. Şimdi kayıtları girin.', { name }); }}>
              <div className="min-w-0 flex-1 basis-56 space-y-1.5">
                <label htmlFor="site-alan" className="font-medium">av.tr adresiniz</label>
                <Input id="site-alan" value={name} maxLength={120} placeholder="adsoyad.av.tr" inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={(event) => setName(event.target.value)} />
              </div>
              <Button type="submit" disabled={busy || name.trim().length < 5} className="disabled:opacity-50">{busy ? 'Bekleyin…' : 'Bağla'}</Button>
            </form>
          ) : <p className="font-medium">Önce sitenizi yayınlayın, sonra adresinizi buradan bağlayın.</p>}
          <details>
            <summary className="cursor-pointer font-medium">av.tr adresim yok, nasıl alırım?</summary>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5">
              <li>Baronuzdan güncel tarihli avukatlık belgesi alın.</li>
              <li><a className={link} href="https://www.trabis.gov.tr" target="_blank" rel="noreferrer">TRABİS</a>’in yetkilendirdiği bir kayıt kuruluşunda adınızla veya soyadınızla uyumlu bir adres seçin.</li>
              <li>Belgeyi başvuruya ekleyin. Ücreti ve süreyi kayıt kuruluşu belirler.</li>
              <li>Adres sizin olunca buraya dönüp yazın.</li>
            </ol>
            <p className="mt-3">Koşullar: <a className={link} href="https://d.barobirlik.org.tr/2022/BilgiNotu.pdf" target="_blank" rel="noreferrer">Barolar Birliği bilgi notu</a></p>
          </details>
        </>
      )}
      {message?.text && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'text-[var(--error)]' : 'font-medium'}>{message.text}</p>}
      {removing && domain && (
        <ConfirmDialog title="Adres bağlantısı kaldırılsın mı?" action="Bağlantıyı kaldır" cancel={() => setRemoving(false)} confirm={() => void run('DELETE', () => 'Bağlantı kaldırıldı.')}>
          <p>{domain.name} sizin adınıza kayıtlı kalır ama sitenizi açmaz.{online && spare ? ` Siteniz ${spare} adresinde açık kalır.` : ''}</p>
          <p>Firmanızın panelindeki kayıtları da silin.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
