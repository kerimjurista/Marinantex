'use client';

import { useState } from 'react';
import { ChevronDown, FileText, LayoutList, Link2, Plus } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import type { DraftFinding } from '@/lib/site/ad-check';
import type { DraftProblem, LiveCopy, SiteDraft } from '@/lib/site/draft';
import { extraKey, extraSlug, MAX_EXTRA_TEXT, MAX_EXTRAS, newExtraId, type ExtraKind } from '@/lib/site/extras';
import { sitePage } from '@/lib/site/words';
import { cn } from '@/lib/utils';
import { card, Findings, hint, labelClass, moved, PartHead, RichField, RowTools, Shown, WidePhoto } from './fields';

type Extra = SiteDraft['extras'][number];
const KINDS: Record<ExtraKind, { name: string; note: string; add: string; icon: typeof FileText }> = {
  sayfa: { name: 'Ayrı sayfa', note: 'Kendi adresi olan yeni bir sayfa', add: 'Sayfa ekle', icon: FileText },
  bolum: { name: 'Ana sayfa bölümü', note: 'Ana sayfada başlıklı bir bölüm', add: 'Bölüm ekle', icon: LayoutList },
  baglanti: { name: 'Menü bağlantısı', note: 'Menüden başka bir siteye bağlantı', add: 'Bağlantı ekle', icon: Link2 },
};

/** Avukatların sitelerinde sık bulunan parçalar. Köşeli parantez içleri doldurulmadan site yayınlanmaz. */
const ready = (draft: SiteDraft): { kind: ExtraKind; title: string; text: string }[] => [
  { kind: 'sayfa', title: 'Vekâletname bilgileri', text: `Vekâletname çıkarırken notere aşağıdaki bilgileri verebilirsiniz.\n## Avukat bilgileri\n- Ad soyad: ${draft.name || '[adınızı yazın]'}\n- Baro: ${draft.bar || '[baronuzu yazın]'}\n- Baro sicil no: ${draft.registry || '[sicil numaranızı yazın]'}\n- Adres: ${draft.address || '[adresinizi yazın]'}\n## Yanınızda bulunması gerekenler\n- Kimlik belgeniz\n- Boşanma gibi kişiye bağlı davalarda fotoğraf` },
  { kind: 'sayfa', title: 'Sık sorulan sorular', text: '## İlk görüşmeye gelirken ne getirmeliyim?\n[yanıtınızı yazın]\n## Büroya gelmeden görüşebilir miyiz?\n[yanıtınızı yazın]' },
  { kind: 'bolum', title: 'Çalışma saatleri', text: '- Pazartesi - Cuma: [saatleri yazın]\n- Cumartesi: [saatleri yazın]\nGörüşmeler randevuyla yapılır.' },
  { kind: 'bolum', title: 'Ulaşım', text: '- Toplu taşıma: [durağı yazın]\n- Otopark: [bilgiyi yazın]' },
];

