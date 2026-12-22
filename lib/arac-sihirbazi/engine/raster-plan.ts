import { activeLimits } from './limits';
import type { PageSize } from './types';

// PDF → Görsel için işlem ÖNCESİ hesaplar: piksel sayısı, tahmini toplam boyut, dosya adları.

export const DPI_OPTIONS = [72, 150, 300] as const;
export type RasterDpi = (typeof DPI_OPTIONS)[number];
export type RasterFormat = 'png' | 'jpg';

/** Tahmini toplam bunu aşarsa kullanıcı uyarılır. */
export const LARGE_OUTPUT_BYTES = 500 * 1024 * 1024;

/** Piksel başına ortalama bayt; kesin değildir. Taramadaki kâğıt dokusu özellikle PNG'yi büyütür. */
const BYTES_PER_PIXEL: Record<'text' | 'scan', Record<RasterFormat, number>> = {
  text: { png: 0.3, jpg: 0.2 },
  scan: { png: 1.5, jpg: 0.4 },
};

/** Kesirli kenar yukarı yuvarlanır; 1650,0000000002 gibi hesap artığı fazladan piksel eklemez. */
export function pixelSide(value: number): number {
  return Math.max(1, Math.ceil(value - 0.001));
}

export function pagePixels(page: PageSize, dpi: number): number {
  const scale = dpi / 72;
  return pixelSide(page.width * scale) * pixelSide(page.height * scale);
}

export interface RasterPlan {
  /** Yaklaşık toplam çıktı boyutu. */
  estimatedBytes: number;
  /** Tek tuvale sığmayacak kadar büyük ilk sayfa; yoksa null. */
  oversizedPage: number | null;
}

export function planRaster(
  { pageSizes, hasTextLayer }: { pageSizes: readonly PageSize[]; hasTextLayer: boolean },
  pages: readonly number[],
  dpi: number,
  format: RasterFormat,
): RasterPlan {
  const { maxCanvasPixels } = activeLimits();
  let pixels = 0;
  let oversizedPage: number | null = null;
  for (const page of pages) {
    const size = pageSizes[page - 1];
    if (!size) continue;
    const count = pagePixels(size, dpi);
    pixels += count;
    if (count > maxCanvasPixels && oversizedPage === null) oversizedPage = page;
  }
  return { estimatedBytes: Math.round(pixels * BYTES_PER_PIXEL[hasTextLayer ? 'text' : 'scan'][format]), oversizedPage };
}

/** sayfa-001.png: numara belgedeki gerçek sayfa numarasıdır. */
export function rasterFileName(page: number, pageCount: number, format: RasterFormat): string {
  return `sayfa-${String(page).padStart(Math.max(2, String(pageCount).length), '0')}.${format}`;
}
