'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { previewScale, type Size } from '../engine/geometry';
import { LINE_HEIGHT, TEXT_ASCENT } from '../engine/stamp-layout';
import { STAMP_FONT_FAMILY } from '../hooks/use-stamp-font';
import { messages } from '../messages';
import { usePdfPreview } from './page-canvas';
import { focusRing, mutedText } from './styles';

const t = messages.options.stamp;
const MAX_WIDTH = 640;
const MAX_HEIGHT = 760;
const MIN_HEIGHT = 320;
/** Üst çubuk ile alttaki düğmelerin (actionBar) yüksekliği ve aralarındaki boşluk. */
const TOP_BAR = 80;
const BOTTOM_BAR = 94;
/** Ayarların önizlemenin soluna geçtiği genişlik (StampLayout, lg). Altında sayfa tam genişlikte kalır. */
const SIDE_BY_SIDE = 1024;

/**
 * Geniş ekranda kart ekranın üstüne geldiğinde sayfanın tamamı düğmelerin üstünde kalsın. Kartın
 * üstünde uyarı kutusu varsa sayfa o kadar küçülür. Önizleme sütunu yapışkan olduğu için yeri
 * kaydırmadan bağımsız ölçülür.
 */
function maxHeight(box: HTMLElement): number {
  const layout = box.closest('[data-stamp-layout]');
  const card = box.closest('[data-wizard-card]');
  if (window.innerWidth < SIDE_BY_SIDE || !layout?.lastElementChild || !card) return MAX_HEIGHT;
  const top = (el: Element) => el.getBoundingClientRect().top;
  const offset = top(layout) - top(card) + (top(box) - top(layout.lastElementChild));
  return Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.floor(window.innerHeight - TOP_BAR - offset - BOTTOM_BAR)));
}

/** Sayfanın görünen boyutu (punto) ve önizleme ölçeği. Ölçek YALNIZCA burada hesaplanır. */
export interface StageView extends Size {
  scale: number;
}

interface Sheet extends Size {
  number: number;
  proxy: PDFPageProxy;
}

export interface StampStageProps {
  file: File | undefined;
  pageCount: number;
  page: number;
  onPageChange: (page: number) => void;
  /** Görünen sayfanın boyutu ya da ölçeği değişince çağrılır. */
  onView?: (view: StageView) => void;
  /** Sayfanın üstüne çizilecek katman. */
  children: (view: StageView) => ReactNode;
}