export function ExtrasPart({ draft, pro, live, owner, problems, findings, change, open, setOpen }: {
  draft: SiteDraft; pro: boolean; live: LiveCopy | null; owner: string | null; problems: DraftProblem[]; findings: DraftFinding[]; change: (patch: Partial<SiteDraft>) => void;
  /** Açık duran parça; yandaki görünüm de onu gösterir. */
  open: string | null; setOpen: (id: string | null) => void;
}) {
  const [asking, setAsking] = useState<Extra | null>(null);
  const { extras } = draft;
  const save = (next: Extra[]) => change({ extras: next });
  const slugFor = (extra: Extra, title: string) => {
    // Yayındaki sayfanın adresi, başlığı değişse de aynı kalır; dışarıda paylaşılmış bağlantılar bozulmaz.
    const fixed = live?.site.extras.find(({ id, kind }) => id === extra.id && kind === 'sayfa')?.slug;
    return fixed || extraSlug(title, extras.filter(({ id, lang }) => id !== extra.id && lang === extra.lang).map(({ slug }) => slug));
  };
  const set = (id: string, patch: Partial<Extra>) => save(extras.map((extra) => (extra.id === id ? { ...extra, ...patch } : extra)));
  const add = (kind: ExtraKind, title = '', text = '') => {
    const fresh: Extra = { id: newExtraId(), kind, lang: 'tr', title, slug: '', text, image: null, href: '', on: true };
    save([...extras, { ...fresh, slug: title && kind === 'sayfa' ? slugFor(fresh, title) : '' }]);
    setOpen(fresh.id);
    requestAnimationFrame(() => document.getElementById('site-' + extraKey(fresh.id))?.focus());
  };
  const remove = (extra: Extra) => {
    setAsking(null);
    const key = extraKey(extra.id);
    change({ extras: extras.filter(({ id }) => id !== extra.id), menu: { ...draft.menu, order: draft.menu.order.filter((item) => item !== key), quiet: draft.menu.quiet.filter((item) => item !== key) } });
  };
  const full = extras.length >= MAX_EXTRAS;
  const unused = ready(draft).filter(({ title }) => !extras.some((extra) => extra.title === title));

  return (
    <>
      <section className={card}>
        <PartHead title="Kendi sayfa ve bölümleriniz" note="Sitenize istediğiniz kadar içerik ekleyin. Eklediğiniz her şey menüde de görünür, yerini Menü ve sıra bölümünden değiştirirsiniz." />
        {!full && (
          <>
            <div className="grid gap-2 sm:max-lg:grid-cols-3">
              {(Object.keys(KINDS) as ExtraKind[]).map((kind) => {
                const { add: label, note, icon: Icon } = KINDS[kind];
                return (
                  <button key={kind} type="button" onClick={() => add(kind)} className="flex min-h-11 items-start gap-3 rounded-xl border border-[var(--border)] p-3 text-left hover:border-[var(--primary)] sm:max-lg:flex-col sm:max-lg:gap-2">
                    <Icon size={18} aria-hidden className="mt-0.5 shrink-0" />
                    <span className="text-sm"><span className="block font-semibold">{label}</span><span className="block text-[var(--secondary)]">{note}{kind === 'sayfa' && !pro && ', Pro ile'}</span></span>
                  </button>
                );
              })}
            </div>
            {unused.length > 0 && (
              <div className="space-y-2">
                <p className={hint}>Hazır başlayın:</p>
                <div className="flex flex-wrap gap-2">
                  {unused.map(({ kind, title, text }) => (
                    <button key={title} type="button" onClick={() => add(kind, title, text)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border)] px-3 text-sm hover:border-[var(--primary)]"><Plus size={14} aria-hidden />{title}</button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        {full && <p className={hint}>En çok {MAX_EXTRAS} parça eklenebilir.</p>}
      </section>

      {extras.length > 0 && (
        <ul className="space-y-3">
          {extras.map((extra, at) => {
            const { id, kind, title } = extra;
            const { name, icon: Icon } = KINDS[kind];
            const shown = open === id;
            const key = extraKey(id);
            const problem = problems.find(({ field }) => field === key);
            const label = title.trim() || name;
            return (
              <li key={id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
                <div className="flex flex-wrap items-center gap-1 p-2">
                  <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? null : id)} className="flex min-h-11 min-w-0 flex-1 basis-36 items-center gap-3 rounded-lg px-2 text-left">
                    <Icon size={18} aria-hidden className="shrink-0" />
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{label}</span><span className={cn('block text-xs', problem ? 'text-[var(--error)]' : 'text-[var(--secondary)]')}>{problem ? 'Tamamlanmadı' : name}</span></span>
                    <ChevronDown size={17} aria-hidden className={cn('shrink-0 transition-transform', shown && 'rotate-180')} />
                  </button>
                  <Shown small on={extra.on} name={label} onChange={() => set(id, { on: !extra.on })} />
                  <RowTools name={label} at={at} count={extras.length} move={(by) => save(moved(extras, at, by))} remove={() => (extra.text.trim() || extra.image ? setAsking(extra) : remove(extra))} />
                </div>
                {shown && (
                  <div className="space-y-4 border-t border-[var(--border)] p-4">
                    <div className={cn('grid gap-3', draft.en.on && 'sm:max-lg:grid-cols-[minmax(0,1fr)_9rem]')}>
                      <div className="space-y-1.5">
                        <label htmlFor={'site-' + key} className={labelClass}>{kind === 'baglanti' ? 'Menüde yazacak ad' : 'Başlık'}</label>
                        <Input id={'site-' + key} value={title} maxLength={60} autoComplete="off" onChange={(event) => set(id, { title: event.target.value, ...(kind === 'sayfa' && { slug: slugFor(extra, event.target.value) }) })} />
                      </div>
                      {draft.en.on && (
                        <label className="space-y-1.5"><span className={labelClass}>Sürüm</span>
                          <Select value={extra.lang} onChange={(event) => set(id, { lang: event.target.value as Extra['lang'] })}><option value="tr">Türkçe</option><option value="en">İngilizce</option></Select>
                        </label>
                      )}
                    </div>
                    {kind === 'sayfa' && title.trim() && <p className={cn(hint, 'break-all')}>Sayfanın adresi: {sitePage('page', extra.lang, extra.slug || id)}</p>}
                    {kind === 'baglanti' ? (
                      <div className="space-y-1.5">
                        <label htmlFor={`site-adres-${id}`} className={labelClass}>Bağlantının adresi</label>
                        <Input id={`site-adres-${id}`} value={extra.href} maxLength={300} inputMode="url" autoComplete="off" placeholder="Örnek: www.ankarabarosu.org.tr" onChange={(event) => set(id, { href: event.target.value })} />
                      </div>
                    ) : (
                      <>
                        <RichField id={`site-metin-${id}`} label="Metin" value={extra.text} max={MAX_EXTRA_TEXT} lang={extra.lang === 'en' ? 'en' : undefined} onChange={(text) => set(id, { text })} />
                        <WidePhoto owner={owner} value={extra.image} name={label} onChange={(image) => set(id, { image })} />
                      </>
                    )}
                    {problem && <p className="text-sm text-[var(--error)]">{problem.text}</p>}
                    <Findings items={findings.filter(({ field }) => field === key)} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {asking && (
        <ConfirmDialog title={`“${asking.title || KINDS[asking.kind].name}” silinsin mi?`} action="Sil" cancel={() => setAsking(null)} confirm={() => remove(asking)}>
          <p>Metni ve fotoğrafı taslağınızdan silinir. Saklamak isterseniz silmek yerine gizleyebilirsiniz.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
