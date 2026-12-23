import fontkit from '@pdf-lib/fontkit';
import type { PDFDocument, PDFFont } from 'pdf-lib';
import { fontPath, type FontFace } from './font-families';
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
let loadFont: ((path: string) => Promise<Uint8Array>) | null = null;
const faces = new Map<string, ReturnType<typeof createFontCache>>();

/** Yazı tiplerinin nereden okunacağını bildirir (path: "/fonts/…"). */
export function provideFonts(load: (path: string) => Promise<Uint8Array>): void {
  loadFont = load;
  faces.clear();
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

/** Aileye göre yazı tipi (font-families.ts). Bağlı harfler kapalıdır: genişlik harf harf hesaplanır, metin aynen kopyalanır. */
export async function embedFace(doc: PDFDocument, face: FontFace): Promise<PDFFont> {
  const path = fontPath(face);
  let bytes: Uint8Array;
  try {
    const load = loadFont;
    if (!load) throw new Error('fonts-not-provided');
    let cache = faces.get(path);
    if (!cache) {
      cache = createFontCache(() => load(path));
      faces.set(path, cache);
    }
    bytes = await cache.get();
  } catch {
    throw new PdfEngineError('RESOURCE_UNAVAILABLE');
  }
  doc.registerFontkit(fontkit);
  return doc.embedFont(bytes, { subset: true, features: { liga: false, clig: false, dlig: false } });
}
