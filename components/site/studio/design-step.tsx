'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { Select } from '@/components/ui/select';
import type { SiteContent } from '@/lib/site/content';
import { DESIGNS, designOf, GROUPS, PALETTES } from '@/lib/site/designs';
import { FREE_DESIGN, type SiteDraft } from '@/lib/site/draft';
import { cn } from '@/lib/utils';
import { SiteThumb } from './preview';
import { ProNote } from './pro-note';

const FIT = { avukat: 'Tek avukat için', buro: 'Büro için', iki: 'Avukat veya büro için' } as const;

/** Soldaki listeden seçilen tasarım yandaki görünümde hemen açılır. */
export function DesignStep({ draft, content, change, pro }: { draft: SiteDraft; content: SiteContent; change: (patch: Partial<SiteDraft>) => void; pro: boolean }) {
  const [group, setGroup] = useState('');
  const [fit, setFit] = useState('');
  const list = DESIGNS.filter((design) => (!group || design.group === group) && (!fit || design.fit === fit || design.fit === 'iki'));
  const chosen = designOf(draft.design);
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-[var(--primary)] bg-[var(--surface)] p-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><Check size={18} aria-hidden />{chosen.label} seçili</h2>
          <p className="text-sm text-[var(--secondary)]">{chosen.note}. {FIT[chosen.fit]}.</p>
        </div>
        <PaletteChoice draft={draft} change={change} />
      </section>
      {!pro && <ProNote><p>{FREE_DESIGN.label} ücretsizdir. Diğerlerini deneyebilirsiniz, yayınlamak için Pro gerekir.</p></ProNote>}
      <div className="grid grid-cols-2 gap-3">
        <Select aria-label="Stil" value={group} onChange={(event) => setGroup(event.target.value)}>
          <option value="">Bütün stiller</option>
          {GROUPS.map((name) => <option key={name}>{name}</option>)}
        </Select>
        <Select aria-label="Kime uygun" value={fit} onChange={(event) => setFit(event.target.value)}>
          <option value="">Herkes için</option>
          <option value="avukat">Tek avukat</option>
          <option value="buro">Büro</option>
        </Select>
      </div>
      <p role="status" className="text-sm text-[var(--secondary)]">{list.length} tasarım. Birine basın, siteniz o hâliyle açılsın.</p>
      <ul className="grid grid-cols-2 gap-3 sm:max-lg:grid-cols-3">
        {list.map((design) => {
          const on = chosen.key === design.key;
          const free = design.key === FREE_DESIGN.key;
          return (
            <li key={design.key}>
              <button type="button" aria-pressed={on} aria-label={`${design.label}: ${design.note}. ${FIT[design.fit]}.${pro ? '' : free ? ' Ücretsiz.' : ' Pro gerekir.'}`} onClick={() => !on && change({ design: design.key, palette: 0 })}
                className={cn('block w-full overflow-hidden rounded-xl border bg-[var(--surface)] text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]', on ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]' : 'border-[var(--border)] hover:border-[var(--primary)]')}>
                <SiteThumb content={content} design={design.key} palette={on ? draft.palette : 0} />
                <span className="flex min-h-10 items-center justify-between gap-2 border-t border-[var(--border)] px-3 text-sm font-semibold">
                  {design.label}
                  {on ? <Check size={16} aria-hidden /> : !pro && <span className="rounded-full border border-[var(--border)] px-2 text-xs font-medium leading-5">{free ? 'Ücretsiz' : 'Pro'}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PaletteChoice({ draft, change }: { draft: SiteDraft; change: (patch: Partial<SiteDraft>) => void }) {
  const design = designOf(draft.design);
  return (
    <fieldset className="flex flex-wrap gap-2">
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
