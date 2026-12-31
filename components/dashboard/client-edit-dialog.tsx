'use client';

import { useState } from 'react';
import { DialogFrame } from '@/components/tools/udf/dialog-frame';
import { useFieldErrors } from '@/components/ui/field-errors';
import { field, quietButton, solidButton } from './action-menu';

const control = `${field} mt-1 block w-full`;

export type EditableClient = {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  partyType: 'plaintiff' | 'defendant' | 'consultant' | null;
  fileNo: string | null;
  profileId?: string | null;
  updatedAt: string;
};

/** Müvekkilin iletişim ve taraf bilgilerini düzeltir. */
export function ClientEditDialog({ client, close, onSaved }: { client: EditableClient; close: () => void; onSaved: () => void }) {
  const problems = useFieldErrors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const portalAccount = Boolean(client.profileId);

  async function submit(form: HTMLFormElement) {
    if (busy) return;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    const email = portalAccount ? (client.email ?? '') : text('email');
    setError('');
    if (
      problems.check({
        fullName: text('fullName').length < 3 && 'Ad soyad veya unvan en az 3 karakter olmalı.',
        email: email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && 'Geçerli bir e-posta adresi yazın.',
      })
    ) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/dashboard/clients/${client.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: text('fullName'),
          email,
          phone: text('phone'),
          partyType: text('partyType'),
          fileNo: text('fileNo'),
          updatedAt: client.updatedAt,
        }),
      });
      if (!response.ok || response.redirected) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setError(payload.error ?? 'Kaydedilemedi. Yeniden deneyin.');
        return;
      }
      onSaved();
    } catch {
      setError('Kaydedilemedi. Bağlantınızı kontrol edip yeniden deneyin.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogFrame title="Müvekkil bilgilerini düzenle" close={close} busy={busy} keepInput>
      <form
        noValidate
        className="space-y-3 text-sm"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(event.currentTarget);
        }}
      >
        <div>
          <label className="block font-medium">
            Ad soyad veya unvan
            <input {...problems.field('fullName')} name="fullName" maxLength={120} autoComplete="off" defaultValue={client.fullName} className={control} />
          </label>
          {problems.message('fullName')}
        </div>
        <div>
          <label className="block font-medium">
            E-posta
            <input {...problems.field('email')} name="email" type="email" maxLength={254} autoComplete="off" disabled={portalAccount} defaultValue={client.email ?? ''} className={control} />
          </label>
          {portalAccount && <p className="mt-1 text-xs">Müvekkil portala bu adresle giriyor; bu yüzden değiştirilemez.</p>}
          {problems.message('email')}
        </div>
        <label className="block font-medium">
          Telefon
          <input name="phone" type="tel" maxLength={40} autoComplete="off" defaultValue={client.phone ?? ''} className={control} />
        </label>
        <label className="block font-medium">
          Taraf tipi
          <select name="partyType" defaultValue={client.partyType ?? ''} className={control}>
            <option value="">Belirtilmedi</option>
            <option value="plaintiff">Davacı</option>
            <option value="defendant">Davalı</option>
            <option value="consultant">Danışan</option>
          </select>
        </label>
        <label className="block font-medium">
          Dosya no
          <input name="fileNo" maxLength={64} autoComplete="off" defaultValue={client.fileNo ?? ''} className={control} />
        </label>
        {error && <p role="alert" className="field-error font-medium">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={quietButton} disabled={busy} onClick={close}>Vazgeç</button>
          <button type="submit" className={solidButton} disabled={busy}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
        </div>
      </form>
    </DialogFrame>
  );
}
