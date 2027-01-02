'use client';
import { useGuest } from '@/components/guest/context';
import { NibIcon } from '@/components/layout/side-icons';

/** Noblerai açılana kadar görünen iskelet: menüden tıklanınca sayfa beklemeden değişir, içerik gelince yerleşim kaymaz. */
export function NobleraiShell() {
  const guest = useGuest();
  return (
    <div className="hai hai-shell" role="status">
      <span className="sr-only">Noblerai açılıyor…</span>
      <div className="hai-bar" aria-hidden><span className="hai-brand"><NibIcon /><span>Noblerai</span></span></div>
      <div className="hai-body" aria-hidden>
        {(!guest || guest.signedIn) && (
          <div className="hai-side hai-threads" data-early>
            <div className="hai-threads-top"><div className="hai-threads-title"><h2>Sohbetler</h2></div></div>
            <div className="hai-rows-wait">{[72, 54, 83, 61, 77, 48, 66].map((width) => <i key={width} style={{ width: `${width}%` }} />)}</div>
          </div>
        )}
      </div>
    </div>
  );
}
