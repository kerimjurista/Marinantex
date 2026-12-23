'use client';

import { useEffect, useRef, useState } from 'react';
import { FileText } from 'lucide-react';
import { cn } from '@/lib/utils';
import { openPdfPreview } from '../pdfjs-loader';
import { createRenderSchedule } from './page-canvas';

const BOX_WIDTH = 48;
const BOX_HEIGHT = 64;
/** Daha büyük dosya yalnızca küçük resim için belleğe alınmaz; simge gösterilir. */
const MAX_BYTES = 50 * 1024 * 1024;

const schedule = createRenderSchedule();

/** Dosya listesindeki ilk sayfa resmi. Belge çizim biter bitmez kapatılır. */
export function FirstPage({ file }: { file: File }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    if (file.size > MAX_BYTES) return;
    let cancelled = false;
    let stop = () => {};
    // Kapatılan önizlemenin sözü hiç sonuçlanmayabilir; sıradaki dosya onu beklemesin.
    const stopped = new Promise<null>((resolve) => {
      stop = () => resolve(null);
    });
    setDrawn(false);
    void schedule(async () => {
      if (cancelled) return;
      const preview = openPdfPreview(file);
      try {
        const doc = await Promise.race([preview.promise, stopped]);
        const page = doc && (await Promise.race([doc.getPage(1), stopped]));
        const canvas = canvasRef.current;
        if (!page || !canvas || cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const fit = Math.min(BOX_WIDTH / base.width, BOX_HEIGHT / base.height);
        const viewport = page.getViewport({ scale: fit * Math.min(window.devicePixelRatio || 1, 2) });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        canvas.style.width = `${Math.floor(base.width * fit)}px`;
        canvas.style.height = `${Math.floor(base.height * fit)}px`;
        await Promise.race([page.render({ canvas, viewport }).promise, stopped]);
        if (!cancelled) setDrawn(true);
      } finally {
        preview.close();
      }
    }).catch(() => {
      // Çizilemeyen dosyada simge kalır; işlem yine yapılabilir.
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [file]);

  return (
    <span aria-hidden className="relative flex shrink-0 items-center justify-center" style={{ width: BOX_WIDTH, height: BOX_HEIGHT }}>
      {drawn ? null : <FileText className="absolute h-5 w-5 text-[var(--primary)]" />}
      <canvas ref={canvasRef} className={cn('bg-white shadow-[0_0_0_1px_var(--main-border,var(--border))]', drawn ? 'opacity-100' : 'opacity-0')} />
    </span>
  );
}
