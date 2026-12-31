import { useEffect, useState } from 'react';
import { waitMessage } from '@/lib/hukuk-ai/limits';

/** Yanıt alınamayan sorunun tek açıklaması. until varsa kalan saniye sayılır ve süre dolmadan yeniden denenmez. */
export function FailedTurn({ message, until, disabled, retry }: { message?: string; until?: number; disabled: boolean; retry?: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const left = until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0;
  const waiting = left > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waiting]);
  const text = until ? waitMessage(left) : message || 'Yanıt alınamadı. Sorunuz korunuyor; düzenleyebilir veya tekrar deneyebilirsiniz.';
  return (
    <div className="hai-failed">
      {/* Sayaç her saniye okunmasın diye ekran okuyucuya yalnız başlangıç ve bitiş bildirilir. */}
      <p aria-hidden={until ? true : undefined} role={until ? undefined : 'status'}>{text}</p>
      {until && <p className="sr-only" role="status">{waiting ? 'Dakikalık soru sınırı doldu. En çok bir dakika sonra tekrar sorabilirsiniz.' : text}</p>}
      {retry && <button type="button" disabled={disabled || waiting} onClick={retry}>Tekrar dene</button>}
    </div>
  );
}
