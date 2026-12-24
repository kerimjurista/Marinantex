'use client';
import { useState, useEffect } from 'react';
import { modes } from '@/lib/hukuk-ai/context';
import { defaults, preferences, savePreferences } from '@/lib/hukuk-ai/preferences';
import { usePersonalization } from '@/components/personalization/provider';
import { PenTool, RotateCcw } from 'lucide-react';
/** Hesap bilgisi gelince o hesabın, üye değilse misafirin tercihleri. */
export function MyNobleraiPreferences() {
  const { status, account } = usePersonalization();
  return status === 'ready' ? <NobleraiPreferences owner={account?.id ?? 'guest'} /> : null;
}

function NobleraiPreferences({ owner }: { owner: string }) {
  const [prefs, setPrefs] = useState(defaults);
  const [message, setMessage] = useState('');
  useEffect(() => {
    setPrefs(preferences(owner));
    setMessage('');
  }, [owner]);
  function update(value: typeof defaults) {
    try {
      savePreferences(owner, value);
      setPrefs(value);
      setMessage('Kaydedildi.');
    } catch {
      setMessage('Bu tarayıcıda kayıt yapılamadı.');
    }
  }
  return (
    <section className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <PenTool size={19} /> Noblerai tercihleri
        </h2>
        <button
          type="button"
          className="inline-flex items-center gap-2 text-sm"
          onClick={() => update(defaults)}
        >
          <RotateCcw size={14} />
          Varsayılana dön
        </button>
      </div>
      <p className="text-sm">
        Bu tarayıcıda {owner === 'guest' ? 'misafir oturumları' : 'hesabınız'} için otomatik kaydedilir.
      </p>
      <label className="block text-sm font-medium">
        Yeni sohbetlerde çalışma modu
        <select
          className="mt-2 block w-full rounded-lg border bg-[var(--surface)] p-2"
          value={prefs.mode}
          onChange={(e) => update({ ...prefs, mode: e.target.value })}
        >
          {modes.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ['history', 'Geniş ekranda geçmişi aç'],
            ['suggestions', 'Başlangıç önerilerini göster'],
            ['large', 'Yanıtları büyük yazıyla göster'],
            ['enter', 'Enter ile gönder'],
          ] as const
        ).map(([key, label]) =>
          key === 'history' && owner === 'guest' ? null : (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-3 rounded-xl border border-[var(--border)] p-3 text-sm"
            >
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 accent-[var(--primary)]"
                checked={prefs[key]}
                onChange={(e) => update({ ...prefs, [key]: e.target.checked })}
              />
              {label}
            </label>
          ),
        )}
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <span>
          {prefs.enter
            ? 'Shift + Enter ile yeni satıra geçin.'
            : 'Göndermek için Ctrl + Enter veya ⌘ + Enter kullanın.'}
        </span>
        <span role="status">{message}</span>
      </div>
    </section>
  );
}
