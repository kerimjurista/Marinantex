'use client';

import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ArrowLeft, ArrowRight, RotateCw, Trash2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { messages } from '../messages';
import { createRenderSchedule, gridBox, gridClass, gridColumns, gridTarget, PageCanvas, usePdfPreview, type RenderSchedule } from './page-canvas';
import { focusRing, mutedText } from './styles';

// Sayfa Düzenle ızgarası: sürükle-bırak, sayfa başına düğmeler ve klavye.
// Düzenin sahibi araçtır (tools/organize-state.ts); burada yalnızca etkileşim vardır.

const t = messages.options.organize;

type Control = 'tile' | 'back' | 'forward' | 'rotate' | 'remove';

interface Handlers {
  onMove: (page: number, to: number, control: Control) => void;
  onRotate: (page: number) => void;
  onRemove: (page: number) => void;
  onActivate: (page: number) => void;
  onDragStart: (page: number) => void;
  onDrop: (to: number) => void;
  onDragEnd: () => void;
}

interface TileProps {
  doc: PDFDocumentProxy | null;
  page: number;
  rotate: number;
  index: number;
  total: number;
  active: boolean;
  root: HTMLElement | null;
  schedule: RenderSchedule;
  handlers: Handlers;
}

const iconButton = cn(
  'flex h-11 min-w-0 flex-1 items-center justify-center rounded-[var(--radius-xs)] hover:bg-[color-mix(in_srgb,var(--primary),transparent_90%)] disabled:opacity-35',
  focusRing,
);

const OrganizerTile = memo(function OrganizerTile({ doc, page, rotate, index, total, active, root, schedule, handlers }: TileProps) {
  const [over, setOver] = useState(false);
  // Sekme sırası yalnızca etkin karenin düğmelerinden geçer; 500 sayfada 2000 kez Tab gerekmez.
  const tabIndex = active ? 0 : -1;
  return (
    <li
      data-page={page}
      draggable
      onFocus={() => handlers.onActivate(page)}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(page));
        handlers.onDragStart(page);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDragEnd={handlers.onDragEnd}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setOver(false);
        handlers.onDrop(index);
      }}
      className={cn(
        'select-none rounded-[var(--radius-xs)] border bg-[var(--main-surface-3,var(--surface))] p-1 text-center',
        over ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]' : 'border-[var(--main-border,var(--border))]',
      )}
    >
      <div
        role="group"
        aria-label={t.tile(page, index + 1, total, rotate)}
        tabIndex={tabIndex}
        data-control="tile"
        className={cn('cursor-grab rounded-[var(--radius-xs)] pb-1', focusRing)}
      >
        <PageCanvas doc={doc} pageNumber={page} rotate={rotate} root={root} schedule={schedule} />
        <span className={cn('text-xs', mutedText)} aria-hidden>
          {t.tileCaption(page, rotate)}
        </span>
      </div>
      <div className="grid grid-cols-2">
        <button type="button" data-control="back" tabIndex={tabIndex} disabled={index === 0} aria-label={t.moveBack(page)} title={t.moveBack(page)} className={iconButton} onClick={() => handlers.onMove(page, index - 1, 'back')}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
        </button>
        <button type="button" data-control="forward" tabIndex={tabIndex} disabled={index === total - 1} aria-label={t.moveForward(page)} title={t.moveForward(page)} className={iconButton} onClick={() => handlers.onMove(page, index + 1, 'forward')}>
          <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
        <button type="button" data-control="rotate" tabIndex={tabIndex} aria-label={t.rotate(page)} title={t.rotate(page)} className={iconButton} onClick={() => handlers.onRotate(page)}>
          <RotateCw className="h-4 w-4" aria-hidden />
        </button>
        <button type="button" data-control="remove" tabIndex={tabIndex} aria-label={t.remove(page)} title={t.remove(page)} className={cn(iconButton, 'text-[var(--error)]')} onClick={() => handlers.onRemove(page)}>
          <Trash2 className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </li>
  );
});

/** Karelerin arasına ya da son satırdaki boşluğa bırakılınca en yakın karenin sırası kullanılır. */
function nearestIndex(list: HTMLElement, x: number, y: number): number {
  let best = 0;
  let shortest = Infinity;
  Array.from(list.children).forEach((item, index) => {
    const box = item.getBoundingClientRect();
    const distance = Math.hypot(x - (box.left + box.width / 2), y - (box.top + box.height / 2));
    if (distance < shortest) {
      shortest = distance;
      best = index;
    }
  });
  return best;
}

export interface PageOrganizerProps {
  file: File | undefined;
  pageCount: number;
  items: readonly { page: number; rotate: number }[];
  canUndo: boolean;
  onMove: (page: number, to: number) => void;
  onRotate: (page: number) => void;
  onRemove: (page: number) => void;
  onRotateAll: () => void;
  onUndo: () => void;
}

