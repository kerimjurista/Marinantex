import { assertInputLimits } from './limits';
import { assertPdfSignature } from './load';
import { getPdfJs } from './pdfjs';
import { createCheckpoint, percentOf } from './runtime';
import { PdfEngineError, type EngineContext } from './types';

export interface ExtractTextOptions {
  /** 1 tabanlı sayfalar; boşsa tüm sayfalar. */
  pages?: number[];
}

export interface ExtractTextResult {
  text: string;
  pageTexts: string[];
}

export function mapPdfJsError(error: unknown): PdfEngineError {
  const name = error instanceof Error ? error.name : '';
  if (name === 'PasswordException') {
    const code = (error as { code?: number }).code;
    return new PdfEngineError(code === 2 ? 'WRONG_PASSWORD' : 'ENCRYPTED');
  }
  return new PdfEngineError('CORRUPT');
}

/**
 * pdf.js metin katmanını okur. Satır sonları item.hasEOL bilgisine göre kurulur; yoksa
 * bütün sayfa tek satıra yapışır. Metin katmanı yoksa (taranmış belge) NO_TEXT_LAYER.
 */
export async function extractText(input: Uint8Array, options: ExtractTextOptions, ctx: EngineContext): Promise<ExtractTextResult> {
  assertInputLimits([input]);
  assertPdfSignature(input);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const pdfjs = await getPdfJs();
  // pdf.js verilen buffer'ın sahipliğini alır; her zaman kopya verilir.
  const task = pdfjs.getDocument({ data: new Uint8Array(input), isEvalSupported: false, stopAtErrors: false });
  const onAbort = () => void task.destroy();
  ctx.signal.addEventListener('abort', onAbort, { once: true });
  try {
    let doc;
    try {
      doc = await task.promise;
    } catch (error) {
      if (ctx.signal.aborted) throw new PdfEngineError('ABORTED');
      throw mapPdfJsError(error);
    }
    const pages = options.pages?.length ? [...new Set(options.pages)].sort((a, b) => a - b) : null;
    const targets = pages ?? Array.from({ length: doc.numPages }, (_, i) => i + 1);
    for (const page of targets) {
      if (!Number.isInteger(page) || page < 1 || page > doc.numPages) {
        throw new PdfEngineError('INVALID_RANGE', { reason: 'outOfBounds' });
      }
    }
    const pageTexts: string[] = [];
    for (let i = 0; i < targets.length; i++) {
      const page = await doc.getPage(targets[i]);
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        text += item.str;
        if (item.hasEOL) text += '\n';
      }
      pageTexts.push(text.replace(/[ \t]+\n/g, '\n').trimEnd());
      page.cleanup();
      await checkpoint(percentOf(i + 1, targets.length));
    }
    if (pageTexts.every((text) => text.trim().length === 0)) throw new PdfEngineError('NO_TEXT_LAYER');
    return { text: pageTexts.join('\n\n'), pageTexts };
  } catch (error) {
    if (error instanceof PdfEngineError) throw error;
    if (ctx.signal.aborted) throw new PdfEngineError('ABORTED');
    throw mapPdfJsError(error);
  } finally {
    ctx.signal.removeEventListener('abort', onAbort);
    await task.destroy();
  }
}
