import { describe, expect, it } from 'vitest';
import { dayFromName, describeDocuments, documentDay, documentKind, formatName, groupDocuments, kindOf, validDay, type ListedDocument } from '@/lib/dashboard/case-document-list';
import { sample } from '@/components/guest/data';

const doc = (id: string, name: string, extra: Partial<ListedDocument> = {}): ListedDocument => ({ id, name, format: 'PDF', ...extra });
const ids = (groups: ReturnType<typeof groupDocuments>) => groups.map((group) => [group.label, group.items.map((item) => item.id)]);

describe('dosyadaki belgelerin sırası', () => {
  it('girilen tarih ada, addaki tarih ekleme gününe üstün gelir', () => {
    const addedAt = '2026-12-01T22:30:00Z';
    expect(documentDay(doc('a', 'Karar 05.03.2024.pdf', { documentDate: '2023-01-02', addedAt }))).toEqual({ day: '2023-01-02', source: 'entered' });
    expect(documentDay(doc('a', 'Karar 5.3.2024.pdf', { addedAt }))).toEqual({ day: '2024-03-05', source: 'name' });
    // Gün İstanbul takvimine göredir.
    expect(documentDay(doc('a', 'Karar.pdf', { addedAt }))).toEqual({ day: '2026-12-02', source: 'added' });
    expect(documentDay(doc('a', 'Karar.pdf'))).toEqual({ day: '', source: 'none' });
  });
  it('addaki dosya numarasını ve olmayan günü tarih saymaz', () => {
    expect(['2024-02-31 karar', '2024/104 karar', '31.02.2024', '112.03.20245', '1.13.2024'].map(dayFromName)).toEqual([null, null, null, null, null]);
    expect(dayFromName('2024-02-29_tensip.udf')).toBe('2024-02-29');
    expect([validDay('2023-02-29'), validDay('1800-01-01'), validDay('x')]).toEqual([null, null, null]);
  });
  it('aylara böler, iki yönde sıralar, tarihsizi hep sona koyar', () => {
    const rows = describeDocuments([
      doc('eski', 'Dava dilekçesi', { documentDate: '2024-01-10' }),
      doc('yok', 'Taranmış belge'),
      doc('yeni', 'Karar', { documentDate: '2024-03-20' }),
      doc('orta', 'Tensip', { documentDate: '2024-03-02' }),
    ]);
    expect(ids(groupDocuments(rows))).toEqual([['Mart 2024', ['yeni', 'orta']], ['Ocak 2024', ['eski']], ['Tarihi bilinmeyenler', ['yok']]]);
    expect(ids(groupDocuments(rows, { oldestFirst: true }))).toEqual([['Ocak 2024', ['eski']], ['Mart 2024', ['orta', 'yeni']], ['Tarihi bilinmeyenler', ['yok']]]);
    expect(ids(groupDocuments(rows, { query: ' DİLEKÇE ' }))).toEqual([['Ocak 2024', ['eski']]]);
    expect(groupDocuments(rows, { kind: 'Karar' }).flatMap((group) => group.items)).toHaveLength(2);
  });
  it('türü belge adından çıkarır', () => {
    expect(['Bilirkişi raporuna itiraz dilekçesi.udf', 'GEREKÇELİ KARAR.pdf', 'Bilirkişi raporu', 'Duruşma tutanağı', 'Tebliğ mazbatası', 'Kira sözleşmesi', 'IMG_2041.jpg', 'Keşif fotoğrafı.png', 'Ödeme ihtarnamesi', 'Dava dilekçesi tebligatı', 'Tebligata itiraz dilekçesi'].map(documentKind))
      .toEqual(['Dilekçe', 'Karar', 'Rapor', 'Tutanak', 'Tebligat ve yazışma', 'Sözleşme', 'Diğer', 'Fotoğraf ve görsel', 'Tebligat ve yazışma', 'Tebligat ve yazışma', 'Dilekçe']);
    expect([formatName('a.udf'), formatName('adsız', 'application/pdf')]).toEqual(['UDF', 'PDF']);
  });
  it('seçilen tür ada, ad içerikten okunana üstün gelir; görsel "Diğer"e düşmez', () => {
    const found = { date: '2025-04-03', kind: 'Karar' };
    expect(kindOf(doc('a', 'Dava dilekçesi.pdf', { found, chosenKind: 'Rapor' }))).toBe('Rapor');
    expect(kindOf(doc('a', 'Dava dilekçesi.pdf', { found }))).toBe('Dilekçe');
    expect(kindOf(doc('a', 'evrak_1234.pdf', { found }))).toBe('Karar');
    expect(kindOf(doc('a', 'IMG_2041.jpg', { format: 'JPG' }))).toBe('Fotoğraf ve görsel');
    expect(documentDay(doc('a', 'evrak_1234.pdf', { found, addedAt: '2026-12-01T10:00:00Z' }))).toEqual({ day: '2025-04-03', source: 'found' });
  });
  it('örnek dosyaların bütün belgeleri tarihli ve geçmiştedir', () => {
    const today = new Date().toISOString().slice(0, 10);
    for (const file of sample().cases) {
      const days = [file, ...file.documents!].map((item) => item.documentDate!);
      expect(days.every((day) => validDay(day) && day <= today)).toBe(true);
      expect(new Set(file.documents!.map((item) => item.id)).size).toBe(file.documents!.length);
    }
  });
});
