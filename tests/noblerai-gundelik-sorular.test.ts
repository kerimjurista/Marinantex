import { describe, expect, it } from 'vitest';
import { localAnswer } from '@/lib/hukuk-ai/guard';
import { lawContext, readArticle } from '@/lib/mevzuat/articles.server';

// Halkın ve avukatın gündelik dille sorduğu sorular: soru | verilmesi beklenen maddelerden en az biri.
const asked = `
Instagram şifremi çaldılar, hangi suç oluşur ve nereye başvururum?|5237:243,5237:244
Hesabım hacklendi ne yapabilirim|5237:243,5237:244
Whatsapp hesabımı ele geçirip arkadaşlarımdan para istediler|5237:243,5237:244,5237:158
Banka hesabımdan bilgim dışında para çekildi|5237:142,5237:245,5237:158,5237:244
Eski sevgilim özel fotoğraflarımı paylaştı|5237:134,5237:136
Telefon numaramı ve adresimi izinsiz internette paylaştılar|5237:136
Biri benim adıma sahte hesap açmış|5237:136
Eski eşim beni sürekli arıyor mesaj atıyor|5237:123/a,5237:123
Israrlı takip suçunun cezası nedir|5237:123/a
Komşum beni ölümle tehdit etti|5237:106
Kartımı bulup alışveriş yapmışlar|5237:245
Köpek ısırdı sahibinden tazminat alabilir miyim|6098:67
Arabamın camını kırdılar|5237:151
Evime izinsiz girmişler|5237:116
Fotoğrafımı izinsiz reklamda kullandılar|4721:24,4721:25,5237:136
Hakkımda internette yalan haber yayınladılar|4721:24,4721:25,6098:58
Yaralamalı kavgaya karıştım ne ceza alırım|5237:86
Telefonda kendini polis diye tanıtıp paramı aldılar|5237:158
Emanet verdiğim arabayı geri vermiyor|5237:155,6098:379
Borcunu ödemeyen arkadaşımı şikayet edebilir miyim|6098:386,6098:392,2004:58
Ceza alan kişinin sicilinden ne zaman silinir|
Hükmün açıklanmasının geri bırakılması nedir|5271:231
Şikayetimi geri çekersem dava düşer mi|5237:73
Çocuğuma öğretmeni vurdu|5237:86,5237:232
Rüşvet suçunun cezası nedir|5237:252
Kumar oynatmanın cezası nedir|5237:228
Trafik kazasında birinin ölümüne neden oldum|5237:85
İş kazasında parmağım koptu tazminat alabilir miyim|6098:417,6098:54
İş kazasında ölen işçinin ailesi ne isteyebilir|6098:53,6098:417
Patronum bana hakaret etti istifa edebilir miyim|4857:24
Maaşım geç yatıyor ne yapabilirim|4857:34,4857:24
Sigortasız çalıştırıldım ne yapabilirim|4857:24
Sigortam eksik primle yatırılıyor|4857:24
İstifa ettim kıdem tazminatı alabilir miyim|1475:14
Evlendim işten ayrılırsam tazminat alabilir miyim|1475:14
Askere gidiyorum kıdem tazminatı alır mıyım|1475:14
Emekli olunca kıdem tazminatı alır mıyım|1475:14
İşten çıkarıldım haklarım neler|4857:17,4857:18,1475:14
Patron istifa dilekçesi imzalattı|4857:21,6098:420,4857:20,6098:37
İbraname imzalattılar geçerli mi işçiyim|6098:420
Mobbing yapılıyor ne yapabilirim|6098:417,4857:24
Raporluyken işten çıkarıldım|4857:25
Hafta tatilinde çalıştırılıyorum|4857:46
Bayramda çalıştım ücretimi alamadım|4857:47
Doğum izni kaç hafta|4857:74
Süt izni kaç saat|4857:74
Gece vardiyası en fazla kaç saat olabilir|4857:69
Haftalık çalışma süresi kaç saat|4857:63
Maaşımdan kesinti yapıldı yasal mı|4857:38,4857:62
Patron beni ücretsiz izne çıkardı|4857:22
Belirli süreli sözleşmem bitmeden çıkarıldım|6098:438,4857:11
İşçi haber vermeden işe gelmiyor ne yapmalıyım|4857:25
İhbar tazminatı kaç hafta|4857:17
Yıllık iznim kaç gün|4857:53
Ev sahibi beni çıkarmak istiyor|6098:347,6098:350,6098:352
Ev sahibi kirayı çok artırmak istiyor|6098:344
Ev sahibim oğlum oturacak diyor çıkmak zorunda mıyım|6098:350
Kiracı evi boşaltmıyor|6098:352,6098:347,6098:350,6098:315
Kiracı sözleşme bitmeden çıktı kalan kirayı isteyebilir miyim|6098:325
10 yıllık kiracıyı nasıl çıkarırım|6098:347
Evin kombisi bozuldu kim öder|6098:301,6098:304,6098:305
Aidatı kiracı mı ev sahibi mi öder|6098:303,6098:341
Kiraladığım evde rutubet var|6098:304,6098:305,6098:306
Ev sahibi eve izinsiz giriyor|5237:116,6098:319
Kiracı evde tadilat yapmış|6098:321
Ev sahibi evi yıkıp yeniden yapacakmış|6098:350
Eşim beni aldattı boşanmak istiyorum|4721:161
Eşim evi terk etti|4721:164
Eşim beni dövüyor ne yapabilirim|4721:162,4721:166,5237:86
Anlaşmalı boşanma için kaç yıl evli olmak gerekir|4721:166
Boşanmada çocuk kime verilir|4721:182,4721:336
Eşim çocuğu göstermiyor|4721:323,4721:182,4721:325
Nafaka miktarı nasıl belirlenir|4721:175,4721:182,4721:330,4721:169
Nafakayı artırmak istiyorum|4721:176,4721:331
Eski eşim evlendi nafaka ödemeye devam eder miyim|4721:176
Boşanınca düğün takıları kime kalır|4721:220,4721:226
Düğünde takılan altınlar kimin|4721:220,4721:226
Evlenmeden önce aldığım ev boşanınca paylaşılır mı|4721:220
Boşanırken ev kime kalır|4721:236,4721:231,4721:219
Eşim borç yapmış ben sorumlu muyum|4721:224,4721:188,4721:189
Soyadımı değiştirmek istiyorum|4721:27
Boşandıktan sonra eşimin soyadını kullanabilir miyim|4721:173
İsmimi değiştirmek istiyorum|4721:27
Boşandıktan ne kadar sonra evlenebilirim|4721:132
Dedemden kalan borçları ödemek zorunda mıyım|4721:605,4721:606,4721:641
Babam öldü miras nasıl paylaşılır|4721:495,4721:499
Babam bütün malını kardeşime bırakmış|4721:505,4721:506,4721:560,4721:565,6098:19
Evlatlık çocuk mirasçı olur mu|4721:500
Babamdan kalan evi kardeşim satmıyor|4721:642,4721:698
Vasiyetname nasıl yazılır|4721:538,4721:532,4721:531
Komşu gürültü yapıyor|4721:737,5237:183
Komşumun duvarı benim arsama taşmış|4721:725
Hisseli tapuda payımı satabilir miyim|4721:688,4721:732
Evimin tapusunu sahte vekaletle almışlar|4721:1023,4721:1025,4721:1024,5237:204
Evi boş arsama girip ekin ekmişler|4721:683,4721:995
Aldığım telefon bozuk çıktı|6502:11,6098:227
İnternetten aldığım ürün gelmedi|6502:48
Ayakkabıyı geri almıyorlar|6502:11,6502:48
Tamirden gelen arabam yine bozuldu|6502:15,6502:13,6098:475
Uçağım iptal oldu|
Dershaneden vazgeçtim paramı alabilir miyim|6502:15,6502:52,6502:13
Abonelikten nasıl çıkarım|6502:52
Tüketici hakem heyetine hangi tutara kadar başvurulur|6502:68
Garanti süresi kaç yıl|6502:12,6502:56
Ev aldım müteahhit teslim etmiyor|6502:44,6502:45,6098:473,6098:125,6098:117
Kapıdan satış yaptılar cayabilir miyim|6502:47
Devremülkten nasıl cayarım|6502:50
Müteahhit inşaatı yarım bıraktı|6098:473
Arabamı satan kişi kusurunu söylemedi|6098:219,6098:223,6098:225
Kaporamı geri vermiyorlar|6098:177,6098:178
Sözleşmeden cayarsam ne olur|6098:125
Borçlu borcunu ödemiyor icra nasıl başlatılır|2004:58
İcra takibine nasıl itiraz ederim|2004:62
Ödeme emri geldi ne yapmalıyım|2004:62
Evime haciz gelirse ne alabilirler|2004:82
Arabama haciz kondu|2004:82,2004:85
Maaşımın ne kadarı haczedilir|2004:83
İcra borcum için taksit yapabilir miyim|2004:111
Karşılıksız çek verdiler ne yapabilirim|6102:808,6102:796
Senedi ödemedi icraya verebilir miyim|2004:167,2004:168
Eşimin borcu için evime haciz gelir mi|2004:96,2004:97
Dava ne kadar sürer|
Davayı kaybedersem karşı tarafın avukat ücretini öder miyim|6100:326,6100:323
Mahkemeye gitmezsem ne olur|6100:150,6100:147
Mahkemeden tebligat geldi cevap vermezsem ne olur|6100:128,6100:127
Karara nasıl itiraz edebilirim|6100:341,6100:345
İstinafa başvuru süresi kaç gün|6100:345
Ses kaydı delil olur mu|6100:189,5237:133,5271:206,5271:217
Whatsapp mesajları delil olur mu|6100:199
Şirket ortağım beni dolandırdı|5237:155,5237:157,5237:158,6102:553
Şirketi kapatmak istiyorum|6102:636,6102:529
Ortağımı şirketten çıkarmak istiyorum|6102:640
Ortağım kar payı vermiyor|6102:608,6102:507
Gözaltına alındım haklarım neler|5271:147,5271:91,5271:149
Avukatsız ifade verebilir miyim|5271:147,5271:149,5271:150
Tutuklandım nasıl çıkarım|5271:104,5271:101
Savcılık takipsizlik verdi ne yapabilirim|5271:173
Hapis cezam ertelenir mi|5237:51
Cezam paraya çevrilir mi|5237:50
Memurum disiplin cezası aldım|2577:7
Belediye evime yıkım kararı verdi|2577:7
Öğrenciyim okuldan atıldım ne yapabilirim|2577:7
Sınav sonucuna itiraz etmek istiyorum|2577:7
Hastanede yanlış ameliyat oldum|6098:506,6098:54,6098:49
Gece yarısı gürültü yapana ceza|5237:183
Facebook hesabıma biri girmiş şifreyi değiştirmiş|5237:243,5237:244
Oyun hesabım çalındı şikayetçi olabilir miyim|5237:243,5237:244
Kredi kartımdan haberim olmadan harcama yapılmış|5237:245
Eski nişanlım fotoğraflarımızı yaymakla korkutuyor|5237:107,5237:106,5237:134
Adam bana sürekli mesaj atıp rahatsız ediyor|5237:123/a,5237:123
Arkadaşım telefonumu gizlice karıştırmış|5237:132,5237:134,5237:243
Kavgada burnumu kırdılar|5237:86,5237:87
Birisi beni sokakta itti tokat attı|5237:86
Komşum arabamı çizdi|5237:151
Sahibinden ilanla telefon aldım satıcı parayı alıp kayboldu|5237:157,5237:158
Kendini savcı olarak tanıtan kişi annemi dolandırdı|5237:158
Yanlış kişiye havale yaptım geri alabilir miyim|6098:77,6098:78
Köpeğim komşuyu ısırdı ne olur|6098:67
Bisikletim çalındı polise gittim ne ceza alır|5237:141,5237:142
Alkollü araç kullanırken yakalandım hapis yatar mıyım|5237:179
Polis beni ifadeye çağırdı ne yapmalıyım|5271:147,5271:149
Abim tutuklandı ne zaman çıkar|5271:104,5271:101,5271:102
İki yıl ceza aldım hapse girer miyim|5237:51,5237:50,5271:231
Şikayetten vazgeçtim ama dava devam ediyor|5237:73
Bana iftira attılar|5237:267
Biri imzamı taklit etmiş|5237:204,5237:207
Patron maaşımı iki aydır vermiyor|4857:24,4857:34
İşveren sigortamı yapmadı|4857:24
Patronum beni sebepsiz kovdu|4857:17,4857:18,1475:14
Hamileyim beni işten attılar|4857:5,4857:74,4857:18
Kadın işçi evlenince tazminatını alabilir mi|1475:14
15 yıl sigortam doldu kıdem tazminatı alıp çıkabilir miyim|1475:14
Patron bana küfretti işi bırakabilir miyim|4857:24
Fazla mesai param ödenmiyor|4857:41
Haftada 60 saat çalıştırılıyorum|4857:63,4857:41
Öğle molası vermiyorlar|4857:68
Çalışanım üç gündür işe gelmiyor|4857:25
İşveren maaşımı düşürdü|4857:22,4857:62
Yıllık iznimi kullandırmıyorlar|4857:53,4857:56,4857:54
İnşaatta çalışırken düştüm belim kırıldı|6098:417,6098:54
Babam iş kazasında öldü|6098:53,6098:417
Zorla istifa ettirildim|6098:37,4857:18,4857:21
İşten ayrıldım tazminatımı vermiyorlar|1475:14
Patron tatil günleri de çalıştırıyor|4857:46,4857:47
Kiracım iki aydır kira vermiyor|6098:315
Kiracım çıkmıyor ne yapabilirim|6098:347,6098:350,6098:352
Ev sahibi yüzde yüz zam istiyor|6098:344
Kiracıyı evden çıkarmak için ne yapmam lazım|6098:347,6098:350,6098:352
Ev sahibi depozitomu vermedi|6098:342
Kiralık evin çatısı akıyor ev sahibi yaptırmıyor|6098:305,6098:306
Kira sözleşmem bitmeden taşınırsam ceza öder miyim|6098:325
Evi sattım kiracı ne olacak|6098:310,6098:351
Ev sahibi kızı evlenecek diye çıkmamı istiyor|6098:350
Kiracım eve başkasını almış|6098:322
Kocam beni başka kadınla aldatıyor|4721:161
Karım evi terk etti boşanabilir miyim|4721:164,4721:166
Kocam alkolik boşanmak istiyorum|4721:166,4721:163
Boşanırsam çocuğumu alabilir miyim|4721:182,4721:336
Eski karım çocuğumu göstermiyor|4721:323
Çocuğum 18 yaşına girdi nafaka biter mi|4721:328
Ne kadar nafaka alırım|4721:175,4721:182,4721:330
Altınlarım kocamda kaldı geri alabilir miyim|4721:220,4721:226
Ev eşimin üzerine kayıtlı boşanınca hakkım var mı|4721:236,4721:231,4721:219
Babamdan miras kalan ev boşanmada bölünür mü|4721:220
Kocamın borcundan dolayı bana icra gelir mi|4721:224,4721:189
Kızlık soyadıma dönmek istiyorum|4721:173,4721:27
Babam borçlu öldü ne yapmalıyım|4721:605,4721:606
Annem öldü kardeşimle miras payımız ne|4721:495,4721:499
Babam evi üvey anneme vermiş|4721:505,4721:560,4721:565,6098:19
Kardeşlerim miras evi satmaya yanaşmıyor|4721:642,4721:698
Vasiyet bırakmak istiyorum|4721:531,4721:538,4721:532
Üst kattan su sızıyor komşu yaptırmıyor|4721:737,4721:730,6098:69
Tarlamı komşum ekip biçiyor|4721:683,5237:154
Annemi kandırıp tapuyu üzerine almışlar|4721:1025,4721:1024,6098:36
Buzdolabım bir ayda bozuldu değiştirmiyorlar|6502:11
Aldığım mont defolu çıktı|6502:11
Sipariş verdim kargo gelmedi param gitti|6502:48
Spor salonundan ayrılmak istiyorum ceza istiyorlar|6502:52
İkinci el araba aldım motoru arızalı çıktı|6098:219,6098:227,6502:11
Ev için kapora verdim vazgeçtim|6098:177,6098:178
Arkadaşıma borç para verdim senet yok|6098:386,6098:392,6100:200
Müteahhit daireyi iki yıldır teslim etmedi|6098:473,6502:44,6098:125
Elimde senet var nasıl tahsil ederim|2004:167,2004:168
Eve haciz memuru geldi|2004:82,2004:85
Maaşıma haciz koydular|2004:83
Banka hesabıma bloke kondu icradan|2004:82,2004:85,2004:83
Bana dava açıldı ne yapmam gerekiyor|6100:127,6100:129
Duruşmaya gidemeyeceğim ne olur|6100:150
Davayı kaybettim üst mahkemeye başvurabilir miyim|6100:341,6100:345
Ortağım şirketin parasını kendi hesabına aktarmış|5237:155,6102:553
Limited şirketi kapatmak için ne gerekir|6102:636,6102:643
Doktor hatası yüzünden sakat kaldım|6098:506,6098:54
Üniversiteden atıldım dava açabilir miyim|2577:7
Atamam iptal edildi|2577:7
Belediye ruhsatımı iptal etti|2577:7
Mail adresimi çalmışlar şifrem değişmiş|5237:243,5237:244
Tiktok hesabım çalındı|5237:243,5237:244
Kartım kopyalanmış paramı çekmişler|5237:245
Eski kocam çıplak fotoğraflarımı internete koymuş|5237:134,5237:136
Numaramı tanımadığım insanlara vermişler|5237:136
Eski sevgilim peşimi bırakmıyor her gün kapıma geliyor|5237:123/a
Amcam beni silahla tehdit etti|5237:106
Gece bahçeme girip ağaçlarımı kesmişler|5237:151,5237:116
Cüzdanımı çaldılar|5237:141,5237:142
Sahte siteden alışveriş yaptım param gitti|5237:158,5237:157
Komşum bana küfretti dava açabilir miyim|5237:125
Babam annemi dövüyor|5237:86,5237:232
Yayaya çarptım adam yaralandı|5237:89
Ses kaydını mahkemede kullanabilir miyim|6100:189,5237:133
Karakola ifade vermeye avukatsız gidebilir miyim|5271:147,5271:149
Hırsızlıktan yargılanıyorum zararı ödesem ceza azalır mı|5237:168
Savcılık dosyayı kapattı itiraz edebilir miyim|5271:173
Ehliyetsiz ve alkollü kaza yaptım|5237:179,5237:89
Çalıştığım yer maaşları hep geç ödüyor|4857:34,4857:24
Sigortam asgari ücretten gösteriliyor|4857:24
İşten kovuldum kaç maaş tazminat alırım|1475:14,4857:17
3 yıl çalıştım istifa edersem tazminat alır mıyım|1475:14,4857:24
Askerden dolayı işten ayrılacağım tazminat hakkım var mı|1475:14
Patron fazla mesai ücretimi vermiyor|4857:41
Patron zorla kağıt imzalattı|6098:37,6098:420
İşçim izinsiz işe gelmedi çıkarabilir miyim|4857:25
Resmi tatilde çalıştım çift yevmiye alır mıyım|4857:47
Hamile çalışanım var kaç ay izin vermeliyim|4857:74
Fabrikada elimi makineye kaptırdım|6098:417,6098:54
Müdürüm bana bağırıp hakaret ediyor|4857:24,6098:417
Kalan izin günlerimin parasını vermediler|4857:59
Patron işyerini başka şehre taşıdı gitmek zorunda mıyım|4857:22
Kiracı kirayı ödemiyor nasıl çıkarırım|6098:315,6098:352
Kiracı her ay kirayı geç yatırıyor|6098:315,6098:352
Ev sahibim evden çık diyor haklı mı|6098:347,6098:350,6098:352
Kira zammı en fazla ne kadar olabilir|6098:344
Ev sahibi evi satacakmış çıkmak zorunda mıyım|6098:310,6098:351
Kirada oturduğum evde su borusu patladı masrafı kim karşılar|6098:305,6098:306,6098:317
Kiracı evi berbat halde bırakmış|6098:334,6098:316
Sözleşme dolmadan evden çıkacağım|6098:325
Kiracı evine köpek almış|6098:316
Ev sahibi depozitoyu kesti|6098:342
Oğlum evlenecek kiracıyı çıkarabilir miyim|6098:350
Eşim başkasıyla görüşüyor mesajlarını gördüm boşanacağım|4721:161,4721:166
Kocam bizi bırakıp gitti|4721:164,4721:166,4721:197
Eşim beni sürekli aşağılıyor|4721:162,4721:166
Eşimle anlaştık hemen boşanabilir miyiz|4721:166
Çocuklarımın velayetini almak istiyorum|4721:182,4721:183
Torunumu göstermiyorlar|4721:325
Nafaka az geliyor artırabilir miyim|4721:176,4721:331
Eski kocam nafaka vermiyor|2004:344
Takılarımı kayınvalidem aldı|4721:220,4721:226
Evi evlenmeden almıştım eşim hak iddia ediyor|4721:220
Oğlumun adını değiştirmek istiyorum|4721:27
Babamın borçları bana geçer mi|4721:605,4721:606,4721:641
Mirası istemiyorum ne yapmam lazım|4721:605,4721:606,4721:609
Babam öldü annem ne kadar miras alır|4721:499
Dedem tarlaları amcama devretmiş hakkımızı alabilir miyiz|4721:505,4721:560,4721:565,6098:19
Abim babamdan kalan evde oturuyor kira vermiyor|4721:642,4721:693,4721:698,4721:640
Babamın vasiyeti geçersiz olabilir mi|4721:557
Ortak tarlayı nasıl böleriz|4721:698,4721:699,4721:688
Komşum duvarını benim tarafıma yapmış|4721:725,4721:683
Komşunun köpeği sürekli havlıyor|4721:737,5237:183
Arsama gecekondu yapmışlar|4721:683,5237:154
Laptop aldım çalışmıyor iade almıyorlar|6502:11
İnternetten aldığım elbiseyi iade etmek istiyorum|6502:48
Kargo paketimi kaybetti|6102:875,6502:13,6502:15
Servis arabamı daha kötü yaptı|6502:13,6502:15,6098:475
Telefon aboneliğimi iptal etmiyorlar|6502:52
Kaporayı geri alabilir miyim|6098:177,6098:178
Aldığım arabanın pert olduğu ortaya çıktı|6098:219,6502:8,6098:227
Usta parayı alıp işi yarım bıraktı|6098:473,6502:13,6098:125
Kardeşime verdiğim borcu alamıyorum|6098:386,6098:392
Kefil oldum borç bana kaldı|6098:583,6098:586,6098:584
Bana icra geldi ama borcum yok|2004:72,2004:62
İcradan kağıt geldi ne yapacağım|2004:62
İcra borcumu taksitle ödeyebilir miyim|2004:111
Babamın borcu yüzünden evdeki eşyalarımı haczettiler|2004:96,2004:97
Evim haczedilip satılır mı|2004:82
Çek karşılıksız çıktı|6102:808
Duruşmaya gitmedim ne olacak|6100:150
Davayı kazandım avukat parasını karşı taraf öder mi|6100:326,6100:323,6100:330
Mahkeme aleyhime karar verdi ne yapabilirim|6100:341,6100:345
Ortağımla anlaşamıyorum şirketten çıkmak istiyorum|6102:638
Şirket kar dağıtmıyor|6102:608,6102:507,6102:509
Devlet hastanesinde yanlış teşhis koydular|2577:13,6098:506
Memuriyetten ihraç edildim|2577:7
Belediye evimi mühürledi|2577:7
Twitter hesabımı ele geçirdiler|5237:243,5237:244
Banka hesabım boşaltıldı ne yapmalıyım|5237:245,5237:142,5237:244,5237:158
Arkadaşım özel yazışmalarımızı herkese göstermiş|5237:132,5237:134
Borcumu ödemezsem ailemi öldüreceğini söyledi|5237:106
Arabamın lastiklerini kestiler|5237:151
Markette cüzdanım çalındı|5237:141,5237:142
Telefonla arayıp kredi kartı bilgilerimi aldılar|5237:158,5237:245,5237:136
Üvey babam beni dövüyor|5237:86,5237:232
Çocuğum okulda dövüldü|5237:86
Kırmızı ışıkta geçip birine çarptım yaralı var|5237:89
Gizlice ses kaydı almak suç mu|5237:133
Emniyete çağrıldım avukat isteme hakkım var mı|5271:147,5271:149,5271:150
Şikayetçi olmaktan vazgeçersem ne olur|5237:73
Sicilime işler mi ceza ertelenirse|5237:51
Savcı takipsizlik kararı vermiş|5271:173
İki aydır maaş alamıyorum|4857:24,4857:34
SGK girişimi yapmadılar|4857:24
Bir anda işten çıkardılar ihbar tazminatı hakkım var mı|4857:17
Patronum istifa etmem için baskı yapıyor|4857:24,6098:37,6098:417
Ayda bir hafta sonu izin veriyorlar|4857:46
Kaç gün yıllık iznim var|4857:53
Asgari ücretin altında maaş veriyorlar|4857:24,4857:32,4857:34
Doğumdan sonra kaç hafta çalışmam|4857:74
Evlilik nedeniyle işten ayrılmak istiyorum tazminat var mı|1475:14
İşyerinde elim kesildi|6098:417,6098:54
Kiracı ödeme yapmıyor|6098:315
Kiracım evden çıkmıyor|6098:347,6098:350,6098:352
Ev sahibim kirayı iki katına çıkardı|6098:344
Kombi arızalandı ev sahibi ilgilenmiyor|6098:305,6098:306
Ev sahibi kendisi oturacakmış|6098:350
Kiraya verdiğim evi airbnb yapmış|6098:322
Taşınırken depozitoyu alamadım|6098:342
Kontrat süresi bitmeden evi boşaltırsam ne öderim|6098:325
12 yıldır kiracıyım ev sahibi çıkarabilir mi|6098:347
Eşim beni aldatıyor elimde fotoğraf var|4721:161
Karım çocukları alıp annesine gitti|4721:164,4721:323,4721:182,4721:166
Kocam bana şiddet uyguluyor|4721:162,5237:86
Eşimle aramızda anlaşmazlık var boşanmayı düşünüyorum|4721:166
Boşanınca çocuk bende kalır mı|4721:182,4721:336
Babası çocuğa nafaka vermiyor|2004:344,4721:182,4721:327
Düğünde takılan bilezikler geline mi ait|4721:220
Evlenmeden önceki arabam boşanmada paylaşılır mı|4721:220
Boşanma davasını hangi şehirde açmalıyım|4721:168
Eski soyadımı kullanmak istiyorum boşandım|4721:173
Babam vefat etti miras nasıl bölünür|4721:495,4721:499
Annemin borçlarından sorumlu muyum vefat etti|4721:605,4721:606,4721:641
Babam ölmeden tapuyu ablama vermiş|4721:505,4721:560,4721:565,6098:19
Miras kalan tarlada anlaşamıyoruz|4721:642,4721:698
El yazısıyla vasiyet geçerli mi|4721:538,4721:531
Yan komşu bahçemin bir kısmını kullanıyor|4721:683,4721:725,5237:154
Alt komşu sürekli müzik açıyor|4721:737,5237:183
Hisseli evin satılmasını istiyorum|4721:698
Yeni aldığım televizyon çalışmıyor|6502:11
Online aldığım ürünü beğenmedim|6502:48
Çamaşır makinesini üç kere tamir ettiler hala bozuk|6502:11,6502:56,6502:13
İnternet aboneliğimden cayma bedeli istiyorlar|6502:52
İkinci el telefon bozuk çıktı|6098:219,6502:11,6098:227
Galeriden aldığım aracın km si ile oynanmış|6098:219,6502:8
Müteahhit evi geç teslim ediyor|6098:473,6502:44,6098:125
Birine borç verdim inkar ediyor|6098:386,6100:200
Kaparo verdim satıcı vazgeçti|6098:177,6098:178
Yanlış ibana para gönderdim|6098:77
Hakkımda icra takibi başlatılmış|2004:62
Maaşımın hepsine haciz gelir mi|2004:83
Borcu taksitle ödemek istiyorum icrada|2004:111
Arabamı haczettiler|2004:82,2004:85
Oturduğum evi haczedebilirler mi|2004:82
Kocamın borcu yüzünden eve haciz geldi|2004:96,2004:97
Mahkemeden kağıt geldi dava açılmış|6100:127,6100:128
Mahkeme masrafını kim öder|6100:326,6100:323
Mahkemenin kararını beğenmedim|6100:341,6100:345
Şahit olarak çağrıldım gitmesem olur mu|6100:245,5271:44
Ortağım beni dolandırıyor|5237:155,5237:157,6102:553
Ortağı limitedden nasıl çıkarırız|6102:640
Doktor yanlış ilaç verdi|6098:506,2577:13
Belediye dükkanımı kapattı|2577:7
Üniversite beni okuldan uzaklaştırdı|2577:7
Snapchat hesabıma girip mesajlarımı okumuşlar|5237:243,5237:132
Annemin kartından para çekmişler|5237:245
Eski eşim çocuğumun fotoğraflarını izinsiz paylaşıyor|5237:136,5237:134,4721:24
Borçlu olduğum kişi beni tehdit ediyor|5237:106
İş arkadaşım bana yumruk attı|5237:86
Motosikletimi çaldılar|5237:141,5237:142
Telefonda yatırım vaadiyle paramı aldılar|5237:157,5237:158
Karım şikayetini geri aldı dava kapanır mı|5237:73
Oğlum gözaltında ne yapabiliriz|5271:91,5271:147
Sahte diploma kullanmanın cezası|5237:204
Uyuşturucuyla yakalandım|5237:191,5237:188
Sabıka kaydım var memur olabilir miyim|
Patronum maaşımı elden veriyor bordroda az gösteriyor|4857:24,4857:32
Sigortam yatmıyor işten çıksam tazminat alır mıyım|4857:24,1475:14
Kıdem tazminatım eksik ödendi|1475:14
İşten çıkarıldım işe geri dönebilir miyim|4857:18,4857:20,4857:21
Mesaiye kalmak zorunda mıyım|4857:41
Gece çalışmasında kaç saat sınır var|4857:69
Gebelik nedeniyle işten çıkarıldım|4857:5,4857:18
İşverenim ayrılınca referans belgesi vermiyor|4857:28
Ev sahibi elektriği kesti beni çıkarmak için|6098:301,6098:347,5237:117,6098:350
Kiracım üç aydır ödeme yapmadı tahliye ettirebilir miyim|6098:315,6098:352
Kiracıya ihtar çektim ikinci kez ödemedi|6098:315,6098:352
Yeni ev sahibi çıkmamı istiyor|6098:351,6098:310
Kira artış oranı ne kadar|6098:344
Dükkanımı devretmek istiyorum mal sahibi izin vermiyor|6098:323
Kocam beni darp etti|4721:162,5237:86
Çekişmeli boşanma nasıl açılır|4721:166
Nişan bozuldu yüzükleri geri istiyorum|4721:122
Çocuğumun babası nafaka ödemiyor|2004:344,4721:182,4721:327
Eşimden tazminat alabilir miyim boşanırken|4721:174
Çocuğu yurt dışına götürmek istiyor izin vermiyorum|4721:336,4721:323
Dedemin mirasından pay alamadım|4721:505,4721:560,4721:495,4721:642
Mirası reddetmek için kaç gün var|4721:606
Veraset ilamı nereden alınır|4721:598
Komşumun ağacı manzaramı kapatıyor|4721:737,4721:740
Yola çıkışım yok komşu geçmeme izin vermiyor|4721:747
Ürün kusurlu çıktı para iadesi istiyorum|6502:11
Bayi arızalı arabayı değiştirmiyor|6502:11,6098:227
Cayma hakkım kaç gün|6502:48
Banka kredisinde kefilim beni icraya verdiler|6098:586,6098:583
Ödünç verdiğim parayı inkar ediyor|6098:386,6100:200
İcraya itiraz süresi kaç gün|2004:62
İhaleyle satılan evim için ne yapabilirim|2004:134
Tebligat bana ulaşmadı haberim yoktu icra kesinleşmiş|2004:65
Duruşmaya avukatım gelmedi dava düşer mi|6100:150
Davadan vazgeçmek istiyorum|6100:307,6100:311
Hakimi değiştirebilir miyim|6100:36
Şirket ortağı hesap vermiyor|6102:614,6102:437
Belediyeye dava açma süresi kaç gün|2577:7
`.trim().split('\n').map((line) => line.split('|'));
// Hukuki konusu olmayan veya kanun metni sistemde bulunmayan sorular: ilgisiz madde verilmemeli.
const unrelated = `
Merhaba nasılsın
Bana bir şiir yaz
Noblerai neler yapabilir
Dilekçe nasıl yazılır
Avukat tutmam gerekiyor mu
Trafik cezası geldi nasıl itiraz ederim
Ehliyetime el konuldu ne yapmalıyım
Apartman yöneticisini nasıl değiştiririz
Aidat borcum var ne olur
Emekli maaşım kesildi
SGK borcumu taksitlendirebilir miyim
Vergi borcum var ne yapabilirim
Pasaportumu kaybettim
Telefon numaramı değiştirmek istiyorum
Adresimi nasıl değiştiririm
Şirket adını değiştirmek istiyorum
Bankadan kredi çekmek istiyorum
Arabamın ekran camı kırıldı kasko öder mi
Telefonumun ekranı kırıldı
Toplantı notlarını paylaştım
Müvekkilin dosyasına belge ekledim nasıl görürüm
Uzaklaştırma kararı nasıl alınır
Eşime uzaklaştırma kararı aldırmak istiyorum
Avukatlık ücreti ne kadar
Noterden vekaletname nasıl çıkarılır
Marka başvurusu nasıl yapılır
Öğretmen tayin istedi
Memur izin hakkı kaç gün
Polis memuru olmak istiyorum
Kamulaştırma bedeli az bulundu
Yurtdışına çıkış yasağım var mı
Askerlik tecili nasıl yapılır
Vatandaşlık başvurum reddedildi
Kira sözleşmesi örneği ver
İş sözleşmesi hazırla
Çocuğuma isim koymak istiyorum
Takvime duruşma ekle
Yargıtay kararı nasıl aranır
Site yönetimi havuzu kapattı
Patent başvurusu yapmak istiyorum
Çek defteri almak istiyorum
Mahkeme ne zaman açılır
Adli tatil ne zaman başlar
Telefon rehberimi yedeklemek istiyorum
Kapı kolum kırıldı
Babamın doğum günü için mesaj yaz
Arabamı satmak istiyorum
Evlenmek istiyorum
Ev almak istiyorum nelere dikkat etmeliyim
Ürün fotoğraflarını siteye nasıl koyarım
Çocuğum okula gitmek istemiyor
Adımı ekranda yanlış yazıyor
Maaş hesabımı başka bankaya taşımak istiyorum
Şirketim için web sitesi yaptırmak istiyorum
Köpeğimi yurt dışına götürebilir miyim
Komşumla kahve içtik
Görüntülü duruşma nasıl yapılır
Kredi kartı borcumu kapatmak istiyorum
Mahkemenin adresi nerede
Takip edilmesi gereken işleri listele
Dosyadaki tanık isimlerini yaz
Tatil rezervasyonu yapmak istiyorum
Video konferans bağlantısını paylaş
Otel önerir misin
Şifremi unuttum
Lexlieu hesabıma giremiyorum
Hesabımı nasıl silerim
Belgeyi müvekkille paylaş
Maaş bordrosu örneği
Numaramı nereden değiştiririm
Kimlik kartımı yenilemek istiyorum
Evimin dekorasyonu için öneri ver
Duruşma listesini görmek istiyorum
Müvekkilimin adresini ekleyemedim
Kedim hasta
Mesajlarım neden gelmiyor
İcra dosyamı sisteme nasıl eklerim
Ofisimi taşıdım adresi güncelle
Yeni işyeri açıyorum hangi belgeler lazım
Avukat stajı ne kadar sürer
Müvekkile borç ver
Mahkemeler hafta sonu açık mı
Belgeyi kelime kelime çevir
`.trim().split('\n');
const given = async (question: string) => (await lawContext(question)).law.map(({ title }) => title.split(/ — | \(kopya/u)[0]);

describe('gündelik dille sorulan sorularda kanun metni', () => {
  it('sorunun maddelerinden en az biri verilir', async () => {
    const missed: string[] = [];
    for (const [question, wanted = ''] of asked) {
      const law = await given(question);
      const labels = await Promise.all(wanted.split(',').filter(Boolean).map(async (key) => (await readArticle(...(key.split(':') as [string, string])))!.label));
      if (labels.length ? !labels.some((label) => law.includes(label)) : law.length) missed.push(question + ' → ' + law.join(', '));
    }
    expect(missed).toEqual([]);
  }, 30_000);
  it('ilgisiz soruda madde verilmez', async () => {
    const wrong: string[] = [];
    for (const question of unrelated) { const law = await given(question); if (law.length) wrong.push(question + ' → ' + law.join(', ')); }
    expect(wrong).toEqual([]);
  }, 30_000);
  it('hesap çalınmasında eşya hırsızlığı maddesi verilmez', async () => {
    const law = await given('Instagram şifremi çaldılar, hangi suç oluşur ve nereye başvururum?');
    expect(law).toEqual(expect.arrayContaining(['TCK m. 243', 'TCK m. 244', 'CMK m. 158']));
    expect(law.some((title) => /TCK m\. 14[1-5]$/u.test(title))).toBe(false);
    // Bu suçlar şikâyete bağlı değildir; altı aylık şikâyet süresi yanıta taşınmaz.
    expect(law).not.toContain('TCK m. 73');
  });
  it('hazır kira artışı yanıtı yalnız zam sorularında çıkar', () => {
    const ready = asked.map(([question]) => question).filter((question) => localAnswer(question));
    expect(ready.filter((question) => !/kirayı|zam|artış/iu.test(question))).toEqual([]);
    expect(localAnswer('Ahmet on yıllık kiracı, çıkarabilir miyim?')).toBeNull();
  });
});
