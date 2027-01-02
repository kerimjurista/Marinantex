'use client';

import { useState } from 'react';
import { Check, Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SiteContent } from '@/lib/site/content';
import { DESIGNS, GROUPS, PALETTES } from '@/lib/site/designs';
import { FREE_DESIGN, type SiteDraft } from '@/lib/site/draft';
import { cn } from '@/lib/utils';
import { FullPreview, SiteThumb } from './preview';
import { ProNote } from './pro-note';

const FIT = { avukat: 'Tek avukat için', buro: 'Büro için', iki: 'Avukat veya büro için' } as const;
const chip = (on: boolean) =>
  cn('min-h-10 shrink-0 rounded-full border px-4 text-sm font-medium', on ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary,#fff)]' : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]');

export function DesignStep({ draft, content, change, pro }: { draft: SiteDraft; content: SiteContent; change: (patch: Partial<SiteDraft>) => void; pro: boolean }) {
  const [group, setGroup] = useState<(typeof GROUPS)[number] | null>(null);
  const [fit, setFit] = useState<'avukat' | 'buro' | null>(null);
  const [full, setFull] = useState<(typeof DESIGNS)[number] | null>(null);
  const list = DESIGNS.filter((design) => (!group || design.group === group) && (!fit || design.fit === fit || design.fit === 'iki'));
  return (
    <div className="space-y-5">
      {!pro && <ProNote><p>{FREE_DESIGN.label} tasarımı ücretsizdir. Diğerlerini kendi bilgilerinizle deneyebilirsiniz, yayınlamak için Pro gerekir.</p></ProNote>}
      <div className="space-y-3">
        <div role="group" aria-label="Stil" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:flex-wrap">
          <button type="button" aria-pressed={!group} className={chip(!group)} onClick={() => setGroup(null)}>Bütün stiller</button>
          {GROUPS.map((name) => <button key={name} type="button" aria-pressed={group === name} className={chip(group === name)} onClick={() => setGroup(name)}>{name}</button>)}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Kime uygun" className="flex flex-wrap gap-2">
            {([[null, 'Hepsi'], ['avukat', 'Tek avukat için'], ['buro', 'Büro için']] as const).map(([value, label]) => (
              <button key={label} type="button" aria-pressed={fit === value} className={chip(fit === value)} onClick={() => setFit(value)}>{label}</button>
            ))}
          </div>
          <p role="status" className="ml-1 text-sm text-[var(--secondary)]">{list.length} tasarım</p>
        </div>
        {group === 'Yazı ağırlıklı' && <p className="text-sm text-[var(--secondary)]">Bu tasarımlar makalelerinizi öne çıkarır. Sitede yazı yokken girişte tasarımın kendi görseli durur.</p>}
      </div>
      <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((design) => {
          const chosen = draft.design === design.key;
          return (
            <li key={design.key} className={cn('overflow-hidden rounded-2xl border bg-[var(--surface)]', chosen ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]' : 'border-[var(--border)]')}>
              <button type="button" aria-pressed={chosen} aria-label={`${design.label}: ${design.note}. ${FIT[design.fit]}.${pro ? '' : design.key === FREE_DESIGN.key ? ' Ücretsiz.' : ' Pro gerekir.'}`} onClick={() => !chosen && change({ design: design.key, palette: 0 })}
                className="block w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--primary)]">
                <SiteThumb content={content} design={design.key} palette={chosen ? draft.palette : 0} />
                <span className="flex items-start justify-between gap-3 border-t border-[var(--border)] p-4">
                  <span>
                    <span className="flex flex-wrap items-center gap-2 font-semibold">{design.label}{!pro && <span className="rounded-full border border-[var(--border)] px-2 text-xs leading-5">{design.key === FREE_DESIGN.key ? 'Ücretsiz' : 'Pro'}</span>}</span>
                    <span className="block text-sm text-[var(--secondary)]">{design.note}. {FIT[design.fit]}.</span>
                  </span>
                  {chosen && <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold"><Check size={16} aria-hidden />Seçili</span>}
                </span>
              </button>
              {chosen && <PaletteChoice draft={draft} change={change} />}
              <div className="px-4 pb-4"><Button size="sm" variant="outline" aria-label={`${design.label} tasarımını tam sayfa gör`} onClick={() => setFull(design)}><Maximize2 size={15} aria-hidden />Tam sayfa gör</Button></div>
            </li>
          );
        })}
      </ul>
      {full && (
        <FullPreview content={content} design={full.key} palette={draft.design === full.key ? draft.palette : 0} title={`${full.label} tasarımı`} close={() => setFull(null)}
          tools={draft.design === full.key ? <span className="inline-flex items-center gap-1 text-sm font-semibold"><Check size={16} aria-hidden />Seçili</span> : <Button onClick={() => { change({ design: full.key, palette: 0 }); setFull(null); }}>Bu tasarımı seç</Button>} />
      )}
    </div>
  );
}

export function PaletteChoice({ draft, change }: { draft: SiteDraft; change: (patch: Partial<SiteDraft>) => void }) {
  const design = DESIGNS.find(({ key }) => key === draft.design) ?? DESIGNS[0];
  return (
    <fieldset className="flex flex-wrap gap-2 px-4 pb-4">
      <legend className="sr-only">{design.label} renkleri</legend>
      {design.palettes.map((key, at) => {
        const { label, bg, ac, dk } = PALETTES[key];
        return (
          <label key={key} className={cn('inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--primary)]', draft.palette === at ? 'border-[var(--primary)] font-semibold' : 'border-[var(--border)]')}>
            <input type="radio" name="site-renk" className="sr-only" checked={draft.palette === at} onChange={() => change({ palette: at })} />
            <span aria-hidden className="h-5 w-5 rounded-full border border-black/20" style={{ background: `linear-gradient(90deg,${bg} 33%,${ac} 33% 66%,${dk} 66%)` }} />
            {label}
          </label>
        );
      })}
    </fieldset>
  );
}
