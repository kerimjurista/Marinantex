'use client';
import { useState } from 'react';
import { formatDateTR } from '@/lib/date';
type Referral = { id: string; topic: string; created: string; copied: boolean };
export function Referrals({ owner }: { owner: string }) {
  const key = 'lexlieu.referrals.v1.' + owner;
  const [list, set] = useState<Referral[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(key) || '[]');
    } catch {
      return [];
    }
  });
  const [msg, notify] = useState('');
  function save(next: Referral[]) {
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
      set(next);
      notify('');
      return true;
    } catch {
      notify('Sekme depolaması kapalı. Liste güncellenemedi.');
      return false;
    }
  }
  return (
    <div className="grid gap-4">
      <p>
        Kişisel üyelik için bir bağlantı oluşturup kendiniz paylaşın. Büro erişimi vermez. Bu sekmede yalnızca oluşturma
        ve kopyalama durumları tutulur. Alıcının kaydı izlenmez.
      </p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const topic = String(new FormData(e.currentTarget).get('topic'));
          if (save([{ id: crypto.randomUUID(), topic, created: new Date().toISOString(), copied: false }, ...list]))
            notify('Bağlantı oluşturuldu. Henüz gönderilmedi.');
        }}
      >
        <label className="grow">
          Tanıtılacak özellik
          <select name="topic">
            <option>Noblerai</option>
            <option>Takvim</option>
            <option>Belgeler</option>
          </select>
        </label>
        <button>Davet oluştur</button>
      </form>
      <p role="status">{msg}</p>
      <h2 className="folio-sub font-semibold">Bağlantılarım ({list.length})</h2>
      {!list.length && <span>Henüz davet oluşturmadınız.</span>}
      {list.map((r) => {
        const url = location.origin + '/signup?' + new URLSearchParams({ intro: r.topic, ref: r.id });
        return (
          <article key={r.id} className="grid gap-2 rounded-xl border p-4">
            <strong>
              {r.topic} · {formatDateTR(r.created)}
            </strong>
            <span>{r.copied ? 'Kopyalandı' : 'Paylaşıma hazır'}</span>
            <input
              aria-label="Kişisel kayıt bağlantısı"
              value={url}
              readOnly
              onFocus={(e) => e.currentTarget.select()}
            />
            <div className="flex flex-wrap gap-2">
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url);
                    if (save(list.map((x) => (x.id === r.id ? { ...x, copied: true } : x))))
                      notify('Bağlantı kopyalandı.');
                  } catch {
                    notify('Bağlantıyı seçip elle kopyalayın.');
                  }
                }}
              >
                Bağlantıyı kopyala
              </button>
              <button onClick={() => save(list.filter((x) => x.id !== r.id))}>Listeden kaldır</button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
