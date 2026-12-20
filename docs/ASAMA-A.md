# Lexlieu • Aşama A • 20 Aralık 2026

[Canlı uygulamada](https://lexlieu.vercel.app/) geçmiş yükleme, profil tercihleri, Noblerai düzeni ve geçici doğrulama aralığı yayımlandı. Kalan değişiklikler Vercel önizlemesinde. Önizleme, gerçek hesap ve harici model anahtarı olmadan misafir akışını denemek için hazırlandı. Oturum ve model gerektiren testler için ayrı test altyapısı gerekir. Canlı veritabanında kayıt değişikliği veya migration yapılmadı.

## Bulgular

| No | Durum | Değişen dosyalar | Nasıl doğrulandı |
|---|---|---|---|
| 1, 2 | düzeltildi | lib/petition-wizard/{engine,types}.ts, components/tools/petition-drafting-wizard.tsx, app/api/petition-wizard/generate/route.ts | Kronoloji varken özet atılıyordu. Motor testi ve önizlemede tarayıcıdan TXT indirme ile konu, özet, tarihsiz cümle doğrulandı. Boş özette İleri pasif. Sunucuya gerçek belge gönderilmedi. |
| 3, 4 | kısmen | lib/date.ts, dashboard altındaki tasks, cases, calendar sayfaları ve API, components/dashboard/{calendar-workspace,live-dashboard}.tsx, components/guest/{data,workspace}.tsx | İstanbul gününü yerel saate ikinci kez dönüştürmek UTC ortamında bir önceki günü veriyordu. 20–24 Aralık ve gece sınırı iki saat diliminde geçti. Gerçek hesapta yeni dosya, görev veya not oluşturulmadı. |
| 67 | düzeltildi | components/dashboard/live-dashboard.tsx, lib/date.ts | 19 Aralık 21.30 UTC anında iki tarayıcıda Seçili Gün, Bugünün ajandası ve takvim vurgusu 20 Aralık Pazar. Açık panelde gün değişimi odakta ve 30 saniyede bir kontrol ediliyor. |
| 71 | düzeltildi | components/dashboard/calendar-workspace.tsx, lib/date.ts | Tatil için saat yerine Tüm gün ve Google bağlantısında 20270101/20270102 doğrulandı. Harici takvime yazılmadı. |
| 43, 61 | kısmen | lib/hukuk-ai/challenge.ts, components/hukuk-ai/workspace.tsx, app/api/{visitor/noblerai,hukuk-ai/workspace}/route.ts | Canlıda Noblerai kutusu yok ve kayıt kutusu var. 27 Aralık 2026 saat 15.30 Türkiye sınırında iki sunucu yolu da doğrulamasız isteği testte reddetti. Sonrasında kutu yalnız etkileşim gerektiğinde görünür. Soru hata sonrası geri yüklenir. Cloudflare panelindeki widget modu bağımsız doğrulanmadı. |
| 62 | düzeltildi | components/tools/hukuk-ai-chat.tsx, components/hukuk-ai/answer.tsx, lib/hukuk-ai/markdown.ts | İki arayüzde aynı Markdown işleyicisi çalışıyor. Kalın yazı, ham HTML ve uzak görsel engeli test edildi. |
| 63 | kısmen | app/api/hukuk-ai/chat/route.ts, lib/hukuk-ai/{context,rate.server}.ts, components/tools/hukuk-ai-chat.tsx | Eski bağımsız uç 410 döndürüyor. Yüzen sohbet aynı çalışma alanını kullanıyor. Kota ve iptal denetlendi. Sistem istemi sahte atıf ve talimat değiştirme girişimlerine karşı güncellendi. Gerçek modelin dayanıklılığı kanıtlanmadı. |
| 8, 9 | kısmen | lib/hukuk-ai/rate.server.ts, iki soru rotası, tests/ai-protection.test.ts | Aşağıdaki güvenlik notlarına bakın. Üretim hesabında uçtan uca yazma testi yok. |
| 78 | düzeltildi | app/(dashboard)/dashboard/profile/page.tsx, app/api/dashboard/profile/route.ts, tests/profile-access.test.ts | Rol düz metin. Rol ve büro değişikliği içeren PATCH 400 dönüyor ve sorgu başlamıyor. Mevcut veritabanı tetikleyicisi kullanıcı güncellemesini engelliyor. Yeni yetki verme yolu açılmadı. |
| 68 | düzeltildi | components/dashboard/calendar-workspace.tsx | Silme isteğinden önce onay denetimi kodda doğrulandı. Kalıcı geri alma eklenmedi. Canlı veri silinmedi. |
| 69, 37 | kısmen | lib/news/{live-stream,publication}.ts, dashboard/news/page.tsx | X isteği kaldırıldı. Sosyal alan adları, eski ve ileri tarihli Yeni rozetleri test edildi. Resmî kaynak kuralları eklendi. Her yayın elle sınıflandırılmadı. |
| 38 | kısmen | lib/news/live-stream.ts, dashboard/news/page.tsx | RSS bağlantısı korunuyor. Ana sayfa bağlantıları eleniyor. Etiket Detay oldu. Çözülemeyen Google Haberler bağlantısı aracı sayfada açılabilir. |
| 5, 6, 44 | kısmen | app/bilgi/page.tsx, components/auth/auth-cinematic-shell.tsx, components/hukuk-ai/dialogs.tsx | Taslak, alıcı grupları, silme yolu, örnek yasaklı veriler ve Türkçe [kanun bağlantısı](https://www.mevzuat.gov.tr/mevzuatmetin/1.5.6698.pdf). Uyum beyanı kaldırıldı. [Model koşulları](https://ai.google.dev/gemini-api/terms) ve sahip kararları ayrıca değerlendirilmeli. |
| 24, 25 | düzeltildi | app/page.tsx, app/icon.svg, public/tour/share.jpg | Başlık ve tanıtım Türkçe. Mevcut canonical, OG ve Twitter alanları korundu. Görsel 1200×630. Sosyal platform önbellekleri denenmedi. |
| 26 | düzeltildi | middleware.ts, lib/page-routes.ts, app/{robots.ts,sitemap.ts,not-found.tsx,sayfa-bulunamadi/page.tsx} | Önizlemede robots ve sitemap 200, bilinmeyen adres 404, oturumsuz profil API’si 401. Yeni sayfalar eklendiğinde rota listesi güncellenmeli. |
| 46 | düzeltildi | app altındaki layout.tsx dosyaları ve sayfa üst bilgileri | Tarayıcıda Takvim, Genel bakış, Görevler, Profil, Dilekçe ve Noblerai için farklı sekme adları görüldü. |
| 10 | kısmen | app/globals.css, components/dashboard/live-dashboard.tsx | Panel ve asistanın sabit renkleri için tema değişkenleri eklendi. Koyu tema açık kaldı. Her ekranın kontrastı doğrulanmadı. |

## Denetim sınırları

- Misafir sayacı ağ adresinden türetilen kodu kullanır. Aynı ağı paylaşanlar üç hakkı paylaşabilir. Veritabanında işlem kilidi var. Üye kotası ve dakika sınırı hai_reserve ile uygulanıyor. Önizlemede ek ağ sınırı dakikada 30 istek. Upstash yoksa veya erişilemezse ek sınır yalnız çalışan süreçte tutulur.
- Public şemasında 102 tablonun tamamında RLS etkin. 90 tabloda 228 politika görüldü. Bu sayılar tüm tabloların ve rollerin birbirinden doğru ayrıldığını kanıtlamaz. validate_workspace_membership tetikleyicisinin rol ve büro kontrolü salt okunur incelendi.
- Yerel son derlemede 326 tarayıcı JavaScript dosyası 17 gizli ortam değeriyle karşılaştırıldı. Eşleşme yok. NEXT_PUBLIC adları incelendi. Bu tarama sunucudaki tüm sırların ve harici sağlayıcıların denetimi değildir.
- Gemini aylık bütçe sınırı ve alarmı doğrulanmadı. Ücretli servis açılmadı. Önizlemenin model yanıtı üretmesi beklenmez.
- npm run lint uyarılarla geçti. npm run typecheck geçti. npm test UTC ve Europe/Istanbul ortamlarında ayrı ayrı 271 test geçti. API çalışma alanının test komutu yer tutucudur. npm run build yalnız üretim dışı yerel DATABASE_URL ile geçti. İlk doğrudan tsc çalıştırmasında eski geliştirme rota tipleri çakıştı. next typegen sonrası kök tsc --noEmit geçti.
- Tur görselleri için öncelik home, tasks, calendar ve cases. clients ve editor ekranlarında menü ve güncel araç çubuğu da karşılaştırılmalı. public/tour içindeki normal ve @2x çiftleri birlikte yenilenmeli. Ekran görüntüleri değiştirilmedi.

## TODO(sahibi)

1. Veri sorumlusunun kesin adı veya unvanı, adresi ve resmî başvuru kanalı nedir?
2. Hesap, sohbet, belge metni, günlük ve yedekler ne kadar saklanacak ve nasıl silinecek?
3. Her sağlayıcının işleme ülkeleri, sözleşmeleri, alıcıları ve geçerli aktarım dayanağı nedir?
4. Ücretsiz kullanım ve bütçe alarmlarını hangi hesap yönetecek?

## Önizleme kontrol listesi

1. Ana sayfayı ve bilinmeyen bir adresi açın. Sekme adlarını, 404 ve geri dönüşü kontrol edin.
2. Genel bakış, Görevler, Dosyalar ve Takvim arasında aynı kurgusal kaydı izleyin. Yılbaşında Tüm gün yazısını kontrol edin. Silmeyi iptal edin.
3. Sihirbazda konu, taraflar, özet ve tarihsiz olay girin. Daha fazla menüsünden metni indirin. Özeti silince İleri kapanmalı.
4. Profilde yazı boyutu ve gönderme tercihini değiştirin. Noblerai’yi yeniden açın. Koyu temada hızlı işlemler ve takvim metinlerini kontrol edin.
5. Haberlerde bağlantı ve tarih etiketlerine bakın. Gerçek hesap, ödeme, harici mesaj veya gerçek müvekkil verisi kullanmayın.

## İkinci kontrol • 20 Aralık

- No 3, 4, 67 için kurgusal yeni dosya, not ve gece yarısı görevleri 20–24 Aralık aralığında iki saat diliminde de geçti. Gerçek büroda yazma testi yapılmadı.
- No 37, 38, 69 için tarih veya makale bağlantısı vermeyen akış kaydı atlanıyor. Atom kaydında yayın tarihi güncelleme tarihinden önce geliyor.
- No 10 için koyu temada Genel bakış, Takvim, Dosyalar, Görevler, Profil ve Noblerai açıldı. Yatay sayfa taşması ve aynı ön/arka renkli görünür metin kontrolü geçti. Bu kontrol tam erişilebilirlik denetimi değildir.
- No 8, 9 için salt okunur incelemede kota işlemlerine doğrudan misafir/üye çalıştırma izni, herkese açık yapay zekâ satır politikası veya koşulsuz profil güncelleme politikası görülmedi. Tam rol matrisi, gerçek model çıktısı, harici alarm ayarları ve hukuki kararlar açık kalıyor.
- Aşama A son turunda iki saat diliminde ayrı ayrı 273 yerel test, lint, iki TypeScript kontrolü ve build geçti. Yerel çalışma alanında PR kapsamı dışındaki testler de var. Editörün mevcut React bağımlılık uyarısı sürüyor.
- Dağıtım öncesinde sunucuya NOBLERAI_UNLIMITED_USER_ID, PUBLIC_CONTACT_EMAIL, PUBLIC_GITHUB_URL ve PUBLIC_LINKEDIN_URL güvenli ortam ayarlarıyla sağlanmalı. İlki özel, diğerleri yalnız açıkça yayımlanacak iletişim alanlarıdır. Paylaşılan posta oturumu yapılandırma yoksa kapalıdır. Bu dal yayınlanmadı.
