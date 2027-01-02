import { addressWords } from './slug';

/**
 * "Web sitem" ekranının soru ve yanıtları. Yapay zekâya gitmez, günlük soru hakkından düşmez.
 * `words`: kullanıcının aynı şeyi sorarken yazabileceği başka sözcükler.
 */
export type HelpItem = { id: string; q: string; a: string; words: string; go?: { href: string; label: string } };
const at = (bolum: string, label: string) => ({ href: `/dashboard/site?adim=bilgiler&bolum=${bolum}`, label });
const DESIGN = { href: '/dashboard/site?adim=tasarim', label: 'Tasarımlara git' };
const PUBLISH = { href: '/dashboard/site?adim=onizleme', label: 'Yayın adımına git' };

export const HELP: readonly HelpItem[] = [
  { id: 'baslangic', q: 'Nereden başlamalıyım?', a: 'İçerik adımında kimlik ve iletişim bilgilerinizi kontrol edin, Tasarım adımında bir görünüm seçin, Yayın adımında eksiklere bakıp yayınlayın. "Eksik var" yazan bölümlerde tamamlanacak bir şey vardır.', words: 'başla ilk kurulum nasıl yaparım site kur hazırla adım', go: at('kimlik', 'İçeriğe git') },
  { id: 'kariyer', q: 'Kariyer sayfası nasıl açılır?', a: 'Kariyer bölümüne kısa bir metin yazın veya bir pozisyon ekleyin. Sitenizde ayrı bir Kariyer sayfası açılır ve menüye eklenir. Ziyaretçiler bu sayfayı Pro üyelikle görür.', words: 'iş ilanı staj stajyer başvuru pozisyon özgeçmiş cv eleman alım', go: at('kariyer', 'Kariyer bölümüne git') },
  { id: 'sayfa', q: 'Kendi sayfamı nasıl eklerim?', a: 'Sayfa ve bölümler kısmında "Sayfa ekle"ye basın, başlığını ve metnini yazın. Vekâletname bilgileri ve sık sorulan sorular için hazır başlangıçlar da var. Ayrı sayfalar Pro üyelikle görünür, ana sayfa bölümleri ücretsizdir.', words: 'yeni sayfa ekleme oluştur sss sık sorulan sorular vekaletname özel', go: at('sayfalar', 'Sayfa eklemeye git') },
  { id: 'bolum', q: 'Ana sayfaya yeni bir bölüm ekleyebilir miyim?', a: 'Evet. Sayfa ve bölümler kısmında "Bölüm ekle"ye basın. Çalışma saatleri ve ulaşım için hazır başlangıç var. Bölüme metin, madde ve fotoğraf koyabilirsiniz.', words: 'bölüm çalışma saatleri ulaşım otopark ekle kısım blok', go: at('sayfalar', 'Bölüm eklemeye git') },
  { id: 'menu', q: 'Menüyü nasıl değiştiririm?', a: 'Menü ve sıra bölümünde her satırın adını yazıp değiştirebilir, oklarla yerini taşıyabilir, göz düğmesiyle menüden çıkarabilirsiniz. Ana sayfadaki bölümler de aynı sırayı izler.', words: 'menü sıra sırala taşı adını değiştir yeniden adlandır gizle buton başlık', go: at('menu', 'Menü bölümüne git') },
  { id: 'baglanti', q: 'Menüye başka bir sitenin bağlantısını koyabilir miyim?', a: 'Evet. Sayfa ve bölümler kısmında "Bağlantı ekle"ye basın, menüde yazacak adı ve adresi girin.', words: 'link bağlantı dış site instagram sosyal medya youtube', go: at('sayfalar', 'Bağlantı eklemeye git') },
  { id: 'foto', q: 'Fotoğrafımı nasıl eklerim?', a: 'Fotoğraflar bölümünde kendi fotoğrafınızı yükleyip kırpın. Dilerseniz tasarımın hazır görselinin yerine büronuzun yatay bir fotoğrafını da koyabilirsiniz.', words: 'resim görsel portre yükle kapak giriş fotoğrafı büro fotoğrafı', go: at('fotograf', 'Fotoğraflara git') },
  { id: 'gizle', q: 'Bir bilgiyi sitede nasıl gizlerim?', a: 'Dolu alanların yanındaki göz düğmesine basın. Bilgi burada kalır, sitenizde görünmez ve sayfanın kaynağında da yazmaz.', words: 'gizli göster saklama görünmesin telefon kaldır adres gizle', go: at('iletisim', 'İletişim bölümüne git') },
  { id: 'alan', q: 'Faaliyet alanlarımı nasıl yazarım?', a: 'Listedeki hazır alanlara dokunun veya "Başka alan" ile kendinizinkini yazın. Her alana kısa bir açıklama ekleyebilirsiniz. En çok 16 alan eklenir.', words: 'çalışma alanı hizmet dava türü uzmanlık alanları', go: at('alanlar', 'Faaliyet alanlarına git') },
  { id: 'form', q: 'Ziyaretçiler bana mesaj yazabilir mi?', a: 'İletişim bölümünün sonundaki kutuyu işaretlerseniz sitenize mesaj formu eklenir. Gelen mesajlar üstteki Mesajlar sekmesine düşer.', words: 'iletişim formu mesaj kutusu bana ulaşsın e-posta', go: at('iletisim', 'İletişim bölümüne git') },
  { id: 'whatsapp', q: 'WhatsApp bağlantısı ekleyebilir miyim?', a: 'İletişim bölümündeki WhatsApp alanına numaranızı yazın. Sitede yalnız bağlantı görünür, arama çağrısı veya hazır mesaj eklenmez.', words: 'whatsapp wp numara sohbet', go: at('iletisim', 'İletişim bölümüne git') },
  { id: 'tasarim', q: 'Tasarımı ve rengi nasıl değiştiririm?', a: 'Tasarım adımında 42 tasarım var. Listeden birine basınca siteniz o hâliyle açılır, renkleri listenin üstünde durur. Alttaki "Devam: Yayın" düğmesiyle ilerlersiniz. Yazdıklarınız tasarım değişince silinmez.', words: 'tema renk görünüm şablon yazı tipi değiştir stil', go: DESIGN },
  { id: 'yayin', q: 'Siteyi nasıl yayınlarım?', a: 'Yayın adımında önce eksikleri tamamlayın, sonra bilgilerinizi onaya gönderin. Sizi baroda kayıtlı numaranızdan arayıp ekrandaki kodu sorarız. Onaydan sonra adresinizi seçip "Yayınla"ya basarsınız.', words: 'yayınla aç canlı ne zaman açılır onay onaya gönder', go: PUBLISH },
  { id: 'onay', q: 'Onay neden gerekiyor, ne kadar sürer?', a: 'Başka birinin sizin adınıza site açmasını önlemek için baro kaydınız kontrol edilir. Onay sonucu bildirimlerinize düşer. Adınız, baronuz veya sicil numaranız değişirse yeniden onay gerekir.', words: 'baro kaydı doğrulama kod bekliyor neden reddedildi kimlik', go: PUBLISH },
  { id: 'guncelle', q: 'Yaptığım değişiklik siteme hemen geçer mi?', a: 'Hayır. Değişiklikler taslağınıza kaydedilir, ziyaretçi eski hâli görür. Yayın adımında "Değişiklikleri yayınla"ya basınca en geç bir dakika içinde sitenizde görünür.', words: 'güncelleme değişiklik görünmüyor taslak kaydet kayıt eski hali neden çıkmıyor', go: PUBLISH },
  { id: 'surum', q: 'Eski hâline dönebilir miyim?', a: 'Yayın adımında son 10 sürüm listelenir. "Bu sürüme dön" dediğiniz sürüm taslağınıza gelir, siz yayınlayana kadar site değişmez.', words: 'geri al eski sürüm yedek önceki geri dön', go: PUBLISH },
  { id: 'kapat', q: 'Sitemi nasıl kapatırım?', a: 'Yayın adımında "Yayından kaldır"a basın. Site en geç bir dakika içinde kapanır, taslağınız ve adresiniz sizde kalır.', words: 'kaldır kapat sil durdur yayından', go: PUBLISH },
  { id: 'adres', q: 'Sitemin adresi ne olacak?', a: 'Adresiniz adınızdan veya büronuzun adından üretilir ve adiniz.lexlieu.com biçimindedir. Onaydan sonra seçenekleri listede görürsünüz. Pro üyelikte kendi av.tr adresinizi de bağlayabilirsiniz.', words: 'adres domain alan adı url link isim', go: PUBLISH },
  { id: 'avtr', q: 'Kendi av.tr adresimi bağlayabilir miyim?', a: 'Evet, Pro üyelikle. Yayın adımında "Kendi av.tr adresiniz" kutusuna adresi yazınca yapılacaklar tek tek gösterilir. Adresiniz yoksa nasıl alınacağı da aynı yerde yazar.', words: 'av.tr avtr alan adı domain bağla kendi adresim dns', go: PUBLISH },
  { id: 'pro', q: 'Ücretsiz sitede ne var, Pro ile ne geliyor?', a: 'Ücretsiz sitede Çınar tasarımı, kimlik, iletişim, hakkımda, faaliyet alanları, kendi bölümleriniz ve menü düzeni var. Pro ile bütün tasarımlar, ayrı sayfalar, kariyer, yayınlar, ekip, e-bülten, İngilizce sürüm ve av.tr adresi açılır.', words: 'ücret fiyat ücretsiz pro üyelik fark kaç para paket', go: { href: '/dashboard/pro', label: 'Pro’yu incele' } },
  { id: 'yazi', q: 'Makale nasıl yayınlarım?', a: 'Üstteki Yayınlar sekmesinde "Yeni yazı"ya basın veya bir UDF ya da Word belgesini yazıya çevirin. Taslak yazı sitede görünmez; yazıyı açıp "Yayınla" deyince Yayınlar bölümüne eklenir. Ziyaretçiler yayınları Pro üyelikle görür.', words: 'yazım neden görünmüyor taslak makale blog yazı yayın bülten duyuru etkinlik video', go: { href: '/dashboard/site/yayinlar', label: 'Yayınlara git' } },
  { id: 'ekip', q: 'Ekip arkadaşlarımı nasıl eklerim?', a: 'Ekip sekmesinde kişiyi davet edin. Kişi bilgilerini kendisi yazıp onaylar, sonra siz sitenize eklersiniz. Ekip yalnız büro adına açılan sitede görünür.', words: 'ekip avukat ekle kadro ortak çalışan personel takım', go: { href: '/dashboard/site/ekip', label: 'Ekibe git' } },
  { id: 'buro', q: 'Siteyi büromun adına açabilir miyim?', a: 'Evet. Kimlik ve meslek bölümünde "Büromun adına"yı seçip büronun adını yazın. Girişte büro adı, ekipte siz görünürsünüz.', words: 'büro ofis ortaklık firma şirket adına', go: at('kimlik', 'Kimlik bölümüne git') },
  { id: 'bulten', q: 'E-bülten nasıl çalışır?', a: 'E-bülten bölümündeki kutuyu işaretlerseniz ziyaretçiler abone olabilir. Bülteni üstteki E-bülten sekmesinden siz yazıp gönderirsiniz. Pro üyelik gerekir.', words: 'e-bülten abone newsletter posta listesi gönder', go: at('bulten', 'E-bülten bölümüne git') },
  { id: 'ingilizce', q: 'Sitemin İngilizcesi olabilir mi?', a: 'İngilizce sürüm bölümünde kutuyu işaretleyip metinlerinizi İngilizce yazın. Menü, unvan ve baro adı kendiliğinden çevrilir, metinleriniz çevrilmez. Pro üyelik gerekir.', words: 'ingilizce yabancı dil çeviri english translate', go: at('ingilizce', 'İngilizce bölümüne git') },
  { id: 'reklam', q: 'Reklam yasağına kim bakıyor?', a: 'Metinlerinizi siz değerlendirirsiniz, burada otomatik denetim yapılmaz. Övgü, uzmanlık iddiası, sonuç vaadi, müvekkil bilgisi ve iş çağrısı yazmaktan kaçının. Yönetmeliğin bağlantısı Yayın adımındadır.', words: 'reklam yasağı uyarı yönetmelik yasak baro disiplin uzman', go: PUBLISH },
  { id: 'telefon', q: 'Site telefonda nasıl görünür?', a: 'Bütün tasarımlar telefona göre kendiliğinden düzenlenir. Görünümün üstündeki telefon simgesiyle bakabilirsiniz.', words: 'telefon mobil cep tablet görünüm ekran', go: PUBLISH },
  { id: 'kaydet', q: 'Kaydetmem gerekiyor mu?', a: 'Hayır, yazdıklarınız kendiliğinden kaydedilir. Üstte "Kaydedildi" yazar. Kayıt yapılamazsa ekranda uyarı çıkar.', words: 'kaydet kayboldu otomatik kayıt silindi' },
  { id: 'google', q: 'Sitem Google’da çıkar mı?', a: 'Yayındaki site arama motorlarına açıktır, ama ne zaman ve kaçıncı sırada görüneceğine arama motoru karar verir. Sıra sözü veremeyiz. Reklam vermeden önce baronuzun görüşünü alın.', words: 'google arama seo sıralama reklam ads ilk sıra bulunur' },
];

