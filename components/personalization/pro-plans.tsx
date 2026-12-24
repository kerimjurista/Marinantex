'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { WorkspaceLink } from '@/components/guest/context';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { NO_BILLING, PRO_MONTHLY, PRO_ROWS, PRO_YEARLY } from '@/lib/pro';

const lira = (value: number) => value.toLocaleString('tr-TR') + ' ₺';

export function ProPlans() {
  const [yearly, setYearly] = useState(false);
  const [asked, setAsked] = useState(false);
  return (
    <div className="space-y-6">
      <section aria-label="Lexlieu Pro" className="rounded-[22px] p-6 sm:p-10" style={{ background: 'linear-gradient(120deg,#0b1428 0%,#101c38 55%,#1d2f57 100%)', color: '#f7f3e8' }}>
        <div className="grid items-end gap-8 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="max-w-xl">
            <h2 className="font-serif text-4xl sm:text-5xl">Lexlieu Pro</h2>
            <span aria-hidden className="mt-4 block h-0.5 w-16" style={{ background: '#cba65c' }} />
            <p className="mt-4 text-base">Yapay zekâyla daha çok çalışan avukatlar için daha yüksek günlük haklar ve size özel tasarımlar.</p>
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
            <button type="button" onClick={() => setAsked(true)}
              className="mt-5 min-h-12 rounded-full px-8 text-base font-semibold hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
              style={{ background: '#cba65c', color: '#101c38' }}>
              Pro’yu satın al
            </button>
          </div>
        </div>
      </section>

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
          Pro hazırlanıyor ve henüz satışta değil. Özellikler ve fiyat, satış başlayana kadar değişebilir.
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

/** Profil sayfalarından Pro sayfasına giden satır. */
export function ProInvite() {
  return (
    <section id="pro" aria-label="Lexlieu Pro" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 sm:p-6"
      style={{ background: 'linear-gradient(120deg,#0b1428,#1d2f57)', color: '#f7f3e8' }}>
      <div>
        <h2 className="font-serif text-2xl">Lexlieu Pro</h2>
        <p className="mt-1 text-sm">Daha çok Noblerai hakkı ve Pro’ya özel tasarımlar. Ayda {lira(PRO_MONTHLY)}.</p>
      </div>
      <WorkspaceLink href="/dashboard/pro" className="rounded-full px-5 py-2.5 text-sm font-semibold hover:brightness-110" style={{ background: '#cba65c', color: '#101c38' }}>
        Pro’yu incele
      </WorkspaceLink>
    </section>
  );
}
