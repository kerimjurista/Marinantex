# Lexlieu · Aşama C

Taslak inceleme sürümü. Canlı dağıtım, gerçek veriyle işlem veya migration yapılmadı. Doğrulamalar kurgusal kayıtlarla yapıldı.

## Testlerde bulunan sorunlar

CI'daki 37 hata içinde 12 embedding testi eksik ayarlardan, dört yönlendirici testi sahte sunucu adresi ve süre yuvarlamasından, bir güvenlik testi sabit tarihli kanıttan ve bir migration testi karışık satır sonlarından etkileniyordu. 16 RAG v3 testi kaynak konumu, cümle desteği, iddia denetimleri ve ikinci model çağrısındaki sağlayıcı kısıtından etkilendi. Üç atıf testi kaynak araması yapmayan sohbet yoluna giriyordu.

- Sunucuda alt saniye bekleme süresi korunuyor. Yanıt biçimi onarımında da sağlayıcı izin listesi iletiliyor. Kapalı Presidio bileşeni başlatılmıyor. SQL metni değişmedi. İki dosyanın satır sonları LF biçiminde doğrulanıyor.
- Python 3.12 ile 1.226 test geçti. Ek erişim işinde beş testin beklediği aktör bilgisi test uygulamasında eksikti. Zorunlu kimlik doğrulamayla 30 test geçti. Üretim erişim politikaları değişmedi.
- Lint, typecheck, kök TypeScript kontrolü ve build geçti. UTC ve Europe/Istanbul başına çalışma klasöründe 278, yalnız Git dosyalarında 273 web testi geçti. Klasörde PR dışı iki test dosyası var. Nest API test komutu örnek komut olduğu için test sayısına dahil edilmedi.

## Denetim sonuçları

