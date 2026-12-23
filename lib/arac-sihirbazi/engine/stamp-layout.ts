import { clampToPage, canvasYToPdfY, POINTS_PER_MM, type Box, type Size } from './geometry';

// Filigran, sayfa numarası, metin ve imzanın sayfadaki yeri. Önizleme ile motor AYNI fonksiyonları
// çağırır; aralarındaki tek fark metin genişliğini kimin ölçtüğüdür. Koordinatlar görünen düzlemdedir.

/** Liberation Sans'ın satır ölçüleri (hhea tablosu, em'e göre). Regular ve Bold'da aynıdır. */
export const TEXT_ASCENT = 1854 / 2048;
export const TEXT_DESCENT = 434 / 2048;
/** Bir satırın yüksekliği: yazı boyutu × bu değer. Önizlemede de line-height budur. */
export const LINE_HEIGHT = TEXT_ASCENT + TEXT_DESCENT;

/** 1 punto yazı boyutunda metnin genişliği. */
export type MeasureText = (line: string) => number;

/** Birleşik (NFC) biçime çevirir; sekmeyi boşluğa, diğer kontrol karakterlerini hiçliğe indirir. */
export function cleanStampText(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\ufeff]/g, '');
}

export function textBoxSize(text: string, fontSize: number, measure: MeasureText): Size & { lines: string[] } {
  const lines = text.split('\n');
  return {
    lines,
    width: Math.max(...lines.map((line) => measure(line) * fontSize)),
    height: lines.length * LINE_HEIGHT * fontSize,
  };
}

// --- Filigran ---------------------------------------------------------------------------------

export const GRID_POSITIONS = [
  'ust-sol', 'ust-orta', 'ust-sag',
  'orta-sol', 'orta', 'orta-sag',
  'alt-sol', 'alt-orta', 'alt-sag',
] as const;
export type GridPosition = (typeof GRID_POSITIONS)[number];
export type WatermarkPosition = GridPosition | 'capraz';

export interface WatermarkPlacement {
  /** Merkez ve döndürülmemiş boyut; açı saat yönünün tersine, derece. */
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  angle: number;
  /** Sayfaya sığması için uygulanan küçültme (1 = küçültülmedi). */
  scale: number;
}

const radians = (angle: number) => (angle * Math.PI) / 180;

/** Kenara göre hizalama: -1 baş, 0 orta, 1 son. */
function align(side: -1 | 0 | 1, extent: number, size: number, margin: number): number {
  if (side === 0) return extent / 2;
  return side < 0 ? margin + size / 2 : extent - margin - size / 2;
}

function gridSides(position: GridPosition): { horizontal: -1 | 0 | 1; vertical: -1 | 0 | 1 } {
  return {
    horizontal: position.endsWith('sol') ? -1 : position.endsWith('sag') ? 1 : 0,
    vertical: position.startsWith('alt') ? -1 : position.startsWith('ust') ? 1 : 0,
  };
}

/** Çapraz konumda açı, sayfanın sol alttan sağ üste köşegenidir; her sayfada kendi oranına göre hesaplanır. */
export function placeWatermark(page: Size, content: Size, options: { position: WatermarkPosition; angle: number }): WatermarkPlacement {
  const diagonal = options.position === 'capraz';
  const angle = diagonal ? (Math.atan2(page.height, page.width) * 180) / Math.PI : options.angle;
  const margin = Math.min(24, Math.min(page.width, page.height) * 0.05);
  const cos = Math.abs(Math.cos(radians(angle)));
  const sin = Math.abs(Math.sin(radians(angle)));
  const boundWidth = content.width * cos + content.height * sin;
  const boundHeight = content.width * sin + content.height * cos;
  const scale = Math.min(1, (page.width - 2 * margin) / boundWidth, (page.height - 2 * margin) / boundHeight);
  const { horizontal, vertical } = options.position === 'capraz' ? gridSides('orta') : gridSides(options.position);
  return {
    centerX: align(horizontal, page.width, boundWidth * scale, margin),
    centerY: align(vertical, page.height, boundHeight * scale, margin),
    width: content.width * scale,
    height: content.height * scale,
    angle,
    scale,
  };
}

// --- Sayfa numarası ---------------------------------------------------------------------------

export const NUMBER_POSITIONS = ['ust-sol', 'ust-orta', 'ust-sag', 'alt-sol', 'alt-orta', 'alt-sag'] as const;
export type NumberPosition = (typeof NUMBER_POSITIONS)[number];
export const NUMBER_FORMATS = ['sade', 'toplam', 'tireli', 'sayfa'] as const;
export type NumberFormat = (typeof NUMBER_FORMATS)[number];

export interface NumberingOptions {
  start: number;
  format: NumberFormat;
  skipFirst: boolean;
}

/**
 * Sayfaya basılacak metin; numara basılmayacaksa null. İlk sayfa atlanınca numaralar ikinci sayfadan,
 * başlangıç numarasıyla başlar. "5/20" biçimindeki toplam, basılan son numaradır.
 */
export function pageNumberText(page: number, pageCount: number, { start, format, skipFirst }: NumberingOptions): string | null {
  const offset = skipFirst ? 2 : 1;
  if (page < offset) return null;
  const value = start + page - offset;
  if (format === 'toplam') return `${value}/${start + pageCount - offset}`;
  if (format === 'tireli') return `- ${value} -`;
  if (format === 'sayfa') return `Sayfa ${value}`;
  return String(value);
}

export function placePageNumber(page: Size, textWidth: number, options: { position: NumberPosition; marginMm: number; fontSize: number }): Box {
  const height = LINE_HEIGHT * options.fontSize;
  const margin = Math.min(options.marginMm * POINTS_PER_MM, Math.max(0, (Math.min(page.width, page.height) - height) / 2));
  const { horizontal, vertical } = gridSides(options.position);
  return {
    x: align(horizontal, page.width, textWidth, margin) - textWidth / 2,
    y: align(vertical, page.height, height, margin) - height / 2,
    width: textWidth,
    height,
  };
}

// --- Serbest yerleştirme (metin, imza) ---------------------------------------------------------

/** Önizlemede sürüklenen kutunun yeri: sayfanın sol ÜST köşesinden punto. */
export interface FreePosition {
  left: number;
  top: number;
}

export function placeFree(page: Size, content: Size, position: FreePosition): Box {
  const { left, top } = clampToPage(position, content, page);
  return { x: left, y: canvasYToPdfY(top, 1, page.height, content.height), width: content.width, height: content.height };
}

/** Oranı koruyarak sayfaya sığdırır (küçük sayfaya büyük imza). */
export function fitInside(content: Size, page: Size): Size {
  const scale = Math.min(1, page.width / content.width, page.height / content.height);
  return { width: content.width * scale, height: content.height * scale };
}
