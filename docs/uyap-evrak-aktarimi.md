# UYAP evrakını davaya alma

Dava detayında Belgeler sekmesindeki "UYAP'tan evrak al" düğmesi kullanıcıya iki yol sunar.

1. **Klasör izleme** (`components/tools/udf/folder-watch-dialog.tsx`, `lib/udf/folder-watch.ts`): Kullanıcı evrakı UYAP'tan kendisi indirir. Uygulama UYAP'a istek göndermez. Klasör izni Chrome ve Edge'de vardır.
2. **Chrome eklentisi** (`extensions/uyap`, `components/tools/udf/uyap-extension-dialog.tsx`): Kullanıcının açık UYAP oturumunda, açtığı dosyanın evrakını indirip Lexlieu sekmesine verir. Belgeyi davaya sayfa yükler; eklentide Lexlieu anahtarı yoktur.

## Eklentide korunması gereken kurallar

- UYAP'ın 8 Ekim 2026 duyurusu otomatik ve yoğun işlemde portal erişiminin kapatılabileceğini söyler. İstekler tek sıradadır, aralarında 4 saniye beklenir, günde en çok 150 istek gönderilir ve ilk portal hatasında aktarım durur. Bu sınırları gevşetmeyin.
- Aktarım yalnızca kullanıcının tıklamasıyla başlar. Arka planda tarama yoktur.
- Kullanıcı risk uyarısını onaylamadan eklentiye bağlanılmaz.
- Eklenti şifre, e-imza veya çerez okumaz.

## UYAP adresleri

`POST /list_dosya_evraklar.ajx {dosyaId, pageNumber}` ve `GET /download_document_brd.uyap?evrakId=&dosyaId=`. Resmî belge yoktur; adresler açık kaynaklı tialkan/TektikUYAP ve afsozer/tensip projelerinden öğrenildi, kod alınmadı. Portal değişirse eklenti çalışmayabilir. Yargıtay ve Danıştay dosyaları denenmedi.

## Eklentiyi güncelleme

`extensions/uyap` içinde değişiklikten sonra `manifest.json` sürümünü artırın ve `npx tsx scripts/pack-uyap-extension.ts` çalıştırın. Test, ZIP'in güncel olduğunu denetler. Alan adı değişirse `manifest.json` içindeki Lexlieu adresi de değişmelidir.
