'use client';

import { useEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { Check, RotateCcw, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { EDITOR_ASCENT, thinPoints, type EditorItem, type LineEdit, type PageLine, type Point, type Rect } from '../engine/editor-model';
import type { Size } from '../engine/geometry';
import { fontStack } from '../hooks/use-editor-fonts';
import type { EditorPage } from '../hooks/use-editor-page';
import { messages } from '../messages';
import { itemBounds, keepInside, moveItem, rectFrom, resizeItem, type MeasureLine, type PlacedItem } from '../tools/editor-state';
import { ItemView, textStyle } from './editor-item';
import type { EditorMode, EditorStyle } from './editor-toolbar';
import { usePdfPreview } from './page-canvas';
import { errorBox, focusRing, mutedText } from './styles';

const t = messages.options.editor;
const MAX_WIDTH = 900;
const MAX_CANVAS_PIXELS = 16_000_000;
/** Bu kadar oynamayan dokunuş sürükleme değil, tıklamadır (ekran pikseli). */
const CLICK_PX = 4;
/** Sürüklemeden tıklanınca konan şeklin boyutu. */
const DEFAULT_SHAPE: Size = { width: 140, height: 60 };

/** Sayfa resmi. Yeni resim hazır olana kadar eskisi durur; değişiklikte sayfa göz kırpmaz. */
function PagePaint({ base, width, height, canvasRef }: { base: File | null; width: number; height: number; canvasRef: React.RefObject<HTMLCanvasElement | null> }) {
  const { doc, failed } = usePdfPreview(base ?? undefined);
  const [proxy, setProxy] = useState<PDFPageProxy | null>(null);
  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    doc.getPage(1).then(
      (page) => {
        if (!cancelled) setProxy(page);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [doc]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!proxy || !canvas || width === 0) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_CANVAS_PIXELS / (width * height)));
    const viewport = proxy.getViewport({ scale: (width / proxy.getViewport({ scale: 1 }).width) * ratio });
    const next = document.createElement('canvas');
    next.width = Math.max(1, Math.round(viewport.width));
    next.height = Math.max(1, Math.round(viewport.height));
    let cancelled = false;
    const task: RenderTask = proxy.render({ canvas: next, viewport });
    task.promise.then(
      () => {
        if (cancelled) return;
        canvas.width = next.width;
        canvas.height = next.height;
        canvas.getContext('2d')?.drawImage(next, 0, 0);
        next.width = 0;
      },
      () => {
        // Sayfa ya da boyut değişince iptal edilen çizim; yenisi hemen başlar.
      },
    );
    return () => {
      cancelled = true;
      task.cancel();
    };
  }, [proxy, width, height, canvasRef]);

  return failed ? <p className={cn('p-3', errorBox)}>{messages.wizard.configure.previewFailed}</p> : null;
}

/** Satırın çevresindeki en yaygın renk: düzenlenen satırın zemini bununla kapatılır. */
function backgroundOf(canvas: HTMLCanvasElement | null, rect: Rect, page: Size): string {
  const context = canvas?.getContext('2d');
  if (!canvas || !context || canvas.width === 0) return '#ffffff';
  const sx = canvas.width / page.width;
  const sy = canvas.height / page.height;
  const x = Math.max(0, Math.floor((rect.left - 1) * sx));
  const y = Math.max(0, Math.floor((rect.top - 1) * sy));
  const w = Math.min(canvas.width - x, Math.ceil((rect.width + 2) * sx));
  const h = Math.min(canvas.height - y, Math.ceil((rect.height + 2) * sy));
  if (w < 1 || h < 1) return '#ffffff';
  const { data } = context.getImageData(x, y, w, h);
  const counts = new Map<number, { count: number; index: number }>();
  const add = (px: number, py: number) => {
    const index = (py * w + px) * 4;
    const key = ((data[index] >> 3) << 10) | ((data[index + 1] >> 3) << 5) | (data[index + 2] >> 3);
    const entry = counts.get(key);
    if (entry) entry.count++;
    else counts.set(key, { count: 1, index });
  };
  for (let px = 0; px < w; px++) {
    add(px, 0);
    add(px, h - 1);
  }
  for (let py = 0; py < h; py++) {
    add(0, py);
    add(w - 1, py);
  }
  const best = [...counts.values()].sort((a, b) => b.count - a.count)[0];
  return `#${[0, 1, 2].map((offset) => data[best.index + offset].toString(16).padStart(2, '0')).join('')}`;
}

