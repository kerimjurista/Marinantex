import type { UdfSignature } from '@/apps/web/lib/editor/udf';

const TIME = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

const STATE_TEXT: Record<UdfSignature['state'], string> = {
  intact: 'Belge bu imzadan sonra değişmemiş.',
  changed: 'Bu imza belgeyle eşleşmiyor. Belge imzadan sonra değiştirilmiş olabilir.',
  unknown: 'Belgenin imzadan sonra değişip değişmediği denetlenemedi.',
};

export function SignatureList({ signatures }: { signatures: UdfSignature[] }) {
  if (!signatures.length) return <p>İmza dosyası okunamadı. İmzayı UYAP Editör’de kontrol edin.</p>;
  return (
    <>
      <ul aria-label="İmzalar" className="list-disc pl-5">
        {signatures.map((signature, index) => (
          <li key={index}>
            <span className="font-medium">{[signature.name || 'Adı okunamayan imza', signature.title].filter(Boolean).join(', ')}</span>
            {signature.signedAt && ` · ${TIME.format(new Date(signature.signedAt))}`}
            {signature.issuer && <span className="block text-xs">Sertifika: {signature.issuer}</span>}
            <span className={signature.state === 'changed' ? 'block font-medium text-red-800' : 'block'}>{STATE_TEXT[signature.state]}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs">Saat, imzalayanın bilgisayarındandır. Sertifikanın geçerliliği denetlenmez, resmî doğrulama için UYAP’ı kullanın.</p>
    </>
  );
}
