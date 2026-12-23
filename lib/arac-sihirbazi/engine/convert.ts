import type { PdfToExcelOptions } from './excel-options';
import { buildFlow, readPdfPages, type ReadPdfOptions, type ReadPdfResult } from './pdf-flow';
import type { EngineContext } from './types';
import { writeDocx } from './write-docx';
import { writeUdf } from './write-udf';
import { writeXlsx } from './write-xlsx';

// PDF → Word, UDF ve Excel. Okuma ortaktır (pdf-flow.ts), yalnızca yazıcı değişir.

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
  return convert(input, { ...options, images: true }, ctx, (read, notes) => writeDocx(buildFlow(read, notes), pause));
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
