'use client';

import { useEffect, useState } from 'react';
import { HardDrive, RefreshCw } from 'lucide-react';
import type { storageSummary } from '@/lib/dashboard/document-storage';

type Summary = ReturnType<typeof storageSummary>;
type Usage = { documents: Summary | null; saved: { used: number; count: number } | null };

const number = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
function size(bytes: number) {
  if (bytes < 1024) return number.format(bytes) + ' bayt';
  if (bytes < 1048576) return number.format(bytes / 1024) + ' KiB';
  return number.format(bytes / 1048576) + ' MiB';
}

export function DocumentUsage({ data }: { data: Summary }) {
  const occupied = data.used + data.reserved;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">Belge ve PDF alanınız</h3>
        <span className="text-sm">Kişisel sınır · {size(data.limit)}</span>
      </div>
      <div role="meter" aria-label="Kişisel belge alanı" aria-valuemin={0} aria-valuemax={data.limit}
        aria-valuenow={Math.min(data.limit, occupied)}
        aria-valuetext={size(data.used) + ' kullanıldı, ' + size(data.remaining) + ' kaldı'}
        className="flex h-3 overflow-hidden rounded-full bg-[var(--border)]">
        <div className="bg-[var(--primary)]" style={{ width: (100 * data.used / data.limit) + '%' }} />
        <div className="bg-amber-500" style={{ width: (100 * data.reserved / data.limit) + '%' }} />
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        <div><dt>Kullanılan</dt><dd className="text-lg font-semibold">{size(data.used)}</dd></div>
        <div><dt>Kalan hakkınız</dt><dd className="text-lg font-semibold">{size(data.remaining)}</dd></div>
        {data.reserved > 0 && <div className="col-span-2 sm:col-span-1"><dt>Yükleme için ayrılan</dt><dd className="text-lg font-semibold">{size(data.reserved)}</dd></div>}
      </dl>
      <div className="space-y-1 text-sm">
        {!data.personal && <p>Büronun ortak alanında {size(data.officeLimit)} üzerinden {size(data.officeRemaining)} kaldı.</p>}
        {data.warning && <p role="status" className="rounded-lg border border-amber-500 p-3">
          {data.stopped ? 'Ortak alan %90 sınırına ulaştı. Yeni kayıtlar durduruldu.' : 'Ortak alanın en az %70’i dolu.'}
        </p>}
        {data.retained > 0 && <p>Kullanılan alanın {size(data.retained)} kadarı çöp kutusundaki belgelere ait. Kalıcı silince veya 15 gün dolunca boşalır.</p>}
        {data.reserved > 0 && <p>Bekleyen yüklemeler tamamlandığında yalnızca gerçek dosya boyutu sayılır.</p>}
        {!data.canUpload && !data.stopped && <p role="status" className="rounded-lg border border-amber-500 p-3">
          {!data.remaining ? 'Kişisel alanınız' : 'Ortak depolama alanı'} yeni yükleme için yetersiz.
          Mevcut belgelerinizi açabilirsiniz.
        </p>}
        <details>
          <summary className="cursor-pointer">Bu alana neler dahil?</summary>
          <p className="mt-2">Noblerai PDF’leri ve çıkarılan metinler · {size(data.attachments)}</p>
          <p className="mt-1 text-xs text-[var(--secondary)]">Büro belgeleri, Noblerai PDF’leri, çıkarılan PDF metinleri ve kaydedilen yanıtlar kişisel alanı paylaşır. Sohbet metinleri hariçtir. Noblerai’de eki seçip “PDF ekini sil” ile yer açabilirsiniz.</p>
        </details>
      </div>
    </div>
  );
}

export function StoragePanel() {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetch('/api/dashboard/profile/storage', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const result: Usage = await response.json();
        if (!controller.signal.aborted) setUsage(result);
      })
      .catch(() => { if (!controller.signal.aborted) setUsage(null); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [version]);

  return (
    <section aria-label="Depolama alanım" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><HardDrive size={20} aria-hidden />Depolama alanım</h2>
        <button type="button" disabled={loading} onClick={() => setVersion(v => v + 1)}
          className="flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm">
          <RefreshCw size={15} aria-hidden className={loading ? 'motion-safe:animate-spin' : ''} />
          {loading ? 'Yükleniyor…' : usage ? 'Yenile' : 'Tekrar dene'}
        </button>
      </header>
      <div className="mt-4 space-y-4" aria-live="polite" aria-busy={loading}>
        {loading ? <div className="h-24 animate-pulse rounded-lg bg-[var(--border)]" /> : !usage ?
          <p>Depolama bilgileri alınamadı. Lütfen tekrar deneyin.</p> : <>
            {usage.documents && <DocumentUsage data={usage.documents} />}
            <div className="space-y-1 border-t border-[var(--border)] pt-4 text-sm">
              <h3 className="font-semibold">Noblerai’de kaydettiğiniz yanıtlar</h3>
              {usage.saved ? <p>{usage.saved.count} belge · {size(usage.saved.used)} kullanıldı.</p> : <p>Kaydedilen yanıtların boyutu alınamadı.</p>}
              <p className="text-xs text-[var(--secondary)]">Sohbetten bağımsız olarak saklanan yanıtlar bu toplama dahildir.</p>
            </div>
          </>}
      </div>
    </section>
  );
}
