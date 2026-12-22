import { POINTS_PER_MM, type Box, type Size } from './geometry';

// Görsel → PDF sayfa düzeni. Önizleme ve motor aynı hesabı kullanır.

export const PAGE_SIZES = ['a4', 'letter', 'gorsel'] as const;
export const ORIENTATIONS = ['otomatik', 'dikey', 'yatay'] as const;
export const FIT_MODES = ['sigdir', 'doldur'] as const;
export const MARGINS_MM = [0, 10, 20] as const;

export interface ImagePageOptions {
  pageSize: (typeof PAGE_SIZES)[number];
  orientation: (typeof ORIENTATIONS)[number];
  fit: (typeof FIT_MODES)[number];
  marginMm: number;
}

const PORTRAIT: Record<'a4' | 'letter', Size> = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
};

/** Ekran çözünürlüğü (96 DPI): 1 piksel = 0,75 punto. */
const POINTS_PER_PIXEL = 0.75;
/** PDF'te bir kenar en fazla 14400 punto olabilir. */
const MAX_SIDE = 14400;

export interface ImagePageLayout {
  page: Size;
  /** Kenar boşluklarının içinde kalan alan. "Doldur" modunda görsel buna göre kırpılır. */
  area: Box;
  /** Görselin çizileceği kutu; "doldur" modunda alandan taşar. */
  image: Box;
}

export function layoutImagePage(image: Size, options: ImagePageOptions): ImagePageLayout {
  const margin = options.marginMm * POINTS_PER_MM;
  if (options.pageSize === 'gorsel') {
    const scale = Math.min(POINTS_PER_PIXEL, (MAX_SIDE - 2 * margin) / Math.max(image.width, image.height));
    const box = { x: margin, y: margin, width: image.width * scale, height: image.height * scale };
    return { page: { width: box.width + 2 * margin, height: box.height + 2 * margin }, area: box, image: box };
  }
  const base = PORTRAIT[options.pageSize];
  const landscape = options.orientation === 'yatay' || (options.orientation === 'otomatik' && image.width > image.height);
  const page = landscape ? { width: base.height, height: base.width } : base;
  const area = { x: margin, y: margin, width: page.width - 2 * margin, height: page.height - 2 * margin };
  const ratios = [area.width / image.width, area.height / image.height];
  const scale = options.fit === 'doldur' ? Math.max(...ratios) : Math.min(...ratios);
  const width = image.width * scale;
  const height = image.height * scale;
  return { page, area, image: { x: area.x + (area.width - width) / 2, y: area.y + (area.height - height) / 2, width, height } };
}
