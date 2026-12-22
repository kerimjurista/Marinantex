import type { JSONContent } from '@tiptap/react';
import { createTurkishOcr } from '@/lib/hukuk-ai/files';
import { scanToContent, type ScanLine, type ScanPage } from '@/lib/udf/scan-layout';

export type ScanProgress = (message: string) => void;

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_PAGES = 60;
/** Bundan az yazısı olan resimli sayfa taramadır; yazı çoğunlukla sonradan basılan doğrulama kodudur. */
const MIN_TEXT_OVER_IMAGE = 600;
const OCR_WIDTH = 2000;
const UNSURE_WORD = 60;
const UNSURE_PAGE = 60;
const MAX_LISTED_WORDS = 12;

/** Kullanıcıya olduğu gibi gösterilebilen hata. */
class ScanError extends Error {}

type Ocr = Awaited<ReturnType<typeof createTurkishOcr>>;
type Reading = { page: ScanPage; confidence: number | null; unsure: string[] };

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  return canvas;
}

async function readImage(worker: Ocr, canvas: HTMLCanvasElement): Promise<Reading> {
  const { data } = await worker.recognize(canvas, {}, { text: false, blocks: true });
  const unsure: string[] = [];
  const lines: ScanLine[] = [];
  for (const line of (data.blocks ?? []).flatMap((block) => block.paragraphs).flatMap((paragraph) => paragraph.lines)) {
    const words = line.words.filter((word) => word.text.trim());
    for (const word of words) if (word.confidence < UNSURE_WORD && /[\p{L}\d]{2}/u.test(word.text)) unsure.push(word.text.trim());
    lines.push({
      left: line.bbox.x0,
      right: line.bbox.x1,
      top: line.bbox.y0,
      bottom: line.bbox.y1,
      words: words.map((word) => ({ text: word.text.trim(), left: word.bbox.x0, right: word.bbox.x1 })),
    });
  }
  return { page: { width: canvas.width, lines }, confidence: lines.length ? data.confidence : null, unsure };
}

async function readPhoto(file: File, worker: Ocr): Promise<Reading> {
  // Telefonun yazdığı döndürme bilgisi burada uygulanır.
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) throw new ScanError('Görsel açılamadı. JPG veya PNG olarak kaydedip tekrar deneyin.');
  const scale = Math.min(2, OCR_WIDTH / Math.min(image.width, image.height));
  const canvas = createCanvas(image.width * scale, image.height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return readImage(worker, canvas);
}

/**
 * Taranmış PDF'yi veya fotoğrafı bu cihazda okur; dosya hiçbir yere gönderilmez.
 * Yazısı zaten seçilebilen PDF sayfaları tanıma yapılmadan alınır.
 */
