import { degrees, PDFObjectCopier, PDFPage, type PDFDocument } from 'pdf-lib';
import { assertInputLimits, assertPageLimit, LIMITS } from './limits';
import { createPdf, loadPdf, normalizeRotation, savePdf } from './load';
import { parsePageRangeGroups } from './range';
import { createCheckpoint, percentOf } from './runtime';
import { PdfEngineError, type EngineContext, type PdfOutput } from './types';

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
  return (pages: readonly number[]) => {
    for (const page of pages) {
      const node = copier.copy(sourcePages[page - 1].node);
      target.addPage(PDFPage.of(node, target.context.register(node), target));
    }
  };
}

export interface MergeOptions {
  /** Çift taraflı baskı için dosyalar arasına boş sayfa ekler. */
  insertBlankBetween?: boolean;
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
    const copyPages = createPageCopier(target, source);
    for (let start = 0; start < pageCount; start += 10) {
      const chunk: number[] = [];
      for (let page = start + 1; page <= Math.min(start + 10, pageCount); page++) chunk.push(page);
      copyPages(chunk);
      await checkpoint(percentOf(i + (start + chunk.length) / pageCount, inputs.length, 0, 90));
    }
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

export type SplitOptions =
  | { mode: 'ranges'; ranges: string }
  | { mode: 'everyN'; n: number }
  | { mode: 'single' };

/** Bölme sonucunda oluşacak sayfa gruplarını hesaplar (arayüz "200+ parça" uyarısı için). */
export function planSplit(pageCount: number, options: SplitOptions): number[][] {
  if (options.mode === 'ranges') return parsePageRangeGroups(options.ranges, pageCount);
  const size = options.mode === 'single' ? 1 : options.n;
  if (!Number.isInteger(size) || size < 1) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'n' });
  const groups: number[][] = [];
  for (let start = 1; start <= pageCount; start += size) {
    const group: number[] = [];
    for (let page = start; page < start + size && page <= pageCount; page++) group.push(page);
    groups.push(group);
  }
  return groups;
}

export async function splitPdf(input: Uint8Array, options: SplitOptions, ctx: EngineContext): Promise<{ files: PdfOutput[] }> {
  assertInputLimits([input]);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const source = await loadPdf(input);
  const groups = planSplit(source.getPageCount(), options);
  const files: PdfOutput[] = [];
  for (let i = 0; i < groups.length; i++) {
    const target = await createPdf();
    createPageCopier(target, source)(groups[i]);
    files.push(await output(target));
    await checkpoint(percentOf(i + 1, groups.length));
  }
  return { files };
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
  createPageCopier(target, source)(pages);
  await checkpoint(80);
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
  createPageCopier(target, source)(kept);
  await checkpoint(80);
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
  assertPageLimit(options.steps.length, LIMITS);
  const target = await createPdf();
  const copied = await target.copyPages(source, options.steps.map((step) => step.page - 1));
  for (let i = 0; i < copied.length; i++) {
    const page = target.addPage(copied[i]);
    const delta = options.steps[i].rotate ?? 0;
    assertQuarterTurn(delta);
    if (delta !== 0) page.setRotation(degrees(normalizeRotation(page.getRotation().angle + delta)));
    await checkpoint(percentOf(i + 1, copied.length, 0, 80));
  }
  const result = await output(target);
  await checkpoint(100);
  return result;
}
