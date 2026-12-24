# Araç Sihirbazı

PDF araç seti: birleştirme, bölme, dönüştürme, işaretleme, sıkıştırma. Bütün işlemler kullanıcının tarayıcısında yapılır; dosya sunucuya gitmez.

- Rota: `/tools/arac-sihirbazi` (giriş: önce dosya seçilir, sonra o dosyayla çalışan araçlar çıkar) ve `/tools/arac-sihirbazi/<slug>` (araç)
- Bayrak: `NEXT_PUBLIC_FEATURE_ARAC_SIHIRBAZI=true`. Derlemede gömülür: değiştirince yeniden derlemek gerekir. Kapalıyken rota 404 döner, menü öğesi görünmez.
- Erişim: yalnızca büro üyeleri (`requireInternalOfficeUser()`)
- Kurallar ve mimari kararlar: [KURALLAR.md](./KURALLAR.md). Keşif bulguları: [KESIF.md](./KESIF.md).

## Mimari

Dört katman var ve bağımlılık tek yönlü. Arayüz motoru doğrudan çağırmaz, her PDF işi worker'dan geçer.

| Katman | Ne yapar | Bilmediği şey |
| --- | --- | --- |
| `engine/` | Saf fonksiyonlar: bayt girer, bayt çıkar. Yalnızca hata **kodu** üretir. | React, DOM, Türkçe metin |
| `worker/` | `engine/`'i Web Worker'da çalıştırır; ilerleme, iptal, zaman aşımı. | Arayüz |
| `hooks/` | Durum makinesi (`wizard-machine.ts`), dosya okuma, hata eşleme, cihaz sınırları, Belgeler'e kaydetme. | Görünüm |
| `ui/`, `tools/` | Kabuk ve araç başına seçenekler. | PDF ayrıntısı |

Akış: `idle → selecting → configuring → processing → done | error`. Geçersiz geçişler yok sayılır; çift tıklama ve geç gelen sonuç durumu bozamaz.

Tek kaynaklar:

- Kullanıcıya görünen metinler: `messages.ts` (kenar çubuğu ve belge satırı etiketi: `nav-item.ts`)
- Sayısal sınırlar: `engine/limits.ts`
- Araç listesi: `registry.ts`

Giriş sayfasında seçilen dosya araca bellekten geçer (`hooks/picked-files.ts`); sunucuya ya da tarayıcı deposuna yazılmaz, Araç Sihirbazı'ndan çıkınca bir dakika içinde unutulur. Dosyanın türünü `hooks/inspect-file.ts` içeriğine bakarak bulur. Dönüştürme araçlarında `registry.ts`'teki `output` alanı doldurulur; giriş sayfası "Word yap" yazısını oradan alır.

## Yeni araç nasıl eklenir

1. **Motor:** `engine/` altına saf fonksiyonu yazın, `worker/ops.ts`'e ekleyin. Uzun döngülerde `createCheckpoint` çağırın; ilerleme, iptal ve zaman aşımı buna dayanır.
2. **Metin:** `messages.ts` içinde `tools.<slug>` (ad, açıklama, eş anlamlılar) ve `options.<araç>` alanlarını doldurun.
3. **Kayıt:** `registry.ts`'e bir satır ekleyin (simge, kategori, dosya türü, dosya sayısı).
4. **Modül:** `tools/<slug>.tsx` dosyasında `ToolModule` tanımlayın (seçenekler, `validate`, `run`) ve `tools/index.ts`'e yükleyici satırını ekleyin.
5. **Test:** motoru `tests/arac-sihirbazi/` altında gerçek PDF ile sınayın. Sonra tarayıcıda 375 px, klavye ve parolalı/imzalı dosyayla deneyin.

## Dayanıklılık

- **Ölen ya da takılan worker:** 60 saniye hiç haber gelmezse işlem `TIMEOUT` ile düşer, worker kapatılır ve kullanıcıya "Yeniden dene" sunulur. Sonraki işlem yeni worker açar. Yüzdesi değişmeyen uzun işler ilerlemeyi 5 saniyede bir yineler.
- **Çöken araç:** rota sınırı (`error.tsx`) yalnızca araç alanını değiştirir, panel çalışmaya devam eder.
- **Kısıtlı cihaz:** telefon, tablet ya da `deviceMemory <= 4` ise bütün sınırlar yarıya iner ve sayfalar üçer üçer değil tek tek çizilir. Safari ve Firefox bellek bilgisini vermez; oradaki bilgisayarlar normal sayılır.
- **CSP:** `next.config.ts` içinde `worker-src 'self' blob:`. `blob:` OCR'ın iç worker'ı için gereklidir. `child-src` eklenmedi, çünkü sayfa çerçevelerini de kısıtlardı.