export async function openScan(file: File, onProgress: ScanProgress, signal?: AbortSignal): Promise<{ content: JSONContent; warnings: string[] }> {
  if (!file.size) throw new ScanError('Dosya boş.');
  if (file.size > MAX_FILE_BYTES) throw new ScanError('Dosya 25 MB sınırını aşıyor. Daha küçük bir tarama deneyin.');
  let worker: Ocr | null = null;
  const getWorker = async () => (worker ??= await createTurkishOcr());
  const stopIfAsked = () => {
    if (signal?.aborted) throw new ScanError('Okuma durduruldu.');
  };
  const readings: Reading[] = [];
  try {
    if (/\.pdf$/i.test(file.name)) {
      const pdf = await import('pdfjs-dist');
      pdf.GlobalWorkerOptions.workerSrc = '/hukuk-ai/pdf.worker.min.mjs';
      const task = pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false });
      try {
        const doc = await task.promise.catch((cause: unknown) => {
          throw new ScanError((cause as Error | null)?.name === 'PasswordException' ? 'PDF parolalı, açılamadı.' : 'PDF bozuk, açılamadı.');
        });
        if (doc.numPages > MAX_PAGES) throw new ScanError(`PDF ${doc.numPages} sayfa. En fazla ${MAX_PAGES} sayfa okunabilir, dosyayı bölüp deneyin.`);
        for (let number = 1; number <= doc.numPages; number += 1) {
          stopIfAsked();
          onProgress(`Sayfa ${number}/${doc.numPages} okunuyor...`);
          const page = await doc.getPage(number);
          const viewport = page.getViewport({ scale: 1 });
          const lines: ScanLine[] = [];
          let length = 0;
          for (const item of (await page.getTextContent()).items) {
            if (!('str' in item) || !item.str.trim()) continue;
            const [a, b, , , x, y] = pdf.Util.transform(viewport.transform, item.transform) as number[];
            // Kenara dikey basılan doğrulama yazısı metne karışmasın.
            if (Math.abs(b!) > Math.abs(a!)) continue;
            const size = item.height || Math.hypot(a!, b!);
            const previous = lines.at(-1);
            const top = y! - size;
            const word = { text: item.str.trim(), left: x!, right: x! + item.width };
            length += word.text.length;
            const sameLine = previous && Math.abs(previous.bottom - y!) < size * 0.3 && word.left > previous.right - size * 0.3;
            if (!sameLine) {
              lines.push({ left: word.left, right: word.right, top, bottom: y!, words: [word] });
              continue;
            }
            const last = previous.words.at(-1)!;
            // Harf aralığı yüzünden bölünen kelime tek parça kalır.
            if (word.left - last.right < size * 0.12 && !item.str.startsWith(' ')) {
              last.text += word.text;
              last.right = word.right;
            } else previous.words.push(word);
            previous.right = Math.max(previous.right, word.right);
            previous.top = Math.min(previous.top, top);
          }
          let scanned = !length;
          if (length && length < MIN_TEXT_OVER_IMAGE) {
            const { fnArray } = await page.getOperatorList();
            scanned = fnArray.includes(pdf.OPS.paintImageXObject) || fnArray.includes(pdf.OPS.paintInlineImageXObject);
          }
          if (scanned) {
            const scaled = page.getViewport({ scale: OCR_WIDTH / Math.min(viewport.width, viewport.height) });
            const canvas = createCanvas(scaled.width, scaled.height);
            await page.render({ canvas, viewport: scaled }).promise;
            readings.push(await readImage(await getWorker(), canvas));
          } else readings.push({ page: { width: viewport.width, lines }, confidence: null, unsure: [] });
          page.cleanup();
        }
      } finally {
        await task.destroy();
      }
    } else {
      onProgress('Görseldeki yazı okunuyor...');
      readings.push(await readPhoto(file, await getWorker()));
    }
    stopIfAsked();
  } catch (cause) {
    if (cause instanceof ScanError) throw cause;
    throw new Error('Dosya okunamadı. Sayfayı yenileyip tekrar deneyin.');
  } finally {
    await (worker as Ocr | null)?.terminate();
  }

  const content = scanToContent(readings.map((reading) => reading.page));
  if (!content.content?.length) throw new ScanError('Dosyada okunabilir yazı bulunamadı. Daha net ve düz bir tarama deneyin.');
  return { content, warnings: scanWarnings(readings) };
}

function scanWarnings(readings: Reading[]): string[] {
  const warnings = ['Yalnızca metin alındı. Tablo çizgileri, resimler, kalın yazılar, kaşe ve sayfa numaraları aktarılmaz.'];
  if (!readings.some((reading) => reading.confidence !== null)) return warnings;
  warnings.unshift('Metin taramadan okundu. Ad, tarih, tutar ve esas numaralarını aslıyla karşılaştırın.');
  const weak = readings.flatMap((reading, index) => (reading.confidence !== null && reading.confidence < UNSURE_PAGE ? [index + 1] : []));
  if (weak.length) warnings.push(`Zor okunan sayfa: ${weak.join(', ')}. Bu bölümlerde yanlış çok olabilir.`);
  const unsure = [...new Set(readings.flatMap((reading) => reading.unsure))];
  if (unsure.length) {
    const more = unsure.length - MAX_LISTED_WORDS;
    warnings.push(`Emin olunamayan kelimeler: ${unsure.slice(0, MAX_LISTED_WORDS).join(', ')}${more > 0 ? ` ve ${more} kelime daha` : ''}.`);
  }
  return warnings;
}
