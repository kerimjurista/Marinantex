# FAZ D · Lexlieu belge depolama kararı

Kota aşımında ek ücret kabul edilmediğinden Lexlieu, Supabase Free üzerinde kalır. Yeni sağlayıcıya otomatik aktarım yoktur. Supabase, [ücretsiz planda ücret almadığını](https://supabase.com/docs/guides/platform/cost-control) belirtir. Kullanım sınırlarında hizmet kısıtlanabilir.

| Hizmet | Ücretsiz kullanım | Aşım riski |
| --- | --- | --- |
| [Cloudflare R2 Standard](https://developers.cloudflare.com/r2/pricing/) | Ayda 10 GB-ay, 1 milyon A ve 10 milyon B sınıfı işlem. İnternete veri çıkışı ücretsiz. | [R2 aboneliği](https://developers.cloudflare.com/r2/get-started/) kullanım üzerinden ücretlendirilir. [Workers ve Durable Objects sınırları](https://developers.cloudflare.com/billing/manage/spend-management/) R2'yi kapsamaz. |
| [Backblaze B2](https://www.backblaze.com/cloud-storage/pricing) | İlk 10 GB, aylık ortalama saklanan verinin üç katına kadar çıkış. | [Ödeme bilgisi vermeden başlama](https://www.backblaze.com/docs/cloud-storage-create-and-manage-groups) seçeneği var. Faturalandırma açık hesaplarda [günlük sınırlar](https://www.backblaze.com/docs/cloud-storage-data-caps-and-alerts) D sınıfı işlemleri kapsamıyor. |

## Uygulamanın sınırları

Yeni büro belgelerinde kişisel sınır 100 MiB, büro sınırı 250 MiB, ortak sınır 800 MiB. Bir bağlantı için 20 MiB yer ayrılır. Son yükleme bu sınırlara eşit olabilir. Sınır aşılırsa API 413, kullanım doğrulanamazsa 503 döndürür. İki durumda da imzalı yükleme bağlantısı verilmez.

Bu sayaç yalnızca yeni büro belgelerini kapsar. Noblerai kayıtları, diğer depolama alanları ve veri trafiği sağlayıcının ayrı kotalarını tüketebilir. Plan değişirse ücret koşulları yeniden kontrol edilmelidir.

## Doğrulama

`node_modules/.bin/vitest run tests/dashboard-cases-documents-route.test.ts tests/profile-storage.test.ts` komutu sentetik kayıtlarla çalışır. Bu testler uygulama davranışını doğrular. Sağlayıcıların gerçek kotaları tüketilmez.

## Appwrite Free bağlantısı

Yeni büro belgeleri yerel geliştirmede ve Vercel Production ortamında Frankfurt’taki özel Appwrite alanına yazılır. Dosya içeriği en çok beş adet 4 MiB parçaya ayrılır. Sunucu oturum, dosya yetkisi, yükleyen kişi, büro, süre ve boyutu doğrular. Tüm parçalar doğrulanmadan belge listede görünmez. Eski Supabase nesneleri ve satır içi belgeler kendi konumlarından okunur. Noblerai kayıtları bu değişikliğin dışındadır.

- [Appwrite Free](https://appwrite.io/pricing) kuruluş genelinde 2 GB depolama ve 5 GB trafik sunar. Kaynak sınırına ulaşıldığında proje dondurulabilir. Bir haftalık hareketsizlikte proje duraklatılabilir. Trafik kotası dolarsa indirmeler de etkilenebilir.
- Appwrite için uygulama sınırı 1600 MiB. Kişisel 100 MiB ve büro başına 250 MiB sınırları iki depodaki izlenen belgelerin toplamına uygulanır. Kota veya izin kontrolü başarısız olursa yeni yükleme başka sağlayıcıya aktarılmaz.
- Yalnız geliştirme sunucusu, Mac kullanıcısının evindeki `.config/lexlieu/appwrite.json` dosyasını okur. Dosya izni 0600 olmalıdır. Alanlar `project`, `bucket`, `key` ve `plan` olarak adlandırılır. Plan değeri `free` olmalıdır. Bu değer yerel bir beyandır. Gerçek plan konsoldan kontrol edilir. Anahtarı yenilerken yalnız `buckets.read`, `files.read`, `files.write` kapsamlarını kullanın. Anahtarı Git'e eklemeyin.
- Yerel denemelerde ayrı bir test veritabanı kullanın. Hazırlama ve tamamlama işlemleri Supabase’e belge üst verisi yazar. Vercel Production aynı JSON yapısını yalnız sunucuya açık hassas `LEXLIEU_APPWRITE_STORAGE` değişkeninden alır. Anahtar süresizse yetkileri düzenli olarak gözden geçirin. Geçersiz yapılandırmada yüklemeler durur. Preview ortamı üretim anahtarını kullanmaz.