| No | Durum | Değişen dosyalar veya incelenen alan | Nasıl doğrulandı |
|---|---|---|---|
| 27, 28, 29 | düzeltildi | components/ui/workspace-dialog.tsx, dashboard/{cases,clients,tasks}/page.tsx | Yerel tarayıcı ve önizlemede 900 px yüksekliğinde gelişmiş dosya penceresi, hatalı giriş, Esc ve görev penceresi denendi. Kapalı dosya eylemi ve mevcut toplu çubuk kodda kontrol edildi. |
| 31, 32 | kısmen | dashboard/tasks/page.tsx, app/api/dashboard/tasks/route.ts | Süre türü sütunu, başlık düzenleme ve onaylı silme eklendi. Kurgusal görev yenileme sonrası da silinmişti. Sunucuda oluşturan kişi ve dosya kapsamı kontrol ediliyor. Tarih gösterimi Türkçe. Yerel seçim penceresinin dili cihaz ayarına bağlı. |
| 33, 34 | kısmen | dashboard/{clients,invites,tasks}, components/guest | Türkçe giriş hataları ve aktif müvekkil etiketi eklendi. Açık dosya sayısı ayrı gösteriliyor. Tüm tarayıcı ve form kombinasyonları denenmedi. |
| 35, 53 | kısmen | calendar-workspace.tsx, calendar/holidays/route.ts, guest/data.ts, lib/date.ts | Gün adları Intl ile üretiliyor. 20 Temmuz ve 31 Ağustos dahil 43 gün test edildi. Resmî tatil servisi erişilemezse adli tatil korunuyor. Google Takvim için UTC ve gün sonu test edildi. Harici takvime kayıt yapılmadı. |
| 36, 39, 73, 74, 75 | kısmen | lib/news/{display,live-stream}.ts, dashboard/news | Tekrarlanan kurum ve cümle testleri geçti. Kaynak adları, anahtar kelimeler, h2 ve iskelet eklendi. Mevcut sunucu önbelleği korunuyor. Geçici kaynak hatası bir kez yeniden deneniyor. Yargıtay için Google Haberler RSS yanıtı 200 ve sıfır kayıt. Bildirim modu Yakında olarak işaretlendi. |
| 40, 41, 42 | kısmen | components/guest/personal.tsx, dashboard/invites, api/admin/invites | Kişisel alanda Ofisim bölümleri ve siteye özel Google arama etiketi eklendi. Kişisel kayıt bağlantısı büro daveti vermiyor. Yönetici rotasında tekil token üretimi mevcut. Gerçek davet gönderilmedi. |
| 45, 47, 48, 49, 59, 64 | kısmen | dashboard-sidebar, layout, assistant-bubble ve form bileşenleri | 390 px genişlikte menüden Davetler açıldı ve menü kapandı. Tema alanı sınırlandı. Logo, seçimler, işlem mesajları ve asistan etiketleri düzenlendi. Her ekran okuyucu ve sürükleme konumu denenmedi. |
| 19, 50 | kısmen | guest/workspace.tsx, lib/hukuk-ai/files.ts | Örnek belge listesine arama ve iki biçimde indirme eklendi. PDF ve DOCX metninde Türkçe karakterler doğrulandı. Çok sayfalı baskı ve gerçek büro dosyaları denenmedi. |
| 52 | düzeltildi | forgot-password-form.tsx, ilgili sayfa ve API | Matematik sorusu kaldırıldı. Turnstile ve sunucu hız sınırları korundu. Sağlayıcı sonucundan bağımsız genel mesaj veriliyor. Tarayıcıda form açıldı. Gerçek e-posta gönderilmedi. |
| 57 | kısmen | dashboard/{cases,clients} ve karşılık gelen API rotaları | İsteğe bağlı TC/VKN alanı gizlendi. Bu iki rotada yeni değer reddediliyor ve müvekkil listesindeki mevcut değer maskeleniyor. Algoritma kontrolü ve eski kayıtların şifrelenmesi yapılmadı. |
| 58, 60, 65 | yeniden üretilemedi | live-dashboard, signup, assistant-panel | Hedef yüzdesi bulunmadı. Kişisel kayıt sayfasında günlük 10 soru yazıyor. Yüzen hukuk sohbeti ortak Noblerai bileşenini kullanıyor. |
| 66 | kısmen | lib/hukuk-ai/context.ts | Süre sorularında HMK 317/2 ve 127 ayrımını kontrol etme yönergesi eklendi. Model kalitesi canlı çağrıyla ölçülmedi. |
| 76, 79 | kısmen | lib/portal/display-text.ts, portal ve dashboard bileşenleri | İç etiket yalnız başta gizleniyor. Kullanıcı alıntısı korunuyor. Mini takvimde sayılardan önce iskelet gösteriliyor. Tüm ekranlarda 0/0 yeniden üretilemedi. |
| 54, 55 | yapılmadı | Haberler ve performans | Gerçek hesapla Kaydet/Okundu kalıcılığı ve Lighthouse ölçümü yapılmadı. |

## Önizleme kontrolü

1. Genel bakışta Ctrl+K ve Esc deneyin. Mobilde menüden Davetler'e gidin.
2. Kurgusal dosya, görev ve duruşma oluşturup tarihleri takvimde kontrol edin.
3. Dilekçe sihirbazında altıncı adımda taslak oluşturun. Boş alanla devamı ve metin indirmeyi sınayın.
4. Belgelerde Türkçe bir sözcük arayıp PDF ve Word çıktılarını açın. Gerçek bilgi girmeyin.
5. Haberlerde kaynak ve tarihleri, koyu temada takvim ve profil okunabilirliğini kontrol edin.

## TODO(sahibi)

- TC/VKN saklamak gerçekten gerekli mi? Gerekliyse erişim kapsamı, saklama süresi ve şifreleme anahtarı yönetimi belirlenmeli.
- [Aşama A kararları](ASAMA-A.md) ile herkese açık iletişim ortam ayarları yayın öncesinde kontrol edilmeli. Hesap kotası istisnası ayrı bir sunucu ayarıdır.
