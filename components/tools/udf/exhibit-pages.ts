import type { PdfAttachment } from '@/apps/web/lib/editor/udf/renderPdf';
import { createPdf, isOpenableFile, openDocumentFile } from './files';

export const EXHIBIT_FILES = '.pdf,.jpg,.jpeg,.png,.udf,.docx';
export const isExhibitFile = (name: string) => /\.(?:pdf|jpe?g|png|docx|udf|udf\.zip)$/i.test(name);

const MAX_FILE_BYTES = 40 * 1024 * 1024;
export const MAX_EXHIBIT_PAGES = 150;
/** A4 sayfada yaklaşık 150 nokta/inç; taranmış yazı okunur, dosya büyümez. */
const LONG_EDGE_PX = 1754;
const JPEG_QUALITY = 0.8;

/** Kullanıcıya olduğu gibi gösterilebilen hata. */
export class ExhibitError extends Error {}

type Pages = PdfAttachment['pages'];

function toPage(canvas: HTMLCanvasElement): Pages[number] {
  const page = { src: canvas.toDataURL('image/jpeg', JPEG_QUALITY), width: canvas.width, height: canvas.height };
  // Büyük tuvallerin belleği hemen boşalsın.
  canvas.width = 0;
  return page;
}

function whiteCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  return [canvas, context];
}

async function pdfPages(data: ArrayBuffer, name: string, room: number, onPage: (page: number, total: number) => void, signal: AbortSignal): Promise<Pages> {
  const pdf = await import('pdfjs-dist');
  pdf.GlobalWorkerOptions.workerSrc = '/hukuk-ai/pdf.worker.min.mjs';
  const task = pdf.getDocument({ data, isEvalSupported: false });
  try {
    const doc = await task.promise.catch((cause: unknown) => {
      throw new ExhibitError((cause as Error | null)?.name === 'PasswordException' ? `“${name}” parolalı, eklenemedi.` : `“${name}” bozuk, açılamadı.`);
    });
    if (doc.numPages > room) throw new ExhibitError(`Ekler toplam ${MAX_EXHIBIT_PAGES} sayfayı aşıyor. Bazı ekleri ayrı gönderin.`);
    const pages: Pages = [];
    for (let number = 1; number <= doc.numPages; number += 1) {
      signal.throwIfAborted();
      onPage(number, doc.numPages);
      const page = await doc.getPage(number);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: LONG_EDGE_PX / Math.max(size.width, size.height) });
      const [canvas, canvasContext] = whiteCanvas(viewport.width, viewport.height);
      await page.render({ canvas, canvasContext, viewport }).promise;
      pages.push(toPage(canvas));
      page.cleanup();
    }
    return pages;
  } finally {
    void task.destroy();
  }
}

/** Eki PDF sayfalarına çevirir. Dosya bu cihazda işlenir, hiçbir yere gönderilmez. */
export async function readExhibitPages(file: File, room: number, onPage: (page: number, total: number) => void, signal: AbortSignal): Promise<Pages> {
  if (!file.size) throw new ExhibitError(`“${file.name}” boş.`);
  if (file.size > MAX_FILE_BYTES) throw new ExhibitError(`“${file.name}” 40 MB sınırını aşıyor.`);
  if (/\.pdf$/i.test(file.name)) return pdfPages(await file.arrayBuffer(), file.name, room, onPage, signal);
  if (isOpenableFile(file.name)) {
    const { content, name } = await openDocumentFile(file).catch((cause: unknown) => {
      throw new ExhibitError(`“${file.name}” açılamadı. ${cause instanceof Error ? cause.message : ''}`.trim());
    });
    const { blob } = await createPdf(content, name);
    return pdfPages(await blob.arrayBuffer(), file.name, room, onPage, signal);
  }
  if (room < 1) throw new ExhibitError(`Ekler toplam ${MAX_EXHIBIT_PAGES} sayfayı aşıyor. Bazı ekleri ayrı gönderin.`);
  onPage(1, 1);
  // Telefonun yazdığı döndürme bilgisi burada uygulanır.
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) throw new ExhibitError(`“${file.name}” açılamadı. JPG veya PNG olarak kaydedip tekrar deneyin.`);
  const scale = Math.min(1, LONG_EDGE_PX / Math.max(image.width, image.height));
  const [canvas, context] = whiteCanvas(image.width * scale, image.height * scale);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return [toPage(canvas)];
}
