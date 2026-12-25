import { expect, it } from 'vitest';
import { describeDocuments, type ListedDocument } from '@/lib/dashboard/case-document-list';
import { joinSources, nameSources, staleReason, suggestDocuments, summarySections, SUMMARY_LIMIT } from '@/lib/dashboard/case-summary';
import { emptyVault, maskText } from '@/lib/hukuk-ai/pseudonyms';
import { approvalProblem } from '@/lib/hukuk-ai/redact';
import { restoreText } from '@/lib/hukuk-ai/restore';

const doc = (id: string, name: string, documentDate: string, extra: Partial<ListedDocument> = {}): ListedDocument => ({ id, name, documentDate, format: 'UDF', ...extra });

it('dava ve cevap dilekçesini, en son raporu ve kararı önerir', () => {
  const rows = describeDocuments([
    doc('karar1', 'Tensip kararı.udf', '2025-01-10'), doc('karar2', 'Ara karar.udf', '2025-06-10'),
    doc('rapor1', 'Bilirkişi raporu.pdf', '2025-04-01'), doc('rapor2', 'Bilirkişi ek raporu.pdf', '2025-05-01'),
    doc('replik', 'Cevaba cevap dilekçesi.udf', '2025-02-20'), doc('cevap', 'Cevap dilekçesi.udf', '2025-02-01'),
    doc('dava', 'Dava dilekçesi.udf', '2025-01-05'), doc('delil', 'Fatura.pdf', '2025-01-04'),
  ]);
  expect(suggestDocuments(rows)).toEqual(['dava', 'cevap', 'rapor2', 'karar2']);
  expect(suggestDocuments(describeDocuments([doc('a', 'Fatura.pdf', '2025-01-04')]))).toEqual([]);
  // Adı belirsizse en eski dilekçe dava dilekçesi sayılır.
  expect(suggestDocuments(describeDocuments([doc('b', 'evrak.udf', '2025-03-01', { chosenKind: 'Dilekçe' })]))).toEqual(['b']);
});

it('belge adını göndermez, sığmayan belgeyi kısaltıp bildirir', () => {
  const sources = [
    { id: '1', name: 'Ahmet Yılmaz dava.udf', kind: 'Dilekçe', text: 'kısa metin' },
    { id: '2', name: 'rapor.pdf', kind: 'Rapor', text: 'BAŞ' + 'x'.repeat(SUMMARY_LIMIT) + 'SON' },
  ];
  const { text, shortened } = joinSources(sources);
  expect(text.length).toBeLessThanOrEqual(SUMMARY_LIMIT);
  expect(text).not.toContain('Yılmaz');
  expect(text).toContain('kısa metin');
  expect(text).toContain('BAŞ');
  expect(text.endsWith('SON')).toBe(true);
  expect(shortened).toEqual(['rapor.pdf']);
});

it('maskelenen metin onaydan geçer, yanıt gerçek ad ve belge adıyla geri gelir', () => {
  const { text } = joinSources([{ id: '1', name: 'Dava dilekçesi.udf', kind: 'Dilekçe', text: 'Davacı Ahmet Yılmaz, 10.000 TL alacağını istemektedir. T.C. Kimlik No: 10000000146' }]);
  const masked = maskText(text, emptyVault());
  expect(masked.text).not.toContain('Yılmaz');
  expect(masked.text).not.toContain('10000000146');
  expect(masked.text).toContain('=== Belge 1 (Dilekçe) ===');
  expect(approvalProblem(masked.text, SUMMARY_LIMIT)).toBeNull();
  const answer = nameSources(restoreText('## Taraflar\n- Davacı **[KİŞİ-1]** (Belge 1)', masked.vault), ['Dava dilekçesi.udf']);
  expect(summarySections(answer)).toEqual([{ title: 'Taraflar', items: ['Davacı Ahmet Yılmaz (Dava dilekçesi.udf)'] }]);
  expect(nameSources('(Belge 1, Belge 2) (Belge 9)', ['a', 'b'])).toBe('(a, b) (Belge 9)');
});

it('yeni belge eklenince veya kaynak belge kalkınca özeti güncel saymaz', () => {
  const saved = { text: 'x', at: '2025-05-01T10:00:00Z', documentIds: ['a'] };
  expect(staleReason(saved, [{ id: 'a', addedAt: '2025-04-01T10:00:00Z' }])).toBeNull();
  expect(staleReason(saved, [{ id: 'a' }, { id: 'b', addedAt: '2025-05-02T10:00:00Z' }])).toContain('1 belge eklendi');
  expect(staleReason(saved, [{ id: 'b' }])).toContain('kaldırıldı');
});
