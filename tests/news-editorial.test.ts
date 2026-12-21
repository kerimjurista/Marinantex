import { it, expect } from 'vitest';
import { classifyHeadline, directArticle, suitable, distinctDetail } from '@/lib/news/editorial';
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
])('rejects %s', (title) => expect(suitable({ ...article, title })).toBe(false));
it('publishes direct links and rejects aggregators and mismatched official hosts', () => {
  expect(suitable(article) && directArticle(article)).toBe(true);
  for (const link of ['https://news.google.com/rss/articles/x', 'https://example.org/a', 'javascript:void(0)'])
    expect(directArticle({ ...article, link })).toBe(false);
});
it('classifies by headline instead of article boilerplate', () => {
  expect(classifyHeadline("Ankara Barosu'ndan pankartlı mesaj", 'Ictihat', 'kritik').category).toBe('Duyuru');
  expect(classifyHeadline("Yerel mahkeme AYM'nin kararını tanımadı", 'Sektorel', 'bilgi').category).toBe('Ictihat');
});
it('does not repeat summary or add filler', () => {
  const summary = 'Kurumun yeni düzenlemesi yayımlandı.',
    detail = 'Metin iki ayrı bölümden oluşmaktadır.';
  expect(
    distinctDetail(article.title, summary, summary + ' Bu kayıt Duyuru kategorisinde sınıflandırıldı. ' + detail),
  ).toBe(detail);
});
