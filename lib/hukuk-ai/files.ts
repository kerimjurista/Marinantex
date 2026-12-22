import { sanitize } from './context';
import { sourceLink } from './export';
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
async function ocr(image: File | HTMLCanvasElement) {
  const worker = await createTurkishOcr();
  try {
    const { data } = await worker.recognize(image);
    if (data.confidence < 45) throw Error();
    return data.text;
  } finally {
    await worker.terminate();
  }
}
export async function extract(file: File) {
  if (!file.size || file.size > 10 * 1024 * 1024) throw Error();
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
    const pdf = await import('pdfjs-dist');
    pdf.GlobalWorkerOptions.workerSrc = '/hukuk-ai/pdf.worker.min.mjs';
    const task = pdf.getDocument({
      data: await file.arrayBuffer(),
      isEvalSupported: false,
      stopAtErrors: true,
    });
    try {
      const doc = await task.promise;
      if (doc.numPages > 60) throw Error();
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        let pageText = (await page.getTextContent()).items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .trim();
        if (!pageText) {
          const canvas = document.createElement('canvas'),
            viewport = page.getViewport({ scale: 1.6 });
          if (viewport.width * viewport.height > 10000000) throw Error();
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvas, viewport }).promise;
          pageText = await ocr(canvas);
        }
        if (!pageText.trim()) throw Error();
        text += '\n[Sayfa ' + i + '] ' + pageText;
        if (text.length > 100000) throw Error();
      }
    } finally {
      await task.destroy();
    }
  } else if (ext && ['png', 'jpg', 'jpeg'].includes(ext)) {
    const image = await createImageBitmap(file);
    const pixels = image.width * image.height;
    image.close();
    if (pixels > 16000000) throw Error();
    text = await ocr(file);
  } else throw Error();
  if (!text.trim() || text.length > 100000 || text.includes('\0')) throw Error();
  return sanitize(text.trim());
}
export async function download(text: string, format: string, title = 'Noblerai') {
  let blob: Blob;
  if (format === 'pdf')
    blob = await (await import('../petition-wizard/export')).createPetitionPdf(title, text, true);
  else if (format === 'docx') {
    const { Packer, Document, Paragraph, ExternalHyperlink, TextRun } = await import('docx');
    blob = await Packer.toBlob(
      new Document({ sections: [{ children: text.split('\n').map((t) => {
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
