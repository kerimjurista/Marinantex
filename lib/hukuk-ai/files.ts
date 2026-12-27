import { scanPage } from './scan';
import { PDF_SELECTION } from '@/lib/dashboard/pdf-upload';
import { uploadLimit } from '@/lib/dashboard/document-parts';
import { sanitize } from './context';
import { columns, textParts, type Row } from './contract';
import { docxTable } from './draft';
import { sourceLink } from './export';

/** Belgenin neden okunamadığı; kullanıcıya olduğu gibi gösterilir. */
export const unreadable = {
  type: 'Bu dosya türü okunamıyor. PDF, DOCX, UDF, TXT, JPG veya PNG seçin.',
  sheet: 'Excel dosyaları okunamıyor. Tabloyu PDF olarak kaydedip ekleyin.',
  pdfSize: 'PDF 5 MB sınırını aşıyor.',
  size: 'Belge 10 MB sınırını aşıyor.',
  empty: 'Belgede okunabilir metin yok.',
  scan: 'Taranmış sayfa okunamadı. Daha net bir tarama veya metin içeren bir belge seçin.',
  long: 'Belge 60 sayfa veya 100.000 karakter sınırını aşıyor.',
  stalled: 'PDF okuyucusu yanıt vermedi. Belge gönderilmedi. PDF’yi yeniden seçin.',
  broken: 'Belge açılamadı. Parolalı veya bozuk olabilir.',
} as const;
class Unreadable extends Error {}
const stop = (reason: keyof typeof unreadable) => new Unreadable(unreadable[reason]);
export const unreadableReason = (error: unknown) => (error instanceof Unreadable ? error.message : unreadable.broken);
/** Belge indirilmeden önce ad, tür ve boyuttan anlaşılan engel. */
export function documentBlock(name: string, size?: number | null): string | null {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  if (['xlsx', 'xls'].includes(ext)) return unreadable.sheet;
  if (!['pdf', 'docx', 'udf', 'txt', 'jpg', 'jpeg', 'png'].includes(ext) && !/\.udf\.zip$/i.test(name)) return unreadable.type;
  if (size === 0) return unreadable.empty;
  if (size && size > uploadLimit(ext)) return ext === 'pdf' ? unreadable.pdfSize : unreadable.size;
  return null;
}
/** Türkçe yazı tanıma; dosyaları bu siteden yükler ve cihazda çalışır. */
export async function createTurkishOcr() {
  const { createWorker } = await import('tesseract.js');
  const root = location.origin + '/hukuk-ai';
  return createWorker('tur', 1, {
    workerPath: root + '/worker.min.js',
    langPath: root,
    corePath: root + '/tesseract-core-lstm.wasm.js',
    cacheMethod: 'none',
  });
}
class ReaderTimeout extends Unreadable {
  constructor() { super(unreadable.stalled); }
}

async function bounded<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new ReaderTimeout()), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

// PDF.js veriyi worker'a aktarır. Yeni denemede eski ArrayBuffer kullanılamaz.
async function openPdf(file: File, progress?: (message: string) => void) {
  const pdf = await bounded(import('pdfjs-dist'), 30000);
  pdf.GlobalWorkerOptions.workerSrc = '/hukuk-ai/pdf.worker.min.mjs';
  for (let attempt = 0; ; attempt++) {
    const task = pdf.getDocument({
      data: await bounded(file.arrayBuffer(), 30000),
      isEvalSupported: false,
      stopAtErrors: true,
    });
    try {
      const doc = await bounded(task.promise, attempt ? 30000 : 10000);
      return { doc, task };
    } catch (error) {
      void task.destroy().catch(() => {});
      if (!(error instanceof ReaderTimeout) || attempt) throw error;
      progress?.('PDF okuyucusu yeniden başlatılıyor…');
    }
  }
}

