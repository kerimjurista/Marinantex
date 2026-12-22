import fontkit from '@pdf-lib/fontkit';
import type { PDFDocument, PDFFont } from 'pdf-lib';

// K7: Kullanıcı metni içeren her işlemde StandardFonts yerine gömülü TTF kullanılır.
// Yazı tipi baytları bir kez yüklenir ve önbellekte tutulur; her sayfa veya her işlem için
// yeniden indirilmez. Yükleyici dışarıdan verilir (worker'da fetch, testte dosya okuma).

export const UNICODE_FONT_PATH = '/fonts/LiberationSans-Regular.ttf';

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

export async function embedUnicodeFont(doc: PDFDocument, fontBytes: Uint8Array): Promise<PDFFont> {
  doc.registerFontkit(fontkit);
  return doc.embedFont(fontBytes, { subset: true });
}
