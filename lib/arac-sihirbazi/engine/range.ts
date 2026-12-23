import { PdfEngineError } from './types';

// "1-5, 8, 11-" biçimindeki sayfa aralıklarını ayrıştırır. Sayfalar 1 tabanlıdır.
// Ters aralık ("9-3"), sıfır, aralık dışı ve anlamsız girdi INVALID_RANGE fırlatır.

const SEGMENT = /^(\d+)?\s*(-)?\s*(\d+)?$/;

function invalid(reason: string): never {
  throw new PdfEngineError('INVALID_RANGE', { reason });
}

/** Her virgül parçasını ayrı bir sayfa grubu olarak döndürür (PDF Böl için). */
export function parsePageRangeGroups(input: string, pageCount: number): number[][] {
  if (!Number.isInteger(pageCount) || pageCount < 1) invalid('pageCount');
  const segments = input.split(',').map((part) => part.trim()).filter((part) => part.length > 0);
  if (segments.length === 0) invalid('empty');
  return segments.map((segment) => {
    const match = SEGMENT.exec(segment);
    if (!match) invalid('syntax');
    const [, startText, dash, endText] = match;
    if (!startText && !endText) invalid('syntax');
    const start = startText ? Number(startText) : 1;
    const end = dash ? (endText ? Number(endText) : pageCount) : start;
    if (!dash && endText) invalid('syntax');
    if (start < 1 || end < 1) invalid('zero');
    if (start > pageCount || end > pageCount) invalid('outOfBounds');
    if (start > end) invalid('reversed');
    const pages: number[] = [];
    for (let page = start; page <= end; page++) pages.push(page);
    return pages;
  });
}

/** Tüm parçaları birleştirir, tekrarları atar ve artan sırada döndürür. */
export function parsePageRange(input: string, pageCount: number): number[] {
  const unique = new Set(parsePageRangeGroups(input, pageCount).flat());
  return [...unique].sort((a, b) => a - b);
}

/** Seçili sayfaları kısa aralık metnine çevirir: [1,2,3,5] -> "1-3, 5". */
export function formatPageRange(pages: readonly number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i];
    let end = start;
    while (i + 1 < sorted.length && sorted[i + 1] === end + 1) end = sorted[++i];
    parts.push(start === end ? String(start) : `${start}-${end}`);
  }
  return parts.join(', ');
}
