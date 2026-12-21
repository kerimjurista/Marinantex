# Lexlieu ve Noblerai · 21 Aralık 2026

Çalışma dalı `codex/noblerai-launch`. Başlangıç `cef1e33`. Yalnız yerel değişiklikler. Üretim verisine, hesaplara, DNS'e ve Cloudflare ayarlarına dokunulmadı.

**Yayın engelleri** — Sayaç fonksiyonu kurulmadan soru akışı güvenli şekilde kapanır. Gerçek iki ayrı oturumla RLS doğrulaması ve hizmet sağlayıcı sınaması yapılmadı. Üretim güvenliği veya hukuki doğruluk garantisi verilmez.

Kısaltmalar yalnız dosyaları bulmayı kolaylaştırır. `W` = components/hukuk-ai/workspace.tsx, `A` = components/hukuk-ai/answer.tsx, `API` = app/api/hukuk-ai/workspace/route.ts ve app/api/visitor/noblerai/route.ts. Veri ve model modülleri lib/hukuk-ai altında. Hesap araçları components/settings/account-tools.tsx içinde. Birim testleri tests/noblerai-launch.test.ts, uç testleri tests/ai-protection.test.ts, ayar testleri tests/launch-privacy.test.ts içinde. “Derleme” yalnız kodun derlendiğini belirtir. “Tamam” yerel kapsamı ifade eder.

## Bölüm 1

| Hata | Durum | Dosya | Sonuç ve sınır |
|---|---|---|---|
|1|Tamam|guard.ts, providers.ts, API, A|İki ihtar, ileri tarih ve beş atıf kalıbı geçti. Bilinmeyen biçimler kaçabilir.|
|2|Tamam|guard.ts, laws.ts|Kira artışı regresyonu geçti.|
|3|Tamam|guard.ts|Beş yıl yanıtı gözden geçirildi. Karar numarası verilmez.|
|4|Kısmen|guard.ts, providers.ts|Kaynaksız istisna yasağı var. Döviz konusunda gerçek model denenmedi.|
|5|Kısmen|A, laws.ts|Yerel kesitler ile arama sonuçları ayrıldı. Kapsam iki madde.|
|6|Kısmen|review.ts, providers.ts, A|Uzun metin ve bölüm ayrımı geçti. Belge ve yedek modelde yapılandırılmış çıktı zorunlu değil.|
|7|Kısmen|A, laws.ts|Bağımsız listeden JuriSupra çıkarıldı. İki maddeye bağlantı var. Tüm kararlar için doğrudan bağlantı yok.|
|8|Tamam|context.ts, W|Kurum adları ve riskli aralık testleri geçti. İşarete tıklanınca metin seçilir.|
|9|Tamam|context.ts|E. ve K. örnekleri değişmeden geçti.|
|10|Kısmen|guard.ts, providers.ts|Belirli yazım hataları düzeltildi. Genel dil denetimi sınırlı.|
|11|Tamam|API, review.ts|Tam yanıt denetimden sonra gösterilir. İlk görünür metin gecikebilir.|
|12|Tamam|W, guard.ts|Marka testi geçti. Yüzen panel aynı sohbet bileşenini kullanıyor.|
|13|Kısmen|guard.ts, A|Yönlendirici ret örnekleri geçti. Konu tespiti kural tabanlı.|
|14|Tamam|workspace.css, W|1040 piksel için bölünmüş görünüm. Tarayıcı sonucu aşağıda.|
|15|Kısmen|API, W, guard.ts|İlk yanıtta kısa başlık, saat ve boş başlangıç önlemi. Eskiler topluca silinmedi.|
|16|Tamam|W|Yinelenen başlık kaldırıldı. Derleme.|
|17 ve G8|Tamam|W, dialogs.tsx|Ayrı ayar görünümü ve kapalı başlangıç tercihi. Saklama ve inceleme koşulları açıklanır.|
|G6|Kısmen|meter.server.ts, rate.server.ts, history.server.ts, limits.sql, profile/page.tsx|Yerel sayaç, 429 ve bütçe testleri geçti. Kalan plan hakkı başarılı sorulara göre hesaplanır. IP ve deneme sınırı daha önce dolabilir.|
|G7|Kısmen|challenge.ts, meter.server.ts, app/api/noblerai/challenge|Bayrak ve duraklatma testi geçti. Sunucu doğrulaması 30 dakikalık, kullanıcı ve ağa bağlı çerezle hatırlanır. Gerçek Turnstile denenmedi.|
|G9|Kısmen|API, tests/ai-protection.test.ts|Yabancı sohbet, müvekkil ve mevcut dosya, belge, görev erişim testleri geçti. Gerçek RLS rolleriyle tam matris yapılmadı.|
|18|Kısmen|context.ts, W, local-tools.ts|13 modda bağlam testi ve ayrı dosya testleri geçti. 65 gerçek model birleşimi çalıştırılmadı.|
|19|Kısmen|guard.ts, W|Chromium ile PDF, DOCX, TXT yeniden okuma, Türkçe, uyarı ve dosya adı geçti. Tüm sohbetlerde bütün kaynakların taşınması sınanmadı.|
|20|Tamam|API, guard.ts|Rol, talimat ve belge saldırısı örnekleri engellendi. Tüm olası metinleri kapsamaz.|
|21|Kısmen|API, W, db/noblerai/feedback.sql|Yanıt kimliği ve neden kodlandı. Uzak veritabanına yazılmadı.|
|22|Kısmen|W|Onay ve gecikmeli geri alma eklendi. Gerçek üyede silme yapılmadı.|

