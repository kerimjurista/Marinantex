// pdf.js, parlaklık (luminosity) maskesini SVG filtresiyle uygular; worker'da DOM olmadığı için
// filtre kurulamaz ve maskelenen içerik olduğu gibi görünür. Aynı hesap burada piksel piksel yapılır.

/** Maske piksellerini yerinde değiştirir: alfa = parlaklık (ya da var olan alfa), renk = siyah. */
export function applyMaskFilter(data: Uint8ClampedArray, kind: 'luminosity' | 'alpha', transfer: ArrayLike<number> | null): void {
  for (let i = 0; i < data.length; i += 4) {
    const value = kind === 'luminosity' ? Math.round(0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]) : data[i + 3];
    data[i] = 0;
    data[i + 1] = 0;
    data[i + 2] = 0;
    data[i + 3] = transfer ? transfer[value] : value;
  }
}
