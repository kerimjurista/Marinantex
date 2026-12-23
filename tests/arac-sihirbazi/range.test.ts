import { describe, expect, it } from 'vitest';
import { formatPageRange, parsePageRange, parsePageRangeGroups } from '@/lib/arac-sihirbazi/engine/range';
import { PdfEngineError } from '@/lib/arac-sihirbazi/engine/types';

const valid: Array<[string, number, number[]]> = [
  ['1-5, 8, 11-', 12, [1, 2, 3, 4, 5, 8, 11, 12]],
  ['3', 5, [3]],
  ['1-1', 5, [1]],
  ['  2 - 4 ', 5, [2, 3, 4]],
  ['5,1,3', 5, [1, 3, 5]],
  ['1-3, 2-4', 5, [1, 2, 3, 4]],
  ['4, 4, 4', 5, [4]],
  ['-3', 5, [1, 2, 3]],
  ['3-', 3, [3]],
  ['1,,2,', 3, [1, 2]],
];

const invalid: Array<[string, number, string]> = [
  ['9-3', 10, 'reversed'],
  ['11-', 10, 'outOfBounds'],
  ['1-20', 10, 'outOfBounds'],
  ['0', 10, 'zero'],
  ['0-2', 10, 'zero'],
  ['', 10, 'empty'],
  [' , ', 10, 'empty'],
  ['abc', 10, 'syntax'],
  ['1-2-3', 10, 'syntax'],
  ['5 6', 10, 'syntax'],
  ['-', 10, 'syntax'],
  ['2.5', 10, 'syntax'],
];

describe('sayfa aralığı ayrıştırıcı', () => {
  it.each(valid)('"%s" (%i sayfa) kabul edilir', (input, pageCount, expected) => {
    expect(parsePageRange(input, pageCount)).toEqual(expected);
  });

  it.each(invalid)('"%s" (%i sayfa) INVALID_RANGE: %s', (input, pageCount, reason) => {
    try {
      parsePageRange(input, pageCount);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(PdfEngineError);
      expect((error as PdfEngineError).code).toBe('INVALID_RANGE');
      expect((error as PdfEngineError).details?.reason).toBe(reason);
    }
  });

  it('gruplar virgül parçalarına göre ayrılır (PDF Böl)', () => {
    expect(parsePageRangeGroups('1-2, 5, 7-', 8)).toEqual([[1, 2], [5], [7, 8]]);
  });

  it('seçim aralık metnine geri çevrilir', () => {
    expect(formatPageRange([5, 1, 2, 3, 8, 9, 3])).toBe('1-3, 5, 8-9');
    expect(parsePageRange(formatPageRange([1, 2, 3, 5, 8, 9]), 9)).toEqual([1, 2, 3, 5, 8, 9]);
  });
});