/** Sitenin genel form stili (kenarlık, dolgu, en az yükseklik) sayfadaki yazıyı kaydırmasın. */
const BARE = { border: 0, borderRadius: 0, padding: 0, margin: 0, minHeight: 0, maxWidth: 'none' } as const;

/** Satır düğmelerinin yaklaşık genişliği, piksel. */
const BAR_WIDTH = 340;

const lineFont = (line: PageLine, scale: number) =>
  ({ ...textStyle, fontFamily: fontStack(line.family), fontSize: line.fontSize * scale, fontWeight: line.bold ? 700 : 400, fontStyle: line.italic ? 'italic' : 'normal' }) as const;

/** Düzenleme kutusu sayfadaki satırın tam üstüne açılır. */
function LineInput({
  line,
  edit,
  scale,
  page,
  cover,
  measure,
  onLine,
  onClose,
}: {
  line: PageLine;
  edit: LineEdit | undefined;
  scale: number;
  page: Size;
  cover: string;
  measure: MeasureLine;
  onLine: (edit: LineEdit) => void;
  onClose: () => void;
}) {
  const [first] = useState(edit?.text ?? line.text);
  const [text, setText] = useState(first);
  const input = useRef<HTMLInputElement>(null);
  const change = (next: string) => {
    setText(next);
    onLine({ id: line.id, original: line.text, text: next, cover, scanned: line.scanned });
  };
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.setSelectionRange(input.current.value.length, input.current.value.length);
  }, []);
  const width = Math.min(Math.max(line.angle === 0 ? line.width : 0, measure(text, line) * line.fontSize) + line.fontSize, page.width - Math.max(0, line.left)) * scale;
  const below = line.top + line.height + 60 / scale < page.height;
  const button = cn('inline-flex min-h-[40px] items-center gap-1 rounded-[var(--radius-sm)] px-2.5 text-xs font-medium hover:bg-[color-mix(in_srgb,var(--primary)_10%,transparent)]', focusRing);
  return (
    <div
      className="absolute z-10"
      style={{ left: line.left * scale, top: line.top * scale }}
      onBlur={(event: FocusEvent<HTMLDivElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onClose();
      }}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          change(first);
          onClose();
        }
        if (event.key === 'Enter' && event.target === input.current) {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <input
        ref={input}
        aria-label={t.lineInput}
        value={text}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => change(event.target.value)}
        className="block outline outline-2 outline-offset-2 outline-[var(--primary)]"
        style={{ ...BARE, ...lineFont(line, scale), width, height: line.height * scale, lineHeight: `${line.height * scale}px`, color: line.color, backgroundColor: cover }}
      />
      <div
        className={cn(
          'absolute flex whitespace-nowrap rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[var(--surface)] text-[var(--main-text,var(--text))] shadow-[var(--shadow-elev-1)]',
          below ? 'top-full mt-2' : 'bottom-full mb-2',
        )}
        // Sağdaki kısa satırlarda düğmeler sayfadan taşmasın.
        style={{ left: Math.max(-line.left, Math.min(0, page.width - line.left - BAR_WIDTH / scale)) * scale }}
      >
        <button type="button" className={button} onClick={() => { change(''); onClose(); }}>
          <Trash2 className="h-4 w-4" aria-hidden />
          {t.lineRemove}
        </button>
        {text !== line.text ? (
          <button type="button" className={button} onClick={() => { change(line.text); onClose(); }}>
            <RotateCcw className="h-4 w-4" aria-hidden />
            {t.lineRestore}
          </button>
        ) : null}
        <button type="button" className={button} onClick={onClose}>
          <Check className="h-4 w-4" aria-hidden />
          {t.done}
        </button>
      </div>
    </div>
  );
}

type Gesture =
  | { kind: 'ciz'; mode: EditorMode; start: Point }
  | { kind: 'tasi' | 'boyut' | 'bas' | 'uc'; item: PlacedItem; bounds: Rect; start: Point; wasSelected: boolean; moved: boolean }
  | { kind: 'sil' };

export interface EditorStageProps {
  size: Size;
  content: EditorPage;
  mode: EditorMode;
  style: EditorStyle;
  zoom: number;
  items: readonly PlacedItem[];
  imageUrls: readonly (string | null)[];
  edits: readonly LineEdit[];
  selectedId: number | null;
  /** Yazısı düzenlenen öğe. */
  typingId: number | null;
  measure: MeasureLine;
  onSelect: (id: number | null) => void;
  onType: (id: number | null) => void;
  onAdd: (item: EditorItem) => void;
  onChange: (item: PlacedItem, key?: string) => void;
  onErase: (ids: readonly number[]) => void;
  onLine: (edit: LineEdit) => void;
}

