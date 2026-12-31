import fontkit from '@pdf-lib/fontkit';
import type { PDFDocument, PDFFont } from 'pdf-lib';
import { fontPath, type FontFace } from './document-fonts';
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

interface GlyphSubset {
  loca: { version?: number };
  _addGlyph(glyph: number): number;
}

/**
 * Kütüphane, küçük yazı tipi alt kümesinde harf konumlarını ikiye bölerek yazar; harf verisi tek sayıda
 * baytsa (Carlito'da yarısı öyledir) konum kayar ve harf görünmez. Uzun biçimde (1) konumlar aynen yazılır.
 */
const exactFontkit: typeof fontkit = {
  ...fontkit,
  create(...args: Parameters<typeof fontkit.create>) {
    const font = fontkit.create(...args);
    const createSubset = font.createSubset.bind(font);
    font.createSubset = () => {
      const subset = createSubset();
      const inner = subset as unknown as Partial<GlyphSubset>;
      const add = inner._addGlyph?.bind(subset);
      if (add) {
        inner._addGlyph = (glyph) => {
          if (inner.loca) inner.loca.version = 1;
          return add(glyph);
        };
      }
      return subset;
    };
    return font;
  },
};

export async function embedUnicodeFont(doc: PDFDocument, fontBytes: Uint8Array): Promise<PDFFont> {
  doc.registerFontkit(exactFontkit);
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

/** Aileye göre yazı tipi (font-families.ts). Bağlı ve bağlama göre değişen harfler kapalıdır: genişlik harf harf hesaplanır, metin aynen kopyalanır. */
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
  doc.registerFontkit(exactFontkit);
  return doc.embedFont(bytes, { subset: true, features: { liga: false, clig: false, dlig: false, calt: false } });
}
