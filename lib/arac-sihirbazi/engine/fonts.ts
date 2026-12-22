import fontkit from '@pdf-lib/fontkit';
import type { PDFDocument, PDFFont } from 'pdf-lib';
import { UNICODE_BOLD_FONT_PATH, UNICODE_FONT_PATH } from './font-paths';
import { PdfEngineError } from './types';

// K7: Kullanıcı metni içeren her işlemde StandardFonts yerine gömülü TTF kullanılır.
// Yazı tipi baytları bir kez yüklenir ve önbellekte tutulur; her sayfa veya her işlem için
// yeniden indirilmez. Yükleyici dışarıdan verilir (worker'da fetch, testte dosya okuma).

export { UNICODE_BOLD_FONT_PATH, UNICODE_FONT_PATH };

export function createFontCache(loader: () => Promise<Uint8Array>) {
  let pending: Promise<Uint8Array> | null = null;
  return {
    get(): Promise<Uint8Array> {
      if (!pending) {
        pending = loader();
        pending.catch(() => {
          pending = null;
        });
      }
      return pending;
    },
  };
}

let fonts: Record<'regular' | 'bold', ReturnType<typeof createFontCache>> | null = null;

/** Yazı tiplerinin nereden okunacağını bildirir (path: "/fonts/…"). */
export function provideFonts(load: (path: string) => Promise<Uint8Array>): void {
  fonts = {
    regular: createFontCache(() => load(UNICODE_FONT_PATH)),
    bold: createFontCache(() => load(UNICODE_BOLD_FONT_PATH)),
  };
}

export async function embedUnicodeFont(doc: PDFDocument, fontBytes: Uint8Array): Promise<PDFFont> {
  doc.registerFontkit(fontkit);
  return doc.embedFont(fontBytes, { subset: true });
}

export async function embedStampFont(doc: PDFDocument, bold: boolean): Promise<PDFFont> {
  let bytes: Uint8Array;
  try {
    if (!fonts) throw new Error('fonts-not-provided');
    bytes = await fonts[bold ? 'bold' : 'regular'].get();
  } catch {
    throw new PdfEngineError('RESOURCE_UNAVAILABLE');
  }
  return embedUnicodeFont(doc, bytes);
}
