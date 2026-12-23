# Araç Sihirbazı QA (Aşama 9)

Tarih: 22 Aralık 2026. Üretim derlemesi (bayrak açık), macOS, uygulama içi Chromium tarayıcı, giriş yapılmış büro hesabı.

**Sonuç: engelleyici hata yok.** Safari, Firefox, Edge, gerçek telefon ve sizin vereceğiniz gerçek parolalı/e-imzalı belgeler henüz denenmedi.

## Test belgeleri

```bash
npx tsx scripts/arac-sihirbazi/make-fixtures.ts <klasör>
```

Belgelerin hepsini betik üretir; gerçek kişi verisi yoktur. Parolalı örnek AES-256 ile şifrelenir. İmzalı örnek gerçek bir PKCS#7 imzası taşır, ama sertifikası sahtedir: nitelikli e-imza ya da UYAP çıktısı yerine geçmez.

## Araç × vaka

✓ = beklenen sonuç. — = araç için geçerli değil.

| Araç | Mutlu yol | Bozuk | 0 bayt | Sahte PDF | Parolalı | İmzalı | İptal |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PDF Birleştir | ✓ 8 sayfa | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ %0 |
| PDF Böl | ✓ 3 parça | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ %14 |
| Sayfa Çıkar | ✓ 2 sayfa | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ %0 |
| Sayfa Sil | ✓ 2 sayfa | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ %0 |
| Sayfa Düzenle | ✓ 3 sayfa, 90° | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ %0 |
| Görsel → PDF | ✓ 2 sayfa | ✓ | ✓ | ✓ | — | — | ✓ %0 |
| PDF → Görsel | ✓ 3 PNG | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ %20 |
| Metin Çıkar | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ %35 |
| Filigran | ✓ 3 sayfa | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ %85 |
| Sayfa Numarası | ✓ 3 sayfa | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ %73 |
| Metin Ekle | ✓ 3 sayfa | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ %0 |
| İmza Ekle | ✓ 3 sayfa | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ %0 |
| Sıkıştır | ✓ 3 sayfa | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ %20 |
| Belge Bilgileri | ✓ Türkçe başlık | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ %0 |
| Parola Kaldır | ✓ 3 sayfa | ✓ | ✓ | ✓ | — | — | ✓ %0 |