/** Tek sayfalık büyük önizleme: sayfa pdf.js ile çizilir, damga üstüne HTML olarak konur. */
export function StampStage({ file, pageCount, page, onPageChange, onView, children }: StampStageProps) {
  const id = useId();
  const { doc, failed } = usePdfPreview(file);
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [boxWidth, setBoxWidth] = useState(0);
  const [limit, setLimit] = useState(MAX_HEIGHT);
  const [sheet, setSheet] = useState<Sheet | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setBoxWidth(Math.floor(entry.contentRect.width)));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  // Kabuk kartı ekranın üstüne kaydırmadan önce yer belli olsun diye boyama öncesinde ölçülür.
  useLayoutEffect(() => {
    const update = () => {
      if (boxRef.current) setLimit(maxHeight(boxRef.current));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  useEffect(() => {
    if (!doc) {
      setSheet(null);
      return;
    }
    let cancelled = false;
    doc.getPage(page).then(
      (proxy) => {
        if (cancelled) return;
        // pdf.js ölçüyü UserUnit ile çarpar; konumlar PDF'in kendi biriminde tutulur.
        const viewport = proxy.getViewport({ scale: 1 / proxy.userUnit });
        setSheet({ number: page, proxy, width: viewport.width, height: viewport.height });
      },
      () => {
        if (!cancelled) setSheet(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [doc, page]);

  const current = sheet?.number === page ? sheet : null;
  const cssWidth = current && boxWidth > 0 ? Math.floor(Math.min(boxWidth, MAX_WIDTH, (limit * current.width) / current.height)) : 0;
  const view: StageView | null = current && cssWidth > 0 ? { width: current.width, height: current.height, scale: previewScale(cssWidth, current.width) } : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !current || cssWidth === 0) return;
    let task: RenderTask | null = null;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const viewport = current.proxy.getViewport({ scale: (previewScale(cssWidth, current.width) * ratio) / current.proxy.userUnit });
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    task = current.proxy.render({ canvas, viewport });
    task.promise.catch(() => {
      // Sayfa ya da boyut değişince iptal edilen çizim; yenisi hemen başlar.
    });
    return () => task?.cancel();
  }, [current, cssWidth]);

  const notify = useRef(onView);
  useEffect(() => {
    notify.current = onView;
  }, [onView]);
  useEffect(() => {
    if (current && cssWidth > 0) notify.current?.({ width: current.width, height: current.height, scale: previewScale(cssWidth, current.width) });
  }, [current, cssWidth]);

  return (
    <section aria-label={t.preview} className="min-w-0 space-y-2">
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon" aria-label={t.previousPage} disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </Button>
        <label htmlFor={id} className="sr-only">
          {t.page}
        </label>
        <select
          id={id}
          value={page}
          onChange={(event) => onPageChange(Number(event.target.value))}
          className={cn(
            'min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[var(--main-surface-3,var(--surface))] px-3 text-sm',
            focusRing,
          )}
        >
          {Array.from({ length: pageCount }, (_, index) => (
            <option key={index} value={index + 1}>
              {t.pageOption(index + 1, pageCount)}
            </option>
          ))}
        </select>
        <Button variant="ghost" size="icon" aria-label={t.nextPage} disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Button>
      </div>
      {/* Sayfa çizilene kadar yeri ayrılır; yoksa adım açılırken kart yukarı kayamaz, içerik sonradan zıplar. */}
      <div ref={boxRef} className="w-full" style={failed || view ? undefined : { minHeight: limit }}>
        {failed ? <p className={cn('text-sm', mutedText)}>{messages.wizard.configure.previewFailed}</p> : null}
        {!failed && !view ? (
          <p role="status" className={cn('text-sm', mutedText)}>
            {messages.wizard.configure.previewLoading}
          </p>
        ) : null}
        <div
          data-stage
          data-scale={view?.scale}
          className={cn('relative overflow-hidden bg-white shadow-[0_0_0_1px_var(--main-border,var(--border))]', !view && 'hidden')}
          style={view ? { width: cssWidth, height: view.height * view.scale } : undefined}
        >
          <canvas ref={canvasRef} aria-hidden className="absolute inset-0 h-full w-full" />
          {view ? children(view) : null}
        </div>
      </div>
    </section>
  );
}

export interface StampTextProps {
  lines: readonly string[];
  /** Kutunun boyutu, punto. */
  size: Size;
  fontSize: number;
  scale: number;
  bold: boolean;
  color: string;
}

/**
 * PDF'e basılacak metnin birebir görünümü. SVG kullanılır: HTML metninde tarayıcı taban çizgisini tam
 * piksele yuvarlar ve küçük önizlemede metin çıktıya göre 1 puntodan fazla kayar.
 */
export function StampText({ lines, size, fontSize, scale, bold, color }: StampTextProps) {
  return (
    <svg
      aria-hidden
      width={size.width * scale}
      height={size.height * scale}
      viewBox={`0 0 ${size.width} ${size.height}`}
      className="block max-w-none overflow-visible"
      style={{
        fontFamily: STAMP_FONT_FAMILY,
        fontWeight: bold ? 700 : 400,
        fontSize,
        letterSpacing: 0,
        wordSpacing: 0,
        fontKerning: 'none',
        fontVariantLigatures: 'none',
        textRendering: 'geometricPrecision',
      }}
    >
      {lines.map((line, index) => (
        <text key={index} x={0} y={(index * LINE_HEIGHT + TEXT_ASCENT) * fontSize} fill={color} style={{ whiteSpace: 'pre' }}>
          {line}
        </text>
      ))}
    </svg>
  );
}
