import { degrees, PDFObjectCopier, PDFPage, type PDFDocument } from 'pdf-lib';
import { zipFiles } from './archive';
import { fitPageToA4 } from './fit-page';
import { activeLimits, assertInputLimits, assertPageLimit } from './limits';
import { createPdf, loadPdf, normalizeRotation, savePdf } from './load';
import { createCheckpoint, percentOf } from './runtime';
import { partFileName, planSplit, type SplitOptions } from './split-plan';
import { PdfEngineError, type EngineContext, type PdfOutput } from './types';

export { planSplit, type SplitOptions } from './split-plan';

// Sayfa işlemleri: birleştir, böl, çıkar, sil, döndür, düzenle.
// Her işlem yeni bir PDF üretir; girdi baytları değiştirilmez (K8).
// Sayfa numaraları bu dosyanın dışa açık arabiriminde 1 tabanlıdır.

function assertPages(pages: readonly number[], pageCount: number): void {
  for (const page of pages) {
    if (!Number.isInteger(page) || page < 1 || page > pageCount) {
      throw new PdfEngineError('INVALID_RANGE', { reason: 'outOfBounds' });
    }
  }
}

async function output(doc: PDFDocument): Promise<PdfOutput> {
  const pageCount = doc.getPageCount();
  if (pageCount === 0) throw new PdfEngineError('EMPTY_RESULT');
  return { bytes: await savePdf(doc), pageCount };
}

/**
 * Sayfaları parça parça kopyalamak için. target.copyPages her çağrıda yeni bir kopyalayıcı açar ve
 * ortak yazı tipi/görselleri her parçada yeniden kopyalar (çıktı şişer). Burada kaynak başına TEK
 * kopyalayıcı vardır; ortak kaynaklar bir kez kopyalanır.
 */
function createPageCopier(target: PDFDocument, source: PDFDocument) {
  const copier = PDFObjectCopier.for(source.context, target.context);
  const sourcePages = source.getPages();
  return (pages: readonly number[]): PDFPage[] =>
    pages.map((page) => {
      const node = copier.copy(sourcePages[page - 1].node);
      return target.addPage(PDFPage.of(node, target.context.register(node), target));
    });
}

const COPY_CHUNK = 10;

/** Sayfaları gruplar halinde kopyalar; her grupta ilerleme yayınlar ve iptali kontrol eder. */
async function copyInChunks(
  copyPages: ReturnType<typeof createPageCopier>,
  pages: readonly number[],
  onChunk: (done: number) => Promise<void>,
  onPage?: (page: PDFPage, index: number) => void | Promise<void>,
): Promise<void> {
  for (let start = 0; start < pages.length; start += COPY_CHUNK) {
    const copied = copyPages(pages.slice(start, start + COPY_CHUNK));
    if (onPage) for (let i = 0; i < copied.length; i++) await onPage(copied[i], start + i);
    await onChunk(start + copied.length);
  }
}

const allPages = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

export interface MergeOptions {
  /** Çift taraflı baskı için dosyalar arasına boş sayfa ekler. */
  insertBlankBetween?: boolean;
  /** Her sayfayı oranını koruyarak A4'e sığdırır. Kapalıyken sayfa boyutları aynen kalır. */
  scaleToA4?: boolean;
}

export async function mergePdfs(inputs: Uint8Array[], options: MergeOptions, ctx: EngineContext): Promise<PdfOutput> {
  if (inputs.length < 2) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'needTwoFiles' });
  assertInputLimits(inputs);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const target = await createPdf();
  let totalPages = 0;
  for (let i = 0; i < inputs.length; i++) {
    const source = await loadPdf(inputs[i]);
    totalPages += source.getPageCount();
    assertPageLimit(totalPages);
    const pageCount = source.getPageCount();
    await copyInChunks(
      createPageCopier(target, source),
      allPages(pageCount),
      (done) => checkpoint(percentOf(i + done / pageCount, inputs.length, 0, 90)),
      options.scaleToA4 ? (page) => fitPageToA4(target, page) : undefined,
    );
    if (options.insertBlankBetween && i < inputs.length - 1) {
      // Boş sayfa, bir önceki dosyanın son sayfasıyla aynı boyutta olur.
      const last = target.getPage(target.getPageCount() - 1).getSize();
      target.addPage([last.width, last.height]);
    }
  }
  const result = await output(target);
  await checkpoint(100);
  return result;
}

async function splitDocument(
  input: Uint8Array,
  options: SplitOptions,
  checkpoint: (percent: number) => Promise<void>,
  maxTotalBytes = Infinity,
): Promise<PdfOutput[]> {
  const source = await loadPdf(input);
  const groups = planSplit(source.getPageCount(), options);
  const files: PdfOutput[] = [];
  let totalBytes = 0;
  for (let i = 0; i < groups.length; i++) {
    const target = await createPdf();
    await copyInChunks(createPageCopier(target, source), groups[i], (done) =>
      checkpoint(percentOf(i + (done / groups[i].length) * 0.9, groups.length)),
    );
    const file = await output(target);
    totalBytes += file.bytes.byteLength;
    if (totalBytes > maxTotalBytes) throw new PdfEngineError('TOO_LARGE', { limit: 'archiveSize', max: maxTotalBytes, actual: totalBytes });
    files.push(file);
    await checkpoint(percentOf(i + 1, groups.length));
  }
  return files;
}

