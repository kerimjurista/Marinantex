'use client';

import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { WorkspaceLink } from '@/components/guest/context';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { lira, NO_BILLING, PRO_MONTHLY, PRO_ROWS, PRO_YEARLY, type ProState } from '@/lib/pro';
import { ProBuy } from './pro-buy';
import { ProManage } from './pro-manage';
import { usePersonalization } from './provider';

/** Kart sayfasından dönüşte gösterilen sonuç. */
const RESULTS: Record<string, { text: string; error?: boolean }> = {
  tamam: { text: 'Ödemeniz alındı, Pro üyeliğiniz açıldı.' },
  hata: { text: 'Ödeme tamamlanmadı, Pro açılmadı. Kartınızı veya bankanızın onayını kontrol edip yeniden deneyin.', error: true },
  cift: { text: 'Bu ödeme ikinci kez alındığı için durduruldu. Tutarı en geç 15 gün içinde kartınıza iade edilir. Üyeliğiniz ilk ödemeyle sürüyor.', error: true },
  bekliyor: { text: 'Ödemenin sonucu henüz gelmedi. Yeniden ödemeyin, sayfa birazdan kendiliğinden yenilenir.' },
  belirsiz: { text: 'Ödemenin tamamlandığı görülmedi. Yeniden deneyebilirsiniz. Çekim yapılmışsa Pro kendiliğinden açılır, iki kez ödenen tutar iade edilir.', error: true },
  'suresi-doldu': { text: 'Kart sayfasının süresi doldu. Yeniden başlayın.', error: true },
  'kart-tamam': { text: 'Kart işlemi bitti. Üyeliğinizin güncel durumu aşağıda.' },
  'kart-hata': { text: 'Kart değiştirilemedi. Yeniden deneyin.', error: true },
  'kart-bekliyor': { text: 'Kart sonucu henüz gelmedi. Birazdan sayfayı yenileyin.' },
};