async function ocr(image: File | HTMLCanvasElement) {
  const worker = await createTurkishOcr();
  try {
    const { data } = await worker.recognize(image);
    if (data.confidence < 45) throw stop('scan');
    return data.text;
  } finally {
    await worker.terminate();
  }
}
/** Maskelenmemiş metin; yalnız maskeleme fonksiyonuna verilir. */
export async function extractRaw(file: File, progress?: (message: string) => void, skipped?: number[]) {
  // Local selection may be larger than the stored copy. Read the text layer
  // before rasterization; downloads and server reservations keep their own caps.
  const localPdf = /\.pdf$/i.test(file.name) && file.size > 0;
  if (localPdf && file.size > PDF_SELECTION) throw new Unreadable('En fazla 100 MB PDF seçebilirsiniz.');
  const block = localPdf ? null : documentBlock(file.name, file.size);
  if (block) throw new Unreadable(block);
  const ext = file.name.split('.').pop()?.toLowerCase();
  let text = '';
  if (/\.udf(\.zip)?$/i.test(file.name)) {
    const { docModelToPlainText, importUdfFile } = await import('@/apps/web/lib/editor/udf');
    text = docModelToPlainText((await importUdfFile(file)).docModel);
  } else if (ext === 'txt') text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  else if (ext === 'docx') {
    const zip = await (await import('jszip')).default.loadAsync(file);
    const entry = zip.file('word/document.xml');
    if (!entry) throw Error();
    const xml = await new Promise<string>((resolve, reject) => {
      let result = '';
      interface Reader {
        pause(): void;
        resume(): void;
        on(name: string, cb: (s: string) => void): Reader;
      }
      const reader = (entry as unknown as { internalStream: (type: string) => Reader }).internalStream(
        'string',
      );
      reader
        .on('data', (s) => {
          result += s;
          if (result.length > 5000000) {
            reader.pause();
            reject(Error());
          }
        })
        .on('error', reject)
        .on('end', () => resolve(result))
        .resume();
    });
    if (/<!DOCTYPE/i.test(xml)) throw Error();
    const dom = new DOMParser().parseFromString(xml, 'application/xml');
    text = Array.from(dom.getElementsByTagNameNS('*', 'p'))
      .map((p) =>
        Array.from(p.getElementsByTagNameNS('*', 't'))
          .map((t) => t.textContent)
          .join(''),
      )
      .join('\n');
  } else if (ext === 'pdf') {
    const { task, doc } = await openPdf(file, progress);
    let reader: ReturnType<typeof createTurkishOcr> | undefined;
    try {
      if (doc.numPages > 60) throw stop('long');
      for (let i = 1; i <= doc.numPages; i++) {
        progress?.(`PDF okunuyor · ${i} / ${doc.numPages}`);
        let pageText: string;
        try {
          const page = await bounded(doc.getPage(i), 30000);
          try {
            pageText = (await bounded(page.getTextContent(), 30000)).items
              .map((item) => ('str' in item ? item.str : ''))
              .join(' ')
              .trim();
            if (!pageText) {
              const canvas = document.createElement('canvas'),
                viewport = page.getViewport({ scale: 1.6 });
              if (viewport.width * viewport.height > 10000000) throw Error();
              canvas.width = viewport.width;
              canvas.height = viewport.height;
              progress?.(`Taranmış sayfadaki yazılar tanınıyor · ${i} / ${doc.numPages}`);
              try {
                await bounded(page.render({ canvas, viewport }).promise, 45000);
                reader ??= createTurkishOcr();
                const worker = await bounded(reader, 45000);
                pageText = await scanPage(canvas, async image => (await bounded(worker.recognize(image), 90000)).data);
              } finally {
                canvas.width = canvas.height = 0;
              }
            }
          } finally {
            page.cleanup();
          }
          if (!pageText.trim()) throw stop('scan');
        } catch (error) {
          if (!skipped) throw error;
          skipped.push(i);
          if (error instanceof ReaderTimeout) {
            void reader?.then(worker => worker.terminate()).catch(() => {});
            reader = undefined;
          }
          continue;
        }
        text += '\n[Sayfa ' + i + '] ' + pageText;
        if (text.length > 100000) throw stop('long');
      }
      if (!text.trim()) throw stop('scan');
      if (skipped?.length) text = 'Okunamayan PDF sayfaları: ' + skipped.join(', ') + '.' + text;
    } finally {
      void reader?.then(worker => worker.terminate()).catch(() => {});
      void task.destroy().catch(() => {});
    }
  } else if (ext && ['png', 'jpg', 'jpeg'].includes(ext)) {
    const image = await createImageBitmap(file);
    const pixels = image.width * image.height;
    image.close();
    if (pixels > 16000000) throw stop('scan');
    text = await ocr(file);
  } else throw stop('type');
  if (!text.trim()) throw stop('empty');
  if (text.length > 100000) throw stop('long');
  if (text.includes('\0')) throw stop('broken');
  return text.trim();
}
export const extract = async (file: File) => sanitize(await extractRaw(file));
export async function download(text: string, format: string, title = 'Noblerai') {
  let blob: Blob;
  if (format === 'pdf')
    blob = await (await import('./pdf')).createPetitionPdf(title, text, true);
  else if (format === 'docx') {
    const docx = await import('docx');
    const { Packer, Document, Paragraph, ExternalHyperlink, TextRun } = docx;
    // Sözleşme inceleme satırları Word'de gerçek tablo olur; diğer satırlar eskisi gibi paragraftır.
    const lines = textParts(text).flatMap((part): (string | { rows: Row[] })[] => (typeof part === 'string' ? part.split('\n') : [{ rows: part }]));
    blob = await Packer.toBlob(
      new Document({ sections: [{ children: lines.map((t) => {
        if (typeof t !== 'string') return docxTable(docx, [columns, ...t.rows].map((row) => row.map((cell) => [{ text: cell }])));
        const link = sourceLink(t);
        return new Paragraph(link ? { children: [new ExternalHyperlink({ link: link.url, children: [new TextRun({ text: link.label, style: 'Hyperlink' })] })] } : t);
      }) }] }),
    );
  } else blob = new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download =
    (title
      .replace(/[^\p{L}\p{N} _-]/gu, '')
      .trim()
      .slice(0, 96) || 'Noblerai') +
    '.' +
    format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
