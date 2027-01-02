'use client';

import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { TITLES, callName, coverBackground, type Personalization } from '@/lib/personalization/settings';
import type { ImageKind } from '@/lib/personalization/avatar-image';
import { timeZone } from '@/lib/date';
import { SOCIAL_OPEN } from '@/lib/page-routes';
import { PhotoDialog } from './photo-dialog';
import { usePersonalization } from './provider';
import { MyAvatar } from './user-avatar';

const ROLES = { lawyer: 'Avukat', assistant: 'Asistan', client: 'Müvekkil' } as const;
const label = 'mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--secondary)]';

const coverButton =
  'inline-flex min-h-9 items-center gap-1.5 rounded-full bg-black/55 px-3 text-xs font-semibold text-white hover:bg-black/70 disabled:opacity-60';

export function SaveNote() {
  const { saveState, account } = usePersonalization();
  return (
    <p role="status" className="text-xs text-[var(--secondary)]">
      {saveState === 'saving' && 'Kaydediliyor…'}
      {saveState === 'saved' && (account?.storage ? 'Hesabınıza kaydedildi.' : 'Bu tarayıcıya kaydedildi.')}
      {saveState === 'error' && 'Kaydedilemedi. Bağlantınızı kontrol edip seçimi yineleyin.'}
    </p>
  );
}

