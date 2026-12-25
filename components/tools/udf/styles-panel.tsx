'use client';

import { useId, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import type { Editor } from '@tiptap/react';
import { ArrowRightLeft, Ellipsis, Plus, RemoveFormatting, RotateCcw, Trash2, X } from 'lucide-react';
import { Dot, StyleCommands } from '@/apps/web/components/editor/style-menu';
import { clearCharacterStyle, countStyles, documentStyles, galleryStyles, inspect, resetOverrides, type Override } from '@/apps/web/lib/editor/styles/apply';
import { PROP_LABELS, TYPE_LABELS, describeStyle, previewCss, valueLabel } from '@/apps/web/lib/editor/styles/describe';
import { editorSheet } from '@/apps/web/lib/editor/styles/extension';
import { READY_SETS, resolveProps, styleOfId, type PropKey, type StyleDef, type StyleSet } from '@/apps/web/lib/editor/styles/model';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useEditorTick, type StyleTools } from './use-text-styles';

const TABS = [
  { id: 'styles', label: 'Stiller' },
  { id: 'inspector', label: 'Denetçi' },
  { id: 'sets', label: 'Setler' },
] as const;
type Tab = (typeof TABS)[number]['id'];
const FILTERS = { recommended: 'Önerilen', used: 'Kullanılanlar', document: 'Bu belgedekiler', all: 'Tümü' } as const;
type Filter = keyof typeof FILTERS;

/** Sağdaki stil bölmesi. Telefonda sayfanın üstünde açılır. */
export function StylesPanel({ editor, tools, readOnly, onManage }: { editor: Editor; tools: StyleTools; readOnly: boolean; onManage: () => void }) {
  useEditorTick(editor);
  const [tab, setTab] = useState<Tab>('styles');
  const base = useId();
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = TABS[(TABS.findIndex((item) => item.id === tab) + step + TABS.length) % TABS.length]!;
    setTab(next.id);
    event.currentTarget.querySelector<HTMLElement>(`[data-tab=${next.id}]`)?.focus();
  };
  return (
    <aside aria-label="Stil paneli" className="flex w-80 shrink-0 flex-col border-l border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text)] max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-[8] max-lg:max-w-full max-lg:shadow-xl">
      <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-3">
        <h2 className="text-sm font-semibold">Stiller</h2>
        <button type="button" aria-label="Stil panelini kapat" title="Kapat" onClick={tools.closePanel} className="inline-flex !h-7 !min-h-0 !w-7 items-center justify-center !rounded-full !p-0 hover:bg-[color-mix(in_srgb,var(--text)_9%,transparent)]">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <div role="tablist" aria-label="Stil paneli bölümleri" className="flex shrink-0 border-b border-[var(--border)] px-2" onKeyDown={onKeyDown}>
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            data-tab={item.id}
            id={`${base}-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`${base}-panel`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => setTab(item.id)}
            className="-mb-px min-h-9 border-b-2 border-transparent px-3 aria-selected:border-[var(--ink-accent,#1a4447)] aria-selected:font-medium"
          >
            {item.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-${tab}`} className="flex min-h-0 flex-1 flex-col">
        {tab === 'styles' && <StyleList editor={editor} tools={tools} readOnly={readOnly} />}
        {tab === 'inspector' && <Inspector editor={editor} tools={tools} readOnly={readOnly} />}
        {tab === 'sets' && <Sets tools={tools} readOnly={readOnly} onManage={onManage} />}
      </div>
    </aside>
  );
}

