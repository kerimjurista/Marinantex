'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import type { Editor } from '@tiptap/react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { NOTES_SHARE, layoutBook, renderBook, renderNotes, type BookLayout, type BookNote, type BookSize } from '@/apps/web/lib/editor/book-layout';
import { PAGE_GAP_PX } from '@/apps/web/lib/editor/pagination';
import { useReturnFocus } from '@/components/ui/workspace-dialog';

const TEXT_SIZES = [80, 90, 100, 115, 130, 150, 175, 200] as const;
const SIZE_KEY = 'udf-book-text-size';
const TOP_BAR = 52;
const BOTTOM_BAR = 48;
const A4 = 210 / 297;

const STYLE = `
[data-book] .ProseMirror { position: relative; min-height: 0 !important; outline: none; }
[data-book] .ProseMirror > :first-child { margin-top: 0; }
[data-book] .ProseMirror :is(p, li, h1, h2, h3, h4, h5, h6) { overflow-wrap: break-word; }
[data-book] .ProseMirror hr { margin: 0; border: 0; }
[data-book] .ProseMirror hr::after { display: none; }
[data-book] .ProseMirror .doc-comment { background: none; border: 0; cursor: inherit; }
[data-book] .ProseMirror sup[data-note] { padding: 0 .25em; }
[data-book] .ProseMirror sup[data-note]::after { content: none; }
[data-book] .ProseMirror sup[data-note]:focus-visible { outline: 2px solid #1d4ed8; }
[data-book-notes] { border-top: 1px solid #64748b; padding-top: 6px; font: 10pt/1.25 "Times New Roman", serif; color: #0f172a; }
[data-book-notes] p { margin: 0 0 2pt; overflow-wrap: anywhere; }
[data-book-notes] sup { position: static; vertical-align: super; font-size: .7em; line-height: 0; }`;

interface View {
  /** Yan yana görünen sayfa sayısı. */
  spread: 1 | 2;
  /** Ekrandaki sayfa ölçüsü. */
  width: number;
  height: number;
  narrow: boolean;
}

function viewOf(): View {
  const { innerWidth, innerHeight } = window;
  const narrow = innerWidth < 640;
  const height = Math.max(240, innerHeight - TOP_BAR - BOTTOM_BAR - (narrow ? 0 : 16));
  if (narrow) return { spread: 1, width: innerWidth, height, narrow };
  const room = innerWidth - 136;
  const wide = height * A4;
  // İki sayfa, her biri rahat okunacak kadar genişse yan yana durur.
  if (room / 2 >= 430) return { spread: 2, width: Math.floor(Math.min(room / 2, Math.max(wide, 430))), height, narrow };
  return { spread: 1, width: Math.floor(Math.min(room, Math.max(wide, 560))), height, narrow };
}

function readSize(): number {
  try {
    const size = Number(window.localStorage.getItem(SIZE_KEY));
    return (TEXT_SIZES as readonly number[]).includes(size) ? size : 100;
  } catch {
    return 100;
  }
}

