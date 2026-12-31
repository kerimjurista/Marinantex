import { FONT_METRICS as BASE_METRICS, fontPath as basePath, matchFamily, type FaceFamily as BaseFamily, type FontFamily } from './font-families';
import { LETTERS, ORIGINAL_WIDTHS, type FaceWidths } from './font-widths';

// Word, Excel ve UDF belgelerinde geçen yazı tipleri. Araçlarda seçilen beş ana aile font-families.ts'tedir;
// buradakiler yalnızca belge okunurken kullanılır ve arayüze yüklenmez.

interface DocumentFont {
  /** Belgede yazan ad; Word ve UDF çıktısına da bu yazılır. */
  name: string;
  /** public/fonts içindeki dosya adının başı. */
  file: string;
  ascent: number;
  descent: number;
  gap?: number;
  /** Dosya asıl yazı tipi değilse: her harfin asıl genişliği (düz, kalın, italik, kalın italik). */
  widths?: readonly FaceWidths[];
  /** Asıl yazı tipi dosyanın tam bu oranda daraltılmışıysa. */
  stretch?: number;
  /** Yalnızca kalın biçimi olan yazı tipi. */
  heavy?: boolean;
}

// Ölçüler hhea tablosundandır (em'e göre).
// Georgia'nın dosyası (Gelasio) aynı genişliktedir. Dağıtılamayanlar benzeriyle, asıl genişliklerinde çizilir.
const DOCUMENT_FONTS = {
  georgia: { name: 'Georgia', file: 'Gelasio', ascent: 0.917, descent: 0.219 },
  verdana: { name: 'Verdana', file: 'NotoSans', ascent: 1.005, descent: 0.21, widths: ORIGINAL_WIDTHS.Verdana },
  tahoma: { name: 'Tahoma', file: 'NotoSans', ascent: 1, descent: 0.207, widths: ORIGINAL_WIDTHS.Tahoma },
  trebuchet: { name: 'Trebuchet MS', file: 'OpenSans', ascent: 0.939, descent: 0.222, widths: ORIGINAL_WIDTHS['Trebuchet MS'] },
  comic: { name: 'Comic Sans MS', file: 'Nunito', ascent: 1.102, descent: 0.292, widths: ORIGINAL_WIDTHS['Comic Sans MS'] },
  arialnarrow: { name: 'Arial Narrow', file: 'LiberationSans', ascent: 0.936, descent: 0.212, stretch: 0.82 },
  arialblack: { name: 'Arial Black', file: 'Montserrat', ascent: 1.101, descent: 0.31, widths: ORIGINAL_WIDTHS['Arial Black'], heavy: true },
  crimsonpro: { name: 'Crimson Pro', file: 'CrimsonPro', ascent: 0.8965, descent: 0.2148 },
  ebgaramond: { name: 'EB Garamond', file: 'EBGaramond', ascent: 1.007, descent: 0.298 },
  gelasio: { name: 'Gelasio', file: 'Gelasio', ascent: 0.9277, descent: 0.3418 },
  literata: { name: 'Literata', file: 'Literata', ascent: 1.177, descent: 0.308 },
  newsreader: { name: 'Newsreader', file: 'Newsreader', ascent: 0.735, descent: 0.265 },
  notoserif: { name: 'Noto Serif', file: 'NotoSerif', ascent: 1.069, descent: 0.293 },
  sourceserif: { name: 'Source Serif 4', file: 'SourceSerif4', ascent: 1.036, descent: 0.335 },
  spectral: { name: 'Spectral', file: 'Spectral', ascent: 1.059, descent: 0.463 },
  inter: { name: 'Inter', file: 'Inter', ascent: 0.9688, descent: 0.2412 },
  jost: { name: 'Jost', file: 'Jost', ascent: 1.07, descent: 0.375 },
  librefranklin: { name: 'Libre Franklin', file: 'LibreFranklin', ascent: 0.966, descent: 0.246 },
  montserrat: { name: 'Montserrat', file: 'Montserrat', ascent: 0.968, descent: 0.251 },
  notosans: { name: 'Noto Sans', file: 'NotoSans', ascent: 1.069, descent: 0.293 },
  nunito: { name: 'Nunito', file: 'Nunito', ascent: 1.011, descent: 0.353 },
  opensans: { name: 'Open Sans', file: 'OpenSans', ascent: 1.0688, descent: 0.293 },
  poppins: { name: 'Poppins', file: 'Poppins', ascent: 1.05, descent: 0.35, gap: 0.1 },
  publicsans: { name: 'Public Sans', file: 'PublicSans', ascent: 0.95, descent: 0.225 },
  roboto: { name: 'Roboto', file: 'Roboto', ascent: 0.9277, descent: 0.2441 },
  worksans: { name: 'Work Sans', file: 'WorkSans', ascent: 0.93, descent: 0.243 },
  robotomono: { name: 'Roboto Mono', file: 'RobotoMono', ascent: 1.0479, descent: 0.271 },
} as const satisfies Record<string, DocumentFont>;
export type DocumentFamily = keyof typeof DOCUMENT_FONTS;
const documentFamilies = Object.keys(DOCUMENT_FONTS) as DocumentFamily[];
const eachDocumentFont = <T>(read: (font: DocumentFont) => T) => Object.fromEntries(documentFamilies.map((family) => [family, read(DOCUMENT_FONTS[family])])) as Record<DocumentFamily, T>;

