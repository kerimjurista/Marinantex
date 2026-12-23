// Word belgelerinde ve PDF düzenleyicide kullanılan yazı tipi aileleri. Hepsi özgür lisanslıdır ve
// karşılığı olan yazı tipiyle AYNI harf genişliklerine sahiptir; satır sonları bu yüzden kaymaz:
//   serif = Times New Roman, sans = Arial, mono = Courier New, calibri = Calibri, cambria = Cambria
// Dosyalar: public/fonts (lisanslar aynı klasörlerde). Yalnızca gereken dosya yüklenir.

export const FONT_FAMILIES = ['serif', 'sans', 'calibri', 'cambria', 'mono'] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];

/** Yedek: hiçbir ailede bulunmayan ₺ işareti buradan gelir; kullanıcı seçmez. */
export type FaceFamily = FontFamily | 'symbol';

export interface FontFace {
  family: FaceFamily;
  bold: boolean;
  italic: boolean;
}

const FOLDER = '/fonts/arac-sihirbazi';
const FILES: Record<FontFamily, string> = {
  serif: `${FOLDER}/LiberationSerif`,
  sans: `${FOLDER}/LiberationSans`,
  calibri: `${FOLDER}/Carlito`,
  cambria: `${FOLDER}/Caladea`,
  mono: `${FOLDER}/LiberationMono`,
};

export function fontPath({ family, bold, italic }: FontFace): string {
  if (family === 'symbol') return `${FOLDER}/Tinos-Regular.ttf`;
  // Düz ve kalın Liberation Sans zaten damga araçlarında var.
  if (family === 'sans' && !italic) return `/fonts/LiberationSans-${bold ? 'Bold' : 'Regular'}.ttf`;
  return `${FILES[family]}-${bold ? (italic ? 'BoldItalic' : 'Bold') : italic ? 'Italic' : 'Regular'}.ttf`;
}

export const fontKey = ({ family, bold, italic }: FontFace) => (family === 'symbol' ? family : `${family}${bold ? '-b' : ''}${italic ? '-i' : ''}`);

/** hhea tablosu, em'e göre. gap yalnızca satır aralığına eklenir. */
export const FONT_METRICS: Record<FaceFamily, { ascent: number; descent: number; gap: number }> = {
  symbol: { ascent: 0.75, descent: 0.2, gap: 0 },
  serif: { ascent: 1825 / 2048, descent: 443 / 2048, gap: 87 / 2048 },
  sans: { ascent: 1854 / 2048, descent: 434 / 2048, gap: 67 / 2048 },
  calibri: { ascent: 1950 / 2048, descent: 550 / 2048, gap: 0 },
  cambria: { ascent: 0.9, descent: 0.25, gap: 0 },
  mono: { ascent: 1705 / 2048, descent: 615 / 2048, gap: 0 },
};

const RULES: readonly (readonly [RegExp, FontFamily])[] = [
  [/courier|consolas|mono|nimbusmon|menlo|monaco|lucidaconsole|typewriter/, 'mono'],
  [/calibri|carlito|aptos|candara/, 'calibri'],
  [/cambria|caladea/, 'cambria'],
  [/sansserif|arial|helvetica|liberationsans|verdana|tahoma|segoe|trebuchet|roboto|opensans|gothic|dejavusans|franklin|inter|manrope/, 'sans'],
  [/times|serif|georgia|garamond|bookman|bookantiqua|palatino|century|roman|minion|cmr|nimbusrom|tinos/, 'serif'],
];

/** Belgede yazan addan ("ABCDEF+TimesNewRomanPS-BoldMT") en yakın aileyi bulur. */
export function matchFamily(name: string | undefined, fallback: FontFamily = 'sans'): FontFamily {
  const plain = (name ?? '').replace(/^[A-Z]{6}\+/, '').toLowerCase().replace(/[^a-z]/g, '');
  return RULES.find(([pattern]) => pattern.test(plain))?.[1] ?? fallback;
}