const letters = (word: string) => (word.startsWith('ekle') ? 'ekle' : word.slice(0, 5));
const COMMON = new Set('nasil ne neden icin bir bu ve ile mi mu miyim muyum misin var yok olur olabilir istiyorum yapabilir yapilir edebilir ben bana benim site sitem sitemi sitemin siteye sitede web nerede nereden hangi kadar cok daha gibi'.split(' '));
const STRONG = HELP.map((item) => new Set(addressWords(`${item.q} ${item.words}`).map(letters)));
const WEAK = HELP.map((item) => new Set(addressWords(item.a).map(letters)));
/** Sorudaki sözcükleri başlangıçlarından eşler; ekler ve Türkçe harf farkı sonucu değiştirmez. */
export function findHelp(question: string, max = 3): HelpItem[] {
  const asked = [...new Set(addressWords(question).filter((word) => word.length > 1 && !COMMON.has(word)).map(letters))];
  if (!asked.length) return [];
  // Birçok soruda geçen sözcük ("ekle" gibi) konuyu tek başına belirlemez.
  const weight = (word: string) => (STRONG.filter((words) => words.has(word)).length > 3 ? 1.5 : 3);
  const found = HELP.map((item, at) => ({
    item, named: asked.some((word) => STRONG[at].has(word)),
    points: asked.reduce((sum, word) => sum + (STRONG[at].has(word) ? weight(word) : WEAK[at].has(word) ? 1 : 0), 0),
  })).filter(({ named }) => named).sort((a, b) => b.points - a.points);
  return found.filter(({ points }) => points >= found[0].points * 0.6).slice(0, max).map(({ item }) => item);
}

/** Açık olan bölüme göre önce gösterilecek sorular. */
const FIRST: Record<string, string[]> = {
  kimlik: ['baslangic', 'buro', 'onay'], fotograf: ['foto', 'tasarim'], iletisim: ['form', 'whatsapp', 'gizle'], hakkimda: ['reklam', 'gizle'], alanlar: ['alan', 'reklam'], kariyer: ['kariyer', 'pro'],
  sayfalar: ['sayfa', 'bolum', 'baglanti'], menu: ['menu', 'baglanti'], bulten: ['bulten', 'pro'], ingilizce: ['ingilizce', 'pro'], tasarim: ['tasarim', 'telefon', 'pro'], onizleme: ['yayin', 'onay', 'guncelle', 'adres'],
  mesajlar: ['form'], yayinlar: ['yazi'], ekip: ['ekip', 'buro'],
};
export function firstHelp(place: string): HelpItem[] {
  const ids = [...(FIRST[place] ?? []), 'baslangic', 'sayfa', 'menu', 'guncelle', 'yayin'];
  return [...new Set(ids)].slice(0, 5).map((id) => HELP.find((item) => item.id === id)!);
}