## Bölüm 2

| Fikir | Durum | Dosya | Sonuç ve sınır |
|---|---|---|---|
|1, 2, 3, 12|Tamam|guard.ts, context.ts, A, W|Bölüm 1'de yapıldı. Yukarıdaki testler geçerli.|
|4, 5, 6|Kısmen|guard.ts, API, meter.server.ts|Bölüm 1'de yapıldı. G6, G7 ve 13 sınırları geçerli.|
|7|Tamam|W, dashboard-sidebar.tsx|Beta ve kalıcı uyarı. Derleme.|
|8|Kısmen|issue-report.tsx, app/api/issue-report, reports.sql|Adres temizleme geçti. Üye gönderimi ve yönetici okuması üretimde denenmedi. Görsel içeriği elle kontrol edilmeli.|
|9|Kısmen|instrumentation.ts, mevcut app/api/health|Sunucu için sabit, içeriksiz hata olayı. Sentry teslimi ve istemci izleme doğrulanmadı.|
|10|Kısmen|lib/launch.ts, app/(auth)/actions.ts, signup/page.tsx|Mod testi geçti. OAuth ve doğrudan Supabase kaydına ayrıca sağlayıcı tarafında kural gerekir.|
|11|Tamam|app/page.tsx|Koruma açıklaması ve medya alanları. Derleme.|
|13|Kısmen|docs/noblerai-rag.md, laws.ts, API|Yerel TBK ve HMK kesit eşlemesi geçti. Tam kanun, karar dizini veya yalnız kaynağa bağlı üretim yok.|
|14|Kısmen|review.ts, W, API|Yalnız sabit konuları arama aracına geçiren test geçti. Sonuçlar araçta gösterilir. Sohbet kendisi karar aramaz.|
|15|Kısmen|A, W, laws.ts|İki madde için tıklanabilir kesit ve üzerine gelince açıklama. Tam metin kartı yok.|
|16|Kısmen|W, dashboard/tasks/page.tsx|Süre içeren yanıtta görev ekranına bağlantı. Tarihi kullanıcı belirler. Tek tıkla otomatik kayıt yok.|
|17|Kısmen|W, petition-drafting-wizard.tsx|Sihirbaza sekme içi aktarım ve Word indirme. Kalıcı belge deposuna kayıt yok.|
|18|Kısmen|A, review.ts|Yapılandırılmış yanıtlar dört bölümde. Serbest yanıtlar düz akışta kalır.|
|19|Kısmen|W|Üç hazır şablon. Büro şablonu ekleme yok.|
|20|Kısmen|W, API, weekly.sql|Yanlış numara bildirimi ve haftalık sorgu hazır. Gerçek rapor çalıştırılmadı.|
|21|Kısmen|W, local-tools.ts|Başlığa #etiket ve +dosyakodu ekleyerek filtreleme testi geçti. Gerçek dosya ilişkisi kurulmaz.|
|22|Tamam|A, W|Dört sekme ve bölümler. Panel açılışı Chromium'da geçti.|
|23|Kısmen|account-tools.tsx|Bağlı doğrulayıcıyı sınama ve diğer oturumları kapatma. Cihaz listesi, kayıt ve zorunlu MFA yok. Gerçek hesap kullanılmadı.|
|24|Kısmen|account-tools.tsx|Elle tetiklenen tarayıcı bildirimi. Planlı e-posta ve arka plan teslimi yok.|
|25|Kısmen|account-tools.tsx, lib/workspace-export.ts|Sekmedeki örnek veriler için ZIP ve CSV. Formül koruması geçti. Üye deposu dışa aktarılmıyor.|
|26|Kısmen|account-tools.tsx|Ayarlarda dört adım ve boş örnek alana veri ekleme. Otomatik ilk açılış yok.|
|27|Kısmen|app/manifest.ts, dashboard/layout.tsx|Mobil gezinme geçti. Cihaza kurulum denenmedi. Özel veriler çevrimdışı önbelleğe alınmaz.|
|28|Kısmen|dashboard/cases, clients, tasks sayfaları|İlk kayıt çağrıları. Dosya ve görev akışı geçti. Boş üye bürosu sınanmadı.|
|29|Tamam|dashboard-sidebar.tsx, theme-toggle.tsx|Açık kenar çubuğunda Görünüm menüsü ve kontrast etiketi. Derleme.|
|30|Tamam|command-palette.tsx|Genel aramadan Noblerai komutu. Derleme.|
|31|Kısmen|context.ts, local-tools.ts, W|İsim, numara, etiketli adres maskeleme ve önizleme. Orijinali geri koyma ertelendi. Maskeyi elle kontrol edin.|
|32|Ertelendi|docs/noblerai/32.md, local-tools.tsx|Örnek not elle karşılaştırmaya alınabilir. Yetkili dosya sohbeti yok.|
|33|Kısmen|local-tools.ts ve .tsx|İki metnin satır farkı, tekrarlar ve risk kelimeleri geçti. Sıra değişiklikleri sayılmaz.|
|34|Ertelendi|docs/noblerai/34.md|Rol matrisi ve denetim izi tasarlandı. Mevcut yetkiler değişmedi.|
|35|Kısmen|calendar-workspace.tsx, local-tools.ts|Kişisel içerik taşımayan ICS testi geçti. OAuth senkronu ve e-posta bağlantısı ertelendi.|
|36|Kısmen|guest/personal.tsx|Sekme verisinden PDF hesap özeti. Resmî belge ve ödeme hatırlatma yok.|
|37|Kısmen|local-tools.tsx|Yerel Türkçe ses varsa okuma. Gerçek ses sınanmadı. Dikte ertelendi.|
|38|Tamam|local-tools.tsx|Serif görünüm ve metin tabanlı yazdırma düzeni. Fiziksel baskı denenmedi.|

