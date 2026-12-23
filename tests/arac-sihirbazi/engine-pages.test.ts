import { describe, expect, it } from 'vitest';
import { inspect } from '@/lib/arac-sihirbazi/engine/inspect';
import { assertInputLimits, assertPageLimit, LIMITS } from '@/lib/arac-sihirbazi/engine/limits';
import { extractPages, mergePdfs, organizePages, planSplit, removePages, rotatePages, splitPdf } from '@/lib/arac-sihirbazi/engine/pages';
import { PdfEngineError, type EngineErrorCode } from '@/lib/arac-sihirbazi/engine/types';
import {
  A4,
  A4_LANDSCAPE,
  ctx,
  LETTER,
  makeA4,
  makeEncrypted,
  makeLandscape,
  makeLarge,
  makePdf,
  makeScanned,
  makeSigned,
  pageInfo,
  pageTexts,
  randomBytes,
  truncate,
} from './fixtures';

async function expectCode(promise: Promise<unknown>, code: EngineErrorCode) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(PdfEngineError);
  expect((error as PdfEngineError).code).toBe(code);
  return error as PdfEngineError;
}

describe('inspect', () => {
  it('sayfa sayısı, boyutlar, sürüm ve metin katmanı', async () => {
    const bytes = await makeA4(3);
    const result = await inspect(bytes);
    expect(result).toMatchObject({ pageCount: 3, encrypted: false, hasSignature: false, hasTextLayer: true, fileSize: bytes.byteLength });
    expect(result.pdfVersion).toMatch(/^1\.\d$/);
    expect(result.pageSizes[0].width).toBeCloseTo(A4[0]);
    expect(result.pageSizes[0].rotation).toBe(0);
  });

  it('yatay sayfa boyutunu doğru bildirir', async () => {
    const [size] = (await inspect(await makeLandscape())).pageSizes;
    expect(size.width).toBeGreaterThan(size.height);
  });

  it('taranmış (yalnızca görsel) belgede metin katmanı yok', async () => {
    expect((await inspect(await makeScanned())).hasTextLayer).toBe(false);
  });

  it('parolalı dosya hata değil teşhis: encrypted true', async () => {
    expect(await inspect(await makeEncrypted())).toMatchObject({ encrypted: true, pageCount: null });
  });

  it('imza alanı olan belgeyi işaretler (K10)', async () => {
    expect((await inspect(await makeSigned())).hasSignature).toBe(true);
  });

  it('son %30\'u kesilmiş PDF -> CORRUPT', async () => {
    await expectCode(inspect(truncate(await makeA4(3))), 'CORRUPT');
    await expectCode(inspect(truncate(await makeLarge())), 'CORRUPT');
  });

  it('PDF olmayan baytlar ve 0 bayt -> NOT_A_PDF', async () => {
    await expectCode(inspect(randomBytes()), 'NOT_A_PDF');
    await expectCode(inspect(new Uint8Array(0)), 'NOT_A_PDF');
    await expectCode(inspect(new TextEncoder().encode('<html>%PDF yok</html>')), 'NOT_A_PDF');
  });
});

describe('limitler', () => {
  it('dosya sayısı, boyut ve sayfa sınırı neyin aşıldığını söyler', () => {
    const tiny = new Uint8Array(1);
    expect(() => assertInputLimits(Array(LIMITS.maxFiles + 1).fill(tiny))).toThrow(PdfEngineError);
    try {
      assertInputLimits([new Uint8Array(11)], { ...LIMITS, maxFileBytes: 10 });
    } catch (error) {
      expect((error as PdfEngineError).details).toEqual({ limit: 'fileSize', max: 10, actual: 11 });
    }
    expect(() => assertInputLimits([new Uint8Array(6), new Uint8Array(6)], { ...LIMITS, maxTotalBytes: 10 })).toThrow(/TOO_LARGE/);
    expect(() => assertPageLimit(LIMITS.maxPages + 1)).toThrow(/TOO_MANY_PAGES/);
  });
});

describe('birleştir', () => {
  it('sayfa sayısı toplamı doğru, farklı boyutlar korunur', async () => {
    const inputs = [await makeA4(3), await makeLandscape(), await makePdf({ pages: 2, size: LETTER })];
    const result = await mergePdfs(inputs, {}, ctx());
    expect(result.pageCount).toBe(6);
    const sizes = await pageInfo(result.bytes);
    expect(sizes.map((s) => Math.round(s.width))).toEqual([595, 595, 595, 842, 612, 612]);
    expect(await pageTexts(result.bytes)).toEqual(['Sayfa 1', 'Sayfa 2', 'Sayfa 3', 'Sayfa 1', 'Sayfa 1', 'Sayfa 2']);
  });

  it('ortak yazı tipi ve görseller sayfa gruplarında çoğalmaz: çıktı girdiler kadar büyük', async () => {
    const large = await makeLarge();
    const result = await mergePdfs([large, large], {}, ctx());
    expect(result.pageCount).toBe(100);
    expect(result.bytes.byteLength).toBeLessThan(large.byteLength * 2 * 1.2);
    expect((await pageTexts(result.bytes))[99]).toBe('Sayfa 50');
  });

  it('dosyalar arasına boş sayfa ekler', async () => {
    const result = await mergePdfs([await makeA4(1), await makeA4(1), await makeA4(1)], { insertBlankBetween: true }, ctx());
    expect(result.pageCount).toBe(5);
  });

  it('tek dosyayla çalışmaz, girdi baytlarını değiştirmez (K8)', async () => {
    const a = await makeA4(2);
    const before = a.slice();
    await expectCode(mergePdfs([a], {}, ctx()), 'INVALID_OPTIONS');
    await mergePdfs([a, a], {}, ctx());
    expect(a).toEqual(before);
  });

  it('ilerleme 0\'dan 100\'e yükselir', async () => {
    const progress: number[] = [];
    await mergePdfs([await makeLarge(), await makeA4(3)], {}, ctx((p) => progress.push(p)));
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(100);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
  });

  it('iptal edilince ABORTED döner', async () => {
    const c = ctx((p) => {
      if (p > 0) c.controller.abort();
    });
    await expectCode(mergePdfs([await makeLarge(), await makeLarge()], {}, c), 'ABORTED');
  });

  it('parolalı girdi ENCRYPTED, bozuk girdi CORRUPT', async () => {
    await expectCode(mergePdfs([await makeA4(1), await makeEncrypted()], {}, ctx()), 'ENCRYPTED');
    await expectCode(mergePdfs([await makeA4(1), truncate(await makeA4(3))], {}, ctx()), 'CORRUPT');
  });
});

