export interface Article {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  readTime: string;
  content: string;
}

export const ARTICLE_DATA: Article[] = [
  {
    id: 'procedural-discipline',
    category: 'Usul',
    title: 'Dava dosyasında prosedürel disiplin',
    subtitle: 'Takvim, süre ve delil akışını aynı tabloda yönetin.',
    readTime: '3 dk',
    content:
      '<p>Başarılı bir dava yönetimi, sadece hukuki argüman kalitesine değil; sürelerin, evrak akışının ve delil zincirinin temiz tutulmasına da bağlıdır.</p><p>Her yeni belge için tarih, kaynak, ilgili taraf ve sonraki iş adımını not etmek; savunma stratejisinin dağılmasını önler.</p><p>Özellikle istinaf ve temyiz öncesi, dosya özetini tek sayfalık bir operasyon notuna indirmek ekibin hızını belirgin biçimde artırır.</p>',
  },
  {
    id: 'client-communication',
    category: 'İletişim',
    title: 'Müvekkil ile beklenti yönetimi',
    subtitle: 'Belirsizliği azaltan iletişim, dava kalitesini de artırır.',
    readTime: '2 dk',
    content:
      '<p>Müvekkil ile yapılan iletişimde en sık sorun, hukuki sürecin hızı ile müvekkilin beklentisi arasındaki farktan doğar.</p><p>Bu nedenle her görüşmede üç başlık sabit kalmalıdır: bugün ne oldu, bir sonraki adım ne, riskler nasıl değişti.</p><p>Kısa ama düzenli durum güncellemeleri, son dakika paniğini ve gereksiz tekrar yazışmalarını azaltır.</p>',
  },
  {
    id: 'evidence-hygiene',
    category: 'Delil',
    title: 'Delil hijyeni ve versiyon takibi',
    subtitle: 'Aynı belgenin farklı kopyaları yerine tek doğru kaynak kullanın.',
    readTime: '4 dk',
    content:
      '<p>Delil seti büyüdükçe en kritik risklerden biri, ekip içinde aynı belgenin farklı versiyonlarının dolaşmaya başlamasıdır.</p><p>Her dosya için tek bir kanonik adlandırma, sabit referans kodu ve değişiklik geçmişi tutulmalıdır.</p><p>Bu disiplin sadece incelemeyi kolaylaştırmaz; aynı zamanda mahkemeye sunulacak anlatının tutarlılığını da korur.</p>',
  },
];
