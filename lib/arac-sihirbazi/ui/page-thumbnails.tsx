'use client';

import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { cn } from '@/lib/utils';
import type { PageSize } from '../engine/types';
import { messages } from '../messages';
import { pdfAssetOptions } from '../pdfjs-assets';
import { loadPdfJs } from '../pdfjs-loader';
import { mutedText } from './styles';

// Sayfa önizlemesi. Yalnızca görünür (ve görünmeye yakın) sayfalar çizilir; görünümden uzaklaşan
// sayfanın tuvali boşaltılır. 1000 sayfalık belgede de bellekte yalnızca birkaç küçük resim olur.

const t = messages.wizard.configure;
const THUMB_WIDTH = 112;
const MAX_PARALLEL = 2;

/** Ana thread'i tıkamamak için aynı anda en fazla iki sayfa çizilir. */
function createRenderQueue() {
  let running = 0;
  const waiting: Array<() => void> = [];
  return async function schedule<T>(job: () => Promise<T>): Promise<T> {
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

function Thumb({
  doc,
  pageNumber,
  size,
  root,
  highlighted,
  schedule,
}: {
  doc: PDFDocumentProxy;
  pageNumber: number;
  size: PageSize | undefined;
  root: HTMLElement | null;
  highlighted: boolean;
  schedule: ReturnType<typeof createRenderQueue>;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      root,
      rootMargin: '200px 0px',
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [root]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!visible) {
      // Görünümden çıkan sayfanın piksel belleği bırakılır.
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
      const base = page.getViewport({ scale: 1 });
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: (THUMB_WIDTH / base.width) * ratio });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      task = page.render({ canvas, viewport });
      await task.promise;
      page.cleanup();
      if (!cancelled) setDrawn(true);
    }).catch(() => {
      // İptal edilen ya da çizilemeyen sayfa boş kutu olarak kalır.
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [visible, doc, pageNumber, schedule]);

  const rotated = size ? size.rotation % 180 !== 0 : false;
  const ratio = size ? (rotated ? size.width / size.height : size.height / size.width) : Math.SQRT2;

  return (
    <li className="space-y-1 text-center">
      <div
        ref={boxRef}
        className={cn(
          'mx-auto overflow-hidden rounded-[var(--radius-xs)] border bg-white',
          highlighted ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]' : 'border-[var(--main-border,var(--border))]',
        )}
        style={{ width: THUMB_WIDTH, height: Math.round(THUMB_WIDTH * ratio) }}
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={highlighted ? t.pageSelectedLabel(pageNumber) : t.pageLabel(pageNumber)}
          className={cn('h-full w-full', drawn ? 'opacity-100' : 'opacity-0')}
        />
      </div>
      <span className={cn('text-xs', highlighted ? 'font-semibold text-[var(--primary)]' : mutedText)} aria-hidden>
        {pageNumber}
      </span>
    </li>
  );
}

export function PageThumbnails({
  file,
  pageSizes,
  highlight,
}: {
  file: File;
  pageSizes: readonly PageSize[];
  highlight?: ReadonlySet<number> | null;
}) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [schedule] = useState(createRenderQueue);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => Promise<void>) | null = null;
    setDoc(null);
    setFailed(false);
    (async () => {
      const pdfjs = await loadPdfJs();
      // pdf.js verdiği belleğin sahipliğini alır; dosyadan her seferinde yeni kopya okunur.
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

  if (failed) return <p className={cn('text-sm', mutedText)}>{t.previewFailed}</p>;
  if (!doc) return <p className={cn('text-sm', mutedText)} role="status">{t.previewLoading}</p>;

  return (
    <div ref={setRoot} className="max-h-[26rem] overflow-y-auto rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] p-3">
      {root ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
          {Array.from({ length: doc.numPages }, (_, index) => (
            <Thumb
              key={index}
              doc={doc}
              pageNumber={index + 1}
              size={pageSizes[index]}
              root={root}
              highlighted={highlight?.has(index + 1) ?? false}
              schedule={schedule}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
