import { describe, expect, it } from 'vitest';
import { blocked, sensitive } from '@/lib/hukuk-ai/context';
import { firstNames, softNames, surnames, termNames } from '@/lib/hukuk-ai/names';
import { emptyVault, maskText } from '@/lib/hukuk-ai/pseudonyms';
import { approvalProblem } from '@/lib/hukuk-ai/redact';
import { nameFree } from './fixtures-name-free';

const mask = (text: string) => maskText(text, emptyVault());
const headings = `T.C. ANKARA KAYMAKAMLIĞI
Bilirkişi Raporuna İtiraz
T.C. ANKARA 4. İCRA DAİRESİ
ANKARA 2. ASLİYE HUKUK MAHKEMESİ SAYIN HÂKİMLİĞİNE
İSTANBUL ANADOLU 5. İŞ MAHKEMESİNE
AYDIN AĞIR CEZA MAHKEMESİ
Aydın Cumhuriyet Başsavcılığı
Ordu Valiliği İl Yazı İşleri Müdürlüğü
KADIKÖY BELEDİYE BAŞKANLIĞI
Çankaya Belediyesi Zabıta Müdürlüğü
Sosyal Güvenlik Kurumu Başkanlığı
Ankara Barosu Başkanlığı
Türkiye Noterler Birliği
İdari Para Cezası Karar Tutanağı
İhtiyati Tedbir Kararına İtiraz
Cevap Dilekçesi
DAVA DİLEKÇESİ
TALEP SONUCU
SONUÇ VE TALEP
HUKUKİ SEBEPLER
HUKUKİ DELİLLER
İLGİLİ MEVZUAT
Dava Konusu
Dava Değeri
Harca Esas Değer
Esas Hakkında Beyanlarımız
Tebliğ Tarihi
Kira Sözleşmesi
Belirsiz Süreli İş Sözleşmesi
Satış Vaadi Sözleşmesi
Taşınmaz Satış Vaadi Sözleşmesi
Gayrimenkul Danışmanlık Hizmet Sözleşmesi
Hizmet Alım Sözleşmesi
Gizlilik ve Rekabet Yasağı Sözleşmesi
Madde 5 Fesih Bildirimi
Tarafların Hak ve Yükümlülükleri
Ödeme Koşulları
Cezai Şart
Mücbir Sebep
Uyuşmazlıkların Çözümü
Yetkili Mahkeme
Kıdem Tazminatı Hesap Özeti
Ücret Bordrosu
Fazla Çalışma Ücreti
Haksız Fesih Bildirimi
İşten Ayrılış Bildirgesi
ÖDEME EMRİ
İLAMSIZ TAKİPLERDE ÖDEME EMRİ
Kambiyo Senetlerine Mahsus Haciz Yolu
Borcun Sebebi
Takip Talebi
İtirazın İptali Davası
Tahliye Taahhütnamesi
Gerekçeli Karar
TÜRK MİLLETİ ADINA
KARAR TARİHİ
HÜKÜM FIKRASI
Hüküm
GEREĞİ DÜŞÜNÜLDÜ
Duruşma Tutanağı
Tanık Beyanları
Keşif Tutanağı
Uzlaştırma Raporu
İddianame Kabul Kararı
Beraat Kararı
Hükmün Açıklanmasının Geri Bırakılması
Kovuşturmaya Yer Olmadığına Dair Karar
Şüphelinin İfade Tutanağı
Trafik Kazası Tespit Tutanağı
Kaza Tarihi
Sigorta Şirketi
Hasar Dosyası
Banka Dekontu
Cari Hesap Ekstresi
Fatura Tarihi
Vekaletname Örneği
İmza Sirküleri
Ticaret Sicil Gazetesi
Genel Kurul Toplantı Tutanağı
Yönetim Kurulu Kararı
Ortaklar Kurulu
Vergi Levhası
Tapu Kayıt Örneği
Tapu Müdürlüğü
Kadastro Mahkemesi
Veraset İlamı
Mirasçılık Belgesi
Nafaka Artırım Davası
Velayetin Değiştirilmesi
Boşanma Protokolü
Aile Konutu Şerhi
Kat İhtarnamesi
Yargıtay Hukuk Genel Kurulu
Bölge Adliye Mahkemesi
Danıştay İdari Dava Daireleri
Anayasa Mahkemesi Başkanlığı
Resmî Gazete
Türk Borçlar Kanunu
İcra ve İflas Kanunu
Hukuk Muhakemeleri Kanunu
Tebliğ Mazbatası
Ek Bilirkişi Raporu
Deliller ve Ekler
Taraf Vekilleri
Davacı Vekili
Davalı Vekili
Karşı Davacı
Asıl Borçlu
Müşterek Borçlu Müteselsil Kefil
Aylık Kira Bedeli
Güvence Bedeli
Net Ücret
Brüt Ücret
İzmir Bölge Adliye Mahkemesi
Bursa Vergi Mahkemesi
Muğla Emniyet Müdürlüğü
Batman Üniversitesi Rektörlüğü`.split('\n');

