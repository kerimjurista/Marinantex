import { sniffTextEncoding } from './document-type';
import { FlowFonts, renderFlow, type FlowSection, type Inline, type Paragraph, type TextStyle } from './flow';
import { FONT_FAMILIES } from './font-families';
import { POINTS_PER_MM } from './geometry';
import { assertInputLimits } from './limits';
import { createPdf, savePdf } from './load';
import { createCheckpoint } from './runtime';
import { MAX_TEXT_SIZE, MIN_TEXT_SIZE, TEXT_PAGES, type TextToPdfOptions } from './text-layout';
import { PdfEngineError, type EngineContext, type PdfOutput } from './types';

export interface DocumentOutput extends PdfOutput {
  /** Kullanıcıya bildirilecek farkların kodları (metinleri messages.ts'te). */
  notes: string[];
}

export function decodeTextFile(bytes: Uint8Array): string {
  const encoding = sniffTextEncoding(bytes);
  if (!encoding) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'notText' });
  return new TextDecoder(encoding).decode(bytes).replace(/\r\n?/g, '\n').replace(/\u0000/g, '');
}

export async function inspectText(bytes: Uint8Array): Promise<{ characters: number }> {
  assertInputLimits([bytes]);
  const text = decodeTextFile(bytes);
  if (text.trim().length === 0) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'empty' });
  return { characters: text.length };
}

function assertOptions(options: TextToPdfOptions): void {
  const valid =
    FONT_FAMILIES.includes(options.family) &&
    options.fontSize >= MIN_TEXT_SIZE &&
    options.fontSize <= MAX_TEXT_SIZE &&
    options.spacing >= 1 &&
    options.spacing <= 3 &&
    options.marginMm >= 5 &&
    options.marginMm <= 50 &&
    options.pageSize in TEXT_PAGES;
  if (!valid) throw new PdfEngineError('INVALID_OPTIONS');
}

/** Düz metni sayfalara dizer. Her satır bir paragraftır; form besleme (\f) yeni sayfa açar. */
export async function textToPdf(input: Uint8Array, options: TextToPdfOptions, ctx: EngineContext): Promise<DocumentOutput> {
  assertInputLimits([input]);
  assertOptions(options);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const text = decodeTextFile(input).replace(/\n+$/, '');
  if (text.trim().length === 0) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'empty' });
  const style: TextStyle = {
    family: options.family,
    bold: false,
    italic: false,
    size: options.fontSize,
    color: '#000000',
    underline: false,
    strike: false,
    highlight: null,
    raise: null,
  };
  const paragraph = (inlines: Inline[], align: Paragraph['align']): Paragraph => ({
    kind: 'paragraph',
    inlines,
    align,
    left: 0,
    right: 0,
    firstLine: 0,
    before: 0,
    after: 0,
    line: { rule: 'auto', value: options.spacing },
    tabs: [],
    pageBreakBefore: false,
    keepNext: false,
    shade: null,
    borders: null,
    mark: style,
  });
  const blocks = text.split('\n').map((line) => {
    const inlines: Inline[] = [];
    for (const token of line.match(/\t|\f|[^\t\f]+/g) ?? []) {
      if (token === '\t') inlines.push({ kind: 'tab', style });
      else if (token === '\f') inlines.push({ kind: 'pageBreak', style });
      // Görünmeyen denetim karakterleri basılmaz.
      else inlines.push({ kind: 'text', text: token.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\ufeff]/g, ''), style });
    }
    return paragraph(inlines, options.justify ? 'justify' : 'left');
  });
  const margin = options.marginMm * POINTS_PER_MM;
  const small = { ...style, size: Math.min(10, options.fontSize) };
  const section: FlowSection = {
    page: TEXT_PAGES[options.pageSize],
    margins: { top: margin, right: margin, bottom: margin, left: margin, header: margin / 2, footer: margin / 2 },
    header: [],
    footer: options.pageNumbers ? [{ ...paragraph([{ kind: 'text', text: '', style: small, field: 'page' }], 'center'), line: { rule: 'auto', value: 1 }, mark: small }] : [],
    first: null,
    blocks,
  };
  const doc = await createPdf();
  const fonts = new FlowFonts(doc);
  await renderFlow([section], { doc, fonts, images: [], checkpoint, from: 5, to: 90 });
  const bytes = await savePdf(doc);
  await checkpoint(100);
  return { bytes, pageCount: doc.getPageCount(), notes: fonts.missing ? ['missingGlyphs'] : [] };
}