export async function splitPdf(input: Uint8Array, options: SplitOptions, ctx: EngineContext): Promise<{ files: PdfOutput[] }> {
  assertInputLimits([input]);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  return { files: await splitDocument(input, options, checkpoint) };
}

export interface SplitDownload extends PdfOutput {
  /** Tek parça çıkarsa doğrudan PDF, birden fazlaysa zip. */
  kind: 'pdf' | 'zip';
  parts: number;
}

/** PDF Böl aracının çıktısı: parçalar worker'da zip'lenir, arayüze tek dosya döner. */
export async function splitPdfForDownload(input: Uint8Array, options: SplitOptions, ctx: EngineContext): Promise<SplitDownload> {
  assertInputLimits([input]);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const files = await splitDocument(input, options, (percent) => checkpoint(percent * 0.9), activeLimits().maxArchiveBytes);
  const pageCount = files.reduce((sum, file) => sum + file.pageCount, 0);
  if (files.length === 1) {
    await checkpoint(100);
    return { ...files[0], kind: 'pdf', parts: 1 };
  }
  const entries = files.map((file, index) => ({ name: partFileName(index, files.length), bytes: file.bytes }));
  const bytes = await zipFiles(entries, { signal: ctx.signal, onProgress: (percent) => ctx.onProgress(Math.round(90 + percent * 0.09)) });
  await checkpoint(100);
  return { bytes, pageCount, kind: 'zip', parts: files.length };
}

export async function extractPages(input: Uint8Array, options: { pages: number[] }, ctx: EngineContext): Promise<PdfOutput> {
  assertInputLimits([input]);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const source = await loadPdf(input);
  assertPages(options.pages, source.getPageCount());
  const pages = [...new Set(options.pages)].sort((a, b) => a - b);
  if (pages.length === 0) throw new PdfEngineError('EMPTY_RESULT');
  const target = await createPdf();
  await copyInChunks(createPageCopier(target, source), pages, (done) => checkpoint(percentOf(done, pages.length, 0, 80)));
  const result = await output(target);
  await checkpoint(100);
  return result;
}

export async function removePages(input: Uint8Array, options: { pages: number[] }, ctx: EngineContext): Promise<PdfOutput> {
  assertInputLimits([input]);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const source = await loadPdf(input);
  const pageCount = source.getPageCount();
  assertPages(options.pages, pageCount);
  const removed = new Set(options.pages);
  const kept: number[] = [];
  for (let page = 1; page <= pageCount; page++) if (!removed.has(page)) kept.push(page);
  if (kept.length === 0) throw new PdfEngineError('EMPTY_RESULT');
  const target = await createPdf();
  await copyInChunks(createPageCopier(target, source), kept, (done) => checkpoint(percentOf(done, kept.length, 0, 80)));
  const result = await output(target);
  await checkpoint(100);
  return result;
}

function assertQuarterTurn(delta: number): void {
  if (!Number.isInteger(delta) || delta % 90 !== 0) {
    throw new PdfEngineError('INVALID_OPTIONS', { reason: 'rotation' });
  }
}

/**
 * Seçili sayfaları döndürür. Mevcut /Rotate değeri OKUNUR ve delta ÜZERİNE eklenir,
 * sonuç 360'a göre normalize edilir (90 + 90 = 180). Belge yapısı korunur.
 */
export async function rotatePages(
  input: Uint8Array,
  options: { rotations: Record<number, number> },
  ctx: EngineContext,
): Promise<PdfOutput> {
  assertInputLimits([input]);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const doc = await loadPdf(input);
  const entries = Object.entries(options.rotations).map(([page, delta]) => [Number(page), delta] as const);
  assertPages(entries.map(([page]) => page), doc.getPageCount());
  for (let i = 0; i < entries.length; i++) {
    const [page, delta] = entries[i];
    assertQuarterTurn(delta);
    const target = doc.getPage(page - 1);
    target.setRotation(degrees(normalizeRotation(target.getRotation().angle + delta)));
    await checkpoint(percentOf(i + 1, entries.length, 0, 80));
  }
  const result = await output(doc);
  await checkpoint(100);
  return result;
}

export interface OrganizeStep {
  /** Kaynak belgedeki sayfa (1 tabanlı). Listede olmayan sayfalar silinmiş sayılır. */
  page: number;
  /** Mevcut döndürmenin üzerine eklenecek açı (90'ın katı). */
  rotate?: number;
}

/** Sayfa Düzenle: yeni sırayla kopyalar, sayfa başına döndürmeyi üzerine ekler. */
export async function organizePages(input: Uint8Array, options: { steps: OrganizeStep[] }, ctx: EngineContext): Promise<PdfOutput> {
  assertInputLimits([input]);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const source = await loadPdf(input);
  if (options.steps.length === 0) throw new PdfEngineError('EMPTY_RESULT');
  assertPages(options.steps.map((step) => step.page), source.getPageCount());
  assertPageLimit(options.steps.length);
  const target = await createPdf();
  const { steps } = options;
  for (const step of steps) assertQuarterTurn(step.rotate ?? 0);
  await copyInChunks(
    createPageCopier(target, source),
    steps.map((step) => step.page),
    (done) => checkpoint(percentOf(done, steps.length, 0, 80)),
    (page, index) => {
      const delta = steps[index].rotate ?? 0;
      if (delta !== 0) page.setRotation(degrees(normalizeRotation(page.getRotation().angle + delta)));
    },
  );
  const result = await output(target);
  await checkpoint(100);
  return result;
}
