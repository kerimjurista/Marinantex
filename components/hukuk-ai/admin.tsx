import { useEffect, useState } from 'react';
type Row = {
  state: string;
  provider: string;
  elapsed_ms: number;
  tokens_in: number;
  tokens_out: number;
  first_ms: number;
  fallbacks: number;
  fallback_reason?: string | null;
};
const names: Record<string, string> = { gemini: 'Gemini 3.5 Flash-Lite · ana model', gemma: 'Gemma 4 31B · Google yedeği', cloudflare: 'Cloudflare · izinli yedek' };
const causes: Record<string, string> = {
  daily: 'günlük kota doldu', rate: 'dakikalık sınır doldu', timeout: 'yanıt gecikti', length: 'yanıt uzun kaldı', network: 'bağlantı kurulamadı',
  invalid: 'yanıt eksik geldi', incomplete: 'yanıt tamamlanmadı', disabled: 'devre dışı', not_ready: 'ayar eksik', cooldown: 'bekleme süresinde', http_400: 'istek biçimi reddedildi',
};
const cause = (value: string) => causes[value] ?? value;
const clock = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
type Stats = {
  config: { daily: number; rpm: number };
  health: {
    provider: string;
    enabled: boolean;
    listed: boolean;
    model: string;
    reset: string;
    ready: boolean;
    cooldown: string;
    remaining: string;
    reason: string;
    last_ok: string;
  }[];
  stats: Row[];
};
export function Admin({ request }: { request: (body: object) => Promise<Stats> }) {
  const [data, set] = useState<Stats>();
  const [error, fail] = useState('');
  useEffect(() => {
    request({ action: 'admin' })
      .then(set)
      .catch(() => fail('Veriler alınamadı.'));
  }, [request]);
  async function update(body: object) {
    try {
      set(await request({ action: 'admin', ...body }));
      fail('');
    } catch {
      fail('Ayarlar güncellenemedi.');
    }
  }
  if (!data) return <p>{error || 'Yükleniyor…'}</p>;
  const rows = data.stats,
    done = rows.filter((r) => r.state === 'done');
  const reasons = Object.entries(rows.reduce<Record<string, number>>((all, r) => (r.fallback_reason ? { ...all, [r.fallback_reason]: (all[r.fallback_reason] ?? 0) + 1 } : all), {}));
  const avg = (key: 'first_ms' | 'elapsed_ms') =>
    done.length ? Math.round(done.reduce((n, r) => n + r[key], 0) / done.length) + ' ms' : '—';
  return (
    <div>
      <h2 className="hai-h">Bugün · En fazla 1000 kayıt</h2>
      <p>
        {rows.length} istek · {done.length} başarılı ·{' '}
        {rows.filter((r) => !['active', 'done'].includes(r.state)).length} tamamlanamadı
      </p>
      <p>
        Ortalama {avg('elapsed_ms')} · İlk parça {avg('first_ms')}
      </p>
      <p>
        Bildirilen token {rows.reduce((n, r) => n + (r.tokens_in || 0) + (r.tokens_out || 0), 0)} · Geçiş{' '}
        {rows.reduce((n, r) => n + (r.fallbacks || 0), 0)}
      </p>
      {reasons.length > 0 && <p>Yedeğe geçiş nedenleri: {reasons.map(([name, count]) => cause(name) + ' (' + count + ')').join(', ')}</p>}
      {data.health.map((h) => (
        <div key={h.provider}>
          <h2 className="hai-h">
            {names[h.provider] ?? h.provider}
          </h2>
          <p>
            {!h.listed
              ? 'Veritabanında durum satırı yok, kullanılamaz'
              : !h.enabled
              ? 'Devre dışı'
              : !h.ready
              ? 'Anahtar veya ücretsiz plan doğrulaması eksik'
              : Date.parse(h.cooldown) > Date.now()
                ? 'Beklemede, ' + clock.format(new Date(h.cooldown)) + ' sonrasında açılır'
                : h.last_ok
                  ? 'Son bağlantı başarılı'
                  : 'Henüz sınanmadı'}{' '}
            · {h.reason ? cause(h.reason) : 'Hata bildirilmedi'}
          </p>
          <p>
            Bugün {rows.filter((r) => r.provider === h.provider).length} üye isteği ·{' '}
            {rows.filter((r) => r.provider === h.provider && r.state === 'done').length} yanıt · Günlük kota yenilenme saati {clock.format(new Date(h.reset))}
          </p>
          <p>Model {h.model}</p>
          <p>Son bildirilen kalan kota {h.remaining ?? 'bilinmiyor'}</p>
          <button disabled={!h.listed} onClick={() => update({ provider: h.provider, enabled: !h.enabled })}>
            {h.enabled ? 'Devre dışı bırak' : 'Etkinleştir'}
          </button>
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void update({ daily: Number(f.get('daily')), rpm: Number(f.get('rpm')) });
        }}
      >
        <label>
          Günlük soru
          <input type="number" required min={1} max={1000} name="daily" defaultValue={data.config.daily} />
        </label>
        <label>
          Dakikada istek
          <input type="number" required min={1} max={60} name="rpm" defaultValue={data.config.rpm} />
        </label>
        <button>Limitleri kaydet</button>
      </form>
      {error}
    </div>
  );
}
