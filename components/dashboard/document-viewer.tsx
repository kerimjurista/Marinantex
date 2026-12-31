'use client';

import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { openPdfPreview } from '@/lib/arac-sihirbazi/pdfjs-loader';
import { quietButton } from './action-menu';
import { readText } from './viewable';

/** PDF, görsel ve düz metinleri indirmeden, sayfadan ayrılmadan gösterir. */
export function DocumentViewer({ name, mimeType, url, close }: { name: string; mimeType: string; url: string; close: () => void }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [image, setImage] = useState('');
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(1);
  useEffect(() => {
    const controller = new AbortController();
    let release = () => {};
    async function load() {
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error();
      const bytes = await response.arrayBuffer();
      if (controller.signal.aborted) return;
      if (mimeType.startsWith('text/plain')) return setText(readText(bytes));
      const file = new File([bytes], name, { type: mimeType });
      if (mimeType !== 'application/pdf') {
        const address = URL.createObjectURL(file);
        release = () => URL.revokeObjectURL(address);
        return setImage(address);
      }
      const preview = openPdfPreview(file);
      release = preview.close;
      const loaded = await preview.promise;
      if (!controller.signal.aborted) setDoc(loaded);
    }
    load().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
      release();
    };
  }, [url, name, mimeType]);

  return (
    <WorkspaceDialog label={name} close={close}>
      <div className="w-full space-y-3 rounded-2xl bg-[var(--surface)] p-4 text-sm text-[var(--text)] sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="min-w-0 flex-[1_1_12rem] break-words text-lg font-semibold">{name}</h2>
          <div className="flex flex-wrap gap-2">
            <a href={url} className={quietButton}>İndir</a>
            <button type="button" autoFocus className={quietButton} onClick={close}>Kapat</button>
          </div>
        </div>
        {doc && doc.numPages > 1 && (
          <div className="flex items-center justify-center gap-3">
            <button type="button" className={quietButton} disabled={page === 1} onClick={() => setPage(page - 1)}>Önceki</button>
            <span role="status">{page} / {doc.numPages}</span>
            <button type="button" className={quietButton} disabled={page === doc.numPages} onClick={() => setPage(page + 1)}>Sonraki</button>
          </div>
        )}
        {failed ? (
          <p role="alert" className="py-8 text-center">Belge burada açılamadı. “İndir” ile bilgisayarınızda açabilirsiniz.</p>
        ) : text !== null ? (
          <pre className="whitespace-pre-wrap break-words rounded-lg border border-[var(--border)] p-4 font-sans">{text || 'Bu belge boş.'}</pre>
        ) : image ? (
          // eslint-disable-next-line @next/next/no-img-element -- Yalnız bu sekmedeki geçici adres; görsel sunucusundan geçmez.
          <img src={image} alt={name} className="mx-auto h-auto max-w-full rounded-lg" onError={() => setFailed(true)} />
        ) : doc ? (
          <Page doc={doc} page={page} failed={() => setFailed(true)} />
        ) : (
          <p role="status" className="py-8 text-center">Belge açılıyor…</p>
        )}
      </div>
    </WorkspaceDialog>
  );
}

function Page({ doc, page, failed }: { doc: PDFDocumentProxy; page: number; failed: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const onFail = useRef(failed);
  onFail.current = failed;
  useEffect(() => {
    let stopped = false;
    let task: RenderTask | null = null;
    async function draw() {
      const source = await doc.getPage(page);
      const target = canvas.current;
      if (!target || stopped) return;
      const base = source.getViewport({ scale: 1 });
      const width = Math.min(target.parentElement!.clientWidth, 900);
      const viewport = source.getViewport({ scale: (width / base.width) * Math.min(window.devicePixelRatio || 1, 2) });
      target.width = Math.floor(viewport.width);
      target.height = Math.floor(viewport.height);
      target.style.width = width + 'px';
      task = source.render({ canvas: target, viewport });
      await task.promise;
    }
    draw().catch(() => {
      if (!stopped) onFail.current();
    });
    return () => {
      stopped = true;
      task?.cancel();
    };
  }, [doc, page]);
  return (
    <div>
      <canvas key={page} ref={canvas} role="img" aria-label={page + '. sayfa'} className="mx-auto h-auto max-w-full rounded-lg border border-[var(--border)] bg-white" />
    </div>
  );
}
