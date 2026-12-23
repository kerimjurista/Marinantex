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