/** children: hesaba ait ek alanlar; note: onların kayıt sonucu. */
export function ProfileCard({ children, note }: { children?: ReactNode; note?: ReactNode }) {
  const { status, account, settings, setImageVersion, save, retry } = usePersonalization();
  const [file, setFile] = useState<{ file: File; kind: ImageKind } | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const coverPicker = useRef<HTMLInputElement>(null);

  if (status === 'error')
    return (
      <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <p role="alert">Profiliniz alınamadı.</p>
        <Button variant="outline" size="sm" onClick={retry}>Tekrar dene</Button>
      </section>
    );
  if (status === 'loading')
    return <div role="status" aria-label="Profil yükleniyor" className="h-64 animate-pulse rounded-2xl bg-[var(--border)]" />;

  const staff = account?.role === 'lawyer' || account?.role === 'assistant';
  const name = account ? account.name || account.email || 'Hesabım' : settings.displayName || 'Misafir';

  async function send(method: 'PUT' | 'DELETE', kind: ImageKind, body?: Blob) {
    const response = await fetch(`/api/profile/avatar?kind=${kind}&owner=${account!.id}`, { method, body });
    const result = (await response.json().catch(() => ({}))) as { version?: string; error?: string };
    if (!response.ok) throw new Error(result.error ?? 'İşlem tamamlanamadı. Tekrar deneyin.');
    setImageVersion(kind, result.version ?? null);
    if (kind === 'cover' && method === 'PUT') save({ cover: 'foto' });
    else if (kind === 'cover' && settings.cover === 'foto') save({ cover: 'gece' });
    const what = kind === 'photo' ? 'Profil fotoğrafınız' : 'Kapak fotoğrafınız';
    setMessage(`${what} ${method === 'PUT' ? 'güncellendi' : 'kaldırıldı'}.`);
  }
  async function remove(kind: ImageKind) {
    setBusy(true);
    await send('DELETE', kind).catch((error: Error) => setMessage(error.message));
    setBusy(false);
  }
  const choose = (kind: ImageKind) => (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    setMessage('');
    if (chosen && chosen.size > 25 * 1024 * 1024) setMessage('Fotoğraf 25 MB’tan küçük olmalı.');
    else if (chosen) setFile({ file: chosen, kind });
  };
  const since = account?.since && new Date(account.since).toLocaleDateString('tr-TR', { timeZone, month: 'long', year: 'numeric' });

  return (
    <section aria-label="Profilim" className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
      <div className="flex h-32 items-start justify-end gap-2 p-3 sm:h-44" style={{ background: coverBackground(settings.cover, account?.coverVersion) }}>
        {account?.storage && (
          <>
            <input ref={coverPicker} type="file" accept="image/*" hidden data-kind="cover" onChange={choose('cover')} />
            <button type="button" className={coverButton} onClick={() => coverPicker.current?.click()}>
              <ImagePlus size={15} aria-hidden />
              {account.coverVersion ? 'Kapağı değiştir' : 'Kapak fotoğrafı ekle'}
            </button>
            {account.coverVersion && (
              <button type="button" className={coverButton} disabled={busy} onClick={() => remove('cover')}>
                <Trash2 size={15} aria-hidden />
                Kapağı kaldır
              </button>
            )}
          </>
        )}
      </div>
      <div className="space-y-5 p-5 pt-0 sm:px-6">
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <MyAvatar size={104} className="-mt-12 border-4 border-[var(--surface)]" />
          <div className="min-w-0 flex-1 basis-40 pt-3">
            <h2 className="truncate text-xl font-semibold">{settings.title ? `${settings.title} ${name}` : name}</h2>
            <p className="text-sm text-[var(--secondary)]">
              {account ? (account.role ? ROLES[account.role] : 'Kişisel hesap') : 'Misafir oturumu'}
              {since && ` · Üyelik: ${since}`}
            </p>
            {account?.email && account.name && <p className="truncate text-sm text-[var(--secondary)]">{account.email}</p>}
          </div>
          {account?.storage && (
            <div className="flex flex-wrap gap-2 sm:pt-3">
              <input
                ref={picker}
                type="file"
                accept="image/*"
                hidden
                data-kind="photo"
                onChange={choose('photo')}
              />
              <Button variant="outline" size="sm" onClick={() => picker.current?.click()}>
                <Camera size={16} aria-hidden />
                {account.avatarVersion ? 'Fotoğrafı değiştir' : 'Fotoğraf ekle'}
              </Button>
              {account.avatarVersion && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => remove('photo')}
                >
                  <Trash2 size={16} aria-hidden />
                  Kaldır
                </Button>
              )}
            </div>
          )}
        </div>
        {message && <p role="status" className="text-sm">{message}</p>}
        {account && !account.storage && (
          <p className="text-sm text-[var(--secondary)]">Profil fotoğrafı henüz açık değil. Diğer seçimleriniz bu tarayıcıda saklanır.</p>
        )}
        {!account && (
          <p className="text-sm">
            Seçimleriniz bu tarayıcıda kalır. Fotoğraf eklemek ve her cihazda aynı görünümü kullanmak için{' '}
            <a className="font-semibold underline" href="/signup?switch=1">ücretsiz üye olun</a>.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {children}
          {account?.role !== 'client' && (
            <div>
              <label htmlFor="profil-unvan" className={label}>Unvan</label>
              <Select id="profil-unvan" value={settings.title} onChange={(event) => save({ title: event.target.value as Personalization['title'] })}>
                <option value="">Belirtilmedi</option>
                {TITLES.map((title) => <option key={title}>{title}</option>)}
              </Select>
            </div>
          )}
          <TextField id="profil-hitap" text="Size nasıl hitap edelim?" max={40} value={settings.displayName}
            placeholder={callName({ displayName: '' }, account?.name ?? '') || 'Adınız'} commit={(displayName) => save({ displayName })} />
          {staff && (
            <div className="sm:col-span-2">
              <TextField id="profil-tanitim" text="Kısa tanıtım" max={160} value={settings.about}
                placeholder="Örn. İş hukuku ve arabuluculuk" commit={(about) => save({ about })} />
            </div>
          )}
        </div>
        {note}
        <SaveNote />
        {account?.storage && (
          <p className="text-xs text-[var(--secondary)]">
            {account.role === 'lawyer' && SOCIAL_OPEN
              ? 'Adınızı ve fotoğrafınızı LexWoow’daki avukatlar da görür. Durumunuzu yalnızca büronuz görür. Diğer bilgileri Kartvizit bölümünden isterseniz açarsınız.'
              : staff
                ? 'Fotoğrafınızı, unvanınızı, durumunuzu ve kısa tanıtımınızı yalnızca büronuzdaki ekip görür.'
                : 'Fotoğrafınızı yalnızca siz görürsünüz.'}
          </p>
        )}
      </div>
      {file && <PhotoDialog {...file} close={() => setFile(null)} upload={(blob) => send('PUT', file.kind, blob)} />}
    </section>
  );
}

/** Her harfte değil, alandan çıkınca veya Enter'a basınca kaydeder. */
export function TextField({ id, text, value, max, placeholder, clean = (text) => text, commit }: {
  id: string;
  text: string;
  value: string;
  max: number;
  placeholder: string;
  /** Alanın kabul etmediği karakterleri yazarken ayıklar. */
  clean?: (value: string) => string;
  commit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const done = () => {
    const next = draft.trim();
    setDraft(next);
    if (next !== value) commit(next);
  };
  return (
    <div>
      <label htmlFor={id} className={label}>{text}</label>
      <Input id={id} value={draft} maxLength={max} placeholder={placeholder} autoComplete="off"
        onChange={(event) => setDraft(clean(event.target.value))} onBlur={done}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); done(); } }} />
    </div>
  );
}
