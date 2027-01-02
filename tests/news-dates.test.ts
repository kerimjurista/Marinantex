import { expect, it } from 'vitest';
import { publicationLabel, sourceDay, undatedArchive } from '../lib/news/publication';
import { shorten, splitSentences } from '../lib/news/sentences';
import { newsCopy, NO_SUMMARY } from '../lib/news/display';

const now = Date.parse('2026-12-22T09:00:00+03:00');
it('yayın gününü yalnız kaynağın kendi sayfasından veya adresinden okur', () => {
  const top = '<time id="topDate">22 Aralık 2026, Salı</time>';
  expect(sourceDay('https://www.barobirlik.org.tr/Haberler/ermenek-36976', top + '<time datetime="2014-11-06">6 Kasım 2014</time><p>28 Ekim 2014 tarihinde</p>', now)).toBe('2014-11-06');
  expect(sourceDay('https://www.kvkk.gov.tr/Icerik/9296/a', '<span class="title">Yayınlanma Tarihi:</span> <span>16 Aralık 2026, Çarşamba</span><p class="date">18 Aralık 2026</p>', now)).toBe('2026-12-16');
  expect(sourceDay('https://www.anayasa.gov.tr/tr/haberler/a', '<p class="date" style="float:right"> 17.12.2026 </p>', now)).toBe('2026-12-17');
  expect(sourceDay('https://www.resmigazete.gov.tr/eskiler/2026/12/20261210-1.htm', '', now)).toBe('2026-12-10');
  expect(sourceDay('https://www.tbmm.gov.tr/Haber/konu-20261221115027', '', now)).toBe('2026-12-21');
});
it('belirsiz, gelecekteki veya metinde geçen tarihi doğrulanmış saymaz', () => {
  const link = 'https://www.tbmm.gov.tr/Tutanaklar/Tutanak/24332';
  expect(sourceDay(link, '<p>İhlal 08.12.2026 tarihinde tespit edildi.</p>', now)).toBeNull();
  expect(sourceDay(link, '<p class="date">18 Aralık 2026</p><p class="date">15 Aralık 2026</p>', now)).toBeNull();
  expect(sourceDay(link, '<time datetime="2027-01-05">', now)).toBeNull();
  expect(sourceDay(link, '<time datetime="2026-02-31">', now)).toBeNull();
  expect(sourceDay(link, '', now)).toBeNull();
});
it('doğrulanmayan tarihi göstermez', () => {
  expect(publicationLabel({ publishedAt: '2026-12-21T02:41:06.000Z' })).toBe('Tarih doğrulanamadı');
  expect(publicationLabel({ publishedAt: '2026-12-20T21:00:00.000Z', dateVerified: true })).toBe('21 Ara 2026');
});
it('kısaltmalarda cümleyi bölmez', () => {
  const visit = 'Sivas Barosu Başkanı Av. Fatih Sevim, Birlik Başkanı Av. R. Erinç Sağkan ile görüştü.';
  const court = 'Mahkemenin (B. No: 2023/98215) kararıyla Anayasa’nın 36. maddesi ve TBK m. 344 incelendi.';
  const next = 'İstanbul 13. Ağır Ceza Mahkemesi A.Ş. Genel Müdürlüğüne yazı yazdı.';
  expect(splitSentences([visit, court, next].join(' '))).toEqual([visit, court, next]);
  expect(splitSentences('Karar 2026. Yeni düzenleme geldi! Yürürlük tarihi belli mi? Evet.')).toHaveLength(4);
  expect(newsCopy('Ziyaret', visit + ' ' + court, 'TBB').summary).toBe(visit + ' ' + court);
});
it('uzun özeti cümle veya sözcük sonunda bitirir', () => {
  const first = 'Kurul, başvuruya ilişkin kararını bugün yayımladı ve ayrıntıları duyurdu.';
  expect(shorten(first + ' Uzun ' + 'uzun '.repeat(80) + 'son.')).toBe(first);
  expect(shorten('sözcük '.repeat(80))).toMatch(/sözcük…$/);
});

it('tarihi okunamayan eski haberi yeni gibi göstermez', () => {
  const link = 'https://barobirlik.org.tr/Haberler/tbb-ermenek-te-yasanan-maden-fac-asi-36976';
  expect(undatedArchive({ link })).toBe(true);
  expect(undatedArchive({ link, dateVerified: true })).toBe(false);
  expect(sourceDay(link, '<time id="topDate">2 Ocak 2027, Cumartesi</time><time datetime="2014-11-06">6 Kasım 2014</time>')).toBe('2014-11-06');
  // Sürekli duran konu listesi haber değildir; mahkemenin duyurusu haberdir.
  expect(undatedArchive({ link: 'https://anayasa.gov.tr/tr/bireysel-basvuru/temel-hak-ve-ozgurluklerin-ihlaline-dair-emsal-kararlar/secme/' })).toBe(true);
  expect(undatedArchive({ link: 'https://www.anayasa.gov.tr/tr/duyurular/staj-basvuru-sonuclari' })).toBe(false);
});

it('başlığı yineleyen metni özet diye göstermez', () => {
  const company = 'Kamuoyu Duyurusu (Veri İhlali Bildirimi) – Egemen Yazılım ve Otomasyon San. ve. Tic. Ltd. Şti.';
  const source = 'Kişisel Verileri Koruma Kurumu (KVKK)';
  expect(newsCopy(company, `${company} ${source}.`, source).summary).toBe(NO_SUMMARY);
  expect(newsCopy(company, `${company} İhlalin 14 Aralık 2026 tarihinde başladığı bildirildi.`, source).summary).toBe('İhlalin 14 Aralık 2026 tarihinde başladığı bildirildi.');
  expect(newsCopy('Staj Sonuçları (2027 – Kış Dönemi)', 'Staj Sonuçları (2027 - Kış Dönemi).', 'Anayasa Mahkemesi').summary).toBe(NO_SUMMARY);
});
