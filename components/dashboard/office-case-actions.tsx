'use client';
import { useState } from 'react';
import { useFieldErrors } from '@/components/ui/field-errors';
export function OfficeCaseActions({
  files,
  single = false,
  refresh,
}: {
  files: { id: string; title: string }[];
  /** Dosyanın kendi sayfasında dosya seçtirmez. */
  single?: boolean;
  refresh?: () => void;
}) {
  const [msg, set] = useState(''),
    [busy, lock] = useState(false);
  const problems = useFieldErrors();
  async function send(body: object) {
    lock(true);
    set('');
    try {
      const r = await fetch('/api/dashboard/cases/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok || r.redirected) throw Error();
      set('Dosya notu kaydedildi.');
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
      <details className="w-full">
        <summary className="cursor-pointer font-semibold">{single ? 'Not ekle' : 'Duruşma Notu'}</summary>
        <form
          noValidate
          className="grid gap-2 py-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = new FormData(form),
              message = String(f.get('message')).trim();
            if (
              problems.check({
                file: !single && !f.get('file') && 'Dosya seçin.',
                message: message.length < 3 && 'Not metni en az 3 karakter olmalı.',
              })
            ) {
              set('');
              return;
            }
            if (await send({ caseId: single ? files[0].id : f.get('file'), message, isPublicToClient: f.has('public') }))
              form.reset();
          }}
        >
          {!single && (
            <select required name="file" aria-label="Dosya" {...problems.field('file')} defaultValue="">
              <option value="">Dosya seçin</option>
              {files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title}
                </option>
              ))}
            </select>
          )}
          {problems.message('file')}
          <textarea
            {...problems.field('message')}
            className="rounded border p-2"
            required
            name="message"
            minLength={3}
            maxLength={4000}
            aria-label="Not metni"
          />
          {problems.message('message')}
          <label className="flex items-center gap-2">
            <input type="checkbox" name="public" /> Müvekkil portalda görsün
          </label>
          <button className="rounded bg-slate-900 p-2 text-white" disabled={busy}>
            Notu kaydet
          </button>
        </form>
      </details>
      <p role="status">{msg}</p>
    </section>
  );
}