describe('böl', () => {
  it('50 sayfa "her 10 sayfada" -> 5 parça', async () => {
    const { files } = await splitPdf(await makeLarge(), { mode: 'everyN', n: 10 }, ctx());
    expect(files.map((f) => f.pageCount)).toEqual([10, 10, 10, 10, 10]);
    expect((await pageTexts(files[4].bytes))[0]).toBe('Sayfa 41');
  });

  it('aralıklara göre ve her sayfa ayrı', async () => {
    const source = await makeA4(5);
    const byRange = await splitPdf(source, { mode: 'ranges', ranges: '1-2, 4-' }, ctx());
    expect(byRange.files.map((f) => f.pageCount)).toEqual([2, 2]);
    expect(planSplit(5, { mode: 'single' })).toHaveLength(5);
    await expectCode(splitPdf(source, { mode: 'everyN', n: 0 }, ctx()), 'INVALID_OPTIONS');
  });
});

describe('sayfa çıkar / sil', () => {
  it('"1-5, 8, 11-" aralığındaki sayfalar çıkarılır', async () => {
    const { parsePageRange } = await import('@/lib/arac-sihirbazi/engine/range');
    const result = await extractPages(await makePdf({ pages: 12 }), { pages: parsePageRange('1-5, 8, 11-', 12) }, ctx());
    expect(await pageTexts(result.bytes)).toEqual(['Sayfa 1', 'Sayfa 2', 'Sayfa 3', 'Sayfa 4', 'Sayfa 5', 'Sayfa 8', 'Sayfa 11', 'Sayfa 12']);
  });

  it('aralık dışı sayfa INVALID_RANGE', async () => {
    await expectCode(extractPages(await makeA4(3), { pages: [4] }, ctx()), 'INVALID_RANGE');
  });

  it('seçilenleri siler; hepsini silmek EMPTY_RESULT', async () => {
    const source = await makeA4(3);
    const result = await removePages(source, { pages: [2] }, ctx());
    expect(await pageTexts(result.bytes)).toEqual(['Sayfa 1', 'Sayfa 3']);
    await expectCode(removePages(source, { pages: [1, 2, 3] }, ctx()), 'EMPTY_RESULT');
  });
});

describe('döndür ve düzenle', () => {
  it('90 + 90 = 180: mevcut /Rotate üzerine eklenir', async () => {
    const once = await rotatePages(await makeA4(1), { rotations: { 1: 90 } }, ctx());
    const twice = await rotatePages(once.bytes, { rotations: { 1: 90 } }, ctx());
    expect((await pageInfo(twice.bytes))[0].rotation).toBe(180);
  });

  it('360\'a göre normalize edilir ve 90\'ın katı olmayan açı reddedilir', async () => {
    const source = await makePdf({ pages: 1, rotate: 270 });
    const result = await rotatePages(source, { rotations: { 1: 180 } }, ctx());
    expect((await pageInfo(result.bytes))[0].rotation).toBe(90);
    const negative = await rotatePages(await makeA4(1), { rotations: { 1: -90 } }, ctx());
    expect((await pageInfo(negative.bytes))[0].rotation).toBe(270);
    await expectCode(rotatePages(source, { rotations: { 1: 45 } }, ctx()), 'INVALID_OPTIONS');
  });

  it('yeni sıra, sayfa başına döndürme ve listede olmayanın silinmesi', async () => {
    const source = await makePdf({ pages: 4, rotate: 90 });
    const result = await organizePages(source, { steps: [{ page: 3 }, { page: 1, rotate: 90 }, { page: 4 }] }, ctx());
    expect(await pageTexts(result.bytes)).toEqual(['Sayfa 3', 'Sayfa 1', 'Sayfa 4']);
    expect((await pageInfo(result.bytes)).map((p) => p.rotation)).toEqual([90, 180, 90]);
    await expectCode(organizePages(source, { steps: [] }, ctx()), 'EMPTY_RESULT');
  });

  it('karışık boyutlu belgede yatay sayfa boyutu korunur', async () => {
    const merged = await mergePdfs([await makeA4(1), await makePdf({ pages: 1, size: A4_LANDSCAPE })], {}, ctx());
    const result = await organizePages(merged.bytes, { steps: [{ page: 2 }, { page: 1 }] }, ctx());
    const [first] = await pageInfo(result.bytes);
    expect(first.width).toBeGreaterThan(first.height);
  });
});
