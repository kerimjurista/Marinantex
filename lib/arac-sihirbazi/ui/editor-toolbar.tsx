'use client';

import { useEffect, useId, useRef, useState, type ComponentType } from 'react';
import { ALargeSmall, Bold, ChevronRight, Circle, Copy, Eraser, EyeOff, Highlighter, ImagePlus, Italic, Minus, MousePointer2, MoveUpRight, PaintBucket, Pencil, Redo2, Square, Trash2, Type, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { EditorItem } from '../engine/editor-model';
import { FONT_FAMILIES, type FontFamily } from '../engine/font-families';
import { messages } from '../messages';
import { focusRing, mutedText } from './styles';

const t = messages.options.editor;

export type EditorMode = Exclude<keyof typeof t.tools, 'gorsel'>;

/** Yeni öğelerin biçimi; seçili öğede yapılan değişiklik de buraya yazılır. */
export interface EditorStyle {
  penColor: string;
  penWidth: number;
  markerColor: string;
  markerWidth: number;
  shapeColor: string;
  stroke: number;
  coverColor: string;
  textColor: string;
  fontSize: number;
  family: FontFamily;
  bold: boolean;
  italic: boolean;
}

export const INITIAL_STYLE: EditorStyle = {
  penColor: '#1d4ed8',
  penWidth: 2,
  markerColor: '#facc15',
  markerWidth: 14,
  shapeColor: '#b91c1c',
  stroke: 2,
  coverColor: '#ffffff',
  textColor: '#000000',
  fontSize: 12,
  family: 'serif',
  bold: false,
  italic: false,
};

const ICONS: Record<keyof typeof t.tools, ComponentType<{ className?: string }>> = {
  sec: MousePointer2,
  yazi: Type,
  gorsel: ImagePlus,
  kalem: Pencil,
  fosfor: Highlighter,
  silgi: Eraser,
  dikdortgen: Square,
  elips: Circle,
  cizgi: Minus,
  ok: MoveUpRight,
  ortu: PaintBucket,
  karart: EyeOff,
};
const ORDER = Object.keys(ICONS) as (keyof typeof ICONS)[];

const tile = (active: boolean) =>
  cn(
    'flex min-h-[48px] min-w-[3.25rem] shrink-0 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-[var(--radius-sm)] border px-1 text-[11px] font-medium leading-none transition-colors disabled:cursor-not-allowed disabled:opacity-40',
    active
      ? 'border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] text-[var(--primary)]'
      : 'border-transparent hover:border-[var(--main-border,var(--border))] hover:bg-[color-mix(in_srgb,var(--primary)_7%,var(--surface))]',
    focusRing,
  );

export function EditorToolbar({ mode, onMode, onImage, canUndo, canRedo, onUndo, onRedo }: { mode: EditorMode; onMode: (mode: EditorMode) => void; onImage: () => void; canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void }) {
  // Dar ekranda araçların bir kısmı sağda kalır; ok bunu belli eder ve oraya kaydırır.
  const bar = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const measure = () => {
    const el = bar.current;
    if (el) setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  };
  useEffect(() => {
    measure();
    if (!bar.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(bar.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="relative">
      <div ref={bar} onScroll={measure} role="group" aria-label={t.toolbar} className="-mx-1 flex gap-1 overflow-x-auto px-1 pt-1 md:flex-wrap md:gap-0.5">
        {ORDER.map((name) => {
          const Icon = ICONS[name];
          return (
            <button key={name} type="button" data-tool={name} aria-pressed={name === 'gorsel' ? undefined : name === mode} onClick={() => (name === 'gorsel' ? onImage() : onMode(name))} className={tile(name === mode)}>
              <Icon className="h-5 w-5" aria-hidden />
              {t.tools[name]}
            </button>
          );
        })}
        <span className="mx-1 w-px shrink-0 self-stretch bg-[var(--main-border,var(--border))]" aria-hidden />
        <button type="button" disabled={!canUndo} onClick={onUndo} className={tile(false)}>
          <Undo2 className="h-5 w-5" aria-hidden />
          {t.undo}
        </button>
        <button type="button" disabled={!canRedo} onClick={onRedo} className={tile(false)}>
          <Redo2 className="h-5 w-5" aria-hidden />
          {t.redo}
        </button>
      </div>
      {more ? (
        <button type="button" data-more-tools aria-label={t.moreTools} title={t.moreTools} onClick={() => bar.current?.scrollBy({ left: bar.current.clientWidth * 0.7, behavior: 'smooth' })} className={cn('absolute -right-1 top-1 flex h-12 w-11 items-center justify-end rounded-[var(--radius-sm)] bg-[linear-gradient(to_right,transparent,var(--surface)_45%)] text-[var(--primary)]', focusRing)}>
          <ChevronRight className="h-5 w-5" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

const PALETTE = {
  kalem: ['#000000', '#1d4ed8', '#b91c1c', '#15803d'],
  fosfor: ['#facc15', '#4ade80', '#60a5fa', '#f472b6'],
  ortu: ['#ffffff', '#f3f4f6', '#000000'],
} as const;

function Colors({ value, colors, onChange }: { value: string; colors: readonly (keyof typeof t.colors)[]; onChange: (color: string) => void }) {
  const id = useId();
  return (
    <div role="group" aria-label={t.color} className="flex shrink-0 items-center gap-1">
      {colors.map((color) => (
        <button key={color} type="button" aria-label={t.colors[color]} title={t.colors[color]} aria-pressed={value === color} onClick={() => onChange(color)} className={cn('flex h-10 w-10 items-center justify-center rounded-full', focusRing)}>
          <span className={cn('h-6 w-6 rounded-full border border-[color-mix(in_srgb,var(--main-text,var(--text))_35%,transparent)]', value === color && 'ring-2 ring-[var(--primary)] ring-offset-2 ring-offset-[var(--surface)]')} style={{ backgroundColor: color }} />
        </button>
      ))}
      <label htmlFor={id} className="sr-only">
        {t.otherColor}
      </label>
      <input id={id} type="color" title={t.otherColor} value={value} onChange={(event) => onChange(event.target.value)} className={cn('h-10 w-10 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-transparent p-1', focusRing)} />
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void }) {
  const id = useId();
  return (
    <div className="flex shrink-0 items-center gap-2 text-sm">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={messages.options.stamp.points(value)} onChange={(event) => onChange(Number(event.target.value))} className={cn('h-10 w-28 accent-[var(--primary)]', focusRing)} />
      <span className={cn('w-8 tabular-nums text-xs', mutedText)} aria-hidden>
        {String(value).replace('.', ',')}
      </span>
    </div>
  );
}

const SIZES = [6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72, 96, 120, 144];

/** Seçili öğenin (ya da etkin aracın) biçimi. Yüksekliği sabittir: seçim değişince sayfa imlecin altından kaymaz. */
export function EditorProperties({
  kind,
  style,
  onStyle,
  selected,
  hint,
  onRemove,
  onDuplicate,
  onType,
}: {
  kind: EditorItem['kind'] | null;
  style: EditorStyle;
  onStyle: (change: Partial<EditorStyle>) => void;
  selected: boolean;
  hint: string;
  onRemove: () => void;
  onDuplicate: () => void;
  onType: () => void;
}) {
  const id = useId();
  const field = cn('min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[var(--main-surface-3,var(--surface))] px-2 text-sm', focusRing);
  const action = cn('inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] px-3 text-sm hover:border-[var(--primary)]', focusRing);
  const toggle = (active: boolean) => cn('flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)] border', active ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-[var(--main-border,var(--border))]', focusRing);
  const sizes = SIZES.includes(style.fontSize) ? SIZES : [...SIZES, style.fontSize].sort((a, b) => a - b);
  return (
    <div data-editor-properties role="group" aria-label={t.properties} className="-mx-1 flex h-14 items-center gap-4 overflow-x-auto px-1">
      {kind === 'yazi' ? (
        <>
          <div className="flex shrink-0 items-center gap-1">
            <label htmlFor={`${id}-aile`} className="sr-only">
              {t.family}
            </label>
            <select id={`${id}-aile`} title={t.family} value={style.family} onChange={(event) => onStyle({ family: event.target.value as FontFamily })} className={field}>
              {FONT_FAMILIES.map((family) => (
                <option key={family} value={family}>
                  {messages.options.fonts[family]}
                </option>
              ))}
            </select>
            <label htmlFor={`${id}-boyut`} className="sr-only">
              {t.size}
            </label>
            <select id={`${id}-boyut`} title={t.size} value={style.fontSize} onChange={(event) => onStyle({ fontSize: Number(event.target.value) })} className={field}>
              {sizes.map((size) => (
                <option key={size} value={size}>
                  {String(size).replace('.', ',')}
                </option>
              ))}
            </select>
            <button type="button" aria-label={t.bold} title={t.bold} aria-pressed={style.bold} onClick={() => onStyle({ bold: !style.bold })} className={toggle(style.bold)}>
              <Bold className="h-4 w-4" aria-hidden />
            </button>
            <button type="button" aria-label={t.italic} title={t.italic} aria-pressed={style.italic} onClick={() => onStyle({ italic: !style.italic })} className={toggle(style.italic)}>
              <Italic className="h-4 w-4" aria-hidden />
            </button>
          </div>
          <Colors value={style.textColor} colors={PALETTE.kalem} onChange={(textColor) => onStyle({ textColor })} />
        </>
      ) : null}
      {kind === 'kalem' ? (
        <>
          <Colors value={style.penColor} colors={PALETTE.kalem} onChange={(penColor) => onStyle({ penColor })} />
          <Slider label={t.thickness} value={style.penWidth} min={0.5} max={12} step={0.5} onChange={(penWidth) => onStyle({ penWidth })} />
        </>
      ) : null}
      {kind === 'fosfor' ? (
        <>
          <Colors value={style.markerColor} colors={PALETTE.fosfor} onChange={(markerColor) => onStyle({ markerColor })} />
          <Slider label={t.thickness} value={style.markerWidth} min={4} max={40} step={1} onChange={(markerWidth) => onStyle({ markerWidth })} />
        </>
      ) : null}
      {kind === 'dikdortgen' || kind === 'elips' || kind === 'cizgi' || kind === 'ok' ? (
        <>
          <Colors value={style.shapeColor} colors={PALETTE.kalem} onChange={(shapeColor) => onStyle({ shapeColor })} />
          <Slider label={t.thickness} value={style.stroke} min={0.5} max={12} step={0.5} onChange={(stroke) => onStyle({ stroke })} />
        </>
      ) : null}
      {kind === 'ortu' ? <Colors value={style.coverColor} colors={PALETTE.ortu} onChange={(coverColor) => onStyle({ coverColor })} /> : null}
      {selected ? (
        <div className="flex shrink-0 gap-1">
          {kind === 'yazi' ? (
            <button type="button" onClick={onType} className={action}>
              <ALargeSmall className="h-4 w-4" aria-hidden />
              {t.changeText}
            </button>
          ) : null}
          <button type="button" onClick={onDuplicate} className={action}>
            <Copy className="h-4 w-4" aria-hidden />
            {t.duplicate}
          </button>
          <button type="button" onClick={onRemove} className={action}>
            <Trash2 className="h-4 w-4" aria-hidden />
            {t.remove}
          </button>
        </div>
      ) : (
        <p className={cn('min-w-[14rem] flex-1 text-xs sm:text-sm', mutedText)}>{hint}</p>
      )}
    </div>
  );
}