export function ProPlans() {
  const [yearly, setYearly] = useState(false);
  const [asked, setAsked] = useState(false);
  const { account } = usePersonalization();
  const owner = account?.id ?? null;
  const [state, setState] = useState<ProState | null>(null);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState('');
  const [buying, setBuying] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const tries = useRef(0);
  useEffect(() => {
    const found = new URL(location.href).searchParams.get('odeme') ?? '';
    if (!(found in RESULTS)) return;
    setResult(found);
    // Sayfa yenilenince eski sonuç yeniden görünmesin.
    window.history.replaceState(null, '', location.pathname);
  }, []);
  useEffect(() => {
    if (!owner) return setState(null);
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const response = await fetch('/api/pro', { cache: 'no-store' });
        if (!response.ok) throw new Error();
        const next = (await response.json()) as ProState;
        if (gone) return;
        setState(next);
        setFailed(false);
        if (next.waiting && tries.current++ < 12) timer = setTimeout(() => void load(), 5000);
        else setResult((current) => (current !== 'bekliyor' ? current : next.pro ? 'tamam' : next.waiting ? 'belirsiz' : 'hata'));
      } catch {
        if (!gone) setFailed(true);
      }
    };
    void load();
    return () => { gone = true; clearTimeout(timer); };
  }, [owner]);
  useEffect(() => {
    if (buying) form.current?.querySelector<HTMLElement>('#pro-fatura')?.focus();
  }, [buying]);
  const running = state?.status === 'aktif' || state?.status === 'odenmedi';
  const member = Boolean(state && (state.pro || state.status));
  const paid = Boolean(state?.paidUntil && Date.parse(state.paidUntil) > Date.now());
  const shown = RESULTS[result];
  // Sonucu bekleyen ödeme varken ikinci kez satın alma açılmaz; başlayıp ödenmeyen girişim satışı kapatmaz.
  const sellable = !running && !(state?.status === 'iptal' && paid) && result !== 'bekliyor';
  return (
    <div className="space-y-6">
      {shown && <p role={shown.error ? 'alert' : 'status'} className={`rounded-2xl border bg-[var(--surface)] p-4 text-sm ${shown.error ? 'border-[var(--error)]' : 'border-[var(--primary)]'}`}>{shown.text}</p>}
      {failed && <p role="alert" className="rounded-2xl border border-[var(--error)] bg-[var(--surface)] p-4 text-sm">Üyelik bilginiz alınamadı. Bağlantınızı kontrol edip sayfayı yenileyin.</p>}
      {state?.test && <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm"><strong>Deneme ortamı.</strong> Bu ekranda satın almayı yalnız yönetici görür. Gerçek ödeme alınmaz, iyzico’nun deneme kartları kullanılır.</p>}
      {state && member && owner && <ProManage state={state} owner={owner} changed={(next) => { setState(next); setResult(''); }} />}
      <section aria-label="Lexlieu Pro" className="rounded-[22px] p-6 sm:p-10" style={{ background: 'linear-gradient(120deg,#0b1428 0%,#101c38 55%,#1d2f57 100%)', color: '#f7f3e8' }}>
        <div className="grid items-end gap-8 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="max-w-xl">
            <h2 className="font-serif text-4xl sm:text-5xl">Lexlieu Pro</h2>
            <span aria-hidden className="mt-4 block h-0.5 w-16" style={{ background: '#cba65c' }} />
            <p className="mt-4 text-base">Kendi adresinizde, seçtiğiniz tasarımla ve makalelerinizle tam bir büro sitesi. Yanında daha yüksek yapay zekâ hakları.</p>
          </div>
          <div className="lg:text-right">
            <fieldset className="inline-flex rounded-full border border-white/30 p-1 text-sm">
              <legend className="sr-only">Ödeme dönemi</legend>
              {[false, true].map((value) => (
                <label key={String(value)} className="relative cursor-pointer">
                  <input type="radio" name="pro-donem" checked={yearly === value} onChange={() => setYearly(value)} className="peer absolute h-px w-px opacity-0" />
                  <span className="block rounded-full px-4 py-2 [text-shadow:none] peer-checked:bg-[#f7f3e8] peer-checked:font-semibold peer-checked:text-[#101c38] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2">
                    {value ? 'Yıllık' : 'Aylık'}
                  </span>
                </label>
              ))}
            </fieldset>
            <p className="mt-4" aria-live="polite">
              <strong className="font-serif text-5xl font-normal tabular-nums">{lira(yearly ? PRO_YEARLY : PRO_MONTHLY)}</strong>
              <span className="ml-2 text-sm">{yearly ? '/ yıl' : '/ ay'}</span>
              <span className="mt-1 block text-sm">{yearly ? 'KDV dahil. On aylık ücrete on iki ay.' : 'KDV dahil.'}</span>
            </p>
            {sellable && <button type="button" onClick={() => { if (failed) return; if (state?.open) { setResult(''); setBuying(true); } else setAsked(true); }}
              className="mt-5 min-h-12 rounded-full px-8 text-base font-semibold hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
              style={{ background: '#cba65c', color: '#101c38' }}>
              Pro’yu satın al
            </button>}
          </div>
        </div>
      </section>

      {buying && sellable && state?.open && owner && <div ref={form}><ProBuy state={state} plan={yearly ? 'yillik' : 'aylik'} owner={owner} close={() => setBuying(false)} /></div>}

      <section aria-label="Plan karşılaştırması" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold">Pro ile neler değişir?</h2>
        <ul className="mt-4 text-sm">
          {PRO_ROWS.map(({ label, free, pro }) => (
            <li key={label} className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-[var(--border)] py-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.6fr)]">
              <h3 className="col-span-2 font-medium sm:col-span-1">{label}</h3>
              <p>
                <span className="block text-xs text-[var(--secondary)]">Ücretsiz üyelik</span>
                {free ?? 'Yok'}
              </p>
              <p className="font-semibold">
                <span className="block text-xs font-normal text-[var(--secondary)]">Pro</span>
                <span className="flex gap-1.5"><Check size={16} aria-hidden className="mt-0.5 shrink-0 text-[var(--primary)]" />{pro}</span>
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-[var(--secondary)]">
          Pro biterse siteniz silinmez, ücretsiz hâliyle açık kalır. Yazılarınız saklanır.{!state?.open && ' Pro henüz satışta değil. Özellikler ve fiyat, satış başlayana kadar değişebilir.'}
        </p>
      </section>
      <WorkspaceLink href="/dashboard/profile" className="inline-block text-sm underline">Profile dön</WorkspaceLink>

      {asked && (
        <WorkspaceDialog label="Pro satın alma" close={() => setAsked(false)}>
          <div className="w-[min(92vw,26rem)] space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center">
            <h2 className="font-serif text-2xl">Lexlieu Pro</h2>
            <p>{NO_BILLING}</p>
            <Button onClick={() => setAsked(false)}>Tamam</Button>
          </div>
        </WorkspaceDialog>
      )}
    </div>
  );
}
