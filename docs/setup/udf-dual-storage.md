# UDF çift kayıt geçişi

Varsayılan akış mevcut Supabase kayıt işlevini kullanır. Bu dalda otomatik şema değişikliği ve zamanlanmış görev yoktur. Kaynak taslaklar ve sürümler saklanır. Çift kayıt süresince iki kopya birlikte alan kaplar.

## Sunucu ayarları

- `LEXLIEU_UDF_DATABASE_URL` yalnızca ayrı uygulama hesabına ait PostgreSQL bağlantı adresidir. Kullanıcı ve parola URL kurallarına göre kodlanır. Bağlantı adresine sorgu parametresi eklenmez. Yönetici hesabı kullanılmaz.
- `LEXLIEU_UDF_CA_PEM` gerektiğinde havuzun doğrulanmış kök sertifikasını içerir. TLS sertifika ve sunucu adı doğrulaması açık kalır.
- `LEXLIEU_UDF_DUAL=1` iki biçime tek işlemde kayıt yapar. İşlem başarısız olursa istemci yeniden deneyebilir. İkinci bir bağımsız yazma başlatılmaz.
- `LEXLIEU_UDF_READ=1` yalnızca çift yazma açıkken doğrulanan ikili kopyayı okur. İçerik farklıysa veya kopya güncel değilse kaynak kullanılır.
- `LEXLIEU_UDF_SYNC=1` sunucu tarafında syncBatch çağrısına izin verir. Bu ayar kendi başına işçi başlatmaz. Kapsam sunucuda doğrulanmış kullanıcı ve bürodan alınır.

## Etkinleştirme öncesi

1. Yeni yedek ile geri yüklemeyi, tüm kaynak ve hedef kayıtlarını, sahipleri, sürüm ilişkilerini ve görsel özetlerini doğrula. Uyumsuzlukta dur.
2. Sınırlı bağlantı hesabı yazıcı rolüne yalnız işlem içinde geçebilmeli. Gerçek havuzda TLS, oturum yalıtımı ve RLS testlerini tamamla. Tarayıcıya bağlantı adresi verilmez.
3. Geçmiş korumaları etkin kalmalı. Eski istemci yazmaları, çöp kutusu ve geri alma için değişiklik takibi ve kuyruk tüketimi ayrı doğrulanmalı. Son eşitleme ile etkinleştirme arasındaki farkı yeniden kontrol et.
4. Yayın ve özellik açılışı ayrı onay gerektirir. Çift yazma ve doğrulamalı okuma açılmadan önce büyük belgelerde zaman aşımı ve iş yükünü ölç.
5. Hata durumunda doğrulamalı okumayı, çift yazmayı ve eşitlemeyi durdur. Kuyruk ve yeni yazılar kontrol edilmeden eski yedeği geri yükleme. Kaynak kayıtları, tüm sürümleri ve geri dönüşten sonraki ilk kaydı doğrula. Kalıcı silme korumasını sürdür.

## Birincil paketli kayıt

Geçişten sonra public tabloları kimlik, sürüm, tarih, çöp durumu ve udfSha256 özetini saklar. İçerik ve görseller udf_local içindedir. Bu iki şemayı birlikte yedekleyin. Paketli kayıt için LEXLIEU_UDF_DUAL=1, bağlantı ve TLS ayarları kalıcı olarak gereklidir. READ anahtarı yalnız eski tam JSON satırlarını etkiler. Eski sürüme doğrudan dönmeyin. Önce güncel paketleri doğrulayarak JSON içeriklerini geri kurun. Eski yedeği doğrudan yüklemek son değişiklikleri kaybettirebilir.
