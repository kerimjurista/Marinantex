'use client';

import { useMemo, useState } from 'react';
import { Clock3, Search } from 'lucide-react';
import { PETITIONS, PETITION_CATEGORIES, type PetitionCategory } from '@/lib/udf/petitions';

const fold = (text: string) => text.toLocaleLowerCase('tr-TR').replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u');

/** Hazır dilekçeler: arama, konu süzgeci ve her birinin süre notu. */
export function PetitionLibrary({ busy, onPick }: { busy?: boolean; onPick: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<PetitionCategory | null>(null);
  const found = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    return PETITIONS.filter((item) => {
      const text = fold(`${item.name} ${item.category} ${item.note}`);
      return words.every((word) => text.includes(word));
    });
  }, [query]);
  const visible = category ? found.filter((item) => item.category === category) : found;
  const chip = (label: string, count: number, active: boolean, onClick: () => void) => (
    <button
      key={label}
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${
        active ? 'border-transparent text-white [background:var(--ink-accent,#1a4447)]' : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--muted)]'
      }`}
    >
      {label}
      <span className={active ? 'text-white/80' : 'text-[var(--secondary)]'}>{count}</span>
    </button>
  );

  return (
    <div className="space-y-4" data-petition-library>
      <label className="relative block">
        <span className="sr-only">Hazır dilekçelerde ara</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--secondary)]" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Dilekçe ara: istinaf, kira, itiraz..."
          className="!h-11 w-full !rounded-xl !border !border-[var(--border)] !bg-[var(--surface)] !pl-10 !pr-3 text-sm text-[var(--text)]"
        />
      </label>
      <div role="group" aria-label="Dilekçe konusu" className="flex flex-wrap gap-2">
        {chip('Tümü', found.length, !category, () => setCategory(null))}
        {PETITION_CATEGORIES.map((name) => chip(name, found.filter((item) => item.category === name).length, category === name, () => setCategory(category === name ? null : name)))}
      </div>
      {visible.length === 0 ? (
        <p role="status" className="rounded-2xl bg-[var(--muted)] p-6 text-center text-sm">
          Bu aramaya uygun hazır dilekçe yok. Başka bir söz deneyin veya “Tümü”nü seçin.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onPick(item.id)}
                className="flex h-full w-full flex-col items-start justify-start rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition hover:bg-[var(--muted)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="text-xs text-[var(--secondary)]">{item.category}</span>
                <span className="mt-1 block text-sm font-semibold text-[var(--text)]">{item.name}</span>
                <span className="mt-2 flex gap-1.5 text-xs leading-5 text-[var(--secondary)]">
                  <Clock3 className="mt-[3px] h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span>{item.note}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs leading-5 text-[var(--secondary)]">
        Metinler genel taslaktır. Maddeler ve süreler 23 Aralık 2026’daki resmî kanun metinleriyle karşılaştırıldı. Göndermeden önce kendi dosyanıza göre kontrol edin.
      </p>
    </div>
  );
}
