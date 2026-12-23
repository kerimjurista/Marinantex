import { readDocx } from './docx';
import type { PdfToExcelOptions } from './excel-options';
import { isEmptyDocument, type FlowDocument } from './flow-document';
import { assertInputLimits } from './limits';
import { buildFlow, readPdfPages, type ReadPdfOptions, type ReadPdfResult } from './pdf-flow';
import { createCheckpoint } from './runtime';
import { PdfEngineError, type EngineContext } from './types';
import { readUdf } from './udf';
import { writeDocx } from './write-docx';
import { writeUdf } from './write-udf';
import { writeXlsx } from './write-xlsx';

// PDF → Word, UDF ve Excel; Word ↔ UDF. Her yön ortak belgeden (flow-document.ts) geçer, yalnızca okuyucu ve yazıcı değişir.

export interface ConvertOutput {
  bytes: Uint8Array;
  /** Okunan sayfa sayısı. */
  pageCount: number;
  notes: string[];
  ocrPages: number[];
  unsurePages: number[];
  emptyPages: number[];
}

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function convert(input: Uint8Array, options: ReadPdfOptions & { images: boolean }, ctx: EngineContext, write: (read: ReadPdfResult, notes: Set<string>) => Promise<Uint8Array>): Promise<ConvertOutput> {
  const notes = new Set<string>();
  const read = await readPdfPages(input, options, notes, ctx);
  const bytes = await write(read, notes);
  ctx.onProgress(100);
  return { bytes, pageCount: read.pages.length, notes: [...notes], ocrPages: read.ocrPages, unsurePages: read.unsurePages, emptyPages: read.emptyPages };
}

export function pdfToDocx(input: Uint8Array, options: ReadPdfOptions, ctx: EngineContext): Promise<ConvertOutput> {
  return convert(input, { ...options, images: true }, ctx, (read, notes) => writeDocx(buildFlow(read, notes), notes, pause));
}

export function pdfToUdf(input: Uint8Array, options: ReadPdfOptions, ctx: EngineContext): Promise<ConvertOutput> {
  return convert(input, { ...options, images: true }, ctx, (read, notes) => writeUdf(buildFlow(read, notes), notes, pause));
}

export async function pdfToXlsx(input: Uint8Array, options: PdfToExcelOptions, ctx: EngineContext): Promise<ConvertOutput & { tables: number }> {
  let tables = 0;
  const output = await convert(input, { pages: options.pages, images: false }, ctx, async (read) => {
    const result = await writeXlsx(read, options);
    tables = result.tables;
    return result.bytes;
  });
  return { ...output, tables };
}

export interface SwapOutput {
  bytes: Uint8Array;
  notes: string[];
}

async function swap(input: Uint8Array, ctx: EngineContext, read: () => Promise<{ flow: FlowDocument; notes: Set<string> }>, write: (flow: FlowDocument, notes: Set<string>, checkpoint: () => Promise<void>) => Promise<Uint8Array>): Promise<SwapOutput> {
  assertInputLimits([input]);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const { flow, notes } = await read();
  if (isEmptyDocument(flow.sections)) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'empty' });
  await checkpoint(40);
  const bytes = await write(flow, notes, () => checkpoint(70));
  await checkpoint(100);
  return { bytes, notes: [...notes] };
}

export function docxToUdf(input: Uint8Array, options: Record<string, never>, ctx: EngineContext): Promise<SwapOutput> {
  void options;
  return swap(input, ctx, () => readDocx(input), writeUdf);
}

export function udfToDocx(input: Uint8Array, options: Record<string, never>, ctx: EngineContext): Promise<SwapOutput> {
  void options;
  return swap(input, ctx, async () => {
    const notes = new Set<string>();
    return { flow: await readUdf(input, notes), notes };
  }, writeDocx);
}
