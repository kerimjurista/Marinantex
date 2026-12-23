/**
 * Maskeleme deneme seti. Bütün kişi, şirket, numara, adres ve olaylar kurgusaldır.
 * İşaretleme: {kimlik|metin}. Kimliğin ilk harfi türü, tamamı kişiyi gösterir:
 * k kişi, s şirket/kurum, t TCKN, i IBAN, f telefon, e e-posta, a adres, d dosya no, b diğer.
 * holdout: motor ayarlanırken bakılmayan, yalnız sonuç ölçülen belgeler.
 */
export type Sample = { name: string; type: string; dirty: boolean; holdout?: boolean; text: string };
export const samples: Sample[] = [
  { name: 'Ödeme emri 1', type: 'ödeme emri', dirty: false, text: `T.C.
İSTANBUL ANADOLU 12. İCRA DAİRESİ
Dosya No: {d1|2026/11842} Esas
ÖRNEK NO: 7
İLAMSIZ TAKİPLERDE ÖDEME EMRİ
Alacaklı: {k1|Hasan Çetinkaya}, T.C. Kimlik No: {t1|41256378902}
Adresi: {a1|Caferağa Mahallesi Moda Caddesi No 45 Kadıköy/İstanbul}
Vekili: Av. {k2|Nurcan Aksoylu}
Borçlu: {k3|Murat ŞAHİN}  Pasaport: {b1|U12345678}
Adresi: {a2|Cumhuriyet Mh. Lale Sk. 5/3 Bornova İzmir}. Takip tutarı 125.450.000,00 TL
Alacaklının hesabı: {i1|TR33 0006 1005 1978 6457 8413 26} ({s1|Türkiye İş Bankası A.Ş.} Kadıköy Şubesi)
Borçlu {k3|Murat Şahin}, 15.03.2026 tarihli sözleşmeden doğan borcu ödememiştir. {k1|Hasan Çetinkaya}'nın talebi üzerine takip başlatılmıştır.
İşbu ödeme emrinin tebliği tarihinden itibaren yedi gün içinde borcu ödemeniz ihtar olunur.` },
  { name: 'Ödeme emri 2 (büyük harf, tarama)', type: 'ödeme emri', dirty: true, text: `T.C. ANKARA 4. İCRA MÜDÜRLÜĞÜ
DOSYA NO : {d1|2026 / 3391} ESAS
ALACAKLI : {k1|GÜLSÜM KARATAŞ}   TCKN {t1|30918273645}
BORÇLU   : {k2|0SMAN TEKİNER}
ADRES : {a1|YENİ MAH. ÇINAR SOK. NO:14 D:3 KEÇİÖREN / ANKARA}
TEL : {f1|0 532 444 55 66}
TAKİP KONUSU ALACAK 48.500,00 TL OLUP FAİZİ İLE TAHSİLİ TALEP EDİLMİŞTİR
BORÇLU {k2|OSMAN TEKİNER} BORCUNU ÖDEMEMİŞTİR
ALACAKLI {k1|GÜLSÜM KARATAŞ}'IN BANKA HESABI {i1|TR120001001234567890123456}
YEDİ GÜN İÇİNDE İTİRAZ EDİLMEZSE TAKİP KESİNLEŞİR` },
  { name: 'Ödeme emri 3 (küçük harf)', type: 'ödeme emri', dirty: true, text: `izmir 9. icra dairesi
takip no {d1|2025/7781}
borçlu {k1|ahmet yılmaz}, alacaklı {k2|ayşe kaya}
borçlunun telefonu {f1|05321112233}, kimlik no {t1|12345678901}
kefil {k3|o'nur kılıç} borcun tamamından sorumludur
{k2|ayşe kaya} vekili aracılığıyla 32.000 TL istemektedir
{k1|ahmet yılmazın} itirazı süresinde değildir
ödeme emri 02.04.2026 tarihinde tebliğ edildi` },
  { name: 'Dava dilekçesi 1', type: 'dava dilekçesi', dirty: false, text: `İSTANBUL 3. ASLİYE HUKUK MAHKEMESİ'NE

DAVACI: {k1|Fatma Işık} (T.C. {t1|52814796308})
{a1|Barbaros Mah. Gül Sok. No: 8/2 Üsküdar İstanbul}
VEKİLİ: Av. {k2|Serdar Tunalı}
DAVALI: {s1|Yelken Yapı Sanayi ve Ticaret Limited Şirketi}
KONU: 250.000,00 TL alacağın tahsili istemidir.

AÇIKLAMALAR
1. Müvekkil {k1|Fatma Işık} ile davalı şirket arasında 10.01.2026 tarihinde eser sözleşmesi imzalanmıştır.
2. {s1|Yelken Yapı Ltd. Şti.} işi süresinde teslim etmemiştir.
3. Şirket yetkilisi {k3|Cengiz Uluçay} ile yapılan görüşmeler sonuçsuz kalmıştır. {k3|Uluçay}, ödeme yapacağını bildirmiştir.
HUKUKİ SEBEPLER: Türk Borçlar Kanunu m. 470, HMK m. 119.
SONUÇ VE İSTEM: Davanın kabulüne karar verilmesini arz ve talep ederiz.
Davacı Vekili
Av. {k2|Serdar Tunalı}` },
  { name: 'Dava dilekçesi 2 (boşanma)', type: 'dava dilekçesi', dirty: false, text: `ANKARA 6. AİLE MAHKEMESİ HÂKİMLİĞİ'NE
DAVACI: {k1|Elif Öztürk-Demir}
DAVALI: {k2|Muhammed el-Halil}
Davacı, anne adı {k3|Hatice}, baba adı {k4|Osman}, {b1|doğum tarihi 14.06.1988}.
Taraflar 2015 yılında evlenmiştir. Ortak çocuk {k5|Zehra} annesi ile yaşamaktadır.
Davalı {k2|Muhammed el-Halil} evi terk etmiştir. {k1|Elif Öztürk-Demir}'in aylık geliri 22.000 TL'dir.
Tanık {k6|Sevgi Alpaslan} olayları görmüştür.
Velayetin anneye verilmesini ve aylık 15.000 TL nafakaya hükmedilmesini talep ederiz.` },
  { name: 'Dava dilekçesi 3 (bozuk yazım)', type: 'dava dilekçesi', dirty: true, text: `istanbul 2. tüketici mahkemesine
davacı : {k1|mehmet Arslanoğlu}
davalı : {s1|Mavi Ufuk Turizm Ltd Şti}
davacı {k1|Mehmet arslanoğlu} 5.5.2026 da tatil paketi satın aldı , bedel 64.750 tl
otelde kendisine {k2|hüseyin} isimli görevli eşlik etti
{k1|mehmet arslanoglu} parasını geri istiyor
iletişim {f1|+90 (533) 222 11 00} , {e1|m.arslanoglu@example.com}` },
  { name: 'Cevap dilekçesi 1', type: 'cevap dilekçesi', dirty: false, text: `BURSA 1. SULH HUKUK MAHKEMESİ'NE
DOSYA NO: {d1|2025/604} E.
CEVAP VEREN DAVALI: {k1|Kemal Yurdakul}
VEKİLİ: Av. {k2|Derya Sönmezer}
DAVACI: {k3|Kemal Soylu}
KONU: Davaya cevaplarımızın sunulmasıdır.
1. Davacı {k3|Kemal Soylu}'nun iddiaları gerçeği yansıtmamaktadır.
2. Davalı {k1|Kemal Yurdakul} kira bedellerini düzenli ödemiştir.
3. Dekontlara göre 01.02.2025-01.12.2025 arasında her ay 18.500,00 TL yatırılmıştır.
4. Yargıtay 3. Hukuk Dairesi 2019/4512 E., 2020/1187 K. sayılı kararı da bu yöndedir.
Davanın reddine karar verilmesini talep ederiz.` },
  { name: 'Cevap dilekçesi 2 (büyük harf)', type: 'cevap dilekçesi', dirty: true, text: `KAYSERİ 2. İŞ MAHKEMESİNE
DAVALI: {s1|DEMİRTAŞ TEKSTİL SANAYİ A.Ş.}
DAVACI: {k1|RAMAZAN ÇELİKBİLEK}
DAVACI {k1|RAMAZAN ÇELİKBİLEK} İŞYERİNDEN KENDİ İSTEĞİYLE AYRILMIŞTIR
{k2|SELMA BOZDAĞ} VE {k3|İBRAHİM UÇAR} TANIK OLARAK DİNLENMELİDİR
İŞÇİNİN SON ÜCRETİ 28.000,00 TL'DİR
DAVACININ KIDEM TAZMİNATI TALEBİNİN REDDİ GEREKİR` },
  { name: 'İhtarname 1', type: 'ihtarname', dirty: false, text: `İHTARNAME
KEŞİDECİ: {k1|Tülay Erbakır}
{a1|Atatürk Bulvarı No: 112/7 Çankaya/Ankara}
MUHATAP: {k2|Orhan Keskinel}
{a2|Bahçelievler Mah. 7. Cad. No: 21 Çankaya/Ankara}
Sayın {k2|Orhan Keskinel},
Kiracısı bulunduğunuz taşınmazın Mart, Nisan ve Mayıs 2026 kira bedelleri toplamı 54.000,00 TL ödenmemiştir.
Bedelin 30 gün içinde {s1|Ziraat Bankası} nezdindeki {i1|TR98 0001 0025 4412 3345 6677 89} numaralı hesaba yatırılmasını ihtar ederiz.
Aksi hâlde Türk Borçlar Kanunu m. 315 uyarınca tahliye davası açılacaktır.` },
  { name: 'İhtarname 2 (tarama hatalı)', type: 'ihtarname', dirty: true, text: `lHTARNAME
KEŞlDECl : {k1|Cemile Akbulut}
MUHATAP : {k2|Ha1il Durmaz}
Sayın {k2|Halil Durmaz} , 12.02.2026 tarihll sözleşmeye aykırı davrandınız .
Tarafınıza ödenen 9O.000 TL nin iadesini , aksi halde dava açılacağını bildiririz.
Cep : {f1|0555-987-65-43}
{k1|CEMİLE AKBULUT}` },
  { name: 'Kira sözleşmesi 1', type: 'kira sözleşmesi', dirty: false, text: `KİRA SÖZLEŞMESİ
Kiraya Veren: {k1|Nevin Tarhan}, T.C. kimlik no {t1|61729384056}
Kiracı: {k2|Burak Tarhan}, T.C. kimlik no {t2|70918273645}
Kiralananın Adresi: {a1|Fevzi Çakmak Mahallesi Park Sokak No: 3 Daire: 9 Pendik/İstanbul}
Aylık Kira Bedeli: 21.500,00 TL
Başlangıç Tarihi: 01.09.2025
Kefil: {k3|Leyla Doğruyol}
Özel Hükümler
1. Kiracı {k2|Burak Tarhan} kira bedelini her ayın beşinde öder.
2. {k1|Nevin} Hanım'ın yazılı onayı olmadan kiralanan devredilemez.
3. Depozito 43.000,00 TL'dir.` },
  { name: 'Kira sözleşmesi 2 (küçük harf)', type: 'kira sözleşmesi', dirty: true, text: `kira sözleşmesi
kiraya veren {k1|hacer yıldırım}
kiracı {k2|volkan yıldırım}
adres: {a1|gazi mah. 1453 sok. no 6 kat 2 yenimahalle ankara}
aylık 12.000 tl , depozito 24.000 tl
kiracı {k2|volkan yıldırım} evi temiz teslim edecektir
{k1|hacer yıldırım} telefon {f1|0544 777 88 99}
sözleşme 1 yıl sürelidir` },
  { name: 'İş sözleşmesi 1', type: 'iş sözleşmesi', dirty: false, text: `BELİRSİZ SÜRELİ İŞ SÖZLEŞMESİ
İşveren: {s1|Kuzey Işığı Yazılım Anonim Şirketi}
İşçi: {k1|Pelin Karasu}
T.C. Kimlik No: {t1|19283746502}
E-posta: {e1|pelin.karasu@example.com}
Madde 1 - İşçi, yazılım uzmanı olarak çalışacaktır.
Madde 2 - Aylık brüt ücret 95.000,00 TL'dir. Ücret, {s2|Türkiye Garanti Bankası A.Ş.} hesabına yatırılır.
Madde 3 - Deneme süresi iki aydır.
Madde 4 - Gizlilik yükümlülüğü sözleşme sona erdikten sonra da devam eder.
{s1|Kuzey Işığı Yazılım A.Ş.} adına {k2|Tolga Bayraktar}
İşçi {k1|Pelin Karasu}` },
  { name: 'İş sözleşmesi 2 (bozuk biçim)', type: 'iş sözleşmesi', dirty: true, text: `İŞ SÖZLEŞMESİ      SAYFA 1
İŞVEREN {s1|ATLAS LOJİSTİK LTD. ŞTİ.}    İŞÇİ {k1|Yusuf Karabey}
işçi {k1|yusuf karabey} ayda net 35.000TL alacaktır
kardeşi {k2|Musa Karabey} acil durumda aranacaktır {f1|0 505 123 98 76}
mesai  saatleri   09.00-18.00
{k1|Y.K.} imza            işveren yetkilisi {k3|SİBEL OKTAY} imza` },
  { name: 'Bilirkişi raporu 1', type: 'bilirkişi raporu', dirty: false, text: `BİLİRKİŞİ RAPORU
İstanbul 14. Asliye Ticaret Mahkemesi {d1|2024/219} Esas sayılı dosyası
Davacı: {s1|Akça Enerji A.Ş.}
Davalı: {s2|Borealis Makine Ltd. Şti.}
Bilirkişi: Dr. {k1|Handan Uysaler}
İnceleme 18.04.2026 tarihinde yapılmıştır. Davacı şirketin ticari defterleri usulüne uygundur.
{s1|Akça Enerji}'nin alacağı 1.250.000,00 TL olarak hesaplanmıştır.
Toplantıya davalı adına {k2|Rıza Temelli} katılmıştır. {k2|Rıza} Bey belgeleri sunmuştur.
Vergi No: {b1|4567891230}
Takdir Sayın Mahkemenindir.` },
  { name: 'Bilirkişi raporu 2 (tarama)', type: 'bilirkişi raporu', dirty: true, text: `B1L1RK1Ş1 RAPORU
ANTALYA 5 ASLlYE HUKUK MAHKEMESl  {d1|2025/88} ESAS
DAVACI {k1|NURİYE   KOÇAK}
DAVALI {k2|ERCAN KOÇAK}
Taşınmaz üzerinde 14.05.2026 günü keşif yapıldı. Muhdesat bedeli 780.000 TL dir.
{k1|Nuriye Koçak} hissesi 1/2 , {k2|Ercan Koçak} hissesi 1/2 dir.
Mahalli bilirkişi {k3|dursun ali kurtoğlu} beyanda bulundu` },
  { name: 'Teslim tutanağı 1', type: 'tutanak', dirty: false, text: `TESLİM TUTANAĞI
03.06.2026 tarihinde saat 14.30'da {a1|Alsancak Mahallesi Kıbrıs Şehitleri Caddesi No: 77 Konak/İzmir} adresinde bir araya gelinmiştir.
Teslim eden: {k1|Gökhan Sevimli}
Teslim alan: {k2|Aslı Güvener}
34 adet ürün eksiksiz teslim edilmiştir. {k1|G. Sevimli} ürünlerin ayıpsız olduğunu beyan etmiştir.
Hazır bulunan: {k3|Bilal Kaplan}
İşbu tutanak iki nüsha düzenlenmiştir.` },
  { name: 'Kaza tutanağı (bozuk yazım)', type: 'tutanak', dirty: true, text: `trafik kazası tutanağı
sürücü {k1|serkan avcı} {b1|plaka 34 KZR 456} tel {f1|0536 5554433}
karşı araç sürücüsü {k2|fadime avcı} , tc {t1|28374650192}
{k1|serkan avcı} kırmızı ışıkta geçtiğini kabul etti
yaralı {k3|melahat} hanım hastaneye götürüldü
hasar yaklaşık 45.000 tl` },
  { name: 'Duruşma tutanağı', type: 'tutanak', dirty: false, text: `DURUŞMA TUTANAĞI
MAHKEME: Eskişehir 2. Asliye Ceza Mahkemesi
SANIK: {k1|Tarık Bilgiç}
KATILAN: {k2|Tarık Aydoğan}
Sanık {k1|Tarık Bilgiç} geldi. Katılan {k2|Tarık Aydoğan} ve vekili Av. {k3|Müge Şenocak} geldi. Açık duruşmaya devam olundu.
Sanıktan soruldu: Suçlamayı kabul etmiyorum, dedi.
Tanık {k4|Kadriye Usta} dinlendi.
Duruşmanın 15.09.2026 günü saat 10.45'e bırakılmasına karar verildi.` },
  { name: 'İtiraz dilekçesi (karışık adlar)', type: 'dava dilekçesi', dirty: false, text: `KONYA 3. İCRA DAİRESİ MÜDÜRLÜĞÜ'NE
DOSYA NO: {d1|2026/2205}
İTİRAZ EDEN BORÇLU: {k1|Selçuk Aydemir}
ALACAKLI: {k2|Aydemir Tekin}
Borçlu {k1|Selçuk Aydemir}'in alacaklı {k2|Aydemir Tekin}'e hiçbir borcu yoktur.
Takibe, borca, faize ve tüm ferilerine itiraz ediyoruz.
Takip dayanağı 85.000,00 TL bedelli senetteki imza {k1|Selçuk Aydemir}'e ait değildir.` },
  { name: 'Baş harfli karar özeti', type: 'cevap dilekçesi', dirty: false, text: `Davacı {k1|A.Y.} ile davalı {k2|M.K.} arasındaki alacak davasında yerel mahkeme davanın kabulüne karar vermiştir.
Davalı {k2|M.K.}, {k1|A.Y.}'nin alacağını ödediğini savunmuştur.
T.C. Anayasası m. 36 ve T.B.K. m. 117 hükümleri değerlendirilmiştir.
Hükmedilen miktar 40.000,00 TL'dir. Karar 11.11.2025 tarihlidir.` },
  { name: 'Miras dilekçesi (soyadı ortak)', type: 'dava dilekçesi', dirty: false, text: `Davacılar: {k1|Emine Göktürk} ve {k2|Salih Göktürk}
Davalı: {k3|Nazlı Göktürk}
Muris {k4|İsmail Göktürk} 02.01.2026 tarihinde vefat etmiştir.
Davalı {k3|Nazlı Göktürk} taşınmazı muvazaalı olarak devralmıştır.
Davacı {k1|Emine Göktürk} saklı payının ihlal edildiğini ileri sürmektedir.
Terekede {a1|Zafer Mahallesi Kavak Sokak No: 12 Odunpazarı/Eskişehir} adresindeki daire vardır.
Taşınmazın değeri 3.400.000,00 TL'dir.` },
  { name: 'Kefalet sözleşmesi (karışık harf)', type: 'kira sözleşmesi', dirty: true, text: `KEFALET SÖZLEŞMESİ
borçlu:{k1|Şükran EROĞLU} alacaklı:{k2|İLKER eroğlu}
{k1|şükran eroğlu} nun 150.000 TL borcuna {k3|Nihat Er} kefildir
{k3|NİHAT ER} tüm malvarlığı ile sorumludur
{k2|İlker Eroğlu}nun hesabı {i1|TR 45 0006 2000 1234 0006 2987 65}
gsm {f1|5321234567}` },
  { name: 'İhtarname 3 (kısa adlar)', type: 'ihtarname', dirty: true, text: `Beşiktaş 8. Noterliği Yevmiye No: 14522
ihtar eden: {k1|Ece Ak}
muhatap: {k2|Ali Can}
{k2|Ali Can}'a 27.05.2026 tarihinde 6.500 TL borç verilmiştir
{k1|ECE AK} ödeme beklemektedir
{k2|ali} bey telefonlara çıkmamaktadır` },
  { name: 'Cevap dilekçesi 3 (tek ad, zıt taraf)', type: 'cevap dilekçesi', dirty: true, text: `Davacı {k1|Fatma} ile davalı {k2|Fatma Işık} arasında alacak davası vardır.
davacı {k1|fatma} 12.000 TL istemektedir
Davalı {k2|Fatma Işık} borcu kabul etmemektedir. Kiraya veren {k3|Yılmaz}, kiracı {k4|Hakan Yılmaz} ile görüşmüştür.
{k5|c.t.} isimli tanık dinlenmemiştir` },

  // ── Sınama grubu ──
  { name: 'S1 Ödeme emri', type: 'ödeme emri', dirty: false, holdout: true, text: `T.C. GAZİANTEP 7. İCRA DAİRESİ
Takip Talebi Tarihi: 21.01.2026   Dosya: {d1|2026/918} E.
Alacaklı {s1|Güneydoğu Yem Sanayi A.Ş.} vekili Av. {k1|Ferhat Işıldak}
Borçlu {k2|Zübeyde Kalender} - {a1|İncilipınar Mahallesi 36020. Sokak No: 4/11 Şehitkamil Gaziantep}
Borcun sebebi: 30.11.2025 vadeli 212.300,50 TL bedelli bono
Borçlu {k2|Zübeyde Kalender} borcun aslına itiraz etmemiştir. T.C. kimlik numarası {t1|33445566778}'dir.
Ödemenin {s2|Halk Bankası} {i1|TR56 0001 2009 4520 0058 0000 12} hesabına yapılması gerekir.` },
  { name: 'S2 Dava dilekçesi (büyük harf)', type: 'dava dilekçesi', dirty: true, holdout: true, text: `SAMSUN 1. ASLİYE HUKUK MAHKEMESİNE
DAVACI : {k1|HİLMİ KIZILTAN}
DAVALI : {k2|SEVDA KIZILTAN}
DAVACI İLE DAVALI KARDEŞTİR
{k1|HİLMİ KIZILTAN} TAŞINMAZIN YARISINA MALİKTİR
DAVALI {k2|SEVDA KIZILTAN} TAŞINMAZI TEK BAŞINA KULLANMAKTADIR
ECRİMİSİL BEDELİ 96.000,00 TL OLARAK TALEP EDİLMEKTEDİR
{k1|HİLMİ} BEY İHTAR GÖNDERMİŞ ANCAK SONUÇ ALAMAMIŞTIR
{f1|0(541)3332211}` },
  { name: 'S3 Cevap dilekçesi (küçük harf)', type: 'cevap dilekçesi', dirty: true, holdout: true, text: `mersin 3. asliye hukuk mahkemesine
davalı {k1|rukiye sarıtaş} olarak davaya cevaplarımı sunuyorum
davacı {k2|necati sarıtaş} bana borç para vermedi
{k2|necatinin} iddiaları doğru değildir , {k3|gülay} teyze de bunu biliyor
adresim {a1|çamlık mahallesi defne sokak no 9 yenişehir mersin}
kimlik numaram {t1|90817263544}` },
  { name: 'S4 İhtarname', type: 'ihtarname', dirty: false, holdout: true, text: `Üsküdar 21. Noterliği aracılığıyla
İhtar Eden: {k1|Bahadır Yetkiner}
Muhatap: {s1|Lodos Sigorta Aracılık Hizmetleri Ltd. Şti.}
{a1|Kısıklı Cad. No: 19 Kat: 3 Üsküdar/İstanbul}
Poliçe kapsamındaki 74.900,00 TL hasar bedelinin on gün içinde ödenmesini ihtar ederim.
Şirketiniz çalışanı {k2|Yeliz} Hanım ile 09.02.2026 günü görüşülmüştür.
Bilgi için: {e1|b.yetkiner@example.org}, {f1|0216 555 04 04}
{k1|Bahadır Yetkiner}` },
  { name: 'S5 İş sözleşmesi (tarama)', type: 'iş sözleşmesi', dirty: true, holdout: true, text: `lŞ SÖZLEŞMESl
lŞVEREN : {s1|Çınaraltı Gıda Pazarlama A.Ş}
İŞÇİ : {k1|Ümmühan Bozkurt}   T.C. {t1|2O938475611}
Ücret : 26.005,50 TL   Başlama : 01/06/2026
İşçi {k1|Ummuhan Bozkurt} haftada 45 saat çalışır
Yemek ve yol ücreti işverence karşılanır .
{k1|ÜMMÜHAN BOZKURT}     İşveren vekili {k2|Levent Sarp}` },
  { name: 'S6 Bilirkişi raporu', type: 'bilirkişi raporu', dirty: false, holdout: true, text: `Sayın Mahkemenizin {d1|2025/377} Esas sayılı dosyasında görevlendirildim.
Davacı {k1|Rabia Çevik} ve davalı {k2|Rabia Tosun} arasındaki uyuşmazlık, taşınmazın sınırına ilişkindir.
Keşifte {k1|Rabia Çevik} ile komşusu {k3|Hayrettin Oğuz} hazır bulunmuştur.
{k3|Oğuz}, duvarın 2010 yılında yapıldığını söylemiştir.
Duvarın değeri 18.750,00 TL, tecavüzlü alan 12 metrekaredir.
Saygılarımla arz ederim. İnşaat Mühendisi {k4|Alperen Yazgan}` },
  { name: 'S7 Tutanak (bozuk yazım)', type: 'tutanak', dirty: true, holdout: true, text: `olay yeri tesbit tutanagi
12/03/2026 gunu saat 21:15 siralarinda {k1|Huseyin Aktas} ihbarda bulundu
supheli {k2|kenan dogru} olay yerinden kacmis
magdur {k1|huseyin aktas} sag kolundan yaralandi
gorgu tanigi {k3|Sukriye Yalcin} tel {f1|0 507 6665544}
zarar 3.200 TL civarindadir` },
  { name: 'S8 Kira sözleşmesi', type: 'kira sözleşmesi', dirty: false, holdout: true, text: `Kiralayan {k1|İpek Sayar} ile kiracı {k2|Onur İpek} arasında aşağıdaki koşullarla kira sözleşmesi kurulmuştur.
Taşınmaz: {a1|Güzelyalı Mahallesi Mithatpaşa Caddesi No: 1023 D: 6 Konak/İzmir}
Kira bedeli aylık 27.000,00 TL, yıllık 324.000,00 TL'dir.
Ödeme {k1|İpek Sayar}'ın {s1|Yapı ve Kredi Bankası A.Ş.} hesabına yapılır.
Kiracı {k2|Onur İpek} taşınmazı mesken olarak kullanacaktır.
Uyuşmazlıklarda İzmir Mahkemeleri ve İcra Daireleri yetkilidir.` },

  // ── Kör grup: motor bittikten sonra yazıldı; ilk denemedeki sonucu raporda ayrıca verilir. ──
  { name: 'K1 Ödeme emri', type: 'ödeme emri', dirty: false, holdout: true, text: `T.C.
TRABZON 2. İCRA DAİRESİ
{d1|2025/15673} ESAS
ÖRNEK NO: 10
KAMBİYO SENETLERİNE ÖZGÜ HACİZ YOLU İLE TAKİPLERDE ÖDEME EMRİ
1- Alacaklının adı soyadı ve adresi: {k1|Turgay Hacısalihoğlu}, {a1|Kemerkaya Mah. Halkevi Cad. No: 18/4 Ortahisar/Trabzon}
2- Vekilinin adı soyadı: Av. {k2|Gülizar Demirtaş}
3- Borçlunun adı soyadı ve adresi: {k3|Vedat Kolcuoğlu}, {a2|Çarşı Mah. Uzun Sok. No: 7 Akçaabat/Trabzon}
4- Alacağın tutarı: 1.375.000,00 TL asıl alacak, 23.410,96 TL işlemiş faiz
5- Senet: 05.08.2025 vade tarihli bono
{k3|Kolcuoğlu} hakkında daha önce de takip yapılmıştır.
Borcu {s1|Vakıflar Bankası} {i1|TR67 0001 5001 5800 7304 5566 01} hesabına ödeyiniz.` },
  { name: 'K2 Dava dilekçesi (küçük harf)', type: 'dava dilekçesi', dirty: true, holdout: true, text: `diyarbakır 1. asliye hukuk mahkemesine
davacı: {k1|berfin aktuğ}
davalı: {k2|şiyar bilen}
davalı {k2|şiyar bilen} bana ait aracı satın aldı ama parasını ödemedi
araç bedeli 610.000 tl idi , 200.000 tl verdi
tanıklarım {k3|rojda çiftçi} ve {k4|mahsun yalvaç}
{k2|şiyar} beyin telefonu {f1|0 542 111 32 54}
adresi {a1|peyas mahallesi 512. sokak no 3 kayapınar diyarbakır}
{k1|berfin aktuğ}` },
  { name: 'K3 Cevap dilekçesi', type: 'cevap dilekçesi', dirty: false, holdout: true, text: `DENİZLİ 4. İŞ MAHKEMESİ'NE
DOSYA NO: {d1|2026/71} Esas
DAVALI: {s1|Horoz Mermer Madencilik San. Tic. Ltd. Şti.}
VEKİLİ: Av. {k1|Aybüke Sarıoğlu}
DAVACI: {k2|Fikri Yanardağ}
Davacı {k2|Fikri Yanardağ}, şirketimizde 14.03.2019 ile 28.02.2026 tarihleri arasında çalışmıştır.
Usta başı {k3|Necmi Ova}, davacının 3 gün mazeretsiz işe gelmediğini tutanak altına almıştır.
{k2|Yanardağ}'ın kıdem tazminatı talebi yerinde değildir. {s1|Horoz Mermer Madencilik} tüm ücretleri ödemiştir.
İş Kanunu m. 25/II-g uyarınca fesih haklıdır.
Davanın reddini talep ederiz.` },
  { name: 'K4 İhtarname (tarama)', type: 'ihtarname', dirty: true, holdout: true, text: `ADANA 11. NOTERLlĞlNE
İHTAR EDEN : {k1|SAFFET GÜRKAYNAK}
MUHATAP     : {k2|Zel1ha Pektaş}
KONU : Ortak g1der borcu
Sn. {k2|Zeliha Pektaş} ,
{a1|Reşatbey Mah. Atatürk Cad. Umut Apt. No:22/8 Seyhan/ADANA} adresindeki taşınmaza ait 8.460,00 TL aidat borcunuz ödenmemiştir .
Site yöneticisi {k3|T. Kahvecioğlu} defalarca uyarmıştır .
7 gün içinde ödeme yapılmazsa yasal yola başvurulacaktır .
{k1|S. GÜRKAYNAK}` },
  { name: 'K5 İş sözleşmesi', type: 'iş sözleşmesi', dirty: false, holdout: true, text: `UZAKTAN ÇALIŞMA SÖZLEŞMESİ
İŞVEREN: {s1|Poyraz Bilişim Teknolojileri A.Ş.}
ÇALIŞAN: {k1|Defne Su Karahan} (Doğum yeri ve yılı ayrıca belirtilmiştir.)
Çalışanın annesinin adı {k2|Müyesser}, babasının adı {k3|Cabbar}'dır.
Çalışan, haftada 45 saat uzaktan çalışır. Aylık net ücret 72.350,75 TL'dir.
Ekipman teslim tutanağını {k4|Ozan Yüceer} imzalamıştır.
Taraflar sözleşmeyi 30 gün önceden bildirerek feshedebilir.
İletişim: {e1|ik@poyraz-ornek.example}, {f1|+90 212 555 09 08}` },
  { name: 'K6 Tutanak (karışık)', type: 'tutanak', dirty: true, holdout: true, text: `HACİZ TUTANAĞI
Borçlu {k1|KADİR ALTINTOP}'un {a1|Yıldız Mah. Çırağan Cad. No: 60 Beşiktaş İstanbul} adresine gelindi
Kapıyı borçlunun eşi {k2|Nurhayat Altıntop} açtı
alacaklı vekili av. {k3|erdinç soysal} hazır
{k1|kadir altıntop} evde yoktu , {k2|Nurhayat} hanım borcu bilmediğini söyledi
1 adet televizyon 14.000 TL , 1 adet buzdolabı 19.500 TL değer takdir edildi
yediemin olarak {k4|Orçun Tezel}'e teslim edildi` },

  // ── İkinci kör grup: kör gruptan çıkan düzeltmelerden sonra yazıldı. ──
  { name: 'L1 Kira sözleşmesi', type: 'kira sözleşmesi', dirty: false, holdout: true, text: `KONUT KİRA SÖZLEŞMESİ
Kiraya verenin adı soyadı: {k1|Şaziment Oruçoğlu}
Kiraya verenin T.C. kimlik numarası: {t1|50284617392}
Kiracının adı soyadı: {k2|Gürcan Peksöz}
Kiracının işyeri adresi: {a1|Organize Sanayi Bölgesi 5. Cadde No: 14 Nilüfer/Bursa}
Bir aylık kira karşılığı: 19.750,00 TL
Kira bedeli {k1|Şaziment Oruçoğlu} adına {s1|Akbank T.A.Ş.} {i1|TR02 0004 6007 1188 8000 1234 56} hesabına ödenir.
Kiracı {k2|Peksöz}, demirbaşları sağlam teslim almıştır.` },
  { name: 'L2 İhtarname (küçük harf)', type: 'ihtarname', dirty: true, holdout: true, text: `ihtar eden {k1|perihan tuncel}
muhatap {k2|zekeriya bal}
sayın {k2|zekeriya bal} size 15.06.2025 tarihinde verdiğim 75.000 tl borcu ödemediniz
{k1|perihan tuncelin} hesabına 10 gün içinde ödeme yapın
hesap no {i1|tr440001200934500001234567}
bana {f1|0533-900 11 22} numarasından ulaşabilirsiniz` },
  { name: 'L3 Bilirkişi raporu (büyük harf)', type: 'bilirkişi raporu', dirty: true, holdout: true, text: `BİLİRKİŞİ EK RAPORU
DOSYA : {d1|2024 / 1190} E.
DAVACI {k1|HÜSNİYE CANPOLAT} VEKİLİ AV. {k2|TAYFUN ERGÜVEN}
DAVALI {s1|GÖKSU TARIM ÜRÜNLERİ LTD. ŞTİ.}
DEFTERLERİN İNCELENMESİNDE DAVACININ 86.400,00 TL ALACAKLI OLDUĞU GÖRÜLMÜŞTÜR
ŞİRKET MÜDÜRÜ {k3|CEMALETTİN PUSAT} BORCU KABUL ETMİŞTİR
{k1|HÜSNİYE CANPOLAT}'IN FAİZ TALEBİ MAHKEMENİN TAKDİRİNDEDİR
MALİ MÜŞAVİR {k4|NESLİŞAH VARDAR}` },
  { name: 'L4 Dava dilekçesi', type: 'dava dilekçesi', dirty: false, holdout: true, text: `ANTALYA 2. SULH HUKUK MAHKEMESİ'NE
DAVACI: {k1|Mehmet Ali Taşbaş}
DAVALILAR: 1- {k2|Ali Taşbaş} 2- {k3|Güllü Yörükoğlu}
Davacı {k1|Mehmet Ali Taşbaş} ile davalı {k2|Ali Taşbaş} kardeştir.
Ortak muristen kalan taşınmaz, davalı {k3|Güllü Yörükoğlu} tarafından kullanılmaktadır.
Müvekkilimiz {k1|Mehmet Ali} Bey ortaklığın giderilmesini istemektedir.
Taşınmazın değeri 5.250.000,00 TL'dir; keşif talep ediyoruz.
Deliller: Tapu kaydı, tanık {k4|Hüsamettin Çalık}, bilirkişi incelemesi.` },
  { name: 'L5 Teslim tutanağı (küçük harf)', type: 'tutanak', dirty: true, holdout: true, text: `arac teslim tutanagi
teslim eden: {k1|nurettin saygılı} tc {t1|40718253966}
teslim alan: {k2|binnaz gürel} tel {f1|0544 7123344}
adres: {a1|yıldıztepe mah. dere sk. no 8 kat 2 altındağ ankara}
arac 14.02.2026 günü {k1|nurettin saygılı} tarafından calısır halde verildi
{k2|binnaz} hanım kapora olarak 40.000 tl ödedi kalan 260.000 tl {i1|TR12 0001 0012 3400 0056 7890 12} hesabına yatacak
tanık {k3|ibrahim tokay}` },
];