export function EditorStage({ size, content, mode, style, zoom, items, imageUrls, edits, selectedId, typingId, measure, onSelect, onType, onAdd, onChange, onErase, onLine }: EditorStageProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<SVGSVGElement>(null);
  const [boxWidth, setBoxWidth] = useState(0);
  const [draft, setDraft] = useState<EditorItem | null>(null);
  const [moving, setMoving] = useState<PlacedItem | null>(null);
  const [lineId, setLineId] = useState<{ id: number; cover: string } | null>(null);
  const gesture = useRef<Gesture | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setBoxWidth(Math.floor(entry.contentRect.width)));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const width = boxWidth > 0 ? Math.floor(Math.min(boxWidth, MAX_WIDTH) * zoom) : 0;
  const scale = width / size.width;
  const height = Math.round(size.height * scale);

  // Karartma motorda da en üste çizilir.
  const shown = useMemo(() => {
    const list = items.map((item) => (moving?.id === item.id ? moving : item));
    return [...list.filter((item) => item.kind !== 'karart'), ...list.filter((item) => item.kind === 'karart')];
  }, [items, moving]);
  const byId = useMemo(() => new Map(edits.map((edit) => [edit.id, edit])), [edits]);
  const selected = shown.find((item) => item.id === selectedId) ?? null;
  const typing = shown.find((item) => item.id === typingId) ?? null;
  const editing = lineId ? content.lines.find((line) => line.id === lineId.id) : undefined;
  const choosing = mode === 'sec';

  useEffect(() => {
    if (!choosing) setLineId(null);
  }, [choosing]);

  const pointAt = (event: { clientX: number; clientY: number }): Point => {
    const rect = layerRef.current?.getBoundingClientRect();
    if (!rect) return [0, 0];
    const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));
    return [clamp(((event.clientX - rect.left) / rect.width) * size.width, size.width), clamp(((event.clientY - rect.top) / rect.height) * size.height, size.height)];
  };

  const draftFor = (from: Point, to: Point, straight: boolean): EditorItem | null => {
    const rect = rectFrom(from, to);
    if (mode === 'cizgi' || mode === 'ok') {
      let end = to;
      if (straight) {
        const step = Math.PI / 4;
        const angle = Math.round(Math.atan2(to[1] - from[1], to[0] - from[0]) / step) * step;
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
        end = [from[0] + Math.cos(angle) * length, from[1] + Math.sin(angle) * length];
      }
      return { kind: mode, from, to: end, color: style.shapeColor, stroke: style.stroke };
    }
    if (mode === 'dikdortgen' || mode === 'elips') return { kind: mode, ...rect, color: style.shapeColor, stroke: style.stroke };
    if (mode === 'ortu') return { kind: 'ortu', ...rect, color: style.coverColor };
    if (mode === 'karart') return { kind: 'karart', ...rect, color: '#000000' };
    return null;
  };

  const erase = (event: ReactPointerEvent) => {
    const hit = document.elementsFromPoint(event.clientX, event.clientY).flatMap((element) => {
      const id = element instanceof SVGElement ? element.dataset.erase : undefined;
      return id ? [Number(id)] : [];
    });
    if (hit.length > 0) onErase(hit);
  };

  function down(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    const at = pointAt(event);
    if (choosing) {
      onSelect(null);
      return;
    }
    if (mode === 'yazi') {
      // Odak, tıklamanın kendisiyle kaybolmasın.
      event.preventDefault();
      if (typingId !== null) {
        onType(null);
        return;
      }
      onAdd({ kind: 'yazi', left: at[0], top: Math.max(0, at[1] - style.fontSize * EDITOR_ASCENT * 0.6), text: '', fontSize: style.fontSize, family: style.family, bold: style.bold, italic: style.italic, color: style.textColor });
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    if (mode === 'silgi') {
      gesture.current = { kind: 'sil' };
      erase(event);
      return;
    }
    gesture.current = { kind: 'ciz', mode, start: at };
    if (mode === 'kalem') setDraft({ kind: 'kalem', points: [at], color: style.penColor, width: style.penWidth });
    if (mode === 'fosfor') setDraft({ kind: 'fosfor', points: [at], color: style.markerColor, width: style.markerWidth });
  }

  function grab(event: ReactPointerEvent<Element>, item: PlacedItem, kind: 'tasi' | 'boyut' | 'bas' | 'uc') {
    if (event.button !== 0 || !event.isPrimary) return;
    event.stopPropagation();
    layerRef.current?.setPointerCapture(event.pointerId);
    gesture.current = { kind, item, bounds: itemBounds(item, measure), start: pointAt(event), wasSelected: item.id === selectedId, moved: false };
    onSelect(item.id);
  }

  function move(event: ReactPointerEvent<SVGSVGElement>) {
    const current = gesture.current;
    if (!current) return;
    if (current.kind === 'sil') {
      erase(event);
      return;
    }
    const at = pointAt(event);
    if (current.kind === 'ciz') {
      if (draft && 'points' in draft) {
        const native = event.nativeEvent;
        const steps = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
        const added = (steps.length > 0 ? steps : [event]).map(pointAt);
        setDraft((last) => (last && 'points' in last ? { ...last, points: [...last.points, ...added] } : last));
      } else setDraft(draftFor(current.start, at, event.shiftKey));
      return;
    }
    const dx = at[0] - current.start[0];
    const dy = at[1] - current.start[1];
    if (!current.moved && Math.hypot(dx, dy) * scale < CLICK_PX) return;
    current.moved = true;
    const { item, bounds } = current;
    if (current.kind === 'boyut') setMoving(resizeItem(item, bounds, dx, dy));
    else if (current.kind === 'tasi') {
      const inside = keepInside(bounds, dx, dy, size);
      setMoving(moveItem(item, inside.dx, inside.dy));
    } else if ('from' in item) setMoving(current.kind === 'bas' ? { ...item, from: at } : { ...item, to: at });
  }

  function up() {
    const current = gesture.current;
    gesture.current = null;
    if (!current || current.kind === 'sil') return;
    if (current.kind === 'ciz') {
      finishDrawing(current.start);
      return;
    }
    if (moving) onChange(moving);
    // Seçili yazıya bir kez daha tıklamak yazmayı açar.
    else if (current.kind === 'tasi' && current.wasSelected && current.item.kind === 'yazi') onType(current.item.id);
    setMoving(null);
  }

  function finishDrawing(start: Point) {
    setDraft(null);
    if (draft && 'points' in draft) {
      onAdd({ ...draft, points: thinPoints(draft.points) });
      return;
    }
    const drawn = draft ? itemBounds(draft, measure) : null;
    const tiny = !draft || ('from' in draft ? Math.hypot(draft.to[0] - draft.from[0], draft.to[1] - draft.from[1]) * scale < CLICK_PX * 2 : !drawn || Math.max(drawn.width, drawn.height) * scale < CLICK_PX * 2);
    const end: Point = [Math.min(size.width, start[0] + DEFAULT_SHAPE.width), Math.min(size.height, start[1] + (mode === 'cizgi' || mode === 'ok' ? 0 : DEFAULT_SHAPE.height))];
    const item = tiny ? draftFor(start, end, false) : draft;
    if (item) onAdd(item);
  }

  function cancel() {
    gesture.current = null;
    setDraft(null);
    setMoving(null);
  }

  const openLine = (line: PageLine) => {
    onSelect(null);
    setLineId({ id: line.id, cover: byId.get(line.id)?.cover ?? backgroundOf(canvasRef.current, line, size) });
  };

  const handle = 7 / (scale || 1);
  const touchHandle = 16 / (scale || 1);
  const knob = (x: number, y: number, kind: 'boyut' | 'bas' | 'uc', cursor: string) =>
    selected ? (
      <g key={kind} style={{ cursor, touchAction: 'none' }} onPointerDown={(event) => grab(event, selected, kind)}>
        <circle cx={x} cy={y} r={touchHandle} fill="transparent" />
        <circle cx={x} cy={y} r={handle} fill="#ffffff" stroke="#1d4ed8" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </g>
    ) : null;
  const frame = selected && choosing && typingId === null ? itemBounds(selected, measure) : null;

  return (
    <div className="space-y-1">
      <div
        data-editor-scroll
        className="overflow-x-auto overflow-y-hidden rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-text,var(--text))_8%,var(--surface))] p-2 sm:p-3"
      >
        <div ref={boxRef} className="w-full">
          {content.status === 'failed' ? (
            <p role="alert" className={errorBox}>
              {content.error}
            </p>
          ) : null}
          <div data-stage data-scale={scale} className="relative mx-auto" style={{ width, height, textShadow: 'none' }}>
            <div className="absolute inset-0 overflow-hidden bg-white shadow-[0_0_0_1px_var(--main-border,var(--border))]" style={{ isolation: 'isolate' }}>
              <canvas ref={canvasRef} aria-hidden className="absolute inset-0 h-full w-full" />
              <PagePaint base={content.base} width={width} height={height} canvasRef={canvasRef} />
              {/* Zemine henüz işlenmemiş yazı değişiklikleri: eski yazı bir an bile geri gelmesin. */}
              {edits.map((edit) => {
                const line = content.lines.find((entry) => entry.id === edit.id);
                if (!line || content.applied.includes(edit) || line.id === editing?.id) return null;
                return (
                  <div
                    key={edit.id}
                    aria-hidden
                    className="absolute overflow-visible whitespace-pre"
                    style={{ ...lineFont(line, scale), left: line.left * scale, top: line.top * scale, minWidth: line.width * scale, height: line.height * scale, lineHeight: `${line.height * scale}px`, color: line.color, backgroundColor: edit.cover ?? '#ffffff' }}
                  >
                    {edit.text}
                  </div>
                );
              })}
              {width > 0 ? shown.map((item) => (item.id === typingId ? null : <ItemView key={item.id} item={item} page={size} url={item.kind === 'gorsel' ? (imageUrls[item.image] ?? null) : null} />)) : null}
              {draft ? <ItemView item={draft} page={size} url={null} /> : null}
            </div>
            <svg
              ref={layerRef}
              data-editor-layer
              viewBox={`0 0 ${size.width} ${size.height}`}
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full overflow-visible"
              style={{ cursor: mode === 'yazi' ? 'text' : choosing ? 'default' : 'crosshair', touchAction: choosing || mode === 'yazi' ? 'pan-x pan-y pinch-zoom' : 'pinch-zoom' }}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={cancel}
            >
              {choosing
                ? content.lines.map((line) => {
                    const edit = byId.get(line.id);
                    const removed = edit !== undefined && edit.text.trim() === '';
                    return (
                      <rect
                        key={line.id}
                        data-line={line.id}
                        role="button"
                        tabIndex={0}
                        aria-label={removed ? t.lineRemoved(line.text) : t.line(edit?.text ?? line.text)}
                        x={line.left - 1}
                        y={line.top}
                        width={(edit && line.angle === 0 ? Math.max(line.width, measure(edit.text, line) * line.fontSize) : line.width) + 2}
                        height={line.height}
                        rx={1}
                        vectorEffect="non-scaling-stroke"
                        strokeDasharray={removed ? '4 3' : undefined}
                        className={cn(
                          'cursor-text outline-none',
                          removed ? 'fill-transparent stroke-[#b91c1c]' : edit ? 'fill-[#1d4ed8]/5 stroke-[#1d4ed8]/60' : 'fill-transparent stroke-[#1d4ed8]/20',
                          'hover:fill-[#1d4ed8]/10 hover:stroke-[#1d4ed8] focus-visible:fill-[#1d4ed8]/10 focus-visible:stroke-[#1d4ed8] focus-visible:[stroke-width:3]',
                        )}
                        onClick={() => openLine(line)}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter' && event.key !== ' ') return;
                          event.preventDefault();
                          openLine(line);
                        }}
                      />
                    );
                  })
                : null}
              {choosing
                ? shown.map((item) => {
                    if (item.id === typingId) return null;
                    const bounds = itemBounds(item, measure);
                    const shared = {
                      role: 'button',
                      tabIndex: 0,
                      'aria-label': item.kind === 'yazi' ? `${t.item.yazi}: ${item.text}` : t.item[item.kind],
                      'aria-pressed': item.id === selectedId,
                      'data-item': item.id,
                      className: 'cursor-move outline-none focus-visible:stroke-[#1d4ed8]/40',
                      style: { touchAction: 'none' },
                      onPointerDown: (event: ReactPointerEvent<Element>) => grab(event, item, 'tasi'),
                      onFocus: () => {
                        if (gesture.current === null) onSelect(item.id);
                      },
                      onKeyDown: (event: KeyboardEvent) => {
                        if (event.key === 'Enter' && item.kind === 'yazi') {
                          event.preventDefault();
                          onType(item.id);
                        }
                      },
                    } as const;
                    const reach = 14 / scale;
                    if ('points' in item) return <path key={item.id} {...shared} d={`M${item.points.map((point) => point.join(' ')).join('L')}${item.points.length === 1 ? 'h0.01' : ''}`} fill="none" stroke="transparent" strokeWidth={Math.max(item.width, reach)} strokeLinecap="round" pointerEvents="stroke" />;
                    if ('from' in item) return <line key={item.id} {...shared} x1={item.from[0]} y1={item.from[1]} x2={item.to[0]} y2={item.to[1]} stroke="transparent" strokeWidth={Math.max(item.stroke, reach)} strokeLinecap="round" pointerEvents="stroke" />;
                    return <rect key={item.id} {...shared} x={bounds.left} y={bounds.top} width={bounds.width} height={bounds.height} fill="transparent" />;
                  })
                : null}
              {mode === 'silgi'
                ? shown.map((item) =>
                    'points' in item ? (
                      <path key={item.id} data-erase={item.id} d={`M${item.points.map((point) => point.join(' ')).join('L')}${item.points.length === 1 ? 'h0.01' : ''}`} fill="none" stroke="transparent" strokeWidth={Math.max(item.width, 16 / scale)} strokeLinecap="round" pointerEvents="stroke" />
                    ) : null,
                  )
                : null}
              {frame && selected ? (
                <>
                  <rect x={frame.left - 2 / scale} y={frame.top - 2 / scale} width={frame.width + 4 / scale} height={frame.height + 4 / scale} fill="none" stroke="#1d4ed8" strokeWidth={1.5} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" pointerEvents="none" />
                  {'from' in selected
                    ? [knob(selected.from[0], selected.from[1], 'bas', 'crosshair'), knob(selected.to[0], selected.to[1], 'uc', 'crosshair')]
                    : 'points' in selected
                      ? null
                      : knob(frame.left + frame.width, frame.top + frame.height, 'boyut', 'nwse-resize')}
                </>
              ) : null}
            </svg>
            {editing && lineId ? (
              <LineInput key={editing.id} line={editing} edit={byId.get(editing.id)} scale={scale} page={size} cover={lineId.cover} measure={measure} onLine={onLine} onClose={() => setLineId(null)} />
            ) : null}
            {typing?.kind === 'yazi' ? <TextInput key={typing.id} item={typing} scale={scale} page={size} measure={measure} onChange={onChange} onClose={() => onType(null)} /> : null}
          </div>
        </div>
      </div>
      <p role="status" className={cn('min-h-[1rem] text-xs', mutedText)}>
        {content.status === 'loading' ? t.loading : content.status === 'updating' ? t.updating : ''}
      </p>
    </div>
  );
}

