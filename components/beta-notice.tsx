/** Beta süresince gösterilen kısa bilgilendirme. Onay istemez; ayrıntısı /bilgi#beta bölümündedir. */
export const BETA_NOTICE =
  'Lexlieu beta sürümündedir. Girdiğiniz veriler hizmeti çalıştırmak, hataları gidermek ve geliştirmek için işlenebilir. Gerçek müvekkil bilgisi girmeyin.';

export function BetaNotice({ className }: { className?: string }) {
  return (
    <p className={className}>
      {BETA_NOTICE}{' '}
      <a href="/bilgi#beta" className="whitespace-nowrap underline underline-offset-4">Ayrıntılar</a>
    </p>
  );
}
