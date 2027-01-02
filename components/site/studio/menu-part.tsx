'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { menu } from '@/components/site/parts';
import type { DraftFinding } from '@/lib/site/ad-check';
import { partName, type SiteContent } from '@/lib/site/content';
import { designOf } from '@/lib/site/designs';
import type { SiteDraft } from '@/lib/site/draft';
import { MENU_KEYS, type MenuKey } from '@/lib/site/extras';
import { card, Findings, hint, moved, PartHead, RowTools, Shown } from './fields';

const isReady = (key: string): key is MenuKey => (MENU_KEYS as readonly string[]).includes(key);

export function MenuPart({ draft, content, findings, change, openExtra }: {
  draft: SiteDraft; content: SiteContent; findings: DraftFinding[]; change: (patch: Partial<SiteDraft>) => void; openExtra: (id: string) => void;
}) {
  const items = menu({ content: { ...content, quiet: [] }, design: designOf(draft.design), prefix: '', allPosts: '/yayinlar' });
  const set = (patch: Partial<SiteDraft['menu']>) => change({ menu: { ...draft.menu, ...patch } });
  const { quiet, names, order } = draft.menu;
  const plain = (key: MenuKey) => partName({ ...content, names: {} }, key);
  const changed = order.length > 0 || quiet.length > 0 || Object.values(names).some(Boolean);
  return (
    <section className={card}>
      <PartHead title="Menü ve sıra" note="Menüde yazanların adını ve sırasını değiştirin. Ana sayfadaki bölümler de bu sırayla dizilir, İletişim sayfanın sonunda kalır."
        action={changed && <Button size="sm" variant="ghost" onClick={() => change({ menu: { order: [], quiet: [], names: {} } })}>Sıfırla</Button>} />
      <ol className="space-y-2">
        {items.map(({ key, label }, at) => (
          <li key={key} className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border)] p-2">
            <span className="min-w-0 flex-1 basis-32">
              {isReady(key)
                ? <Input aria-label={`${label}: menüde yazacak ad`} value={names[key] ?? label} maxLength={40} placeholder={plain(key)} onChange={(event) => set({ names: { ...names, [key]: event.target.value } })}
                    onBlur={() => { const name = names[key]?.trim(); if (name !== undefined && (!name || name === plain(key))) set({ names: Object.fromEntries(Object.entries(names).filter(([other]) => other !== key)) }); }} />
                : <button type="button" className="flex min-h-11 w-full items-center truncate px-3 text-left text-sm font-medium underline underline-offset-4" onClick={() => openExtra(key.slice(2))}>{label}</button>}
            </span>
            <Shown small on={!quiet.includes(key)} off="Menüde yok" name={`${label} menüde`} onChange={() => set({ quiet: quiet.includes(key) ? quiet.filter((item) => item !== key) : [...quiet, key] })} />
            <RowTools name={label} at={at} count={items.length} move={(by) => set({ order: moved(items.map((item) => item.key), at, by) })} />
          </li>
        ))}
      </ol>
      <p className={hint}>Burada yalnız dolu bölümler listelenir. Menüden çıkardığınız bölüm sitede kalır, eklediğiniz sayfa ise altta bağlantı olarak durur.</p>
      <Findings items={findings.filter(({ field }) => field === 'menu')} />
    </section>
  );
}
