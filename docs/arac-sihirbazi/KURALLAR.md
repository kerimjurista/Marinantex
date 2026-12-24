# Araç Sihirbazı: kurallar, mimari kararlar, araç kataloğu

Kaynak: "Lexlieu — Araç Sihirbazı implementasyon promptu" (21 Aralık 2026), Bölüm A–D.
Bu dosya Araç Sihirbazı'nın her aşamasında geçerlidir. Keşif bulguları: [KESIF.md](./KESIF.md).

## Öncelik ve bu projeye uyarlama

1. **CLAUDE.md her zaman önce gelir.** Bu dosya ile CLAUDE.md çelişirse CLAUDE.md'ye uyulur ve kullanıcıya sorulur. Sohbette verilen aşama tanımı bu dosyadan önceliklidir.
2. **Dal:** `feat/arac-sihirbazi`, `main`'den değil **`codex/noblerai-launch`'tan** açıldı (kullanıcı kararı, 21.12.2026). FAZ 1–4 değişiklikleri korunur.
3. **Env:** `.env*` dosyalarına dokunulmaz (CLAUDE.md kural 8). Flag satırlarını kullanıcı ekler (KESIF.md → "Feature flag").
4. **Yeni kütüphane:** CLAUDE.md kural 4 gereği önce sorulur. K2'deki liste kullanıcının onayladığı listedir. Bunun dışında paket eklenmez.
5. **Commit:** `git add -A` yok, dosyalar tek tek eklenir (CLAUDE.md kural 7). Kaynağı bilinmeyen değişiklikler commit'e girmez (kural 12). Commit mesajı: `feat(arac-sihirbazi): <aşama adı>`.
6. **Push ve deploy yok.** Aşama 10'a kadar ve ayrı onay olmadan yapılmaz.
7. **Dosya silinmez** (CLAUDE.md kural 11).
8. **Lint:** Depo zaten 130 hata / 87 uyarı veriyor. Ölçüt "yeni hata yok"tur ve yeni dosyalar tek başına temiz olmalıdır. `next build` tip hatalarını atladığı için her aşamada `npx tsc --noEmit` de çalıştırılır.
9. **Yerleşim ve rota:** Aşama 0 sorularının cevabına göre kesinleşir (KESIF.md → "Sorular"). Öneri: `lib/arac-sihirbazi/` ve `/tools/arac-sihirbazi`.

## Aşama düzeni

| Aşama | Amaç | Biten iş |
| --- | --- | --- |
| 0 | Keşif ve güvenlik ağı | Stack raporu, dal, flag, dokunma listesi |
| 1 | Bağımlılıklar ve build sağlığı | pdf-lib + pdf.js kurulu, build yeşil, bundle ölçülmüş |
| 2 | Motor katmanı | UI'sız, test edilebilir pdfEngine + Web Worker |
| 3 | Sihirbaz kabuğu | Rota, araç ızgarası, 4 adımlı akış |
| 4 | Araç seti A | Birleştir, böl, sayfa çıkar/sil/sırala/döndür |
| 5 | Araç seti B | Görsel↔PDF, filigran, sayfa numarası, metin/kaşe/imza |
| 6 | Araç seti C | Sıkıştır, metadata, metin çıkar, parola kaldır |
| 7 | Entegrasyon | Sonucu Belgeler'e kaydet, Noblerai'ye aktar |
| 8 | Sertleştirme | Hata sözlüğü, limitler, mobil, erişilebilirlik, KVKK |
| 9 | QA | Bozuk/uç dosya matrisi, el testleri |
| 10 | Yayın | Preview → smoke test → flag aç → prod → geri alma planı |

Aşama 4, 5 ve 6 birbirinden bağımsızdır. Her aşama sonunda durulur, rapor verilir ve onay beklenir.

---

## Bölüm A: Değişmez kurallar

### Rol
Lexlieu kod tabanında kıdemli frontend mühendisi. Görev: panele "Araç Sihirbazı" adında, iLovePDF benzeri bir PDF araç seti eklemek. Uygulama canlıda ve kullanıcısı var. Hiçbir mevcut davranış bozulmayacak.

