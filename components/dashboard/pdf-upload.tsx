'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { MAX_PDF } from '@/lib/dashboard/document-parts';
import { isPdf, optimizeUpload, PDF_SELECTION, PDF_TARGET, pdfSize, type Candidate, type PdfEngine, type Result } from '@/lib/dashboard/pdf-upload';

type Choice = File | null;
export type PrepareUpload = (file: File) => Promise<Choice>;

export function usePdfUpload(limit = MAX_PDF, allowTextOnly = false) {
  const [job, setJob] = useState<{ file: File; id: number }>();
  const serial = useRef(0);
  const pending = useRef<((choice: Choice) => void) | null>(null);
  useEffect(() => () => {
    pending.current?.(null);
    pending.current = null;
  }, []);
  const prepare = useCallback<PrepareUpload>(async file => {
    if (!isPdf(file) || file.size <= PDF_TARGET) return file;
    if (pending.current) return null;
    return new Promise<Choice>(resolve => {
      pending.current = resolve;
      setJob({ file, id: ++serial.current });
    });
  }, []);
  const finish = useCallback((choice: Choice) => {
    pending.current?.(choice);
    pending.current = null;
    setJob(undefined);
  }, []);
  return { prepare, dialog: job && <Review key={job.id} allowTextOnly={allowTextOnly} source={job.file} limit={limit} finish={finish} /> };
}

function Review({ source, limit, finish, allowTextOnly }: { allowTextOnly: boolean; source: File; limit: number; finish: (choice: Choice) => void }) {
  const [status, setStatus] = useState('Belgeniz bu cihazda depolama için optimize ediliyor…');
  const [result, setResult] = useState<Result>();
  const engine = useRef<PdfEngine | null>(null);
  const [page, setPage] = useState(1);
  const [seen, setSeen] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    async function run() {
      if (source.size > PDF_SELECTION) return { message: 'En fazla 100 MB PDF seçebilirsiniz.' };
      const {createUploadClient} = await import('@/lib/arac-sihirbazi/worker/client');
      signal.throwIfAborted();
      engine.current = createUploadClient();
      return optimizeUpload(source, limit, engine.current, signal, setStatus);
    }
    run().then(value => {
      if (signal.aborted) return;
      if (value.candidate && !value.candidate.raster) return finish(value.candidate.file);
      if (source.size <= limit) return finish(source);
      setResult(value);
    }).catch(() => {
      if (signal.aborted) return;
      if (source.size <= limit) return finish(source);
      setResult({message: 'PDF güvenle küçültülemedi. Asıl belge değiştirilmedi.'});
    });
    return () => {
      controller.abort();
      engine.current?.terminate();
      engine.current = null;
    };
  }, [source, limit, finish]);
  if (!result) return <span role="status" className="text-xs text-slate-500">{status}</span>;
  const copy = result.candidate;
  const cancel = () => finish(null);
  return (
    <WorkspaceDialog label="PDF yükleme" close={cancel}>
      <div className="w-[min(94vw,38rem)] space-y-3 rounded-2xl bg-[var(--surface)] p-5 text-sm text-[var(--text)]">
        <h2 className="text-lg font-semibold">PDF yükleme</h2>
        <p className="break-all">{source.name} · {pdfSize(source.size)}</p>
        <p role="status" className="font-medium">{result.message}</p>
        {copy && <>
          <p>Yükleme sınırına sığması için sayfalar görsele dönüştürüldü. İnce yazılar bulanıklaşabilir. Metin seçimi, bağlantılar, ekler ve etkileşimli alanlar kaybolabilir. Asıl PDF cihazınızda kalır.</p>
          <Preview key={page} copy={copy} page={page} engine={engine} ready={setSeen} />
          {copy.pages > 1 && <div className="flex items-center justify-center gap-3">
            <Button type="button" variant="outline" className="!text-[var(--text)]" disabled={page === 1} onClick={() => setPage(page - 1)}>Önceki</Button>
            <span>{page} / {copy.pages}</span>
            <Button type="button" variant="outline" className="!text-[var(--text)]" disabled={page === copy.pages} onClick={() => setPage(page + 1)}>Sonraki</Button>
          </div>}
        </>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" className="!text-[var(--text)]" onClick={cancel}>Vazgeç</Button>
          {allowTextOnly && source.size > limit && source.size <= PDF_SELECTION &&
            <Button type="button" variant="outline" className="!text-[var(--text)]" onClick={() => finish(source)}>Yalnız metni incele</Button>}
          {copy && <Button type="button" className="enabled:!bg-[var(--text)] enabled:!bg-none enabled:!text-[var(--surface)]" disabled={seen !== page} onClick={() => finish(copy.file)}>Küçük kopyayı kullan</Button>}
        </div>
      </div>
    </WorkspaceDialog>
  );
}

function Preview({copy, page, engine, ready}: {
  copy: Candidate; page: number; engine: {current: PdfEngine | null}; ready: (page: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    async function draw() {
      const input = new Uint8Array(await copy.file.arrayBuffer());
      const image = await engine.current?.call('renderPages', input, { pages: [page], dpi: 96, format: 'png' }, { signal });
      if (!image || signal.aborted) return;
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(image.bytes)], {type:'image/png'}));
      try {
        const target = canvas.current;
        if (!target || signal.aborted) return;
        target.width = bitmap.width;
        target.height = bitmap.height;
        const context = target.getContext('2d');
        if (!context) throw Error();
        context.drawImage(bitmap, 0, 0);
        ready(page);
      } finally { bitmap.close(); }
    }
    draw().catch(() => { if (!signal.aborted) setError(true); });
    return () => controller.abort();
  }, [copy, page, engine, ready]);
  return error ? <p role="alert">Önizleme açılamadı. Küçük kopya yüklenmedi.</p> :
    <div className="space-y-1">
      <div className="max-h-[42vh] overflow-auto rounded-lg border bg-white">
        <canvas ref={canvas} aria-label={page + '. sayfanın önizlemesi'} className={zoom ? 'max-w-none' : 'mx-auto h-auto max-w-full'} />
      </div>
      <button type="button" className="min-h-9 px-1 underline" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
        {zoom ? 'Sayfayı sığdır' : 'Yakınlaştır'}
      </button>
    </div>;
}