function StyleList({ editor, tools, readOnly }: { editor: Editor; tools: StyleTools; readOnly: boolean }) {
  const [filter, setFilter] = useState<Filter>('recommended');
  const [opened, setOpened] = useState<string | null>(null);
  const [tip, setTip] = useState<{ id: string; top: number; right: number } | null>(null);
  const tipId = useId();
  const { state } = editor;
  const sheet = editorSheet(editor);
  const counts = countStyles(state.doc, sheet);
  const found = inspect(state, sheet);
  const own = documentStyles(state.doc)?.list ?? [];
  const lists: Record<Filter, () => StyleDef[]> = {
    recommended: () => galleryStyles(sheet, counts),
    used: () => sheet.filter((style) => counts.has(style.id)),
    document: () => sheet.filter((style) => counts.has(style.id) || own.some((item) => item.id === style.id)),
    all: () => [...sheet],
  };
  const styles = lists[filter]();
  const overridden = Boolean(found && found.block.length + found.run.length);
  const show = (style: StyleDef, element: HTMLElement) => {
    const box = element.getBoundingClientRect();
    setTip({ id: style.id, top: box.top, right: window.innerWidth - box.left + 8 });
  };
  const tipStyle = styleOfId(sheet, tip?.id);
  return (
    <>
      <div className="px-4 py-2">
        <label className="flex items-center gap-2">
          <span className="shrink-0">Göster</span>
          <select value={filter} onChange={(event) => setFilter(event.target.value as Filter)} className="!h-9 !min-h-0 min-w-0 flex-1 !rounded-md !border !border-[var(--border)] !bg-[var(--surface)] !px-2 !py-0 text-sm">
            {Object.entries(FILTERS).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex shrink-0 gap-2 px-4 pb-2">
        <Button size="sm" variant="outline" className="flex-1 whitespace-nowrap !px-2" disabled={readOnly} onClick={tools.clear}>
          <RemoveFormatting className="h-4 w-4" aria-hidden />
          Tümünü Temizle
        </Button>
        <Button size="sm" variant="outline" className="flex-1 whitespace-nowrap !px-2" disabled={readOnly} onClick={() => tools.edit(null)}>
          <Plus className="h-4 w-4" aria-hidden />
          Yeni stil
        </Button>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-20" onScroll={() => setTip(null)}>
        {styles.map((style) => {
          const active = style.id === found?.style.id || style.id === found?.character?.id;
          return (
            <li key={style.id}>
              <div className={`flex items-center rounded-md hover:bg-[color-mix(in_srgb,var(--text)_7%,transparent)] ${active ? 'bg-[color-mix(in_srgb,var(--ink-accent,#1a4447)_14%,var(--surface))]' : ''}`} onPointerEnter={(event) => show(style, event.currentTarget)} onPointerLeave={() => setTip(null)}>
                <button
                  type="button"
                  disabled={readOnly}
                  aria-pressed={active}
                  aria-describedby={tip?.id === style.id ? tipId : undefined}
                  onMouseDown={(event) => event.preventDefault()}
                  onFocus={(event) => event.currentTarget.matches(':focus-visible') && show(style, event.currentTarget)}
                  onBlur={() => setTip(null)}
                  onKeyDown={(event) => event.key === 'Escape' && setTip(null)}
                  onClick={() => tools.apply(style.id)}
                  className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring,var(--primary))]"
                >
                  <span className="min-w-0 flex-1 truncate leading-tight" style={{ ...previewCss(resolveProps(sheet, style), 20), color: undefined }}>
                    {style.name}
                  </span>
                  {style.id === found?.style.id && overridden ? <Dot /> : null}
                  <span className="shrink-0 rounded border border-[var(--border)] px-1.5 py-0.5 text-[11px] leading-none text-[var(--secondary)]">{TYPE_LABELS[style.type]}</span>
                </button>
                <button
                  type="button"
                  aria-label={`${style.name}: stil komutları`}
                  aria-expanded={opened === style.id}
                  disabled={readOnly}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setOpened(opened === style.id ? null : style.id)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
                >
                  <Ellipsis className="h-4 w-4" aria-hidden />
                </button>
              </div>
              {opened === style.id && !readOnly ? (
                <div className="my-1 ml-2 rounded-lg border border-slate-200 bg-white p-1">
                  <StyleCommands
                    style={style}
                    count={counts.get(style.id) ?? 0}
                    overridden={overridden}
                    actions={tools}
                    run={(action) => {
                      setOpened(null);
                      action();
                    }}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
        {styles.length ? null : <li className="px-2 py-2 text-[var(--secondary)]">Burada stil yok.</li>}
      </ul>
      {tip && tipStyle ? (
        <div role="tooltip" id={tipId} className="pointer-events-none fixed z-[330] w-64 space-y-0.5 rounded-lg bg-slate-900 px-3 py-2 text-xs leading-5 text-white shadow-lg max-lg:hidden" style={{ top: tip.top, right: tip.right }}>
          <p className="font-medium">{tipStyle.name}</p>
          {describeStyle(sheet, tipStyle).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      ) : null}
    </>
  );
}

function Inspector({ editor, tools, readOnly }: { editor: Editor; tools: StyleTools; readOnly: boolean }) {
  const sheet = editorSheet(editor);
  const found = inspect(editor.state, sheet);
  if (!found) return <p className="p-4 text-[var(--secondary)]">İmleci bir paragrafa getirin.</p>;
  const reset = (label: string, action: () => void) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={readOnly}
      onMouseDown={(event) => event.preventDefault()}
      onClick={action}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-[color-mix(in_srgb,var(--text)_9%,transparent)] disabled:opacity-40"
    >
      <RotateCcw className="h-4 w-4" aria-hidden />
    </button>
  );
  const overrides = (items: Override[], none: string): ReactNode =>
    items.length ? (
      <ul className="divide-y divide-[var(--border)]">
        {items.map(({ key, value, mixed, base }) => (
          <li key={key} className="flex items-center gap-2 py-1">
            <span className="min-w-0 flex-1">
              {PROP_LABELS[key]}: <strong className="font-medium">{mixed ? 'karışık' : valueLabel(key, value)}</strong>
              <span className="block text-xs text-[var(--secondary)]">Stilde {valueLabel(key, base)}</span>
            </span>
            {reset(`${PROP_LABELS[key]}: stildeki değere döndür`, () => resetOverrides(editor, sheet, key as PropKey))}
          </li>
        ))}
      </ul>
    ) : (
      <p className="text-[var(--secondary)]">{none}</p>
    );
  const total = found.block.length + found.run.length;
  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 pb-20">
      <section className="space-y-1">
        <h3 className="font-medium">Paragraf stili</h3>
        <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-1.5">
          <span className="min-w-0 flex-1">
            <span className="block truncate">{found.style.name}</span>
            <span className="block text-xs text-[var(--secondary)]">{describeStyle(sheet, found.style)[0]}</span>
          </span>
          {found.style.id === 'normal' ? null : reset('Normal metne döndür', () => tools.apply('normal'))}
        </div>
      </section>
      <section className="space-y-1">
        <h3 className="font-medium">Elle verilen paragraf biçimi</h3>
        {overrides(found.block, 'Yok, paragraf stile uyuyor.')}
      </section>
      <section className="space-y-1">
        <h3 className="font-medium">Karakter stili</h3>
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 text-[var(--secondary)]">{found.character?.name ?? 'Yok'}</span>
          {found.character ? reset('Karakter stilini kaldır', () => clearCharacterStyle(editor, sheet)) : null}
        </div>
      </section>
      <section className="space-y-1">
        <h3 className="font-medium">Elle verilen yazı biçimi</h3>
        {overrides(found.run, 'Yok, yazı stile uyuyor.')}
      </section>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={readOnly || !total} onClick={() => resetOverrides(editor, sheet)}>
          Hepsini stile döndür
        </Button>
        <Button size="sm" variant="outline" disabled={readOnly || !total} onClick={() => tools.update(found.style.id)}>
          Stili buna göre güncelle
        </Button>
      </div>
      <p className="text-xs text-[var(--secondary)]">Yazı seçiliyse yalnız o bölüme, değilse paragrafın tamamına bakılır.</p>
    </div>
  );
}

function Sets({ tools, readOnly, onManage }: { tools: StyleTools; readOnly: boolean; onManage: () => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = tools.saveSet(name);
    setError(problem ?? '');
    if (!problem) setName('');
  }
  const card = (set: StyleSet, own = false) => (
    <li key={set.id} className="flex items-stretch gap-1">
      <button type="button" disabled={readOnly} onMouseDown={(event) => event.preventDefault()} onClick={() => tools.applySet(set)} className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-slate-900 hover:border-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring,var(--primary))] disabled:opacity-50">
        <SetPreview set={set} />
        {set.hint ? <span className="mt-1 block text-xs text-slate-500">{set.hint}</span> : null}
      </button>
      {own ? (
        <button type="button" aria-label={`${set.name} setini sil`} title="Seti sil" onClick={() => tools.removeSet(set.id)} className="inline-flex w-8 shrink-0 items-center justify-center">
          <Trash2 className="h-4 w-4" aria-hidden />
        </button>
      ) : null}
    </li>
  );
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 pb-20">
      <p className="text-xs text-[var(--secondary)]">Set, belgedeki normal metnin ve bütün başlıkların görünümünü birlikte değiştirir. Elle verdiğiniz biçimler kalır.</p>
      <ul className="space-y-2">
        {READY_SETS.map((set) => card(set))}
        {tools.sets.map((set) => card(set, true))}
      </ul>
      <form onSubmit={submit} className="space-y-1">
        <label className="block space-y-1">
          <span>Bu belgenin görünümünü set olarak kaydet</span>
          <span className="flex gap-2">
            <Input value={name} maxLength={40} placeholder="Setin adı" className="!min-h-9 !py-1" onChange={(event) => setName(event.target.value)} />
            <Button type="submit" size="sm" variant="outline">
              Kaydet
            </Button>
          </span>
        </label>
        {error ? (
          <p role="alert" className="text-xs text-red-700">
            {error}
          </p>
        ) : null}
      </form>
      <Button variant="outline" size="sm" className="w-full" onClick={onManage}>
        <ArrowRightLeft className="h-4 w-4" aria-hidden />
        Stil yöneticisi: kopyala, taşı, sil
      </Button>
    </div>
  );
}

function SetPreview({ set }: { set: StyleSet }) {
  const props = (id: string) => ({ ...set.styles.find((style) => style.id === 'normal')?.props, bold: false, ...set.styles.find((style) => style.id === id)?.props });
  return (
    <>
      <span className="block truncate leading-tight" style={previewCss(props('heading1'), 18)}>
        {set.name}
      </span>
      <span className="block truncate leading-tight" style={previewCss(props('normal'), 13)}>
        Metin böyle görünür.
      </span>
    </>
  );
}
