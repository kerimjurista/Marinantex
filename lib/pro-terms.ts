import { GRACE_DAYS, lira, PLANS, type Billing, type Plan, type Seller } from './pro';

/** Ön bilgilendirme ve üyelik sözleşmesi. Alıcının onayladığı metin olduğu gibi saklanır, sonraki değişiklikler eski sözleşmeyi değiştirmez. */
export function proTerms({ seller, buyer, plan, date }: { seller: Seller; buyer: (Billing & { email: string }) | null; plan: Plan; date: string }): { title: string; lines: string[] }[] {
  const { label, price, per } = PLANS[plan];
  return [
    { title: 'Taraflar', lines: [
      `Satıcı: ${seller.name}, ${seller.address}. Vergi bilgisi: ${seller.tax}. Telefon: ${seller.phone}. E-posta: ${seller.email}.`,
      buyer ? `Alıcı: ${buyer.company ? buyer.company + ', ' : ''}${buyer.name} ${buyer.surname}, ${buyer.address}, ${buyer.city}. Kimlik veya vergi no: ${buyer.tax}${buyer.office ? ', ' + buyer.office : ''}. Telefon: 0${buyer.phone}. E-posta: ${buyer.email}.` : 'Alıcı: fatura formunda bilgileri yazılan üye.',
    ] },
    { title: 'Konu', lines: ['Lexlieu Pro üyeliği. Üyelik, ödeme alındığı anda internet üzerinden açılır. Kapsamı Pro sayfasındaki karşılaştırma tablosunda yazar.'] },
    { title: 'Ücret ve ödeme', lines: [
      `${label} üyelik ${lira(price)}, KDV dahildir. Tutar ödeme günü ve sonra her ${per} aynı gün kayıtlı karttan çekilir.`,
      'Ödeme iyzico üzerinden alınır. Kart bilgisi Lexlieu’de saklanmaz.',
      `Yenileme ödemesi alınamazsa Pro hakları ${GRACE_DAYS} gün daha sürer, sonra üyelik ücretsiz hâline döner.`,
      'Fiyat değişirse mevcut üyeye önceden bildirilir. Üye kabul etmezse yeni fiyat uygulanmaz ve üyelik ödenmiş dönemin sonunda biter.',
    ] },
    { title: 'Süre ve bitirme', lines: [
      'Üyelik belirli bir süreyle sınırlı değildir. Üye, Pro sayfasındaki “Üyeliği bitir” düğmesiyle gerekçe göstermeden ve ceza ödemeden istediği an bitirebilir.',
      'Üye dilerse ödenmiş dönemin sonuna kadar kullanır, dilerse hemen bitirir. Hemen bitirirse kullanılmayan günlerin ücreti 15 gün içinde ödeme yaptığı karta iade edilir.',
      'Üyelik bitince siteler ve yazılar silinmez. Site ücretsiz hâliyle açık kalır, av.tr adresi üyenin adına kayıtlı kalır.',
    ] },
    { title: 'Başvuru', lines: [`Şikâyet ve talepler ${seller.email} adresine iletilir. Tüketici sayılan üye, parasal sınırlara göre tüketici hakem heyetine veya tüketici mahkemesine başvurabilir.`] },
    { title: 'Tarih', lines: [date] },
  ];
}
export const termsText = (parts: ReturnType<typeof proTerms>) => ['Lexlieu Pro ön bilgilendirme formu ve üyelik sözleşmesi', ...parts.map(({ title, lines }) => `${title}\n${lines.join('\n')}`)].join('\n\n');