## Sınırlar

| | Normal | Kısıtlı cihaz |
| --- | --- | --- |
| Dosya başına | 100 MB | 50 MB |
| Dosya sayısı | 20 | 10 |
| Toplam | 200 MB | 100 MB |
| Sayfa | 1000 | 500 |
| Tek görsel ya da sayfa | 100 megapiksel | 50 megapiksel |

Bilinen sınırlar:

- Sayfa işlemleri form alanlarını, yer imlerini ve bağlantıları bozabilir. Kullanıcı işlemden önce uyarılır.
- E-imzalı belgede her değişiklik imzayı geçersiz kılar. Açık onay istenir.
- Orta ve Agresif sıkıştırma sayfayı resme çevirir; metin aranamaz olur.
- OCR yavaştır ve hata yapabilir. İlk kullanımda yaklaşık 6 MB iner; bağlantı çok yavaşsa zaman aşımına düşebilir.
- HEIC görseller desteklenmez.
- Parola Ekle AES-256 (R6) kullanır; Acrobat 9 ve öncesi açamaz. Aynı parola iki yazımla (NFC ve NFD) konur, çünkü Apple Önizleme Türkçe harfleri parçalı gönderir. Çıktı pdf.js ile açılmadan kullanıcıya verilmez.
- Belgeler'e en fazla 20 MB'lık PDF, JPG ve PNG kaydedilir; ZIP ve TXT yalnızca indirilir. Kaydetme, dosya sayfasının belge yükleme akışını (`/api/dashboard/cases/documents`) ve `case-documents-private-v1` bucket'ını kullanır.
- Noblerai'ye en fazla 10 MB ve 60 sayfa gönderilir.

## Kapsam dışı ve nedenleri

- **Word/Excel ↔ PDF:** tarayıcıda güvenilir yapılamaz; sunucu ya da ücretli servis ister.
- **PDF/A dönüşümü:** gerçek uyum garanti edilemez, "PDF/A" demek yanlış beyan olur.
- **Parola kırma:** yapılmaz. Yalnızca kullanıcının bildiği parola kaldırılır.
- **E-imza atma ve doğrulama:** ayrı ve düzenlemeye tabi bir iş. "İmza Ekle" yalnızca görsel basar.
- **Metin üreten yapay zekâ:** Noblerai'nin işi.

## Özelliği tamamen kaldırma

Geçici olarak kapatmak için bayrağı kaldırıp yeniden derlemek yeterlidir. Kalıcı kaldırma için:

Silinecekler: `app/(dashboard)/tools/arac-sihirbazi/`, `lib/arac-sihirbazi/`, `tests/arac-sihirbazi/`, `docs/arac-sihirbazi/`, `public/fonts/arac-sihirbazi/LiberationSans-Bold.ttf`.

Geri alınacak satırlar:

| Dosya | Ne |
| --- | --- |
| `components/layout/workspace-nav.ts` | `aracSihirbaziNavItems` import'u ve listedeki satırı |
| `components/dashboard/case-detail-workspace.tsx` | `DocumentToolLink` import'u ve belge satırındaki kullanımı |
| `components/hukuk-ai/workspace.tsx` | `takeNobleraiFile` import'u ve dosyayı alan kısım |
| `lib/page-routes.ts` | `/tools/arac-sihirbazi` girdisi ve desendeki `tools\/arac-sihirbazi` |
| `next.config.ts` | `env` bloğu. `worker-src` kuralı kalabilir, diğer worker'larla uyumludur. |
| `package.json`, `package-lock.json` | `pdf-lib` ve `@pdf-lib/fontkit` |

`app/globals.css` içindeki mobil alt menü ve asistan balonu düzeltmeleri bütün paneli ilgilendirir; geri alınmamalıdır.