### 1. Bozmama sözleşmesi (en önemli kural)
- Varsayılan: **yalnızca yeni dosya oluşturmak.** Yeni kodun tamamı tek bir klasör ağacında toplanır.
- Mevcut dosyalardan yalnızca şu altısına dokunulabilir ve her birinde sadece **ekleme** yapılır (projedeki gerçek yollar için KESIF.md → "Dokunmayacaklarım"):
  1. `package.json`: bağımlılık eklemek için
  2. `next.config.ts`: webpack/transpile ayarı
  3. `tailwind.config.ts`: content yolu
  4. `middleware.ts`: yeni rotayı korumak
  5. `components/layout/workspace-nav.ts`: tek bir menü öğesi
  6. `.env.example`: feature flag satırı (bu projede kullanıcı ekler)
- Bu altısının dışında bir mevcut dosyayı değiştirmek **gerekiyorsa: DUR**, nedenini ve önerilen diff'i yaz, onay iste.
- Mevcut bir bileşen, tip, util, API route'u, veritabanı şeması, auth akışı veya global CSS **değiştirilmez**. Gerekeni yeni dosyada yeniden yaz ya da sarmala.
- Mevcut bağımlılıkların major sürümü yükseltilmez. Yeni paketler tam sürümle kurulur (`npm install --save-exact`). Lockfile silinmez, yeniden üretilmez.
- `git push --force`, `git reset --hard`, `rm -rf`, branch silme yok. `main`'e doğrudan commit yok.
- Mevcut testler silinmez, atlanmaz, beklentileri gevşetilmez.

