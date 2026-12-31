# Lexlieu kaynak kodu

Bu klasör mevcut uygulamanın kaynaklarını içerir. İlgili kodu açmak için dosya bağlantılarını kullanabilirsiniz.

- [Tanıtım sayfası](app/page.tsx) ve [tasarımı](app/landing.css)
- [Menüler](components/layout/dashboard-sidebar.tsx), [erişim kuralları](middleware.ts) ve [Google dönüşü](app/auth/callback/route.ts)
- [Misafir çalışma alanı](components/guest/workspace.tsx) ve [kişisel araçlar](components/guest/personal.tsx)
- [Haber akışı](app/api/dashboard/news/stream/route.ts) ve Dilekçe Sihirbazı (artık [UDF Editörü](components/tools/udf-workspace.tsx) içinde)
- [Noblerai arayüzü](components/hukuk-ai/workspace.tsx), [belge ve sohbet bağlamı](lib/hukuk-ai/context.ts), [model seçimi](lib/hukuk-ai/providers.ts)
- [Misafir istekleri](app/api/visitor/noblerai/route.ts), [üye sohbetleri](app/api/hukuk-ai/workspace/route.ts) ve [Supabase sayaç ve kişisel sohbet tabloları](supabase/migrations/202612190001_noblerai_visitors.sql)
- [Önbellek ve güvenlik başlıkları](next.config.ts)

## Sohbet davranışı

Misafir sohbeti sayfa belleğinde tutulur. Üyelik bağlantısı yeni sekmede açılır. Girişten sonra ilk sekmeye dönüp “Sohbeti hesabıma kaydet” düğmesine basarak tamamlanmış soru ve cevaplar aktarılabilir. Belge dosyası aktarılmaz. Giriş yaptıktan sonraki sohbetler hesaba kaydedilir.

Misafir sayacı ağ adresinden gizli anahtarla üretilen bir tanımlayıcı kullanır. Aynı dış IP adresini paylaşan ziyaretçiler üç hakkı paylaşabilir. Sayaçta soru, yanıt, belge ve açık IP tutulmaz.

## Doğrulama

Web testleri için `npm run test:web`, üretim derlemesi için `node_modules/.bin/next build`, ardından tür kontrolü için `node_modules/.bin/tsc --noEmit` çalıştırılır. Gizli ortam dosyalarını paylaşmayın.

## Görevler ve Noblerai güncellemesi

- [Görev formu](app/%28dashboard%29/dashboard/tasks/page.tsx) yalnızca başlıkla kişisel görev açar. Dosya seçilirse mevcut dosya görev akışı kullanılır. [Kişisel görev servisi](app/api/dashboard/tasks/route.ts) oluşturma, bitirme ve yeniden açma işlemlerini oturumun sahibine bağlar.
- [Noblerai giriş tercihleri ve PDF düzenleyici](components/hukuk-ai/dialogs.tsx) ile [PDF çıktısı](lib/hukuk-ai/pdf.tsx) tarayıcıda çalışır.
- [Yedek bağlantı](lib/hukuk-ai/providers.ts) Gemini ardından yalnızca Cloudflare kullanır.
- [Görev testleri](tests/personal-tasks.test.ts) ve [model geçiş testleri](tests/hukuk-workspace.test.ts)

## Google bağlantısı kesildiğinde

Yazı tipleri [yerel dosyalardan](public/fonts/lexlieu) yüklenir. [Giriş ekranında](components/auth/login-role-switcher.tsx) şifre, mevcut hesap için e-posta bağlantısı ve misafir erişimi bulunur. Google oturumu açılamadığında bu yöntemler görünür kalır. E-posta teslimi posta hizmetine bağlıdır.

