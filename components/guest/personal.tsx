'use client';
import { useState } from 'react';
import { NobleraiPreferences } from '@/components/settings/noblerai-preferences';
import { useGuest } from './context';
import { AppearanceSettingsPanel } from '@/components/settings/appearance-settings-panel';

type Row = { label: string; minutes: number; amount: number };
export function Personal({ route }: { route: string }) {
  const g = useGuest()!;
  const id = 'lexlieu.tab.' + route + '.' + (g.memberId || 'guest');
  const [rows, setRows] = useState<Row[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(id) || '[]');
    } catch {
      return [];
    }
  });
  const [message, setMessage] = useState('');
  const billing = route === 'time-billing',
    profile = route === 'profile',
    invites = route === 'invites';
  const title = billing ? 'Zaman ve Tahsilat' : profile ? 'Profil' : invites ? 'Davetler' : 'Ofisim';
  function save(next: Row[]) {
    setRows(next);
    try {
      sessionStorage.setItem(id, JSON.stringify(next));
    } catch {
      setMessage('Tarayıcı depolaması kullanılamıyor.');
    }
  }
  if (route === 'settings') return <AppearanceSettingsPanel />;
  return (
    <div className="space-y-4">
    <section className="folio">
      <h2>{title}</h2>
      {profile && (
        <p>
          {g.signedIn
            ? 'Kişisel hesap · Noblerai sohbetleriniz hesabınızda saklanır.'
            : 'Ücretsiz üyelikle sohbetlerinizi saklayabilir ve günde 10 soru sorabilirsiniz.'}
        </p>
      )}
      {invites ? (
        <>
          <p>Arkadaşlarınız bu bağlantıyla kendi çalışma alanını açabilir. Büro kayıtlarınızı paylaşmaz.</p>
          <input readOnly aria-label="Katılım bağlantısı" value={location.origin + '/dashboard'} />
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(location.origin + '/dashboard');
                setMessage('Bağlantı kopyalandı.');
              } catch {
                setMessage('Bağlantıyı seçip kopyalayın.');
              }
            }}
          >
            Bağlantıyı kopyala
          </button>
        </>
      ) : (
        <>
          <p>Bu sekmeye özel {billing ? 'çalışma kayıtları' : profile ? 'görünen ad' : 'notlar'}</p>
          {billing && (
            <strong>
              {rows.reduce((n, r) => n + r.minutes, 0)} dk ·{' '}
              {rows
                .reduce((n, r) => n + r.amount, 0)
                .toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
            </strong>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const row = {
                label: String(f.get('label')).trim(),
                minutes: Number(f.get('minutes')),
                amount: Number(f.get('amount')),
              };
              if (!row.label) return;
              save(profile ? [row] : [row, ...rows]);
              e.currentTarget.reset();
            }}
          >
            <label>
              {billing ? 'İş açıklaması' : profile ? 'Görünen ad' : 'Ofis notu'}
              <input name="label" required maxLength={300} />
            </label>
            {billing && (
              <>
                <label>
                  Süre (dk)
                  <input type="number" min={0} name="minutes" required />
                </label>
                <label>
                  Tahsilat (₺)
                  <input type="number" min={0} step="0.01" name="amount" required />
                </label>
              </>
            )}
            <button>Kaydet</button>
          </form>
          {rows.map((r, i) => (
            <div className="flex items-center justify-between gap-2" key={i}>
              <span>
                {r.label} {billing && ' · ' + r.minutes + ' dk · ' + r.amount + ' ₺'}
              </span>
              <button onClick={() => save(rows.filter((_, j) => i !== j))}>Kaldır</button>
            </div>
          ))}
        </>
      )}
      {!profile && !billing && !invites && <a href="/dashboard/tasks">Görevlerimi aç →</a>}
      {!g.signedIn && <a href="/signup?switch=1">Ücretsiz üye ol →</a>}
      <p role="status">{message}</p>
    </section>
    {profile && <><NobleraiPreferences owner={g.memberId || 'guest'}/><AppearanceSettingsPanel /></>}
    </div>
  );
}
export function PublicSearch() {
  const [query, setQuery] = useState('');
  return (
    <section className="folio">
      <h2>Kaynak / İçtihat Arama</h2>
      <p>Arama teriminizi yazıp bir resmî kaynak seçin. Sonuçlar yeni sekmede açılır.</p>
      <label>
        Aranacak ifade
        <input
          type="search"
          placeholder="Örn. kira bedelinin tespiti"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {[
        'karararama.yargitay.gov.tr',
        'kararlarbilgibankasi.anayasa.gov.tr',
        'mevzuat.gov.tr',
        'karararama.danistay.gov.tr',
      ].map((host, i) => (
        <a
          key={host}
          rel="noopener noreferrer"
          target="_blank"
          href={
            query.trim()
              ? 'https://www.google.com/search?q=' + encodeURIComponent('site:' + host + ' ' + query.trim())
              : 'https://' + host
          }
        >
          {['Yargıtay', 'Anayasa Mahkemesi', 'Mevzuat', 'Danıştay'][i]}{' '}
          {query.trim() ? '· Google ile ara' : ''} ↗
        </a>
      ))}
    </section>
  );
}
