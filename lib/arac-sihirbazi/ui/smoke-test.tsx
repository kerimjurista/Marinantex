'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { messages } from '@/lib/arac-sihirbazi/messages';
import { loadPdfJs, sharedPdfWorker } from '@/lib/arac-sihirbazi/pdfjs-loader';

// Geçici duman testi (Aşama 1). Aşama 3'te araç ızgarasıyla değiştirilecek.
const t = messages.smoke;
const FONT_URL = '/fonts/LiberationSans-Regular.ttf';

type Result = { pageCount: number; readBack: string; url: string; fileName: string };

function outputName(now: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  return `duman-testi-${date}-${pad(now.getHours())}${pad(now.getMinutes())}.pdf`;
}

async function createSamplePdf(onStep: (step: string) => void) {
  onStep(t.stepCreate);
  const [{ PDFDocument }, { default: fontkit }] = await Promise.all([
    import('pdf-lib'),
    import('@pdf-lib/fontkit'),
  ]);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  onStep(t.stepFont);
  const response = await fetch(FONT_URL);
  if (!response.ok) throw new Error('font');
  const font = await doc.embedFont(new Uint8Array(await response.arrayBuffer()), { subset: true });
  for (let i = 0; i < 2; i++) {
    const page = doc.addPage([595.28, 841.89]);
    page.drawText(t.sampleText, { x: 48, y: 760, size: 20, font });
  }
  return doc.save({ useObjectStreams: true });
}

export function SmokeTest() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const urlRef = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const [error, setError] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  async function run() {
    if (busy) return;
    setBusy(true);
    setError(false);
    setResult(null);
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    try {
      const bytes = await createSamplePdf(setStep);

      setStep(t.stepOpen);
      const pdfjs = await loadPdfJs();
      // pdf.js verilen buffer'ın sahipliğini alır; her zaman kopya verilir.
      const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), worker: sharedPdfWorker(pdfjs), isEvalSupported: false }).promise;
      try {
        const first = await doc.getPage(1);
        const content = await first.getTextContent();
        const readBack = content.items.map((item) => ('str' in item ? item.str : '')).join('');

        setStep(t.stepRender);
        const canvas = canvasRef.current;
        if (!canvas) throw new Error('canvas');
        const viewport = first.getViewport({ scale: 1 });
        const ratio = window.devicePixelRatio || 1;
        const scaled = first.getViewport({ scale: ratio });
        canvas.width = Math.floor(scaled.width);
        canvas.height = Math.floor(scaled.height);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        await first.render({ canvas, viewport: scaled }).promise;

        const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }));
        urlRef.current = url;
        setResult({ pageCount: doc.numPages, readBack, url, fileName: outputName(new Date()) });
      } finally {
        await doc.destroy();
      }
    } catch {
      setError(true);
    } finally {
      setStep('');
      setBusy(false);
    }
  }

  const textOk = result?.readBack === t.sampleText;

  return (
    <section className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6">
      <div className="space-y-2">
        <h2 className="text-lg font-semibold">{t.heading}</h2>
        <p className="text-sm text-[var(--secondary)]">{t.description}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => void run()} disabled={busy} aria-busy={busy}>
          {busy ? t.running : t.run}
        </Button>
        {result && (
          <a
            className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm"
            href={result.url}
            download={result.fileName}
          >
            {t.download}
          </a>
        )}
      </div>

      <div aria-live="polite" className="space-y-1 text-sm">
        {step && <p role="status">{step}</p>}
        {result && (
          <>
            <p role="status">{t.success}</p>
            <p>{t.pageCount(result.pageCount)}</p>
            <p>
              {t.readBack} <span className="font-medium">{result.readBack}</span>
            </p>
            <p role={textOk ? 'status' : 'alert'}>{textOk ? t.textMatches : t.textMismatch}</p>
          </>
        )}
      </div>
      {error && <p role="alert" className="text-sm">{t.error}</p>}

      <div className="overflow-x-auto">
        <canvas
          ref={canvasRef}
          aria-label={t.previewLabel}
          className={result ? 'max-w-none border border-[var(--border)] bg-white' : 'hidden'}
        />
      </div>
    </section>
  );
}
