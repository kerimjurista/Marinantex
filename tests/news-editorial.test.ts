import { it, expect } from 'vitest';
import { sourceCategory, headlineSeverity, directArticle, suitable, distinctDetail, maskNames } from '@/lib/news/editorial';
const article = {
  title: 'Kira sözleşmeleri hakkında yeni düzenleme',
  sourceName: 'Resmî Gazete',
  summary: '',
  link: 'https://www.resmigazete.gov.tr/eskiler/ornek.htm',
};
it.each([
  '2026/91 (PDF)',
  '28.11.2026',
  'T.C. Danıştay Başkanlığı Karar Arama',
  'Gölpazarı kamulaştırma ilanı',
  'Taksi mali cihaz onaylı listesi',
  'Şarj hizmeti istatistikleri',
  '2027 VAP başvuru duyurusu',
  'Suriye Anayasa Mahkemesi haberi',
  '1',
  'Kurul Kararı',
  ' - Resmî Gazete',
  '12 Aralık 2026 Resmî Gazete - Resmî Gazete',
  '20261218-13.pdf - Resmî Gazete',
  'TÜRKİYE BÜYÜK MİLLET MECLİSİ',
])('rejects %s', (title) => expect(suitable({ ...article, title })).toBe(false));
it('publishes direct links and rejects aggregators and mismatched official hosts', () => {
  expect(suitable(article) && directArticle(article)).toBe(true);
  for (const link of ['https://news.google.com/rss/articles/x', 'https://example.org/a', 'javascript:void(0)'])
    expect(directArticle({ ...article, link })).toBe(false);
});
it('derives the category from the publisher, not from the text', () => {
  expect(sourceCategory('https://www.resmigazete.gov.tr/eskiler/a.htm', 'Yargıtay kararı')).toBe('Mevzuat');
  expect(sourceCategory('https://www.yargitay.gov.tr/a', 'Yeni içtihadı birleştirme kararı')).toBe('Ictihat');
  expect(sourceCategory('https://www.anayasa.gov.tr/a', 'Öğrencilerin mahkemede staj yapmaları')).toBe('Duyuru');
  expect(sourceCategory('https://www.kvkk.gov.tr/a', 'Kanun değişikliği hakkında karar')).toBe('Duyuru');
  expect(sourceCategory('https://example.org/a', 'Yargıtay kararı')).toBe('Sektorel');
  expect(headlineSeverity("Ankara Barosu'ndan pankartlı mesaj", 'kritik')).toBe('bilgi');
});
it('masks lists of people but keeps institutions', () => {
  for (const names of ['Ahmet YILMAZ, Ayşe Nur DEMİR', 'AHMET YILMAZ ve AYŞE DEMİR', 'Ahmet Yılmaz, Ayşe Demir ve Can Kaya'])
    expect(maskNames(`Taşınmaz sahipleri ${names} adına kayıtlıdır.`)).toBe('Taşınmaz sahipleri [isimler gizlendi] adına kayıtlıdır.');
  for (const text of [
    'Adalet Bakanlığı, Ticaret Bakanlığı ve Rekabet Kurumu açıklama yaptı.',
    'KVKK, SPK ve BDDK ortak duyuru yayımladı.',
    'TÜRKİYE BÜYÜK MİLLET MECLİSİ, ANAYASA MAHKEMESİ',
    'Ankara, İstanbul ve İzmir',
  ])
    expect(maskNames(text)).toBe(text);
});
it('does not repeat summary or add filler', () => {
  const summary = 'Kurumun yeni düzenlemesi yayımlandı.',
    detail = 'Metin iki ayrı bölümden oluşmaktadır.';
  expect(
    distinctDetail(article.title, summary, summary + ' Bu kayıt Duyuru kategorisinde sınıflandırıldı. ' + detail),
  ).toBe(detail);
  expect(distinctDetail(article.title, '', `Resmî Gazete ${article.title}. Ek dosya: 803d1cd7-fd78-4683.docx.`, 'Resmî Gazete')).toBe('');
});
