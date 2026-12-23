import { assertPageLimit } from './limits';
import { parsePageRangeGroups } from './range';
import { PdfEngineError } from './types';

// Bölme planı: hangi sayfa hangi parçaya gider. pdf-lib içermez; arayüz de parça sayısını
// işlemden önce göstermek için aynı hesabı kullanır.

export type SplitOptions =
  | { mode: 'ranges'; ranges: string }
  | { mode: 'everyN'; n: number }
  | { mode: 'single' };

/** Bölme sonucunda oluşacak sayfa gruplarını hesaplar (arayüz "200+ parça" uyarısı için). */
export function planSplit(pageCount: number, options: SplitOptions): number[][] {
  if (options.mode === 'ranges') {
    const groups = parsePageRangeGroups(options.ranges, pageCount);
    // Çakışan aralıklar serbesttir ("1-5, 3-8") ama toplam, işlem başına sayfa sınırını aşamaz.
    assertPageLimit(groups.reduce((sum, group) => sum + group.length, 0));
    return groups;
  }
  const size = options.mode === 'single' ? 1 : options.n;
  if (!Number.isInteger(size) || size < 1) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'n' });
  const groups: number[][] = [];
  for (let start = 1; start <= pageCount; start += size) {
    const group: number[] = [];
    for (let page = start; page < start + size && page <= pageCount; page++) group.push(page);
    groups.push(group);
  }
  return groups;
}

/** "bolum-01.pdf": numara, dosya yöneticisinde doğru sıralansın diye sıfırla doldurulur. */
export function partFileName(index: number, total: number): string {
  return `bolum-${String(index + 1).padStart(Math.max(2, String(total).length), '0')}.pdf`;
}
