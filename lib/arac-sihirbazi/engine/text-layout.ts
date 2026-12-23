import type { FontFamily } from './font-families';

// Metin → PDF seçenekleri. Arayüz ve motor aynı listeleri kullanır.

export const TEXT_PAGE_SIZES = ['a4', 'letter'] as const;
export const TEXT_SPACINGS = [1, 1.15, 1.5, 2] as const;
export const TEXT_MARGINS_MM = [15, 20, 25, 30] as const;
export const MIN_TEXT_SIZE = 8;
export const MAX_TEXT_SIZE = 24;

export interface TextToPdfOptions {
  family: FontFamily;
  fontSize: number;
  spacing: number;
  marginMm: number;
  pageSize: (typeof TEXT_PAGE_SIZES)[number];
  justify: boolean;
  pageNumbers: boolean;
}

export const TEXT_PAGES = { a4: { width: 595.28, height: 841.89 }, letter: { width: 612, height: 792 } } as const;