### 2. Çalışma döngüsü (her aşamada aynı)
1. Aşamanın dokunacağı dosyaları listele. Yazmadan önce her birini oku.
2. Kodu yaz.
3. Doğrula: build + lint + `tsc --noEmit`.
4. Kabul kriterlerini tek tek kontrol et.
5. Tek commit: `feat(arac-sihirbazi): <aşama adı>`.
6. DUR ve rapor ver: yaptıklarım; oluşturulan/dokunulan dosyalar (tam yol ve neden); build + lint + tip kontrolü son satırları; her kabul kriteri için EVET/HAYIR; riskler ve varsayımlar; sonraki aşama için gereken karar veya bilgi. (CLAUDE.md'deki YAPILDI / YAPILAMADI / DEĞİŞEN DOSYALAR / KONTROL ET / SONRAKİ İÇİN NOT başlıkları da eklenir.)
7. Onay gelmeden sonraki aşamaya geçilmez.

### 3. Asla yapma
- Fiilen test edilmemiş bir özelliği "tamamlandı" diye raporlama.
- Kütüphanenin desteklemediği bir işi destekliyormuş gibi gösterme (gerçek sıkıştırma yapmayan "sıkıştır", çalışmayan "Word'e dönüştür"). Yapılamıyorsa araç listeden çıkar ya da "yakında" etiketiyle devre dışı kalır ve raporda açıkça yazılır.
- Placeholder, TODO, "sonra doldurulacak" bırakıp aşamayı kapatma.
- Kullanıcı dosyasını sunucuya, üçüncü parti servise, analytics'e veya log'a gönderme.
- `console.log` ile dosya adı, dosya içeriği veya sayfa metni yazdırma (KVKK). Bu projede toast shim'i `console.info` yazdığı için **toast kullanılmaz** (KESIF.md madde 11).
- Tahminle kütüphane API'si kullanma. Emin değilsen önce küçük bir deneme scripti yaz ve çalıştır.

### 4. Dil ve isimlendirme
- Kullanıcıya görünen tüm metinler Türkçe ve mevcut uygulamanın üslubuyla. Mevcut terimler korunur: "dosya", "müvekkil", "dilekçe", "duruşma".
- Kod içi isimler İngilizce: `mergePdf`, `splitPdf`, `PdfEngineError`.
- Rota ve araç slug'ları Türkçe-kebab: `arac-sihirbazi`, `pdf-birlestir`, `sayfa-numarasi`.
- Kullanıcıya görünen tüm metinler tek bir `messages.ts` dosyasında toplanır, JSX'e gömülmez.
- Hata mesajları teknik değil, eylem odaklı: "Bu PDF parola korumalı. Önce parolayı kaldırın."

### 5. Kalite eşiği
- Her etkileşim üç durumu da gösterir: yükleniyor, başarılı, hatalı.
- Her uzun işlem iptal edilebilir (`AbortController`) ve ilerleme yüzdesi gösterir.
- Her araç klavyeyle kullanılabilir. Odak sırası mantıklı, ilerleme `aria-live` ile duyurulur.
- Mobilde (375px) kullanılabilir.
- Hiçbir işlem ana thread'i 200 ms'den uzun bloklamaz.

---

## Bölüm B: Mimari kararlar (verilmiş, değiştirilemez)

**K1: %100 tarayıcı tarafı işleme.** Hiçbir kullanıcı dosyası sunucuya gitmez. API route, upload endpoint'i, geçici depolama, S3/Blob, harici PDF servisi yok. Gerekçe: KVKK ve müvekkil gizliliği, Vercel istek gövdesi ve fonksiyon süresi sınırları, sıfır depolama maliyeti. Bu kural UI'da da yazılı görünür. Tek istisna: Aşama 7'de kullanıcı sonucu kendisi "Belgeler'e kaydet" derse o dosya mevcut belge kayıt akışını kullanır. Bu açık bir kullanıcı eylemidir, otomatik değildir.

**K2: Kütüphaneler** (başkası eklenmez, sürümler sabit):
- `pdf-lib`: yazma, birleştirme, sayfa işlemleri, filigran, metin
- `pdfjs-dist`: okuma, önizleme (canvas), metin katmanı, parola tespiti. Projede `5.4.296` var, yükseltilmez
- `@pdf-lib/fontkit`: Türkçe karakter için TTF gömme (zorunlu, K7)
- `jszip`: çoklu çıktıyı zip olarak indirme. Projede `3.10.1` var
- `tesseract.js`: yalnızca OCR aracı, yalnızca o araç açılınca yüklenir. Projede `6.0.1` ve yerel `tur` verisi var

**K3: Dört katman, tek yönlü bağımlılık.**
- `engine/`: saf fonksiyonlar, `Uint8Array` girer, `Uint8Array` çıkar. React, DOM, window, i18n yok. Node'da test edilebilir.
- `worker/`: engine'i Web Worker'da çalıştıran mesaj köprüsü + ilerleme + iptal.
- `hooks/`: React tarafı. Durum makinesi, dosya seçimi, ilerleme, hata eşleme.
- `ui/`: bileşenler, iş mantığı içermez.
UI katmanı engine'i doğrudan import etmez, her zaman worker üzerinden çağırır.

**K4: Ağır iş ana thread'de çalışmaz.** pdf-lib ve pdf.js çağrıları Web Worker içinde yapılır, ana thread yalnızca önizleme çizer. Her işlem ilerleme (0–100) yayınlar ve `AbortController` ile iptal edilebilir.

**K5: Rota ve dosya yerleşimi.** Tek ağaç (projeye uyarlanmış hali KESIF.md'de). Mevcut bir rotanın üzerine yazılmaz.

**K6: Feature flag ve tembel yükleme.** `NEXT_PUBLIC_FEATURE_ARAC_SIHIRBAZI=true` olmadan menü öğesi görünmez ve rota 404 döner. Tüm ağır modüller `dynamic(() => import(...), { ssr: false })` ile yüklenir. Diğer sayfaların First Load JS boyutu **artmaz** (Aşama 1'de ölçülür, 10'da doğrulanır).

**K7: Türkçe karakter kuralı.** pdf-lib `StandardFonts` WinAnsi kullanır, ş/ğ/İ/ı kodlayamaz ("WinAnsi cannot encode"). Kullanıcı metni içeren her araçta (filigran, sayfa numarası, metin/kaşe):
- `pdfDoc.registerFontkit(fontkit)`
- `public/` altından açık lisanslı TTF gömülür (projede `public/fonts/LiberationSans-Regular.ttf`, OFL 1.1, onay bekliyor)
- `embedFont(bytes, { subset: true })`
- `StandardFonts` bu araçlarda kullanılmaz.
Kabul testi: `İstanbul'da şuğlı öğe ÇARPİŞTI — IıİiĞŞçöü` çıktıda doğru görünür.

**K8: Orijinal dosyaya dokunulmaz.** Her araç yeni dosya üretir, girdi baytları yerinde değiştirilmez. Çıktı adı `<islem>-<tarih>-<saat>.pdf`, ASCII'ye sadeleştirilmiş.

**K9: Dürüst çıktı bildirimi.** Kayıp **işlemden önce** söylenir: raster sıkıştırma metin katmanını ve aranabilirliği yok eder; sayfa işlemleri form alanlarını, yer imlerini, bağlantıları bozabilir; taranmış PDF'te metin katmanı yoktur, metin çıkarma boş döner.

**K10: E-imza koruma kuralı.** Dosyada dijital imza (`/Sig`, `/SigFlags`, AcroForm imza alanı) varsa araç çalışmadan önce "Bu belge elektronik imzalı. Üzerinde yapılacak değişiklik imzayı geçersiz kılar." uyarısı gösterilir ve açık onay alınır. Onay yoksa işlem yapılmaz.

**K11: Savunmacı sınırlar.** Varsayılan: dosya başına 100 MB, işlem başına 20 dosya, toplam 200 MB, 1000 sayfa. Sayılar tek bir `limits.ts` dosyasında durur. Sınır aşılınca arayüz çökmez, neyin aşıldığını Türkçe söyler.

**K12: Telemetri.** İstenirse yalnızca araç slug'ı, başarı/hata, hata kodu, sayfa sayısı aralığı. Dosya adı, boyut detayı, içerik, metin asla gönderilmez veya loglanmaz.

---

## Bölüm C: Araç kataloğu

| # | Araç (slug) | Ne yapar | Seçenekler | Kritik uç durum |
| --- | --- | --- | --- | --- |
| A1 | PDF Birleştir (`pdf-birlestir`) | 2+ PDF'i tek dosyada birleştirir | Sürükleyerek sıralama, boş sayfa ekleme | Farklı sayfa boyutları; 20+ dosyada bellek |
| A2 | PDF Böl (`pdf-bol`) | Tek PDF'i parçalara ayırır | Aralığa göre, her N sayfada, her sayfa ayrı | Çoklu çıktı → zip; `1-5,8,11-` sözdizimi |
| A3 | Sayfa Çıkar (`sayfa-cikar`) | Seçilen sayfaları yeni PDF yapar | Sayfa seçimi (önizlemeden tıklama) | Aralık dışı sayfa numarası |
| A4 | Sayfa Sil (`sayfa-sil`) | Seçilen sayfaları çıkarır | Çoklu seçim, tersini seç | Tüm sayfaları silme girişimi engellenir |
| A5 | Sayfa Düzenle (`sayfa-duzenle`) | Sıralar, döndürür, siler | 90/180/270 döndürme, sürükle-bırak | Mevcut `/Rotate` değerine eklemek, ezmemek |
| B1 | Görsel → PDF (`gorsel-pdf`) | JPG/PNG/WebP'yi PDF yapar | A4/Letter/orijinal, kenar boşluğu, yön, sıra | HEIC desteği yok → net mesaj; EXIF döndürme |
| B2 | PDF → Görsel (`pdf-gorsel`) | Sayfaları PNG/JPG yapar | DPI (72/150/300), sayfa aralığı | 300 DPI + 100 sayfa = bellek çöküşü; parti parti işle |
| B3 | Filigran (`filigran`) | Metin veya görsel filigran basar | Opaklık, açı, konum, boyut, sayfa aralığı | Türkçe karakter → K7 zorunlu |
| B4 | Sayfa Numarası (`sayfa-numarasi`) | Sayfa numarası ekler | Konum, başlangıç, "1/20" biçimi, ilk sayfayı atla | Yatay/dikey karışık belgede konum kayması |
| B5 | Metin ve Kaşe (`metin-ekle`) | Serbest metin, tarih, dosya no basar | Yazı boyutu, renk, konum (önizlemede sürükle) | Türkçe karakter; koordinat sistemi sol-alt başlangıçlı |
| B6 | İmza Ekle (`imza-ekle`) | Şeffaf PNG imzayı yerleştirir | Sayfa seçimi, boyut, konum | Islak imza görseli e-imza DEĞİLDİR; UI'da yazılır |
| C1 | Sıkıştır (`sikistir`) | Dosya boyutunu küçültür | Hafif (obje temizliği) / Orta / Agresif (raster) | Raster mod metni aranamaz yapar → K9 uyarısı |
| C2 | Belge Bilgileri (`belge-bilgileri`) | Başlık, yazar, konu düzenler; metadata temizler | Alanları düzenle veya hepsini sil | Boş bırakmak ile silmek farklı |
| C3 | Metin Çıkar (`metin-cikar`) | PDF'ten metni alır | Sayfa aralığı, .txt indir veya panoya kopyala | Taranmış PDF → boş sonuç → OCR önerisi |
| C4 | Parola Kaldır (`parola-kaldir`) | Kullanıcının bildiği parolayı kaldırır | Parola girişi | Parola yalnızca bellekte; asla loglanmaz/saklanmaz |

### Sonradan eklenenler (kullanıcı kararı, 22–23 Aralık 2026)
| Araç (slug) | Ne yapar | Bilinen sınır |
| --- | --- | --- |
| PDF Düzenle (`pdf-duzenle`), Word → PDF (`word-pdf`), Metin → PDF (`metin-pdf`) | Sayfaya yazı, çizim, resim ekler; .docx ve .txt dosyasını PDF yapar | .doc açılmaz |
| Excel → PDF (`excel-pdf`) | .xlsx dosyasını PDF yapar | Grafik ve koşullu biçimlendirme alınmaz |
| UDF → PDF (`udf-pdf`) | UYAP dosyasını PDF yapar | E-imza PDF'e geçmez |
| PDF → Word (`pdf-word`), PDF → UDF (`pdf-udf`) | PDF'i düzenlenebilir belgeye çevirir | Düzen, yazının yerinden çıkarılır; kullanıcı aslıyla karşılaştırmalıdır |
| Word → UDF (`word-udf`), UDF → Word (`udf-word`) | İki belge biçimini PDF'e uğramadan çevirir | Otomatik madde numaraları düz yazı olur; UDF'te birleşik hücre ve hücre rengi yoktur; e-imza geçmez |
| PDF → Excel (`pdf-excel`) | Tabloları Excel'e aktarır | OCR yok |
| Parola Ekle (`parola-ekle`) | PDF'i kullanıcının belirlediği parolayla kilitler (AES-256, PDF 2.0 standardı) | Unutulan parola kurtarılamaz; Acrobat 9 ve öncesi açamaz |

Bu kararla aşağıdaki ilk iki kapsam dışı maddesi ile "Parola koyma" maddesi geçersizdir. Parola ekleme yeni kütüphane getirmez: nesneleri `engine/lock.ts` tarayıcının WebCrypto'suyla şifreler. Dönüştürme yine tarayıcıda yapılır, sunucuya dosya gitmez.

### Kapsam dışı (menüde yer almaz, "yakında" diye de konmaz)
- **Word/Excel ↔ PDF:** Tarayıcıda güvenilir yapılamaz, sunucu veya ücretli servis ister.
- **PDF → düzenlenebilir Word:** Aynı sebep. Ayrıca sonuç kalitesi hukuki belgede risklidir.
- **PDF/A dönüşümü:** İstemci tarafı kütüphaneler gerçek PDF/A uyumunu garanti etmez. "PDF/A" demek yanlış beyan olur.
- **Parola koyma:** pdf-lib şifreleme desteklemez. Ya tamamen dışarıda kalır ya da Aşama 6'da araştırılıp raporlanır. Uydurma çözüm yazılmaz, yeni şifreleme kütüphanesi onaysız eklenmez.
- **Parola kırma / bilinmeyen parolayı kaldırma:** Yapılmaz, önerilmez.
- **E-imza atma veya doğrulama:** Ayrı ve düzenlemeye tabi bir iş.
- **İçerik üreten yapay zekâ:** Noblerai zaten var. Sihirbaz yalnızca dosya işler, metin üretmez.

---

## Bölüm D: Öngörülen hatalar ve önlemler

| Belirti | Sebep | Önlem | Aşama |
| --- | --- | --- | --- |
| `WinAnsi cannot encode` | StandardFonts Türkçe kodlayamıyor | fontkit + gömülü TTF zorunlu | K7, 1, 5 |
| `API version does not match Worker version` | pdfjs-dist ile public'teki worker kaymış | Sürümü şapkasız sabitle, worker'ı scriptle kopyala | 1 |
| `Promise.withResolvers is not a function` | Eski Safari / eski Node | Worker girişinde polyfill | 1 |
| `DOMMatrix is not defined`, `Module not found: canvas` | pdf.js sunucuda çalışıyor | `dynamic` + `ssr:false`, webpack alias `canvas:false` | 1 |
| Yerelde çalışıyor, canlıda önizleme gelmiyor | CSP worker/blob'u engelliyor | `worker-src 'self' blob:` | 8 |
| `detached ArrayBuffer` | pdf.js buffer sahipliğini alıyor | Baytları her zaman kopyalayarak ver | 2 |
| Sekme çöküyor (özellikle iPhone) | Yüksek DPI × çok sayfa, eş zamanlı canvas | Parti parti işle, canvas'ı bırak, cihaza göre limit | 5, 8 |
| Metin önizlemede başka, çıktıda başka yerde | PDF orijini sol altta, canvas sol üstte | Tek dönüşüm fonksiyonu + birim test | 5 |
| İkinci döndürmede sayfa ters dönüyor | Mevcut `/Rotate` eziliyor | Üzerine ekle, 360'a normalize et | 2, 4 |
| Telefon fotoğrafı yan yatıyor | EXIF yön bilgisi yok sayılıyor | `imageOrientation: 'from-image'` | 5 |
| Görsel gömmede beklenmedik hata | CMYK veya progressive JPEG | Tüm görselleri canvas'tan geçirip yeniden kodla | 5 |
| Sıkıştırınca dosya büyüyor | Dosya zaten optimize | Çıktı büyükse orijinali öner | 6 |
| "Belgede arama yapamıyorum" | Raster sıkıştırma metin katmanını sildi | İşlem öncesi uyarı + onay kutusu | K9, 6 |
| Metin çıkarma boş dönüyor | Taranmış belge | `NO_TEXT_LAYER` + OCR önerisi | 6 |
| Kurum portalından inen belge açılmıyor | Parolalı, imzalı veya kısmi indirilmiş | Önce `inspect()`, sonra net Türkçe teşhis | 2, 3 |
| İşlem sonrası e-imza geçersiz oldu | Uyarısız düzenleme | İmza alanı tespiti + açık onay | K10, 3 |
| Yeni rota giriş yapmadan açılıyor | Erişim kuralına eklenmedi | Aşama 3 kabul kriteri olarak test et | 3 |
| Yeni rota her durumda 404 | `lib/page-routes.ts` `knownPage` listesinde yok (bu projeye özel) | Rotayı listeye ekle (onaylı) | 1, 3 |
| Production'da stiller eksik | Tailwind content yeni klasörü kapsamıyor | Ağacı kapsanan bir yola koy | 1 |
| Diğer sayfalar yavaşladı | Ağır kütüphaneler ortak bundle'a girdi | `dynamic` import + her aşamada First Load JS ölçümü | 1, 10 |
| Flag'i açtım ama özellik görünmüyor | `NEXT_PUBLIC_*` build anında gömülür | Değişkeni değiştirince yeniden deploy | 10 |
| Arka arkaya işlemde bellek şişiyor | Object URL ve bayt referansları bırakılmıyor | `revokeObjectURL` + unmount temizliği | 3, 8 |
| İki çıktı veya iki kayıt | Çift tıklama, yarış durumu | Durum makinesi + buton kilidi | 3, 7 |
| UI sonsuza kadar "yükleniyor" | Worker'da yakalanmamış hata | Global `onerror` + 60 sn zaman aşımı | 2, 8 |
| İndirilen dosyanın adı bozuk | Dosya adında Türkçe/özel karakter | Çıktı adını ASCII'ye sadeleştir | K8 |
| `.txt` çıktısı Windows'ta bozuk | UTF-8 BOM yok | BOM ile yaz | 6 |
| Zip'ten 200 dosya çıkıyor | "Her sayfa ayrı" fark edilmedi | Önce parça sayısını söyle, onay al | 4 |
| Konsola dosya adı düştü (bu projeye özel) | Toast shim'i `console.info` yazıyor | Toast kullanma, satır içi `role="alert"`/`status` | 3, 8 |
| Mevcut paketler kırıldı | Major yükseltme veya lockfile yenilenmesi | `--save-exact`, lockfile'a dokunma | A |
| "Tamamlandı" deniyor, özellik çalışmıyor | Test edilmeden rapor | Kabul kriterleri + dur-rapor-onay döngüsü | A |

---

## Kapanış denetimi (Aşama 10'dan önce)

Çıktı: `docs/arac-sihirbazi/DENETIM.md`. Bulgular yumuşatılmaz.
1. Altı dosya dışında dokunulan mevcut dosyalar: `git diff --stat` ve her satırın gerekçesi.
2. Kalan TODO, FIXME, placeholder, boş catch, `console.log`: grep ile listele.
3. Registry'deki her araç: gerçek dosyayla test edildi mi? Edilmediyse "test edilmedi" yaz.
4. Bölüm D'deki her madde: önlem alındı mı, nerede? Alınmadıysa neden?
5. Kapsam dışı bir şey eklendi mi?
6. Kullanıcıya görünen tüm metinler `messages.ts`'te mi?
7. Özelliği tamamen kaldırmak için silinecek dosyalar ve geri alınacak satırlar → `README.md`.
8. Canlıya almanın en büyük üç riski ve her biri için tek cümlelik önlem.
