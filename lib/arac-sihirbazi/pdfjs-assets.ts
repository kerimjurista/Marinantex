// pdf.js'in çizim sırasında istediği yardımcı dosyalar: JPEG2000 çözücü (taranmış belgelerde sık
// görülür), renk profili çözücü ve PDF'e gömülmemiş standart yazı tipleri. Bunlar verilmezse pdf.js
// HATA VERMEDEN boş sayfa çizer. Dosyalar kurulu pdfjs-dist paketinden derlemeyle birlikte çıkar;
// yalnızca gerektiğinde, kendi sunucumuzdan indirilir.

const ASSETS: Record<string, URL> = {
  'openjpeg.wasm': new URL('pdfjs-dist/wasm/openjpeg.wasm', import.meta.url),
  'qcms_bg.wasm': new URL('pdfjs-dist/wasm/qcms_bg.wasm', import.meta.url),
  'FoxitDingbats.pfb': new URL('pdfjs-dist/standard_fonts/FoxitDingbats.pfb', import.meta.url),
  'FoxitFixed.pfb': new URL('pdfjs-dist/standard_fonts/FoxitFixed.pfb', import.meta.url),
  'FoxitFixedBold.pfb': new URL('pdfjs-dist/standard_fonts/FoxitFixedBold.pfb', import.meta.url),
  'FoxitFixedBoldItalic.pfb': new URL('pdfjs-dist/standard_fonts/FoxitFixedBoldItalic.pfb', import.meta.url),
  'FoxitFixedItalic.pfb': new URL('pdfjs-dist/standard_fonts/FoxitFixedItalic.pfb', import.meta.url),
  'FoxitSerif.pfb': new URL('pdfjs-dist/standard_fonts/FoxitSerif.pfb', import.meta.url),
  'FoxitSerifBold.pfb': new URL('pdfjs-dist/standard_fonts/FoxitSerifBold.pfb', import.meta.url),
  'FoxitSerifBoldItalic.pfb': new URL('pdfjs-dist/standard_fonts/FoxitSerifBoldItalic.pfb', import.meta.url),
  'FoxitSerifItalic.pfb': new URL('pdfjs-dist/standard_fonts/FoxitSerifItalic.pfb', import.meta.url),
  'FoxitSymbol.pfb': new URL('pdfjs-dist/standard_fonts/FoxitSymbol.pfb', import.meta.url),
  'LiberationSans-Bold.ttf': new URL('pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf', import.meta.url),
  'LiberationSans-BoldItalic.ttf': new URL('pdfjs-dist/standard_fonts/LiberationSans-BoldItalic.ttf', import.meta.url),
  'LiberationSans-Italic.ttf': new URL('pdfjs-dist/standard_fonts/LiberationSans-Italic.ttf', import.meta.url),
  'LiberationSans-Regular.ttf': new URL('pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf', import.meta.url),
};

/** getDocument'a eklenecek ayarlar. onMissing: dosya alınamadı; çizilen sayfa eksik olabilir. */
export function pdfAssetOptions(onMissing: () => void = () => {}) {
  class BundledAssets {
    async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
      try {
        const response = await fetch(ASSETS[filename]);
        if (!response.ok) throw new Error('asset');
        return new Uint8Array(await response.arrayBuffer());
      } catch (error) {
        onMissing();
        throw error;
      }
    }
  }
  return { useWorkerFetch: false, WasmFactory: BundledAssets, StandardFontDataFactory: BundledAssets };
}