31–38 için ayrı tasarım notları docs/noblerai klasöründedir.

## Kabul ve varsayımlar

Son kod sürümünde lint, typecheck, ayrıca kök tsc --noEmit ve yerel üretim derlemesi geçti. Vitest'te aynı 327 test hem UTC hem Europe/Istanbul ortamında geçti. Buna çalışma dizininde önceden bulunan testler dahildir. Ayrı Nest test komutu henüz test çalıştırmıyor. Tarayıcı ve PGlite kontrolleri geçici yerel betiklerle çalıştırıldı.

- 1–5 ve 9 için örnek sorular ve sentetik bilgiler yerel kurallarda geçti. 6 için yerel PostgreSQL uyumlu PGlite üzerinde düşük test eşiğiyle kullanıcı ve ağ sınırı, bütçe uyarısı, durdurma ve yetki geri alma geçti. API taklidinde 429 kontrol edildi.
- 7 kısmen doğrulandı. İki kimlikli erişim testleri taklit veriyle yapıldı. Hata bildirimi tablosunda normal kullanıcı ve yönetici okuma farkı ile geri alma PGlite üzerinde geçti. Mevcut tüm Supabase politikalarının üretim doğrulaması yapılmadı.
- 8 için Markdown güvenlik testi geçti. Mevcut CSP next.config.ts içinde korundu. 10 için yüzen panelin aynı HukukAiChat bileşenini kullandığı doğrulandı. Ayrı uçtan uca test yapılmadı.
- Yerel Chromium çalışmasında misafir dosya formu, görev düzenleme ve silme, PDF ve DOCX indirme, mobil menü ve şifre kurtarma formu geçti. Noblerai yanıt ve Turnstile uçları tarayıcı testinde taklit edildi. 1040 pikselde soru alanı yaklaşık 479 piksel kaldı. Gerçek e-posta veya modele içerik gönderilmedi.
- Erişim hatası veya kota belirsizliğinde istek engellenir. Uygulama düzeyindeki sayaç, sağlayıcının faturasıyla uzlaştırılmaz. Kişisel veriyi tüm biçimlerde yakalama veya her model çıktısını doğrulama garantisi yoktur.