[Noblerai Worker](workers/noblerai/index.mjs) Cloudflare Workers AI üzerindeki @cf/google/gemma-4-26b-a4b-it (sohbet) ve @cf/openai/gpt-oss-120b (UDF Editörü düzeltmesi) modellerini kullanır. [Yapılandırma](workers/noblerai/wrangler.jsonc) AI bağlamasını tanımlar. Anahtar Cloudflare’da LEXLIEU_KEY ve Vercel Production ortamında NOBLERAI_WORKER_KEY adıyla gizli olarak saklanır. AI_FREE_VERIFIED değeri gemini,cloudflare olarak ayarlanır. Cloudflare hesap anahtarı gerekmez. Worker erişimi için sunucu anahtarını istemciye veya kaynak dosyalara yazmayın.

[Worker testleri](workers/noblerai/worker.test.mjs) için `node --test workers/noblerai/worker.test.mjs` çalıştırılır. [Gerçek bağlantı kontrolü](scripts/verify-cloudflare.ts) doğrulanmış sunucu ortamında `node --import tsx scripts/verify-cloudflare.ts` ile çalışır. Tek bir deneme sorusu gönderilir ve kayıtlı sohbetler okunmaz.

Yedek model yalnız izinli son metin sorusunu alır. Önceki sohbet, PDF veya belge ekleri gönderilmez. Kota tükendiğinde ücretli plana otomatik geçiş yapılmaz. Bu bağlantı Google ile kimlik doğrulamayı, e-posta hizmetini ya da Vercel altyapısını yedeklemez.

## Onay ve kesinti testleri

- Üye tercihi Supabase hesabındaki noblerai_v1 alanına yalnızca onay sonrasında yazılır. Değerin bulunmaması onay alınmadığı anlamına gelir. false değeri onay verildiğini ve yedek modelin kapalı kaldığını belirtir. Misafir tercihi tarayıcıya kaydedilir. [Tercih testleri](tests/noblerai-consent.test.ts)
- [Google kesinti testi](scripts/noblerai/outage.sh) üretim derlemesinden sonra `sh scripts/noblerai/outage.sh` ile çalıştırılır. Yerel sunucuda Google ağ istekleri engellenir. Gerçek misafir isteği başarılı olursa bir deneme hakkı kullanılır. Soru yanıtsız kalırsa test başarısız olur ve sayacın değişmediğini kontrol eder.
- Önceki Cloudflare-Bagla.command aracı doğrudan hesap anahtarı içindi. Worker kurulumunda kullanılmaz.

## Ücretsiz kota ve bot kontrolü

- Noblerai önce Gemini 3.5 Flash Lite kullanır. Yedek izni varsa ana model kullanılamadığında yalnız son anonim metin sorusu Cloudflare Workers AI'a gider. Belge, önceki mesajlar, reddedilmiş içerik ve kısmi yanıtlar aktarılmaz. İki sağlayıcı da kota hatası verirse işlem durur.
- UDF Editörü'ndeki metin düzeltmeleri doğrudan Cloudflare Workers AI'a gider. Kişisel bilgiler önce tarayıcıda etiketlenir. Bu işlemde Gemini kullanılmaz.
- Tarife sağlayıcı hesaplarında belirlenir. AI_FREE_VERIFIED bir izin listesidir ve fatura denetimi yapmaz. Google AI Studio Free tier ve Cloudflare Workers Free korunmalıdır.
- Giriş, davetli kayıt, şifre sıfırlama, e-posta bağlantısı ve Noblerai soru işlemleri Turnstile kullanır. NEXT_PUBLIC_TURNSTILE_SITE_KEY istemciye açıktır. TURNSTILE_SECRET_KEY yalnız sunucuda bulunur. Üretimde eksik anahtar, farklı alan adı ve farklı işlem reddedilir. Alan adı değişirse widget ve lib/security/bot-check.ts birlikte güncellenir.
- workers/tour/deploy.sh yalnız listelenen tanıtım görsellerini dağıtır. Sürüm yolunu değiştirirken components/guest/tour-image.tsx ile eşleştirin. Ana ekran görüntüsü Vercel'de kalır. Bu kurulum alan adının tamamı için Cloudflare WAF sağlamaz.
