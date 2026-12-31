import type { PDFImage } from 'pdf-lib';
import { FlowFonts, renderFlow, type Block, type FlowSection } from './flow';
import { prepareImage, type ImageCrop } from './images';
import { createPdf, savePdf } from './load';
import { createCheckpoint, percentOf } from './runtime';
import { PdfEngineError, type EngineContext, type PdfOutput } from './types';

// Word, UDF, Excel ve PDF okuyucularının ortak ürünü. Her yazıcı (PDF, Word, UDF) bundan üretir.

export interface FlowImage {
  /** Aynı anahtar aynı görseldir; bir kez gömülür. */
  key: string;
  load: () => Promise<Uint8Array | null>;
  crop: ImageCrop | null;
}

export interface FlowDocument {
  sections: FlowSection[];
  images: FlowImage[];
}

export interface DocumentOutput extends PdfOutput {
  /** Kullanıcıya bildirilecek farkların kodları (metinleri messages.ts'te). */
  notes: string[];
}

/** Görselin PDF'e gömülecek en uzun kenarı; baskı için yeterli, dosyayı şişirmez. */
export const MAX_IMAGE_SIDE = 3000;

const hasContent = (blocks: readonly Block[]): boolean =>
  blocks.some((block) =>
    block.kind === 'table'
      ? block.rows.some((row) => row.cells.length > 0)
      : block.inlines.some((inline) => inline.kind === 'image' || (inline.kind === 'text' && (inline.field !== undefined || inline.text.trim().length > 0))),
  );

export const isEmptyDocument = (sections: readonly FlowSection[]) => !sections.some((section) => hasContent(section.blocks) || hasContent(section.header) || hasContent(section.footer));

/** Ortak belgeyi PDF'e dizer. `notes` okurken toplanan farklardır; dizerken çıkanlar eklenir. */
export async function flowToPdf(read: (fonts: FlowFonts) => Promise<FlowDocument>, notes: Set<string>, ctx: EngineContext): Promise<DocumentOutput> {
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const doc = await createPdf();
  const fonts = new FlowFonts(doc);
  const { sections, images: sources } = await read(fonts);
  await checkpoint(10);
  if (isEmptyDocument(sections)) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'empty' });

  const embedded = new Map<string, PDFImage | null>();
  const images: (PDFImage | null)[] = [];
  for (let i = 0; i < sources.length; i++) {
    const { key, load, crop } = sources[i];
    const id = `${key}|${crop ? Object.values(crop).join() : ''}`;
    let image = embedded.get(id);
    if (image === undefined) {
      try {
        const bytes = await load();
        if (!bytes) throw new PdfEngineError('UNSUPPORTED_IMAGE');
        const prepared = await prepareImage(bytes, { format: 'auto', maxSide: MAX_IMAGE_SIDE, crop: crop ?? undefined });
        image = prepared.format === 'png' ? await doc.embedPng(prepared.bytes) : await doc.embedJpg(prepared.bytes);
        await image.embed();
      } catch (error) {
        // EMF/WMF gibi tarayıcının açamadığı biçimler: yeri boş kalır ve bildirilir.
        if (error instanceof PdfEngineError && error.code !== 'UNSUPPORTED_IMAGE' && error.code !== 'TOO_LARGE') throw error;
        notes.add('images');
        image = null;
      }
      embedded.set(id, image);
    }
    images.push(image);
    await checkpoint(percentOf(i + 1, sources.length, 10, 30));
  }
  await renderFlow(sections, { doc, fonts, images, checkpoint, from: 30, to: 90 });
  if (fonts.missing) notes.add('missingGlyphs');
  if (fonts.unavailable.size > 0) notes.add(`fonts:${[...fonts.unavailable].join('|')}`);
  const bytes = await savePdf(doc);
  await checkpoint(100);
  return { bytes, pageCount: doc.getPageCount(), notes: [...notes] };
}
