# UYAP evrakını davaya alma

Dava detayında Belgeler sekmesindeki "UYAP'tan evrak al" düğmesi kullanıcıya iki yol sunar.

1. **Klasör izleme** (`components/tools/udf/folder-watch-dialog.tsx`, `lib/udf/folder-watch.ts`): Kullanıcı evrakı UYAP'tan kendisi indirir. Uygulama UYAP'a istek göndermez. Klasör izni Chrome ve Edge'de vardır.
2. **Chrome eklentisi** (`extensions/uyap`, `components/tools/udf/uyap-extension-dialog.tsx`): Kullanıcının açık UYAP oturumunda, açtığı dosyanın evrakını indirip Lexlieu sekmesine verir. Belgeyi davaya sayfa yükler; eklentide Lexlieu anahtarı yoktur.

Evrakın tarihi ve türü sırayla şuralardan alınır: kullanıcının girdiği bilgi, belge adı (eklenti UYAP listesindeki tarihi ve türü ada yazar), belgenin içi (`lib/dashboard/document-facts.ts`: e-imza zamanı, metindeki tarih, başlık). İçerik kullanıcının cihazında okunur. Sonuç `case_documents.metadata` içinde `found`, elle girilen `documentDate` ve `kind` alanlarında durur.

Misafir ve bireysel hesapta sunucu alanı yoktur; aynı pencereler evrakın yalnız metnini sekmedeki dosyaya yazar (`CaseStore`).

## Eklentide korunması gereken kurallar

- UYAP'ın 8 Ekim 2026 duyurusu otomatik ve yoğun işlemde portal erişiminin kapatılabileceğini söyler. İstekler tek sıradadır ve aralarında 4 saniye beklenir. Bir seferde en çok 20 evrak seçilir, günde en çok 60 istek gönderilir, başka dosyaya geçmeden 10 dakika beklenir. UYAP bir isteği reddederse eklenti o gün yeniden çalışmaz; oturumun kapanması ret sayılmaz. Sayılar bizim seçimimizdir, UYAP sınır yayımlamamıştır. Gevşetmeyin.
- Evrak listesi işaretsiz gelir, "tümünü seç" yoktur.
- İsteği insan kullanımı gibi gösteren gizleme (rastgele bekleme, kimlik değiştirme) eklenmez.
- Aktarım yalnızca kullanıcının tıklamasıyla başlar. Arka planda tarama yoktur.
- Kullanıcı risk uyarısını onaylamadan eklentiye bağlanılmaz.
- Eklenti şifre, e-imza veya çerez okumaz.

## UYAP adresleri

`POST /list_dosya_evraklar.ajx {dosyaId, pageNumber}` ve `GET /download_document_brd.uyap?evrakId=&dosyaId=`. Resmî belge yoktur; adresler açık kaynaklı tialkan/TektikUYAP ve afsozer/tensip projelerinden öğrenildi, kod alınmadı. Portal değişirse eklenti çalışmayabilir. Yargıtay ve Danıştay dosyaları denenmedi.

## Eklentiyi güncelleme

`extensions/uyap` içinde değişiklikten sonra `manifest.json` sürümünü artırın ve `npx tsx scripts/pack-uyap-extension.ts` çalıştırın. Test, ZIP'in güncel olduğunu denetler. Alan adı değişirse `manifest.json` içindeki Lexlieu adresi de değişmelidir.
