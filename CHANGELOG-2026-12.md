# Lexlieu — Aralık 2026 değişiklik kaydı

Dal: `codex/noblerai-launch` · Etiket: `v1.0-lansman` · Lansman: 22 Aralık 2026

Fazlar yapıldıkları sırayla listelenmiştir (FAZ 2, FAZ 3'ten sonra yapıldı).

| Faz | Commit | Özet |
|---|---|---|
| 1 | `60e81ae` | Hukuki metinler, marka birliği ve misafir kotası düzeltmeleri. |
| 1.5 | `9e9f695` | Geçici çıktılar takipten çıkarıldı, kurulum kaynakları korundu. |
| 1.5 | `7c81f32` | Doğrulanan DOCX düzen desteği ve kurulum bağlantısı kaydedildi. |
| 1.5 | `6575e24` | Kök uygulama lint kapsamına alındı, eski başlıklar geri yüklendi. |
| 1.5 | `670d2f4` | Senecea kapatıldı (eski rotalar 308 ile Noblerai'ye, `/api/senecea/*` 410); `DEPO-HARITASI.md` eklendi. |
| — | `37fcec5` | Lexlieu değişiklik ve kurulum notları (`LEXLIEU-DEGISIKLIKLER.md`). |
| 3 | `43e147f` | Noblerai: atıflar silinmez, etiketlenir ve resmî kaynaklara bağlanır; mod şemaları; Upstash yanıt vermezse 1 sn sınır ve bellek içi yedek sınır; iki otomatik yeniden deneme ve "Tekrar dene". |
| 2 | `c06b841` | `npm run build` DATABASE_URL olmadan da geçer; "Hata bildir" sağ altta; çok kolonlu düzen lg'den başlar; kenar çubuğu tercihi kalıcı; başlık hiyerarşisi ve adlandırma düzeltmeleri. |
| 4 | `f4251e0` | Misafir hakkı bitince üyelik çağrısı; sohbet silinmeden önce onay ve "Önce PDF olarak indir"; "Belgeye kaydet" düğmesi kaldırıldı. |
| 16 | bu commit | Bu kayıt dosyası; `.gitignore`'a `.env.production` eklendi. |

## Bilinen açık konular

- **Lint:** `npm run lint` 130 hata / 87 uyarı veriyor. Bilinen ve kabul edilmiş durum; ayrı bir fazda ele alınacak.
- **Doğrulanmış madde listesi dar:** Noblerai yalnız üç maddeyi "doğrulandı" olarak işaretleyebiliyor (TBK m. 344, HMK m. 317, Kabahatler K. m. 27). Diğer bütün atıflar "Doğrulanmadı" etiketiyle görünür. Genişletme FAZ 13'te; fazla çalışma ücreti zamanaşımı İş K. m. 32/son (5 yıl) olarak eşlenmeli, ek m. 3 değil.
- **Bozuk karakter:** Modelden ara sıra bozuk bir sözcük geliyor (örnek: Bengal harfleri karışmış "Tবুlanz"). Çıktı süzgeci yok.
- **Testler canlı Supabase'e yazabiliyor:** Yerel `.env.local` canlı Supabase'e bağlı. FAZ 3 uçtan uca testleri yaklaşık 25 misafir sayacı kaydı oluşturdu; FAZ 2 ve FAZ 4'te 0 kayıt.
- **Upstash:** Eski Redis adresi DNS'te yok. Kısa süreli sınırlar bellek içi yedeğe düşüyor; yeni veritabanı ve ortam değişkenleri yayın sırasında kontrol edilecek.
- **Ağ engeli:** Türk Telekom "Güvenli İnternet" filtresi `lexlieu.vercel.app` adresini engelliyor; bu filtreyi kullanan ziyaretçiler siteyi açamaz.
- **Lansman sonrasına bırakılanlar:** müvekkil detayında H1 hiyerarşisi; kullanılmayan `kaynak-ictihat-search-page.tsx` bileşeni; kenar çubuğu daraltma geçişindeki kısa açılıp kapanma; uygulama içi sohbet koruması tarayıcı geri tuşunu ve Ctrl+K komut paletini kapsamıyor.