- **Bozuk, 0 bayt, sahte:** dosya satırında Türkçe hata çıkar, "Devam" kapalı kalır.
- **Parolalı:** "Bu PDF parola korumalı" mesajı ve Parola Kaldır bağlantısı. Bağlantı bu aşamada eklendi (aşağıda 1. bulgu); düzeltmeden sonra tarayıcıda PDF Böl üzerinden doğrulandı, kod bütün araçlarda ortaktır.
- **İmzalı:** uyarı görünür, onay verilmeden "İşlemi başlat" kapalıdır, onaydan sonra çıktı üretilir.
- **İptal:** yüzde, iptal anındaki ilerlemedir. Ekran ayarlara döner; ilerlemenin ortasında ölçülen iptallerde 35 ms'den kısa sürdü. %0 yazan satırlarda işlem o kadar hızlıydı ki iptal ilk adımda yakalandı.
- **375 px:** 15 aracın tamamı telefon boyutunda sonuca kadar çalıştırıldı, yatay taşma yok (8'i Aşama 8'de, 7'si bu aşamada).

## Özel belgeler

| Vaka | Sonuç |
| --- | --- |
| 300 sayfa → görsel (150 DPI) | ✓ 3 sn, 92 MB zip |
| 300 sayfa → metin | ✓ 0,2 sn |
| 300 sayfa, Orta sıkıştırma | ✓ 3,3 sn. Metin PDF'i büyüdüğü için araç orijinali önerir |
| Yatay/dikey, 5 farklı boyut: filigran, numara | ✓ her sayfada doğru yerde |
| Yoğun Türkçe metin | ✓ bütün harfler doğru |
| Taranmış belge, OCR kapalı | ✓ "içinde metin yok" ve OCR önerisi |
| Taranmış belge, OCR açık | ✓ 3,3 sn. Karışık `IıİiĞ` dizisinde harf hatası var, metin doğru |
| Form alanlı PDF: filigran, sayfa sil, birleştir | ✓ alanlar ve değerleri duruyor |
| A0 sayfa, 300 DPI | ✓ "bu çözünürlükte çok büyük" mesajı; 150 DPI çalışıyor |
| CMYK, progressive, şeffaf PNG, WebP, 50 MP | ✓ tek PDF'te 5 sayfa |
| HEIC | ✓ net mesajla reddedildi |
| `Müvekkil Şikayet Dilekçesi (son) #2.pdf` | ✓ çıktı adı ASCII |
| Yanlış parola | ✓ net mesaj |

## Çıktılar başka programlarda

Bütün PDF çıktıları iki bağımsız motorla açılıp çizildi: PDFKit (macOS Önizleme) ve Chromium 145'in PDF görüntüleyicisi (PDFium). Hepsi açıldı, sayfa sayıları doğru, boş ya da bozuk sayfa yok. Adobe Reader bu bilgisayarda kurulu değil, test edilemedi.

## Bellek

| Ölçüm | Tur 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| 300 sayfa → görsel, sekme süreci (MB) | 419 | 433 | 427 | 361 | 481 |
| Aynı, sayfanın JS belleği (MB) | 108 | 108 | 108 | 108 | 108 |
| 15 aracın hepsi, JS belleği (MB) | 22 | 18 | 18 | 24 | — |

Büyüme eğilimi yok; araçlardan çıkınca süreç 174–220 MB'a indi, serbest bırakılmayan `blob:` adresi kalmadı. DevTools Memory yerine `performance.memory` ve süreç belleği kullanıldı. Süreç, en olası aday olarak seçildi. İkinci ölçümün 5. turu başka bir denemeyle bölündüğü için yazılmadı.

## Tarayıcılar

| Tarayıcı | Durum |
| --- | --- |
| Chromium (uygulama içi) | Bütün matris |
| Chrome (masaüstü) | Test edilemedi: ayrı giriş ister. Motoru yukarıdakiyle aynı ailedendir |
| Safari (macOS) | Test edilemedi: giriş ve uzaktan kontrol izni ister |
| Safari (iOS) | Test edilemedi: Xcode lisansı onaylı değil |
| Firefox, Edge | Test edilemedi: kurulu değil |

## Regresyon

| Kontrol | Sonuç |
| --- | --- |
| Giriş / çıkış | Kısmen: girişsiz istek `/login`'e yönleniyor, giriş sayfası açılıyor. Giriş ve çıkış denenmedi (parola gerekir) |
| `/dashboard`, `/dashboard/clients` | ✓ |
| Dosya sayfasında belgeler | ✓ sekme ve "İndir" bağlantısı görünüyor. Yükleme ve açma Aşama 7'de denenmişti |
| Menüdeki Belgeler (`/editor`) | ✗ "Belgeler getirilemedi" (2. bulgu). Açma ve oluşturma bu yüzden denenemedi |
| Noblerai | ✓ soru gönderildi, 8 sn'de yanıt geldi |
| Mobil gezinme | ✓ alt menü ve çekmece |
| `/bilgi` ve KVKK bağlantıları | ✓ |
| First Load JS | 64 rotanın 35'i aynı, 28'i +1 kB (yuvarlama), 1'i +86 kB (3. bulgu). Bayrak açık ve kapalı derleme aynı |

## Bulgular

| # | Önem | Bulgu | Durum |
| --- | --- | --- | --- |
| 1 | Önemli | Parolalı dosyada "önce parolayı kaldırın" deniyor ama Parola Kaldır'a bağlantı yoktu | Düzeltildi (`ui/select-step.tsx`) |
| 2 | Önemli, özellik dışı | `/editor` belge listesi açılmıyor: sayfanın bağlandığı API sunucusuna yerelde ulaşılamıyor. Bu dal o sayfaya dokunmadı. Canlıda da olup olmadığı bilinmiyor | Açık |
| 3 | Önemli, özellik dışı | `/dashboard/cases/[id]` 128 → 214 kB. Commit edilmemiş belge yükleme değişikliği sayfaya Supabase istemcisini ekliyor; artış bu dalın o sayfaya bağlantı eklemesinden önceki derlemede de vardı | Açık |
| 4 | Küçük | Sıkıştırma dosyayı çok büyütünce "%18.513,7 daha büyük" gibi okunması zor bir oran yazıyor | Açık |
| 5 | Küçük | Renk profili olmayan CMYK görselde renkler biraz daha canlı çıkıyor | Açık |
| 6 | Küçük | Metin Çıkar ve PDF → Görsel belgeyi değiştirmediği hâlde imza onayı istiyor. K10 kuralı böyle; kural daraltılabilir | Karar gerekir |
| 7 | Küçük, özellik dışı | Noblerai kişi adı uyarısı "Türk Borçlar Kanununda" ifadesini isim sanıyor | Açık |

## Karşılıklı dönüştürme (23 Aralık 2026)

Üretim derlemesi, uygulama içi Chromium. Örnekler uydurmadır.

| Yön | Denenen | Sonuç |
| --- | --- | --- |
| Excel → PDF | Masraf tablosu (₺, tarih, yüzde, birleşik başlık, gizli sayfa), geniş sayfa, 10.000 satır (Node, 9,5 sn) | ✓ |
| UDF → PDF | UYAP yapısında örnek ve UDF editörünün yazdığı 11 dosya | ✓ |
| PDF → Word | Dilekçe, bilirkişi raporu, taranmış belge (OCR), 300 sayfa | ✓ macOS'un kendi dönüştürücüsü açtı; Microsoft Word'de denenmedi |
| PDF → UDF | Aynı belgeler | ✓ UDF editörünün okuyucusu ve doğrulayıcısı kabul etti. UYAP Doküman Editörü 5.4.21'de açıldı; madde numarasından sonraki sekme orada görülen farka göre düzeltildi |
| PDF → Excel | Çizgili, çizgisiz ve sayfaya bölünmüş tablolar | ✓ Microsoft Excel'de denenmedi |
| Word → UDF | Antetli dilekçe (yalnız ilk sayfada, yalnız devam sayfalarında), madde listesi, tablo, "Tam 18 nk" aralık, açılamayan görsel | ✓ UYAP Doküman Editörü 5.4.21'de açıldı; antet, girinti, tablo ve üst boşluk Word'dekiyle aynı. UYAP toplam sayfa sayısını basmıyor, kullanıcıya bildirilir |
| UDF → Word | UYAP yapısında örnek, Word → UDF çıktısı | ✓ macOS'un kendi dönüştürücüsü açtı; Microsoft Word'de denenmedi |

Yanlış tür, bozuk, parolalı, imzalı ve taranmış dosyalar açık mesaj verir. 375 px'te taşma, dört temada düşük kontrast yok.

Bu turda bulunup düzeltilenler: Calibri benzeri yazı tipinde bazı harflerin çizilmemesi (Word → PDF ve PDF Düzenle de etkileniyordu), "Belgeler'e kaydet"in uygulamanın tek istekli yükleme ucuyla çalışmaması, tablo tutarının yanındaki hücreye kayması, uzaktaki tek hücrenin Excel → PDF'i çökertmesi, yarım kalmış Excel sayfasının uyarısız atlanması, hata sırasında eski önizleme notunun kalması.
