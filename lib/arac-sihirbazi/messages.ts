// Araç Sihirbazı'nda kullanıcıya görünen tüm metinler bu dosyada toplanır.
export const messages = {
  meta: {
    title: 'Araç Sihirbazı | Lexlieu',
    description: 'PDF dosyalarınızı tarayıcınızda birleştirin, bölün ve düzenleyin.',
  },
  page: {
    title: 'Araç Sihirbazı',
    privacy: 'Dosyalarınız tarayıcınızdan çıkmıyor; işlem bilgisayarınızda yapılıyor.',
    privacyLink: 'Gizlilik bilgileri',
  },
  smoke: {
    heading: 'PDF zinciri duman testi',
    description:
      'Bu geçici sayfa, PDF araçlarının bu tarayıcıda çalıştığını doğrular: Türkçe karakterli bir PDF üretir, yeniden açar, ilk sayfasını çizer ve indirilebilir yapar.',
    sampleText: "İstanbul'da şuğlı öğe ÇARPİŞTI — IıİiĞŞçöü",
    run: 'Zinciri test et',
    running: 'Test çalışıyor…',
    stepCreate: 'İki sayfalık PDF üretiliyor…',
    stepFont: 'Türkçe yazı tipi gömülüyor…',
    stepOpen: 'PDF yeniden açılıyor…',
    stepRender: 'İlk sayfa çiziliyor…',
    pageCount: (count: number) => `Sayfa sayısı: ${count}`,
    readBack: 'PDF’ten geri okunan metin:',
    textMatches: 'Türkçe karakterler doğru okundu.',
    textMismatch: 'Geri okunan metin beklenenle aynı değil.',
    success: 'Zincir çalışıyor. PDF üretildi, açıldı ve çizildi.',
    error: 'Test tamamlanamadı. Sayfayı yenileyip yeniden deneyin.',
    download: 'PDF’i indir',
    previewLabel: 'Üretilen PDF’in ilk sayfası',
  },
} as const;
