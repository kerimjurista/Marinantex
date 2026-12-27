import { expect, it } from 'vitest';
import { orientedText } from '@/lib/hukuk-ai/scan';
import { summaryPages } from '@/lib/hukuk-ai/summary-pages';
import { emptyVault, maskText } from '@/lib/hukuk-ai/pseudonyms';

it.each([0, 90, 180, 270])('OCR %i derecede anlamlı metni seçer', async angle => {
  const text = 'Siyasi Partiler Kanunu ve seçim hukuku düzenlemeleri';
  expect(await orientedText(async a => a === angle ? { text, confidence: 95 } :
    { text: '?? ı', confidence: 80 }, angle !== 0)).toBe(text);
});

it('okunamayan görüntüden metin uydurmaz', async () => {
  expect(await orientedText(async () => ({ text: 'uydurma', confidence: 20 }), false)).toBe('');
});

it('kavramı korurken tarafın adını maskeler', () => {
  const { text } = maskText('II. Demokrasi Programı\nDavacı: Ayşe Yılmaz', emptyVault());
  expect(text.toLocaleLowerCase('tr')).toContain('demokrasi');
  expect(text).not.toMatch(/Ayşe|Yılmaz/);
});

it('sayfa atfını yalnız özgün metin eşleşmesine bağlar ve eksikleri bildirir', () => {
  const doc = 'Okunamayan PDF sayfaları: 2.\n[Sayfa 1] Genel hükümler bölümü\n[Sayfa 3] Genel hükümler bölümü. Seçim harcamaları yargı tarafından denetlenir.';
  const result = summaryPages('Genel hükümler bölümü (Sayfa 2)\nSeçim harcamaları yargı tarafından denetlenir.', doc);
  expect(result).toContain('Okunamayan PDF sayfaları: 2.');
  expect(result).toContain('(PDF s. 3)');
  expect(result).not.toContain('(Sayfa 2)');
  expect(result).not.toContain('(PDF s. 1)');
});