export function PageOrganizer(props: PageOrganizerProps) {
  const { file, pageCount, items, canUndo, onRotateAll, onUndo } = props;
  const { doc, failed } = usePdfPreview(file);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [schedule] = useState(createRenderSchedule);
  const [activePage, setActivePage] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const dragged = useRef<number | null>(null);
  const pendingFocus = useRef<{ page: number; control: Control } | null>(null);
  const hintId = useId();
  const active = items.some((item) => item.page === activePage) ? activePage : (items[0]?.page ?? null);

  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  // Kare taşınınca DOM'da yer değiştirir ve odağı kaybeder; odak aynı karenin aynı düğmesine geri verilir.
  useLayoutEffect(() => {
    const wanted = pendingFocus.current;
    if (!wanted) return;
    pendingFocus.current = null;
    const tile = listRef.current?.querySelector(`[data-page="${wanted.page}"]`);
    const control = tile?.querySelector<HTMLButtonElement>(`[data-control="${wanted.control}"]`);
    const target = control && !control.disabled ? control : tile?.querySelector<HTMLElement>('[data-control="tile"]');
    (target ?? undoRef.current)?.focus();
  }, [items]);

  // Geri alınacak adım kalmayınca düğme kapanır; klavye kullanıcısının odağı boşa düşmesin.
  useLayoutEffect(() => {
    if (canUndo || document.activeElement !== undoRef.current) return;
    listRef.current?.querySelector<HTMLElement>('[data-control="tile"][tabindex="0"]')?.focus();
  }, [canUndo]);

  const move = useCallback((page: number, to: number, control: Control) => {
    const count = latest.current.items.length;
    const target = Math.max(0, Math.min(count - 1, to));
    if (latest.current.items[target]?.page === page) return;
    pendingFocus.current = { page, control };
    latest.current.onMove(page, target);
    setAnnouncement(t.moved(page, target + 1));
  }, []);

  const rotate = useCallback((page: number) => {
    const current = latest.current.items.find((item) => item.page === page);
    if (!current) return;
    latest.current.onRotate(page);
    setAnnouncement(t.rotated(page, (current.rotate + 90) % 360));
  }, []);

  const remove = useCallback((page: number) => {
    const list = latest.current.items;
    const index = list.findIndex((item) => item.page === page);
    const neighbour = list[index + 1] ?? list[index - 1];
    // Son sayfa da silinirse odak "Geri al" düğmesine gider.
    pendingFocus.current = { page: neighbour?.page ?? -1, control: 'tile' };
    latest.current.onRemove(page);
    setAnnouncement(t.removed(page));
  }, []);

  const [handlers] = useState<Handlers>(() => ({
    onMove: move,
    onRotate: rotate,
    onRemove: remove,
    onActivate: setActivePage,
    onDragStart: (page) => {
      dragged.current = page;
    },
    onDrop: (to) => {
      if (dragged.current !== null) move(dragged.current, to, 'tile');
      dragged.current = null;
    },
    onDragEnd: () => {
      dragged.current = null;
    },
  }));

  function undo() {
    onUndo();
    setAnnouncement(t.undone);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (canUndo) undo();
    }
  }

  function onGridKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    const list = listRef.current;
    if (!list || active === null || event.ctrlKey || event.metaKey) return;
    const index = items.findIndex((item) => item.page === active);
    const target = gridTarget(event.key, index, items.length, gridColumns(list));
    if (target !== null) {
      event.preventDefault();
      if (event.altKey) move(active, target, 'tile');
      else list.querySelector<HTMLElement>(`[data-page="${items[target].page}"] [data-control="tile"]`)?.focus();
      return;
    }
    if (event.altKey) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      remove(active);
    } else if (event.key.toLowerCase() === 'r') {
      event.preventDefault();
      rotate(active);
    }
  }

  return (
    <section aria-label={t.label} onKeyDown={onKeyDown} className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          disabled={items.length === 0}
          onClick={() => {
            onRotateAll();
            setAnnouncement(t.rotatedAll);
          }}
        >
          <RotateCw className="h-4 w-4" aria-hidden />
          {t.rotateAll}
        </Button>
        <Button ref={undoRef} variant="outline" disabled={!canUndo} onClick={undo}>
          <Undo2 className="h-4 w-4" aria-hidden />
          {t.undo}
        </Button>
        <span className="text-sm font-medium">{t.summary(items.length, pageCount)}</span>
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
        <ul
          ref={listRef}
          aria-label={t.label}
          aria-describedby={hintId}
          onKeyDown={onGridKeyDown}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            handlers.onDrop(nearestIndex(event.currentTarget, event.clientX, event.clientY));
          }}
          className={gridClass}
        >
          {items.map((item, index) => (
            <OrganizerTile
              key={item.page}
              doc={doc}
              page={item.page}
              rotate={item.rotate}
              index={index}
              total={items.length}
              active={item.page === active}
              root={root}
              schedule={schedule}
              handlers={handlers}
            />
          ))}
        </ul>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    </section>
  );
}
