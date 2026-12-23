// Sıkıştırma seviyeleri. Arayüz de kullanır; bu yüzden pdf-lib'e bağlı değildir.
export type CompressLevel = 'hafif' | 'orta' | 'agresif';

export const RASTER_LEVELS = {
  orta: { dpi: 150, quality: 0.7 },
  agresif: { dpi: 110, quality: 0.5 },
} as const;

export const isRasterLevel = (level: CompressLevel): level is keyof typeof RASTER_LEVELS => level !== 'hafif';

/** Önerilen seviye en baştadır: metin belgesinde kayıpsız olan, taranmış belgede görsel küçültme. */
export function levelOrder(hasTextLayer: boolean): readonly CompressLevel[] {
  return hasTextLayer ? ['hafif', 'orta', 'agresif'] : ['orta', 'agresif', 'hafif'];
}