export type FaceFamily = BaseFamily | DocumentFamily;
export interface FontFace {
  family: FaceFamily;
  bold: boolean;
  italic: boolean;
}

const isBase = (family: FaceFamily): family is BaseFamily => !(family in DOCUMENT_FONTS);

export function fontPath({ family, bold, italic }: FontFace): string {
  if (isBase(family)) return basePath({ family, bold, italic });
  const { file, heavy }: DocumentFont = DOCUMENT_FONTS[family];
  // Düz ve kalın Liberation Sans başka klasördedir.
  if (family === 'arialnarrow') return basePath({ family: 'sans', bold, italic });
  const thick = bold || heavy === true;
  return `/fonts/${file}-${thick ? (italic ? 'BoldItalic' : 'Bold') : italic ? 'Italic' : 'Regular'}.ttf`;
}

export const fontKey = ({ family, bold, italic }: FontFace) => (family === 'symbol' ? family : `${family}${bold ? '-b' : ''}${italic ? '-i' : ''}`);

/** hhea tablosu, em'e göre. gap yalnızca satır aralığına eklenir. */
export const FONT_METRICS: Record<FaceFamily, { ascent: number; descent: number; gap: number }> = { ...BASE_METRICS, ...eachDocumentFont(({ ascent, descent, gap = 0 }) => ({ ascent, descent, gap })) };

/** Ailenin belgeye yazılan adı. */
export const FAMILY_NAMES: Record<FaceFamily, string> = { serif: 'Times New Roman', sans: 'Arial', calibri: 'Calibri', cambria: 'Cambria', mono: 'Courier New', symbol: 'Times New Roman', ...eachDocumentFont(({ name }) => name) };

export interface FaceFit {
  /** Harflerin yatay ölçeği. */
  stretch: number;
  /** Harfin asıl genişliği (em'e göre); bilinmiyorsa undefined. */
  widthOf: (char: string) => number | undefined;
}
const fits = new Map<string, FaceFit>();

/** Dosyası asıl yazı tipi olmayan ailelerde harflerin nasıl yerleştirileceği; ötekilerde null. */
export function faceFit(face: FontFace): FaceFit | null {
  if (isBase(face.family)) return null;
  const font: DocumentFont = DOCUMENT_FONTS[face.family];
  if (!font.widths && !font.stretch) return null;
  const key = fontKey(face);
  let fit = fits.get(key);
  if (!fit) {
    // İtalik ya da kalın biçimi olmayan yazı tipini Word de düz biçiminden eğerek/kalınlaştırarak üretir.
    const wanted = (face.bold ? 1 : 0) + (face.italic ? 2 : 0);
    const table = font.widths?.[wanted] ?? font.widths?.[wanted % 2] ?? font.widths?.[0];
    const widths = new Map(table?.widths.split(' ').map((value, index) => [LETTERS[index], Number.parseInt(value, 36) / 2048]));
    fit = { stretch: table?.stretch ?? font.stretch ?? 1, widthOf: (char) => widths.get(char) };
    fits.set(key, fit);
  }
  return fit;
}

/** Harf genişlikleri elimizdekiyle aynı olan ya da asıl adı olmayan (Java'nın "Dialog"u gibi) yazı tipleri. */
const SAME_WIDTHS = /^(times|arial(?!rounded)|calibri|cambria|courier|liberation|carlito|caladea|helvetica|dialog|editor|serif|sansserif|monospaced)/;
/** Kendisi elimizde olmayanlardan, benzeri beş ana aileden daha yakın olanlar. */
const NEAREST: readonly (readonly [RegExp, DocumentFamily])[] = [
  [/garamond/, 'ebgaramond'],
  [/^segoeui/, 'opensans'],
  [/^(centurygothic|futura|avantgarde)/, 'jost'],
];
const letters = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '');
const byLength = documentFamilies.map((family) => ({ family, key: letters(DOCUMENT_FONTS[family].name) })).sort((a, b) => b.key.length - a.key.length);

/** Word, Excel ve UDF belgesinde yazan ada göre aile; karşılığı olmayan yazı tipinin adı `missing` ile döner. */
export function matchDocumentFont(name: string | undefined, fallback: FontFamily): { family: FaceFamily; missing?: string } {
  const [first] = (name ?? '').split(',');
  const clean = first.replace(/["'\u0000-\u001f]/g, '').trim().slice(0, 60);
  if (!clean) return { family: fallback };
  const plain = letters(clean);
  const near = byLength.find(({ key }) => plain.startsWith(key));
  // "Open Sans Light", "Roboto Condensed" gibi biçimlerin genişliği farklıdır.
  if (near && /^(regular|normal|bold|italic|mt|ps)*$/.test(plain.slice(near.key.length))) return { family: near.family };
  if (!near && SAME_WIDTHS.test(plain)) return { family: matchFamily(clean, fallback) };
  return { family: near?.family ?? NEAREST.find(([pattern]) => pattern.test(plain))?.[1] ?? matchFamily(clean, fallback), missing: clean };
}