/** Belgeyi ekranı kaplayan kitap sayfalarında gösterir. Belgeyi değiştirmez. */
export function BookReader({ editor, title, editorClass, startBlock, close }: {
  editor: Editor;
  title: string;
  /** Metnin editördekiyle aynı görünmesini sağlayan sınıflar. */
  editorClass: string;
  /** Okumanın süreceği blok. */
  startBlock: number;
  /** En son okunan sayfanın ilk bloğunu verir. */
  close: (block: number) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const windowRefs = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)] as const;
  const sheetsRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState(viewOf);
  const [textSize, setTextSize] = useState(readSize);
  const [layout, setLayout] = useState<BookLayout | null>(null);
  const [page, setPage] = useState(0);
  const [note, setNote] = useState<(BookNote & { left: number; top: number; above: boolean; mark: HTMLElement }) | null>(null);
  const blockRef = useRef(startBlock);
  const directionRef = useRef(0);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  useReturnFocus();

  const scale = (textSize / 100) * (view.narrow ? 1.15 : Math.min(1.35, Math.max(1, view.width / 640)));
  const size = useMemo<BookSize>(() => {
    const width = view.width / scale;
    return { width, height: view.height / scale, marginX: view.narrow ? 20 / scale : Math.min(72, width * 0.11), marginY: view.narrow ? 20 / scale : Math.min(64, (view.height / scale) * 0.08) };
  }, [scale, view]);

  const finish = useCallback(() => {
    if (window.document.fullscreenElement) void window.document.exitFullscreen().catch(() => undefined);
    close(blockRef.current);
  }, [close]);
  const finishRef = useRef(finish);
  finishRef.current = finish;

  // Kapalı pencerede ölçü alınamaz; sayfalara bölmeden önce açılır.
  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    dialog.focus();
    const onResize = () => setView((old) => {
      const next = viewOf();
      return JSON.stringify(next) === JSON.stringify(old) ? old : next;
    });
    // Tarayıcı tam ekrandan Esc ile çıkarsa tuş sayfaya gelmez; okuma da kapanır.
    let wasFull = Boolean(window.document.fullscreenElement);
    const onFullscreen = () => {
      const full = Boolean(window.document.fullscreenElement);
      if (wasFull && !full) finishRef.current();
      wasFull = full;
    };
    window.addEventListener('resize', onResize);
    window.document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      window.removeEventListener('resize', onResize);
      window.document.removeEventListener('fullscreenchange', onFullscreen);
      dialog.close();
    };
  }, []);

  useLayoutEffect(() => {
    const stage = stageRef.current!;
    let alive = true;
    const build = () => {
      if (!alive || editor.isDestroyed) return;
      const { doc } = editor.state;
      const { flow, notes } = renderBook(doc, size);
      const gaps = window.document.createElement('div');
      const content = window.document.createElement('div');
      content.style.cssText = `padding:${size.marginY}px ${size.marginX}px 0`;
      // Yazı tipi seçilmemiş metin, editördeki varsayılan yazıyla görünür.
      const { fontFamily, fontSize, lineHeight } = getComputedStyle(editor.view.dom);
      const ratio = parseFloat(lineHeight) / parseFloat(fontSize);
      Object.assign(flow.style, { fontFamily, fontSize, ...(ratio ? { lineHeight: String(ratio) } : {}) });
      for (const image of flow.querySelectorAll('img')) image.style.maxHeight = `${(size.height - 2 * size.marginY) * 0.9}px`;
      content.append(gaps, flow);
      stage.replaceChildren(content);
      const next = layoutBook(stage, gaps, flow, doc, notes, size);
      // Sayfalar aynı metnin iki kopyasına açılan pencerelerdir.
      windowRefs[0].current?.replaceChildren(content);
      windowRefs[1].current?.replaceChildren(content.cloneNode(true));
      setNote(null);
      setLayout(next);
      setPage(blockRef.current > 0 ? (next.blockPages[blockRef.current] ?? 0) : 0);
    };
    const start = () => {
      build();
      if (!alive) return;
      // Yazı tipi veya görsel sonradan gelirse satırlar kayar.
      const images = [...(windowRefs[0].current?.querySelectorAll('img') ?? [])].filter((image) => !image.complete);
      const fonts = window.document.fonts.status === 'loading' ? window.document.fonts.ready : null;
      if (fonts || images.length) void Promise.all([fonts, ...images.map((image) => image.decode().catch(() => undefined))]).then(build);
    };
    // Uzun belgede bölme sürebilir; önce pencere çizilsin.
    let timer = 0;
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(start);
    });
    return () => {
      alive = false;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pencereler hep aynı iki kutudur
  }, [editor, size, view.spread]);

  const pages = layout?.pages ?? 1;
  const first = view.spread === 2 ? page - (page % 2) : page;
  const lastStart = view.spread === 2 ? pages - 1 - ((pages - 1) % 2) : pages - 1;
  const go = useCallback((target: number, direction = Math.sign(target - first)) => {
    const next = Math.max(0, Math.min(lastStart, target));
    if (next === first) return;
    directionRef.current = direction;
    setNote(null);
    setPage(next);
    blockRef.current = next === 0 ? 0 : Math.max(0, layout?.blockPages.findIndex((at) => at >= next) ?? 0);
  }, [first, lastStart, layout]);
  const turn = (direction: 1 | -1) => go(first + direction * view.spread, direction);

  // Sayfa çevrilirken yeni sayfa geldiği yönden kayar.
  useLayoutEffect(() => {
    const direction = directionRef.current;
    directionRef.current = 0;
    if (!direction || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    sheetsRef.current?.animate([{ transform: `translateX(${direction * 36}px)`, opacity: 0.35 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
  }, [first]);

  const changeSize = (step: 1 | -1) => {
    const next = TEXT_SIZES[(TEXT_SIZES as readonly number[]).indexOf(textSize) + step];
    if (!next) return;
    setTextSize(next);
    try {
      window.localStorage.setItem(SIZE_KEY, String(next));
    } catch {
      // Saklanamazsa yalnız bu okumada geçerlidir.
    }
  };

  function openNote(mark: HTMLElement) {
    const number = Number(mark.dataset.note);
    const text = layout?.notes.flat().find((item) => item.number === number)?.text;
    if (!text || note?.mark === mark) return setNote(null);
    const rect = mark.getBoundingClientRect();
    const above = rect.top > window.innerHeight / 2;
    const width = Math.min(352, window.innerWidth - 24);
    setNote({ number, text, mark, above, left: Math.max(12, Math.min(rect.left - width / 2, window.innerWidth - width - 12)), top: above ? window.innerHeight - rect.top + 8 : rect.bottom + 8 });
  }
  const markOf = (target: EventTarget) => (target instanceof Element ? target.closest<HTMLElement>('sup[data-note]') : null);
  const onClick = (event: MouseEvent) => {
    const mark = markOf(event.target);
    if (mark) openNote(mark);
    else if (!(event.target as Element).closest('[data-book-note]')) setNote(null);
  };

  function onKeyDown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const { key } = event;
    const mark = markOf(event.target);
    const control = (event.target as Element).closest('button, input, a');
    const steps: Record<string, () => void> = {
      ArrowRight: () => turn(1),
      PageDown: () => turn(1),
      ArrowLeft: () => turn(-1),
      PageUp: () => turn(-1),
      Home: () => go(0),
      End: () => go(lastStart),
      '+': () => changeSize(1),
      '-': () => changeSize(-1),
    };
    if (mark && (key === 'Enter' || key === ' ')) openNote(mark);
    else if (key === ' ' && !control) turn(event.shiftKey ? -1 : 1);
    else if (steps[key]) steps[key]();
    else return;
    event.preventDefault();
  }

  // Dokunmatik yüzeyde tek kaydırma birçok olay gönderir; durana kadar bir sayfa çevrilir.
  const wheelRef = useRef(0);
  const turnRef = useRef(turn);
  turnRef.current = turn;
  useEffect(() => {
    const dialog = dialogRef.current!;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || (event.target as Element).closest('[data-scrolls]')) return;
      event.preventDefault();
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      const rested = event.timeStamp - wheelRef.current > 150;
      wheelRef.current = event.timeStamp;
      if (rested && Math.abs(delta) >= 2) turnRef.current(delta > 0 ? 1 : -1);
    };
    dialog.addEventListener('wheel', onWheel, { passive: false });
    return () => dialog.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (event: PointerEvent) => {
    swipeRef.current = event.pointerType === 'mouse' ? null : { x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (event: PointerEvent) => {
    const start = swipeRef.current;
    swipeRef.current = null;
    if (!start || !window.getSelection()?.isCollapsed) return;
    const x = event.clientX - start.x;
    if (Math.abs(x) > 45 && Math.abs(x) > 1.5 * Math.abs(event.clientY - start.y)) turn(x < 0 ? 1 : -1);
  };

  const shown = Array.from({ length: view.spread }, (_, index) => first + index);
  const label = shown.filter((index) => index < pages).map((index) => index + 1).join('-');
  const tool = 'inline-flex h-10 min-w-10 items-center justify-center rounded-md px-2 text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--text)_9%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring,var(--primary))] disabled:invisible';
  const side = `${tool} absolute inset-y-0 z-[2] my-auto !h-24 w-12 max-sm:hidden`;

  return (
    <dialog
      ref={dialogRef}
      aria-label={`Kitap gibi oku: ${title}`}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        if (note) setNote(null);
        else finish();
      }}
      onKeyDown={onKeyDown}
      onClick={onClick}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none flex-col overflow-hidden border-0 bg-[var(--bg)] p-0 text-[var(--text)] !outline-none open:flex"
    >
      <style>{STYLE}</style>
      <header className="flex shrink-0 items-center gap-1 px-3" style={{ height: TOP_BAR }}>
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h2>
        <button type="button" className={`${tool} text-sm`} aria-label="Yazıyı küçült" title="Yazıyı küçült" disabled={textSize === TEXT_SIZES[0]} onClick={() => changeSize(-1)}>
          A−
        </button>
        <button type="button" className={`${tool} text-lg`} aria-label="Yazıyı büyüt" title="Yazıyı büyüt" disabled={textSize === TEXT_SIZES[TEXT_SIZES.length - 1]} onClick={() => changeSize(1)}>
          A+
        </button>
        <button type="button" className={tool} aria-label="Okumayı kapat" title="Kapat (Esc)" onClick={finish}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </header>

      <div className={`relative flex min-h-0 flex-1 justify-center overflow-hidden [touch-action:pan-y_pinch-zoom] ${editorClass}`} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => (swipeRef.current = null)}>
        <button type="button" className={`${side} left-3`} aria-label="Önceki sayfa" title="Önceki sayfa (←)" disabled={first === 0} onClick={() => turn(-1)}>
          <ChevronLeft className="h-7 w-7" aria-hidden />
        </button>
        <div ref={sheetsRef} className="flex shadow-[0_1px_6px_rgba(15,23,42,0.25)]" style={{ height: view.height }}>
          {Array.from({ length: view.spread }, (_, index) => (
            <div key={index} className={`relative overflow-hidden bg-white ${index ? 'border-l border-slate-300' : ''}`} style={{ width: view.width, height: view.height }}>
              <div data-simple-page data-paged={size.width >= 440 ? '' : undefined} data-book className="relative overflow-clip bg-white" style={{ width: size.width, height: size.height, zoom: scale }}>
                <div
                  ref={windowRefs[index as 0 | 1]}
                  className="absolute inset-x-0"
                  style={{ top: -(first + index) * (size.height + PAGE_GAP_PX), visibility: layout && first + index < pages ? 'visible' : 'hidden' }}
                />
                <Notes notes={layout?.notes[first + index] ?? []} size={size} />
              </div>
            </div>
          ))}
        </div>
        <button type="button" className={`${side} right-3`} aria-label="Sonraki sayfa" title="Sonraki sayfa (→)" disabled={first >= lastStart} onClick={() => turn(1)}>
          <ChevronRight className="h-7 w-7" aria-hidden />
        </button>
        {/* Sayfalar burada, görünmeden ölçülür. */}
        <div aria-hidden inert className="pointer-events-none invisible absolute left-0 top-0 h-0 overflow-hidden [contain:layout_style]">
          <div ref={stageRef} data-simple-page data-paged={size.width >= 440 ? '' : undefined} data-book className="relative" style={{ width: size.width, zoom: scale }} />
        </div>
      </div>

      <footer className="flex shrink-0 items-center justify-center gap-3 px-3" style={{ height: BOTTOM_BAR }}>
        <button type="button" className={`${tool} sm:hidden`} aria-label="Önceki sayfa" disabled={first === 0} onClick={() => turn(-1)}>
          <ChevronLeft className="h-6 w-6" aria-hidden />
        </button>
        {lastStart > 0 ? (
          <input
            type="range"
            aria-label="Sayfaya git"
            aria-valuetext={`Sayfa ${label}`}
            min={0}
            max={lastStart / view.spread}
            value={first / view.spread}
            onChange={(event) => go(Number(event.target.value) * view.spread)}
            className="w-[min(40vw,20rem)] accent-[var(--ink-accent,#1a4447)]"
          />
        ) : null}
        <span aria-live="polite" className="min-w-16 text-center text-sm tabular-nums">
          {layout ? `${label} / ${pages}` : 'Sayfalar hazırlanıyor'}
        </span>
        <button type="button" className={`${tool} sm:hidden`} aria-label="Sonraki sayfa" disabled={first >= lastStart} onClick={() => turn(1)}>
          <ChevronRight className="h-6 w-6" aria-hidden />
        </button>
      </footer>

      {note ? (
        <div
          data-book-note
          data-scrolls
          role="status"
          className="fixed z-[3] max-h-[40vh] w-[min(22rem,calc(100vw-24px))] overflow-y-auto rounded-lg border border-slate-300 bg-white p-3 text-sm leading-6 text-slate-900 shadow-lg [overflow-wrap:anywhere]"
          style={note.above ? { left: note.left, bottom: note.top } : { left: note.left, top: note.top }}
        >
          <strong className="font-semibold">Dipnot {note.number}.</strong> {note.text}
        </div>
      ) : null}
    </dialog>
  );
}

function Notes({ notes, size }: { notes: readonly BookNote[]; size: BookSize }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    ref.current?.replaceChildren(...(notes.length ? [renderNotes(notes)] : []));
  }, [notes]);
  const room = (size.height - 2 * size.marginY) * NOTES_SHARE;
  return <div ref={ref} data-scrolls={notes.length ? '' : undefined} className="absolute overflow-y-auto bg-white" style={{ left: size.marginX, right: size.marginX, bottom: size.marginY, maxHeight: room }} />;
}
