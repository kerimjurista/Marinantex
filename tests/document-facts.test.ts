import { describe, expect, it } from 'vitest';
import { dayFromPdfSignature, dayFromPhoto, dayFromText, kindFromText, readDocumentFacts } from '@/lib/dashboard/document-facts';
import { uyapContentXml, zipLikeUyap } from './fixtures/uyap-udf';

const bytes = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));

describe('belgeden tarih ve tür okuma', () => {
  it('adı konmuş tarihi, yoksa sondaki tarih satırını alır', () => {
    expect(dayFromText('DAVA TARİHİ : 01/02/2024\nKARAR TARİHİ : 05/03/2025\nGEREKÇE')).toBe('2025-03-05');
    expect(dayFromText('Sözleşme 01.01.2020 günü yapıldı.\nGereğini dileriz.\nİstanbul, 7.4.2025\nAv. Örnek')).toBe('2025-04-07');
  });
  it('metin içinde geçen, gelecekteki veya olmayan tarihi belge tarihi saymaz', () => {
    expect(dayFromText('Taraflar 01.01.2020 günü sözleşme yaptı.')).toBeNull();
    expect(dayFromText('Karar tarihi: 05.03.2099')).toBeNull();
    expect(dayFromText('Rapor tarihi: 31.02.2024')).toBeNull();
    expect(dayFromText('Dava tarihi: 01.02.2024')).toBeNull();
  });
  it('türü başlığından tanır, tanımazsa boş bırakır', () => {
    expect([
      'T.C. İSTANBUL 3. ASLİYE HUKUK MAHKEMESİ TÜRK MİLLETİ ADINA GEREKÇELİ KARAR',
      'İSTANBUL 3. İŞ MAHKEMESİ’NE\nDAVACI: Örnek\nKONU: Bilirkişi raporuna itirazlarımız',
      '3. ASLİYE HUKUK MAHKEMESİNE BİLİRKİŞİ RAPORU',
      'DURUŞMA TUTANAĞI CELSE NO: 2',
      'KİRA SÖZLEŞMESİ Taraflar',
      'Alışveriş listesi',
    ].map(kindFromText)).toEqual(['Karar', 'Dilekçe', 'Rapor', 'Tutanak', 'Sözleşme', null]);
  });
  it('PDF’de yalnız imza zamanını, İstanbul gününe çevirerek okur', () => {
    const note = "3 0 obj <</Type/Annot/M (D:20260101100000Z)>> endobj ";
    expect(dayFromPdfSignature(bytes(note))).toBeNull();
    expect(dayFromPdfSignature(bytes(`${note}4 0 obj <</Type/Sig/ByteRange[0 1 2 3]/M (D:20250304230000Z)>> endobj`))).toBe('2025-03-05');
    expect(dayFromPdfSignature(bytes("1 0 obj <</CreationDate (D:20250304230000Z)>> endobj"))).toBeNull();
  });
  it('fotoğrafın çekim gününü okur', () => {
    expect(dayFromPhoto(bytes('\xff\xd8Exif\0\0 2025:06:07 12:13:14'))).toBe('2025-06-07');
    expect(dayFromPhoto(bytes('\xff\xd8 2025:06:07 12:13:14'))).toBeNull();
  });
  it('adından anlaşılan belgeyi açmaz, bozuk belgede yüklemeyi durdurmaz', async () => {
    expect(await readDocumentFacts(new File(['x'], '2026-03-05 Gerekçeli Karar 2026-12.udf'))).toEqual({ date: null, kind: null });
    expect(await readDocumentFacts(new File(['bozuk'], 'evrak_1.udf'))).toEqual({ date: null, kind: null });
  });
  it('UYAP’ın sayıyla adlandırdığı UDF’nin türünü metninden bulur', async () => {
    const file = new File([new Uint8Array(zipLikeUyap({ 'content.xml': uyapContentXml().xml }))], '8471236541.udf');
    expect(await readDocumentFacts(file)).toEqual({ date: null, kind: 'Dilekçe' });
  });
});
