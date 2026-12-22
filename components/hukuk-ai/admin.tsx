import { useEffect, useState } from 'react';
type Row = {
  state: string;
  provider: string;
  elapsed_ms: number;
  tokens_in: number;
  tokens_out: number;
  first_ms: number;
  fallbacks: number;
};
type Stats = {
  config: { daily: number; rpm: number };
  health: {
    provider: string;
    enabled: boolean;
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
      {data.health.map((h) => (
        <div key={h.provider}>
          <h2 className="hai-h">
            {h.provider === 'gemini' ? 'Birincil sağlayıcı' : h.provider} ·{' '}
            {rows.filter((r) => r.provider === h.provider).length} istek
          </h2>
          <p>
            {!h.ready
              ? 'Anahtar veya ücretsiz plan doğrulaması eksik'
              : Date.parse(h.cooldown) > Date.now()
                ? 'Beklemede'
                : h.last_ok
                  ? 'Son bağlantı başarılı'
                  : 'Henüz sınanmadı'}{' '}
            · {h.reason || 'Hata bildirilmedi'}
          </p>
          <p>Son bildirilen kalan kota {h.remaining ?? 'bilinmiyor'}</p>
          <button onClick={() => update({ provider: h.provider, enabled: !h.enabled })}>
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
