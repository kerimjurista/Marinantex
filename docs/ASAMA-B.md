# Lexlieu • Aşama B

Bulgular [taslak PR](https://github.com/kerimjurista/Marinantex/pull/1) kapsamında ele alındı. Bu çalışma ana dala birleştirilmedi. Canlı yayın, veritabanı yazımı ve migration yapılmadı. Aşama C başlamadı.

| No | Durum | Değişen dosyalar | Nasıl doğrulandı |
|---|---|---|---|
| 11 | düzeltildi | components/ui/command-palette.tsx | Ctrl+K paleti document.body içinde açılıyor. 1280×830 önizlemede pencere merkezi (640,415). Esc ile kapandı. |
| 12 | düzeltildi | components/dashboard/live-dashboard.tsx | Yeni başlık önizlemede bulundu. İlgili uyarılar da aynı terimleri kullanıyor. |
| 13 | düzeltildi | app/(dashboard)/dashboard/cases/page.tsx | Boş başlıkla Devam seçilince odak başlık alanına geçti. aria-invalid, aria-describedby ve canlı açıklama eklendi. |
| 14, 30 | düzeltildi | components/guest/{data,workspace}, components/dashboard/case-detail-workspace.tsx, dashboard/{tasks,cases}/page.tsx, lib/queries.ts | Kurgusal kayıtta benzersiz dosya kodu, müvekkil atanmadı ve boş durumlar denetlendi. Not, görev ve duruşma kısayolları aynı dosyayı seçti. Gerçek büro verisi oluşturulmadı. |
| 15 | düzeltildi | dashboard/cases/page.tsx | Hızlı not yalnız açık veya devam eden kaydı seçiyor. Açıkça verilen dosya kimliği yoksa ilk uygun kayıt kullanılıyor. Önizlemede hedeflenen dosya ile açıldı. |
| 16, 17, 18, 51 | düzeltildi | apps/web/components/editor/editor-unified.tsx, components/tools/petition-drafting-wizard.tsx | İşlem ve durum etiketleri Türkçeleştirildi. Biçimlendirme, yön ve başlık ikonları eklendi. Sil düğmesine satır kırma engeli kondu. Yenileme onayı uygulama içinde açıldı ve Vazgeç metni korudu. |
| 20 | düzeltildi | apps/web/components/editor/editor-unified.tsx | Önceki derlemede altıncı adımda ayrı /auth/me isteği bağlantı hatası verdi. Gömülü düzenleyicide gereksiz sorgu kaldırıldı. Önizlemede aynı altı adım, metin indirme ve yenileme penceresi konsol hatası olmadan geçti. |
| 21 | düzeltildi | components/guest/personal.tsx | Masraf, ücret ve tahsilat ayrı toplanıyor. Dosyaya bağlanan 1500.5 tutarı sayfa yenilendikten sonra 1.500,50 biçiminde göründü. Misafir kayıtları sekmeye özgü. |
| 22, 23 | düzeltildi | dashboard/clients/page.tsx, lib/theme/theme-presets.ts | Müvekkil kodu, dosya ve onay etiketleri, kullanılamayan mesaj düğmesi ile Yüksek kontrast etiketi düzeltildi. Ayarlar ekranındaki bazı eski yazım örnekleri güncel kaynakta zaten düzeltilmişti. |
| 70 | düzeltildi | dashboard/cases/page.tsx | Rozet ve tarih aynı updatedAt değerinin İstanbul gününü kullanıyor. Geçen 24 saat yerine takvim günü farkı hesaplanıyor. |
| 72 | kısmen | components/dashboard/calendar-workspace.tsx, app/api/dashboard/calendar/route.ts, components/guest/data.ts | Düzenleme panelinde dosya salt okunur gösteriliyor. Etkinlik durumu kaydedilebiliyor. Görev durumu mevcut işlemden geçiyor. Kurgusal durum değişimi testi geçti. Dosyalar arası taşıma yapılmıyor. Üretimde güncelleme denenmedi. |
| 77 | kısmen | dashboard/profile/page.tsx, app/api/dashboard/profile/route.ts | İstek sırasında iskelet ve sonrasında tek sunucu kotası kullanılıyor. Kota okunamazsa plan uydurulmuyor. Gerçek kullanıcıyla önizleme altyapısı yok. |

## Son kontrol

- Lint uyarısız geçti. Kök TypeScript, npm run typecheck, npm run build ve iki saat dilimindeki yerel 274 test geçti. PR kaynağından alınan bağımsız kopyada 269 test geçti. Yereldeki iki ek test dosyası bu değişikliklerin kapsamına girmedi.
- Vercel önizlemesinde kurgusal veriler kullanıldı. Hesap bağlantısı ve servis anahtarları önizlemeye eklenmedi. Profil API’si oturumsuz isteğe 401 döndürdü.
- GitHub’ın ayrı Python test çalışmasında 1189 test geçti ve 37 test başarısız oldu. Hatalar arasında eski RAG, yönlendirme, SQL manifesti ve güvenlik kanıtı testleri var. Bu dal backend, supabase veya GitHub iş akışı dosyalarını değiştirmiyor. Bu sonuçlar çözülmeden tüm depo için yeşil durum iddia edilemez.

## Elle deneyin

1. Genel bakışta Ctrl+K ile paleti açın ve Esc ile kapatın.
2. Dosyalarda başlığı boş bırakarak ilerleyin. Başlık hatasını gördükten sonra kurgusal bir dosya açın. Not, görev ve duruşma bağlantılarını kontrol edin.
3. Dilekçe sihirbazında altıncı adıma gidin. Taslağı iki kez oluşturun. İkinci işlemde Vazgeç ile önceki metni koruyun.
4. Zaman ve Tahsilat içinde örnek dosyaya masraf ekleyip sayfayı yenileyin. Ayrı toplamları kontrol edin.
5. Kayıtlı bir etkinlikte dosya adını ve durum seçeneklerini kontrol edin.