describe('M0d ad içermeyen sorular', () => {
  it('100 soruda hiçbir sözcük maskelenmez ve metin değişmez', () => {
    expect(nameFree).toHaveLength(100);
    expect(nameFree.filter((question) => mask(question).vault.entities.length || mask(question).text !== question)).toEqual([]);
  });
  it('"atıf" sorusu sorulmadan geçer; Atıf adlı kişi yine maskelenir', () => {
    for (const question of ['Bu atıf doğru mu?', 'bu atıf doğru mu', 'Atıf doğru mu?']) expect(mask(question).suspects).toEqual([]);
    for (const text of ['Atıf Yılmaz kira ödemedi.', 'Davacı Atıf Yılmaz geldi.', 'Davacı Atıf Bey ödemedi.', 'DAVACI: ATIF YILMAZ', 'Borçlu Reşit Demirtaş', 'Tanık Ferdi Kurtoğlu dinlendi.', 'Davacı Ümit Kaya']) {
      const result = mask(text);
      expect(result.vault.entities.map((item) => item.kind), text).toEqual(['KİŞİ']);
      expect(result.text).not.toMatch(/atıf|yılmaz|reşit|ferdi|ümit|demirtaş|kurtoğlu/iu);
    }
  });
});

describe('M0e yazım korunur', () => {
  it.each(headings)('%s', (line) => {
    for (const text of [line, 'Dilekçede ' + line + ' ifadesi vardır.']) {
      expect(mask(text).text).toBe(text);
      // "Gizli" sözcüğünü sunucu eskiden beri reddeder; bu kural değişmedi.
      if (!/gizli/iu.test(text)) expect(approvalProblem(text)).toBeNull();
    }
  });
  it('maskelenen metinde etiket dışındaki yazım aynıdır', () => {
    expect(mask('Davacı Vekili Av. Ahmet Yılmaz, T.C. ANKARA KAYMAKAMLIĞI önünde Kurgu Yapı A.Ş. ile anlaştı.').text).toBe('Davacı Vekili Av. [KİŞİ-1], T.C. ANKARA KAYMAKAMLIĞI önünde [ŞİRKET-1] ile anlaştı.');
  });
});

describe('sunucu kontrolü gevşemedi', () => {
  const [first, last, soft, term] = [firstNames, surnames, softNames, termNames].map((set) => [...set]);
  const title = (word: string) => word[0].toLocaleUpperCase('tr-TR') + word.slice(1);
  const forms = (a: string, b: string) => [title(a) + ' ' + title(b), (a + ' ' + b).toLocaleUpperCase('tr-TR'), 'Borçlu ' + title(a) + ' ' + title(b) + ' ödemedi.'];
  it('ham ad ve soyadı çiftlerinin tamamı reddedilir', () => {
    const list = [
      ...first.flatMap((name, i) => forms(name, last[(i * 7) % last.length])),
      ...soft.flatMap((name, i) => forms(name, last[(i * 11) % last.length])),
      ...term.flatMap((name, i) => [...forms(name, last[(i * 5) % last.length]), ...forms(first[(i * 17) % first.length], name)]),
      ...'zorluoğlu,kartalcık,karabulutçu,taşkıranlı,demirezen,yurdusever,kırımlıoğlu,baltacıgil,müftüoğlu,saraçoğlu,çobanoğlu,delibaş,halıcı,karahan,yağcı,ekmekçi,kömürcü,sütçü,bakırcı,kuyumcu,terzi,davacıoğlu'.split(',').flatMap((name, i) => [...forms(first[i * 31], name), ...forms('selvinazan', name), ...forms('adalet', name)]),
    ];
    expect(list.length).toBeGreaterThan(4000);
    expect(list.filter((text) => !sensitive(text) || !blocked(text))).toEqual([]);
  });
  it('ad kurum veya terim yanında da reddedilir', () => {
    for (const text of ['Ahmet Yılmaz Belediyesi', 'Bilirkişi Ahmet Yılmaz', 'Karar Ahmet Yılmaz', 'Adalet Küçük', 'Davacı Adalet Kaynak', 'Davacı Talep', 'Tanık Kartalcık', 'Ankara Yılmaz', 'Aydın Güven']) expect(sensitive(text), text).toBe(true);
  });
});
