import { siteContentSchema, type SiteContent } from './content';

const areas = [
  { name: 'İş hukuku', text: 'İşe iade, kıdem ve ihbar tazminatı, işçi alacakları' },
  { name: 'Kira hukuku', text: 'Tahliye, kira tespiti, kira alacağı' },
  { name: 'Aile hukuku', text: 'Boşanma, velayet, nafaka, mal rejimi' },
  { name: 'Miras hukuku', text: 'Vasiyetname, tenkis, ortaklığın giderilmesi' },
  { name: 'Ticaret hukuku', text: 'Şirket kuruluşu, genel kurul, ticari alacak' },
  { name: 'İcra hukuku', text: 'İlamlı ve ilamsız takip, itirazın iptali' },
];
const posts = [
  { id: '1', type: 'Makale', area: 'Kira hukuku', date: '2026-12-21', author: 'Av. Deniz Kaya', title: 'Yazılı tahliye taahhüdü ve bir aylık süre', summary: 'Kiracı belirtilen tarihte çıkmazsa kiraya veren, o tarihten başlayarak bir ay içinde icraya başvurabilir veya dava açabilir.' },
  { id: '2', type: 'Hukuki gelişme', area: 'İş hukuku', date: '2026-12-14', author: 'Av. Ege Aydın', title: 'İşe iadede arabuluculuk ve dava süreleri', summary: 'İşçi, fesih bildiriminin tebliğinden itibaren bir ay içinde arabulucuya başvurmak zorundadır.' },
  { id: '3', type: 'Bülten', area: 'Kira hukuku', date: '2026-12-01', author: 'Av. Deniz Kaya', title: 'Kira hukuku bülteni, 2026 dördüncü çeyrek', summary: 'Üç aylık dönemin kira uyuşmazlıklarına ilişkin notlar.' },
  { id: '4', type: 'Makale', area: 'Miras hukuku', date: '2026-11-18', author: 'Av. Deniz Kaya', title: 'Mirasın reddinde üç aylık süre', summary: 'Yasal mirasçılar için süre, kural olarak ölümü öğrendikleri tarihte başlar.' },
  { id: '5', type: 'Video', area: 'İş hukuku', date: '2025-11-05', author: 'Av. Ege Aydın', title: 'Arabuluculuk görüşmesine hangi belgelerle gidilir?', summary: 'Görüşmeden önce hazırlanacak belgeler.' },
  { id: '6', type: 'Etkinlik', area: 'Aile hukuku', date: '2025-10-22', author: 'Av. Deniz Kaya', title: 'Aile hukukunda delil konulu panel', summary: 'Sunum notlarını bu sayfada paylaşıyoruz.' },
];
const common = {
  bar: 'İstanbul Barosu', registry: '12345', city: 'Şişli, İstanbul', address: 'Örnek Mah. Deneme Cad. No: 1, Şişli, İstanbul',
  phone: '0212 555 00 00', kep: 'deniz.kaya@hs01.kep.tr', areas, posts,
};
/** Tasarım galerisindeki örnekler. Kişiler uydurmadır. */
export const SAMPLE_LAWYER: SiteContent = siteContentSchema.parse({
  ...common, kind: 'avukat', name: 'Deniz Kaya', start: '2012', school: 'Örnek Üniversitesi', languages: 'İngilizce', email: 'deniz@denizkaya.av.tr',
  photo: '/site-ornek/kisi-1.svg',
  about: ['2012 yılından bu yana İstanbul’da serbest avukat olarak çalışıyorum. Ağırlıklı olarak iş ve kira uyuşmazlıklarında dava ve danışmanlık hizmeti veriyorum.', 'Dosyanın her aşamasında müvekkilime yazılı bilgi veririm.'],
  team: [],
});
export const SAMPLE_OFFICE: SiteContent = siteContentSchema.parse({
  ...common, kind: 'buro', name: 'Kaya Aydın Hukuk Bürosu', registry: '', start: '2014', languages: 'İngilizce, Almanca', email: 'buro@kayaaydin.av.tr',
  about: ['Büromuz 2014 yılında İstanbul’da kuruldu. İş, ticaret ve gayrimenkul uyuşmazlıklarında dava ve danışmanlık hizmeti veriyoruz.', 'Her dosyada bir avukat sorumludur ve müvekkil gelişmeleri ondan öğrenir.'],
  team: [
    { name: 'Av. Deniz Kaya', role: 'Kira, miras ve aile hukuku', photo: '/site-ornek/kisi-1.svg' },
    { name: 'Av. Ege Aydın', role: 'İş hukuku', photo: '/site-ornek/kisi-2.svg' },
    { name: 'Stj. Av. Umut Demir', role: 'Stajyer avukat', photo: '/site-ornek/kisi-3.svg' },
  ],
});
