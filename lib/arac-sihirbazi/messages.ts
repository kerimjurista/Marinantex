import { ARAC_SIHIRBAZI_NAV_LABEL } from './nav-item';

// Araç Sihirbazı'nda kullanıcıya görünen tüm metinler bu dosyada toplanır.
// (Tek istisna kenar çubuğu etiketi: nav-item.ts, gerekçesi orada.)

const number = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });

/** 1536 -> "1,5 KB". Bayt sayısı kullanıcıya her yerde bu biçimde gösterilir. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${number.format(bytes / 1024)} KB`;
  return `${number.format(bytes / (1024 * 1024))} MB`;
}

const pages = (count: number) => `${count} sayfa`;

export const messages = {
  meta: {
    title: 'Araç Sihirbazı | Lexlieu',
    description: 'PDF dosyalarınızı tarayıcınızda birleştirin, bölün ve düzenleyin.',
  },
  page: {
    title: ARAC_SIHIRBAZI_NAV_LABEL,
    privacy: 'Dosyalarınız tarayıcınızdan çıkmıyor; işlem bilgisayarınızda yapılıyor.',
    privacyLink: 'Gizlilik bilgileri',
    toolTitle: (name: string) => `${name} | ${ARAC_SIHIRBAZI_NAV_LABEL} | Lexlieu`,
  },
  grid: {
    intro: 'PDF dosyalarınızı birleştirin, bölün, düzenleyin. Her işlem tarayıcınızda yapılır.',
    searchLabel: 'Araç ara',
    searchPlaceholder: 'Araç ara: böl, birleştir, filigran…',
    resultCount: (count: number) => (count === 0 ? 'Araç bulunamadı.' : `${count} araç listeleniyor.`),
    empty: 'Aradığınız araç bulunamadı. Başka bir sözcükle deneyin.',
    soon: 'Yakında',
    categories: {
      duzenle: 'Düzenle',
      donustur: 'Dönüştür',
      isaretle: 'İşaretle',
      optimize: 'Optimize et',
    },
  },
  tools: {
    'pdf-birlestir': {
      name: 'PDF Birleştir',
      description: 'Birden fazla PDF’i istediğiniz sırayla tek dosyada birleştirir.',
      synonyms: ['birleştir', 'birlestir', 'ekle', 'tek dosya', 'merge', 'combine'],
    },
    'pdf-bol': {
      name: 'PDF Böl',
      description: 'Bir PDF’i sayfa aralıklarına göre parçalara ayırır.',
      synonyms: ['böl', 'ayır', 'parçala', 'split'],
    },
    'sayfa-cikar': {
      name: 'Sayfa Çıkar',
      description: 'Seçtiğiniz sayfalardan yeni bir PDF oluşturur.',
      synonyms: ['çıkar', 'seç', 'sayfa al', 'extract'],
    },
    'sayfa-sil': {
      name: 'Sayfa Sil',
      description: 'İstemediğiniz sayfaları PDF’ten kaldırır.',
      synonyms: ['sil', 'kaldır', 'at', 'delete', 'remove'],
    },
    'sayfa-duzenle': {
      name: 'Sayfa Düzenle',
      description: 'Sayfaları yeniden sıralar, döndürür ve siler.',
      synonyms: ['düzenle', 'sırala', 'döndür', 'çevir', 'organize', 'rotate'],
    },
    'gorsel-pdf': {
      name: 'Görsel → PDF',
      description: 'JPG, PNG ve WebP görselleri PDF’e dönüştürür.',
      synonyms: ['görsel', 'resim', 'fotoğraf', 'jpg', 'png', 'image'],
    },
    'pdf-gorsel': {
      name: 'PDF → Görsel',
      description: 'PDF sayfalarını PNG veya JPG görsele dönüştürür.',
      synonyms: ['görsel', 'resim', 'jpg', 'png', 'image'],
    },
    filigran: {
      name: 'Filigran',
      description: 'Sayfalara metin veya görsel filigran basar.',
      synonyms: ['filigran', 'damga', 'gizli', 'taslak', 'watermark'],
    },
    'sayfa-numarasi': {
      name: 'Sayfa Numarası',
      description: 'Sayfalara numara ekler.',
      synonyms: ['numara', 'numaralandır', 'sayfa no', 'page number'],
    },
    'metin-ekle': {
      name: 'Metin ve Kaşe',
      description: 'Sayfaya serbest metin, tarih veya dosya numarası basar.',
      synonyms: ['metin', 'yazı', 'kaşe', 'tarih', 'dosya no', 'stamp'],
    },
    'imza-ekle': {
      name: 'İmza Ekle',
      description: 'Islak imzanızın görselini sayfaya yerleştirir.',
      synonyms: ['imza', 'ıslak imza', 'paraf', 'signature'],
    },
    sikistir: {
      name: 'Sıkıştır',
      description: 'PDF dosyasının boyutunu küçültür.',
      synonyms: ['sıkıştır', 'küçült', 'boyut', 'compress'],
    },
    'belge-bilgileri': {
      name: 'Belge Bilgileri',
      description: 'Başlık, yazar ve konu bilgilerini düzenler ya da temizler.',
      synonyms: ['bilgi', 'metadata', 'yazar', 'başlık', 'üst veri'],
    },
    'metin-cikar': {
      name: 'Metin Çıkar',
      description: 'PDF’teki metni düz metin olarak alır.',
      synonyms: ['metin', 'yazı', 'txt', 'kopyala', 'text'],
    },
    'parola-kaldir': {
      name: 'Parola Kaldır',
      description: 'Parolasını bildiğiniz bir PDF’in korumasını kaldırır.',
      synonyms: ['parola', 'şifre', 'kilit', 'password'],
    },
  },
  wizard: {
    back: 'Araçlara dön',
    steps: ['Dosya seç', 'Ayarla', 'İşle', 'Sonuç'] as const,
    stepsLabel: 'İşlem adımları',
    stepDone: '(tamamlandı)',
    stepStatus: (current: number, total: number, name: string) => `Adım ${current}/${total}: ${name}`,
    select: {
      heading: 'Dosya seçin',
      dropTitle: (multiple: boolean) => (multiple ? 'PDF dosyalarını buraya sürükleyin' : 'PDF dosyasını buraya sürükleyin'),
      dropTitleImage: 'Görselleri buraya sürükleyin',
      dropOr: 'ya da',
      choose: (multiple: boolean) => (multiple ? 'Dosyaları seçin' : 'Dosya seçin'),
      limits: (maxFiles: number, maxFile: number) =>
        maxFiles > 1 ? `En fazla ${maxFiles} dosya, dosya başına ${formatBytes(maxFile)}.` : `En fazla ${formatBytes(maxFile)}.`,
      checking: 'Kontrol ediliyor…',
      remove: (name: string) => `${name} dosyasını kaldır`,
      moveUp: (name: string) => `${name} dosyasını yukarı taşı`,
      moveDown: (name: string) => `${name} dosyasını aşağı taşı`,
      dragHandle: (name: string) => `${name} dosyasını sürükleyerek taşı`,
      orderHint: 'Birleştirme sırası listedeki sıradır. Okları kullanın ya da sürükleyin.',
      listLabel: 'Seçilen dosyalar',
      next: 'Devam',
      needMore: (min: number) => `Bu araç en az ${min} dosya ister.`,
      fixErrors: 'Hatalı dosyaları kaldırın.',
      tooManyPages: (total: number, max: number) =>
        `Dosyaların toplamı ${total} sayfa; bir işlemde en fazla ${max} sayfa olabilir. Bazılarını kaldırın.`,
      waitChecking: 'Dosyalar kontrol ediliyor.',
      added: (count: number) => `${count} dosya eklendi.`,
      removed: 'Dosya kaldırıldı.',
      moved: (position: number) => `Dosya ${position}. sıraya taşındı.`,
    },
    badges: {
      pages,
      encrypted: 'Parolalı',
      notEncrypted: 'Parola yok',
      signed: 'E-imzalı',
      notSigned: 'İmza yok',
      invalid: 'Kullanılamaz',
    },
    warnings: {
      signed: 'Bu belge elektronik imzalı. Üzerinde yapılacak değişiklik imzayı geçersiz kılar.',
      signedConsent: 'Anladım; imzanın geçersiz olacağını bilerek devam etmek istiyorum.',
      pageOps: 'Sayfa işlemleri form alanlarını, yer imlerini ve bağlantıları bozabilir. Orijinal dosyanız değişmez.',
    },
    configure: {
      heading: 'Ayarlar',
      previewHeading: 'Önizleme',
      previewFile: 'Önizlenecek dosya',
      previewLoading: 'Önizleme hazırlanıyor…',
      previewFailed: 'Önizleme gösterilemedi. İşlem yine de yapılabilir.',
      pageLabel: (page: number) => `Sayfa ${page}`,
      pageSelectedLabel: (page: number) => `Sayfa ${page}, seçili`,
      start: 'İşlemi başlat',
      backToFiles: 'Dosyalara dön',
      needConsent: 'Devam etmek için e-imza uyarısını onaylayın.',
      cancelled: 'İşlem iptal edildi. Ayarları değiştirip yeniden başlatabilirsiniz.',
    },
    process: {
      heading: 'İşleniyor',
      progressLabel: 'İşlem ilerlemesi',
      percent: (value: number) => `%${value}`,
      announce: (value: number) => `İşlem yüzde ${value} tamamlandı.`,
      cancel: 'İptal',
      keepOpen: 'İşlem bitene kadar bu sayfayı kapatmayın.',
    },
    result: {
      heading: 'Sonuç',
      ready: 'Dosyanız hazır.',
      fileName: 'Dosya adı',
      size: 'Boyut',
      pageCount: 'Sayfa sayısı',
      before: 'Önce',
      after: 'Sonra',
      comparison: 'Önce ve sonra',
      inputSummary: (files: number) => (files > 1 ? `${files} dosya` : '1 dosya'),
      download: 'İndir',
      newRun: 'Yeni işlem',
      saveToDocuments: 'Belgeler’e kaydet',
      saveSoon: 'Yakında',
      original: 'Orijinal dosyanız değişmedi.',
    },
    error: {
      heading: 'İşlem tamamlanamadı',
      retry: 'Ayarlara dön',
      restart: 'Baştan başla',
    },
  },
  options: {
    merge: {
      insertBlank: 'Dosyalar arasına boş sayfa ekle',
      insertBlankHint: 'Çift taraflı baskıda her dosya yeni bir yaprakta başlasın diye.',
      scaleToA4: 'Hepsini A4’e ölçekle',
      scaleToA4Hint: 'Sayfalar oranı bozulmadan A4’e sığdırılır. Kapalıyken her sayfa kendi boyutunda kalır.',
      needTwo: 'Birleştirmek için en az iki PDF seçin.',
      outputName: 'birlestirilmis',
    },
    extract: {
      label: 'Çıkarılacak sayfalar',
      placeholder: 'Örn. 1-5, 8, 11-',
      hint: (pageCount: number) => `Belge ${pageCount} sayfa. Virgülle ayırın; “11-” son sayfaya kadar demektir.`,
      summary: (count: number) => `${count} sayfa seçildi.`,
      outputName: 'cikarilan-sayfalar',
    },
    remove: {
      label: 'Silinecek sayfalar',
      placeholder: 'Örn. 2, 5-7',
      hint: (pageCount: number) => `Belge ${pageCount} sayfa. Virgülle ayırın; “11-” son sayfaya kadar demektir.`,
      summary: (count: number, pageCount: number) => `${count} sayfa silinecek, ${pageCount - count} sayfa kalacak.`,
      allSelected: 'Tüm sayfalar silinemez. En az bir sayfanın seçimini kaldırın.',
      outputName: 'sayfalari-silinmis',
    },
    picker: {
      label: 'Sayfa önizlemeleri',
      empty: 'Sayfa numaralarını yazın ya da aşağıdan sayfa seçin.',
      hint: 'Seçmek için sayfaya tıklayın. Shift ile tıklarsanız aradaki sayfalar da seçilir. Klavyede ok tuşları ve boşluk kullanılır.',
      selectAll: 'Tümünü seç',
      invert: 'Seçimi tersine çevir',
      page: (page: number) => `Sayfa ${page}`,
    },
    split: {
      modeLabel: 'Nasıl bölünsün?',
      modes: {
        ranges: 'Sayfa aralıklarına göre',
        everyN: 'Belirli sayıda sayfada bir',
        single: 'Her sayfa ayrı dosya',
      },
      rangesLabel: 'Sayfa aralıkları',
      rangesPlaceholder: 'Örn. 1-5, 6-12, 13-',
      rangesHint: (pageCount: number) => `Belge ${pageCount} sayfa. Virgülle ayrılan her aralık ayrı bir dosya olur.`,
      everyLabel: 'Her parçadaki sayfa sayısı',
      everyHint: (pageCount: number) => `Belge ${pageCount} sayfa. Son parça daha kısa olabilir.`,
      everyInvalid: 'Her parçada kaç sayfa olacağını yazın (1 veya daha büyük bir tam sayı).',
      notSplit: 'Bu ayarla belge bölünmüyor; tek parça oluşuyor. Ayarı değiştirin.',
      summary: (parts: number) => (parts === 1 ? 'Bir PDF oluşacak.' : `${parts} PDF oluşacak ve tek zip dosyasında inecek.`),
      manyParts: (parts: number) => `Bu ayarla ${parts} ayrı dosya oluşacak. İşlem uzun sürebilir.`,
      manyPartsConsent: (parts: number) => `Anladım; ${parts} dosya oluşturulsun.`,
      manyPartsNeeded: 'Devam etmek için parça sayısını onaylayın.',
      outputName: 'bolunmus',
      singleOutputName: 'bolum',
    },
    organize: {
      label: 'Sayfa düzeni',
      hint: 'Sıralamak için sayfayı sürükleyin ya da okları kullanın. Klavyede: ok tuşlarıyla gezin, Alt ile ok tuşuyla taşıyın, R ile döndürün, Delete ile silin.',
      rotateAll: 'Tümünü 90° döndür',
      undo: 'Geri al',
      moveBack: (page: number) => `Sayfa ${page}: öne taşı`,
      moveForward: (page: number) => `Sayfa ${page}: arkaya taşı`,
      rotate: (page: number) => `Sayfa ${page}: 90° döndür`,
      remove: (page: number) => `Sayfa ${page}: sil`,
      tile: (page: number, position: number, total: number, rotate: number) =>
        `Sayfa ${page}, sıra ${position}/${total}${rotate ? `, ${rotate}° döndürüldü` : ''}`,
      tileCaption: (page: number, rotate: number) => `Sayfa ${page}${rotate ? ` · ${rotate}°` : ''}`,
      summary: (count: number, pageCount: number) =>
        count === pageCount ? `${count} sayfa.` : `${count} sayfa kalacak, ${pageCount - count} sayfa silinecek.`,
      empty: 'Tüm sayfalar silinemez. “Geri al” ile en az bir sayfayı geri getirin.',
      unchanged: 'Henüz değişiklik yapmadınız.',
      moved: (page: number, position: number) => `Sayfa ${page}, ${position}. sıraya taşındı.`,
      rotated: (page: number, rotate: number) => `Sayfa ${page} döndürüldü; toplam ${rotate} derece.`,
      rotatedAll: 'Tüm sayfalar 90 derece döndürüldü.',
      removed: (page: number) => `Sayfa ${page} silindi.`,
      undone: 'Son değişiklik geri alındı.',
      outputName: 'duzenlenmis',
    },
  },
  errors: {
    ENCRYPTED: 'Bu PDF parola korumalı. Önce parolayı kaldırın.',
    WRONG_PASSWORD: 'Parola yanlış. Kontrol edip yeniden deneyin.',
    CORRUPT: 'Bu PDF bozuk ya da eksik görünüyor. Dosyayı yeniden indirip deneyin.',
    NOT_A_PDF: 'Bu dosya PDF değil. Yalnızca PDF dosyası seçin.',
    TOO_MANY_PAGES: (max: number, actual: number | null) =>
      actual
        ? `Bu işlem ${actual} sayfa içeriyor; bir işlemde en fazla ${max} sayfa olabilir. Daha az sayfayla deneyin.`
        : `Bir işlemde en fazla ${max} sayfa olabilir. Daha az sayfayla deneyin.`,
    TOO_LARGE: {
      fileCount: (max: number, actual: number) => `En fazla ${max} dosya seçebilirsiniz (seçilen: ${actual}). Bazılarını kaldırın.`,
      fileSize: (max: number, actual: number) =>
        `Bir dosya en fazla ${formatBytes(max)} olabilir (seçilen: ${formatBytes(actual)}). Daha küçük bir dosya seçin.`,
      totalSize: (max: number, actual: number) =>
        `Dosyaların toplamı en fazla ${formatBytes(max)} olabilir (seçilen: ${formatBytes(actual)}). Bazılarını kaldırın.`,
      archiveSize: (max: number) =>
        `Parçaların toplamı ${formatBytes(max)} sınırını aşıyor. Belgeyi daha az parçaya bölün.`,
      fallback: 'Dosya çok büyük. Daha küçük bir dosya seçin.',
    },
    INVALID_RANGE: {
      empty: 'Sayfa numaralarını yazın (örn. 1-5, 8, 11-).',
      syntax: 'Sayfa aralığı anlaşılamadı. Örnek yazım: 1-5, 8, 11-',
      zero: 'Sayfa numaraları 1’den başlar.',
      reversed: 'Aralığın başı sonundan büyük olamaz: 9-3 yerine 3-9 yazın.',
      outOfBounds: (pageCount: number | null) =>
        pageCount ? `Belge ${pageCount} sayfa; daha büyük bir sayfa numarası yazılamaz.` : 'Belgede olmayan bir sayfa numarası yazıldı.',
      fallback: 'Sayfa aralığını kontrol edin.',
    },
    EMPTY_RESULT: 'Bu işlem boş bir PDF üretirdi. En az bir sayfa bırakın.',
    NO_TEXT_LAYER: 'Bu belge taranmış görünüyor; içinde seçilebilir metin yok.',
    UNSUPPORTED_IMAGE: 'Bu görsel biçimi desteklenmiyor. JPG, PNG veya WebP kullanın.',
    SIGNED_DOCUMENT: 'Bu belge elektronik imzalı. Devam etmek için uyarıyı onaylayın.',
    OUT_OF_MEMORY: 'Tarayıcının belleği yetmedi. Daha az ya da daha küçük dosyayla deneyin.',
    ABORTED: 'İşlem iptal edildi.',
    INVALID_OPTIONS: 'Seçenekler geçersiz. Ayarları kontrol edip yeniden deneyin.',
    INTERNAL: 'Beklenmeyen bir sorun oluştu. Sayfayı yenileyip yeniden deneyin.',
    FILE_UNREADABLE: 'Dosya okunamadı. Dosyayı yeniden seçin.',
    fallback: 'İşlem tamamlanamadı. Yeniden deneyin.',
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
