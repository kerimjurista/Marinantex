import { expect, it } from 'vitest';
import { suitable } from '../lib/news/editorial';
import { breachNotice } from '../lib/news/kvkk-page';

const page = (items: string[]) => `<div class="news__detail-article "><h2>Kamuoyu Duyurusu</h2>
<p>Kurul, gerekmesi hâlinde bu durumu ilan edebilir.” hükmünü amirdir.</p>
<p>Örnek A.Ş. tarafından Kurula iletilen veri ihlal bildiriminde özetle;</p>
<ul>${items.map((item) => `<li>${item}</li>`).join('\n')}</ul><p>bilgilerine yer verilmiştir.</p></div>
<div class="sidebar-widget"><ul><li>Başka duyurunun başlığı burada yazdığı</li></ul></div>`;

it('ihlal duyurusunda kanun metnini değil bildirilen bilgiyi özetler', () => {
  const notice = breachNotice(page([
    'İhlalin 14.12.2026 tarihinde başladığı ve 22.12.2026 tarihinde sona erdiği,',
    'İhlalden etkilenen ilgili kişi grubunun; çalışanlar&nbsp;olduğu,',
    'İhlalden etkilenen ilgili kişi sayısının tahmini olarak 500 olduğu,',
    'İlgili kişilerin bilgi@example.com adresinden ulaşabileceği',
  ]))!;
  expect(notice.summary).toBe('İhlalin 14.12.2026 tarihinde başladığı ve 22.12.2026 tarihinde sona erdiği bildirildi. İhlalden etkilenen ilgili kişi sayısının tahmini olarak 500 olduğu bildirildi.');
  expect(notice.detailText).toBe('İhlalden etkilenen ilgili kişi grubunun; çalışanlar olduğu bildirildi.');
});

it('bildirim listesi olmayan sayfada özet uydurmaz', () => {
  expect(breachNotice('<div class="news__detail-article"><ul><li>Rehberin güncellendiği</li></ul></div>')).toBeNull();
});

it('sızan veri türünü sayan duyuru gösterilir, numaranın kendisi geçen gösterilmez', () => {
  const news = { title: 'Kamuoyu Duyurusu (Veri İhlali Bildirimi) – Örnek A.Ş.', sourceName: 'KVKK', summary: '', link: 'https://www.kvkk.gov.tr/Icerik/1/ornek' };
  const detailText = 'Etkilenen veriler; ad, soyad, T.C. kimlik numarası olduğu bildirildi.';
  expect(suitable({ ...news, detailText })).toBe(true);
  expect(suitable({ ...news, detailText, link: 'https://www.resmigazete.gov.tr/ilan/1' })).toBe(false);
  expect(suitable({ ...news, detailText: 'Kimlik numarası 12345678901' })).toBe(false);
});