/** Eklenen yazı sayfanın üstünde, son görünümüyle yazılır. */
function TextInput({ item, scale, page, measure, onChange, onClose }: { item: PlacedItem & { kind: 'yazi' }; scale: number; page: Size; measure: MeasureLine; onChange: (item: PlacedItem, key?: string) => void; onClose: () => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    area.current?.focus({ preventScroll: true });
    area.current?.setSelectionRange(area.current.value.length, area.current.value.length);
  }, []);
  const bounds = itemBounds(item, measure);
  return (
    <textarea
      ref={area}
      aria-label={t.textInput}
      value={item.text}
      rows={1}
      wrap="off"
      spellCheck={false}
      onChange={(event) => onChange({ ...item, text: event.target.value }, `yazi-${item.id}`)}
      onBlur={(event) => {
        // Biçim çubuğu kullanılırken yazmaya devam edilir.
        if (!(event.relatedTarget instanceof Element && event.relatedTarget.closest('[data-editor-properties]'))) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
      className="absolute z-10 block resize-none overflow-hidden whitespace-pre outline outline-2 outline-offset-2 outline-[var(--primary)]"
      style={{
        ...BARE,
        ...textStyle,
        backgroundColor: 'transparent',
        left: item.left * scale,
        top: item.top * scale,
        width: Math.min(Math.max(bounds.width + item.fontSize, item.fontSize * 6), Math.max(item.fontSize * 2, page.width - item.left)) * scale,
        height: bounds.height * scale + 2,
        fontFamily: fontStack(item.family),
        fontSize: item.fontSize * scale,
        fontWeight: item.bold ? 700 : 400,
        fontStyle: item.italic ? 'italic' : 'normal',
        lineHeight: 1.2,
        color: item.color,
      }}
    />
  );
}