## Benim yapmam gerekenler

1. Yayından önce izole bir Supabase ortamında db/noblerai altındaki limits.sql, feedback.sql ve reports.sql dosyalarını inceleyip uygula. İki ayrı büroda sentetik hesaplarla erişimi dene. Yönetici okuması için yalnız yetkili kullanıcıya sunucu tarafında app_metadata.lexlieu_admin tanımla. weekly.sql yönetici sorgusudur. Geri dönüşte önce eski kodu geri getir. İlgili -down.sql dosyaları veriyi silmeden yetkiyi kaldırır veya alanı yeniden adlandırır. Tekrar kurarken arşiv sütunlarını ayrıca kontrol et.
2. NOBLERAI_ENABLED=false gönderimi kapatır. NOBLERAI_RPM ve NOBLERAI_RPD varsayılan 10 ve 200. NOBLERAI_MONTHLY_CENTS boş veya sıfırsa aylık tavan **kapalıdır**. Tavan için pozitif aylık değer ve üst maliyet tahminine dayalı pozitif NOBLERAI_REQUEST_CENTS gir. Yüzde 80 geçişinde günlük uyarısı yazılır. Ücret doğmaması için sağlayıcı hesabında ücretli kullanımı ayrıca kapalı tut.
3. NEXT_PUBLIC_TURNSTILE_SITE_KEY ve TURNSTILE_SECRET_KEY eşleşmesini kontrol et. TURNSTILE_ENABLED=true Noblerai kontrolünü hemen açar. Boş bırakılırsa Türkiye saatiyle 27 Aralık 2026 15.30'da döner. false kalıcı olarak durdurur. Giriş ve kayıt mevcut korumasını korur.
4. SIGNUP_MODE varsayılan open. invite veya closed için önce OAuth ve Supabase tarafında da yeni kullanıcı politikasını uygula. Sentry kullanılacaksa hesabı açıp sunucuda SENTRY_DSN tanımla. Deneme olayını kontrol et.
5. Google ve Microsoft için henüz OAuth anahtarı ekleme. docs/noblerai/35.md içindeki izin, geri dönüş ve iptal akışı tamamlanmalı. Tanıtım videosu ve kişisel bilgi içermeyen ekran görüntülerini ekle.
6. Yayın öncesi gerçek servisleri yalnız anonim örneklerle dene. Erişim ve maliyet kontrolleri doğrulanmadan kamuya açma.
