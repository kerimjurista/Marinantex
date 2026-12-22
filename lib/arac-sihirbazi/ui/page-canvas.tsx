'use client';

import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { cn } from '@/lib/utils';
import { pdfAssetOptions } from '../pdfjs-assets';
import { loadPdfJs } from '../pdfjs-loader';

// Tıklanabilir/sıralanabilir ızgaraların sayfa resmi. Yalnızca görünür sayfalar çizilir,
// görünümden çıkan sayfanın tuval belleği bırakılır (page-thumbnails.tsx ile aynı ilke).

const BOX_WIDTH = 104;
const BOX_HEIGHT = 140;
const MAX_PARALLEL = 2;

export type RenderSchedule = <T>(job: () => Promise<T>) => Promise<T>;

/** Ana thread'i tıkamamak için aynı anda en fazla iki sayfa çizilir. */
export function createRenderSchedule(): RenderSchedule {
  let running = 0;
  const waiting: Array<() => void> = [];
  return async (job) => {
    if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
    running++;
    try {
      return await job();
    } finally {
      running--;
      waiting.shift()?.();
    }
  };
}

/** Dosyayı yalnızca önizleme için açar; dosya değişince ya da bileşen kapanınca belleği bırakır. */
export function usePdfPreview(file: File | undefined): { doc: PDFDocumentProxy | null; failed: boolean } {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    let destroy: (() => Promise<void>) | null = null;
    setDoc(null);
    setFailed(false);
    (async () => {
      const pdfjs = await loadPdfJs();
      // pdf.js verdiği belleğin sahipliğini alır; dosyadan yeni kopya okunur.
      const data = new Uint8Array(await file.arrayBuffer());
      if (cancelled) return;
      const task = pdfjs.getDocument({ data, isEvalSupported: false, ...pdfAssetOptions() });
      destroy = () => task.destroy();
      const loaded = await task.promise;
      if (!cancelled) setDoc(loaded);
    })().catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      void destroy?.();
    };
  }, [file]);
  return { doc, failed };
}

export interface PageCanvasProps {
  doc: PDFDocumentProxy | null;
  pageNumber: number;
  /** Sayfanın kendi dönüşünün ÜZERİNE eklenecek açı. */
  rotate?: number;
  /** Kaydırılan kutu (görünürlük buna göre hesaplanır). */
  root: HTMLElement | null;
  schedule: RenderSchedule;
}

export function PageCanvas({ doc, pageNumber, rotate = 0, root, schedule }: PageCanvasProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { root, rootMargin: '200px 0px' });
    observer.observe(box);
    return () => observer.disconnect();
  }, [root]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !doc) return;
    if (!visible) {
      canvas.width = 0;
      canvas.height = 0;
      setDrawn(false);
      return;
    }
    let cancelled = false;
    let task: RenderTask | null = null;
    void schedule(async () => {
      if (cancelled) return;
      const page = await doc.getPage(pageNumber);
      if (cancelled) return;
      const rotation = (page.rotate + rotate) % 360;
      const base = page.getViewport({ scale: 1, rotation });
      const fit = Math.min(BOX_WIDTH / base.width, BOX_HEIGHT / base.height);
      const viewport = page.getViewport({ scale: fit * Math.min(window.devicePixelRatio || 1, 2), rotation });
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      canvas.style.width = `${Math.floor(base.width * fit)}px`;
      canvas.style.height = `${Math.floor(base.height * fit)}px`;
      task = page.render({ canvas, viewport });
      await task.promise;
      if (!cancelled) setDrawn(true);
    }).catch(() => {
      // İptal edilen ya da çizilemeyen sayfa boş kutu olarak kalır; işlem yine yapılabilir.
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [visible, doc, pageNumber, rotate, schedule]);

  return (
    <div ref={boxRef} aria-hidden className={cn('mx-auto flex items-center justify-center', !drawn && 'rounded-[var(--radius-xs)] border border-dashed border-[var(--main-border,var(--border))]')} style={{ width: BOX_WIDTH, height: BOX_HEIGHT }}>
      <canvas ref={canvasRef} className={cn('bg-white shadow-[0_0_0_1px_var(--main-border,var(--border))]', drawn ? 'opacity-100' : 'opacity-0')} />
    </div>
  );
}

/** Izgaradaki sütun sayısı (yukarı/aşağı ok tuşları için). */
export function gridColumns(list: HTMLElement): number {
  const items = Array.from(list.children) as HTMLElement[];
  const first = items[0]?.offsetTop;
  const next = items.findIndex((item) => item.offsetTop !== first);
  return next < 1 ? Math.max(1, items.length) : next;
}

/** Ok tuşu, Home ve End için ızgarada gidilecek sıra; başka tuşta null. */
export function gridTarget(key: string, index: number, count: number, columns: number): number | null {
  const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (!(key in step)) return null;
  const target = index + step[key];
  return target < 0 || target >= count ? index : target;
}

export const gridClass = 'grid grid-cols-[repeat(auto-fill,minmax(114px,1fr))] gap-3';
export const gridBox = 'relative max-h-[30rem] overflow-y-auto rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] p-3';
