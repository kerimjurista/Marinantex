'use client';

import { memo, useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Check, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { messages } from '../messages';
import { createRenderSchedule, gridBox, gridClass, gridColumns, gridTarget, PageCanvas, usePdfPreview, type RenderSchedule } from './page-canvas';
import { focusRing, mutedText, onPrimary } from './styles';

// Ortak sayfa seçici (Sayfa Çıkar ve Sayfa Sil). Seçimin sahibi araçtır; burada yalnızca
// tıklama, Shift ile aralık ve klavye davranışı vardır.

const t = messages.options.picker;

/** Seçimin anlamı: seçilen sayfa alınacak mı, silinecek mi? İşaret ve renk buna göre değişir. */
export type PickerTone = 'keep' | 'remove';

interface TileProps {
  doc: PDFDocumentProxy | null;
  page: number;
  selected: boolean;
  focusable: boolean;
  tone: PickerTone;
  root: HTMLElement | null;
  schedule: RenderSchedule;
  onPick: (page: number, range: boolean) => void;
}

const PickerTile = memo(function PickerTile({ doc, page, selected, focusable, tone, root, schedule, onPick }: TileProps) {
  const Icon = tone === 'remove' ? Trash2 : Check;
  const accent = tone === 'remove' ? 'var(--error)' : 'var(--primary)';
  return (
    <li
      role="option"
      aria-selected={selected}
      aria-label={t.page(page)}
      tabIndex={focusable ? 0 : -1}
      data-page={page}
      onClick={(event: MouseEvent) => onPick(page, event.shiftKey)}
      className={cn('relative cursor-pointer select-none rounded-[var(--radius-xs)] border-2 border-transparent p-1 text-center', focusRing)}
      style={selected ? { borderColor: accent, backgroundColor: `color-mix(in srgb, ${accent}, transparent 88%)` } : undefined}
    >
      <PageCanvas doc={doc} pageNumber={page} root={root} schedule={schedule} />
      <span className={cn('text-xs', selected ? 'font-semibold' : mutedText)}>{page}</span>
      {selected ? (
        <span className={cn('absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full', onPrimary)} style={{ backgroundColor: accent }}>
          <Icon className="h-4 w-4" aria-hidden />
        </span>
      ) : null}
    </li>
  );
});

export interface PagePickerProps {
  file: File | undefined;
  pageCount: number;
  selected: ReadonlySet<number>;
  tone: PickerTone;
  onChange: (pages: number[]) => void;
}

export function PagePicker({ file, pageCount, selected, tone, onChange }: PagePickerProps) {
  const { doc, failed } = usePdfPreview(file);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [schedule] = useState(createRenderSchedule);
  const [active, setActive] = useState(1);
  const listRef = useRef<HTMLUListElement>(null);
  const anchor = useRef(1);
  const hintId = useId();

  // Kareler memo'ludur; geri çağrının kimliği sabit kalsın diye güncel değerler ref'te durur.
  const latest = useRef({ selected, onChange });
  useEffect(() => {
    latest.current = { selected, onChange };
  }, [selected, onChange]);

  const pick = useCallback((page: number, range: boolean) => {
    const next = new Set(latest.current.selected);
    if (range) {
      const [from, to] = anchor.current < page ? [anchor.current, page] : [page, anchor.current];
      for (let current = from; current <= to; current++) next.add(current);
    } else {
      if (!next.delete(page)) next.add(page);
      anchor.current = page;
    }
    setActive(page);
    latest.current.onChange([...next]);
  }, []);

  const all = () => Array.from({ length: pageCount }, (_, index) => index + 1);

  function onKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    const list = listRef.current;
    if (!list) return;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      pick(active, event.shiftKey);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      onChange(all());
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = gridTarget(event.key, active - 1, pageCount, gridColumns(list));
    if (target === null) return;
    event.preventDefault();
    const page = target + 1;
    setActive(page);
    list.querySelector<HTMLElement>(`[data-page="${page}"]`)?.focus();
    if (event.shiftKey) {
      const from = Math.min(anchor.current, page);
      const to = Math.max(anchor.current, page);
      const next = new Set(selected);
      for (let current = from; current <= to; current++) next.add(current);
      onChange([...next]);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => onChange(all())} disabled={selected.size === pageCount}>
          {t.selectAll}
        </Button>
        <Button variant="outline" onClick={() => onChange(all().filter((page) => !selected.has(page)))}>
          {t.invert}
        </Button>
      </div>
      <p id={hintId} className={cn('text-xs', mutedText)}>
        {t.hint}
      </p>
      {failed ? <p className={cn('text-sm', mutedText)}>{messages.wizard.configure.previewFailed}</p> : null}
      {!doc && !failed ? (
        <p role="status" className={cn('text-sm', mutedText)}>
          {messages.wizard.configure.previewLoading}
        </p>
      ) : null}
      <div ref={setRoot} className={gridBox}>
        <ul ref={listRef} role="listbox" aria-multiselectable aria-label={t.label} aria-describedby={hintId} onKeyDown={onKeyDown} className={gridClass}>
          {Array.from({ length: pageCount }, (_, index) => (
            <PickerTile
              key={index}
              doc={doc}
              page={index + 1}
              selected={selected.has(index + 1)}
              focusable={active === index + 1}
              tone={tone}
              root={root}
              schedule={schedule}
              onPick={pick}
            />
          ))}
        </ul>
      </div>
    </div>
  );
}
