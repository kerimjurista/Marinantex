'use client';
import { useState } from 'react';
export function OfficeCaseActions({
  files,
  status,
  refresh,
}: {
  files: { id: string; title: string }[];
  status?: string;
  refresh?: () => void;
}) {
  const [msg, set] = useState(''),
    [busy, lock] = useState(false);
  async function send(action: 'status' | 'notes', body: object) {
    lock(true);
    set('');
    try {
      const r = await fetch('/api/dashboard/cases/' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok || r.redirected) throw Error();
      set(action === 'notes' ? 'Dosya notu kaydedildi.' : 'Durum güncellendi.');
      refresh?.();
      return true;
    } catch {
      set('İşlem kaydedilemedi. Yetkinizi ve bağlantınızı kontrol edin.');
      return false;
    } finally {
      lock(false);
    }
  }
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-xl border p-3 text-sm">
      {status &&
        Object.entries({ open: 'Aç', in_progress: 'İlerlet', closed: 'Kapat', archived: 'Arşivle' })
          .filter(([k]) => k !== status)
          .map(([k, v]) => (
            <button
              key={k}
              disabled={busy}
              className="rounded-lg border px-3 py-2"
              onClick={() => send('status', { caseIds: [files[0].id], status: k })}
            >
              {v}
            </button>
          ))}
      <details className="w-full">
        <summary className="cursor-pointer font-semibold">{status ? 'Not ekle' : 'Duruşma Notu'}</summary>
        <form
          className="grid gap-2 py-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = new FormData(form),
              message = String(f.get('message')).trim();
            if (message.length < 3) {
              set('En az üç karakter yazın.');
              return;
            }
            if (await send('notes', { caseId: status ? files[0].id : f.get('file'), message, isPublicToClient: false }))
              form.reset();
          }}
        >
          {!status && (
            <select required name="file" aria-label="Dosya" defaultValue="">
              <option value="">Dosya seçin</option>
              {files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title}
                </option>
              ))}
            </select>
          )}
          <textarea
            className="rounded border p-2"
            required
            name="message"
            minLength={3}
            maxLength={4000}
            aria-label="Not metni"
          />
          <button className="rounded bg-slate-900 p-2 text-white" disabled={busy}>
            Notu kaydet
          </button>
        </form>
      </details>
      <p role="status">{msg}</p>
    </section>
  );
}
