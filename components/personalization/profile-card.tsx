'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { COVERS, TITLES, callName, type Personalization } from '@/lib/personalization/settings';
import { PhotoDialog } from './photo-dialog';
import { usePersonalization } from './provider';
import { MyAvatar } from './user-avatar';

const ROLES = { lawyer: 'Avukat', assistant: 'Asistan', client: 'Müvekkil' } as const;
const label = 'mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--secondary)]';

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

export function ProfileCard() {
  const { status, account, settings, setAvatarVersion, save, retry } = usePersonalization();
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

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

  async function send(method: 'PUT' | 'DELETE', body?: Blob) {
    const response = await fetch('/api/profile/avatar?owner=' + account!.id, { method, body });
    const result = (await response.json().catch(() => ({}))) as { version?: string; error?: string };
    if (!response.ok) throw new Error(result.error ?? 'İşlem tamamlanamadı. Tekrar deneyin.');
    setAvatarVersion(result.version ?? null);
    setMessage(method === 'PUT' ? 'Profil fotoğrafınız güncellendi.' : 'Profil fotoğrafınız kaldırıldı.');
  }

  return (
    <section aria-label="Profilim" className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
      <div className="h-24 sm:h-28" style={{ background: COVERS[settings.cover].background }} />
      <div className="space-y-5 p-5 pt-0 sm:px-6">
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <MyAvatar size={104} className="-mt-12 border-4 border-[var(--surface)]" />
          <div className="min-w-0 flex-1 basis-40 pt-3">
            <h2 className="truncate text-xl font-semibold">{settings.title ? `${settings.title} ${name}` : name}</h2>
            <p className="text-sm text-[var(--secondary)]">
              {account ? (account.role ? ROLES[account.role] : 'Kişisel hesap') : 'Misafir oturumu'}
            </p>
          </div>
          {account?.storage && (
            <div className="flex flex-wrap gap-2 sm:pt-3">
              <input
                ref={picker}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                  const chosen = event.target.files?.[0];
                  event.target.value = '';
                  setMessage('');
                  if (chosen && chosen.size > 25 * 1024 * 1024) setMessage('Fotoğraf 25 MB’tan küçük olmalı.');
                  else if (chosen) setFile(chosen);
                }}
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
                  onClick={async () => {
                    setBusy(true);
                    await send('DELETE').catch((error: Error) => setMessage(error.message));
                    setBusy(false);
                  }}
                >
                  <Trash2 size={16} aria-hidden />
                  Kaldır
                </Button>
              )}
            </div>
          )}
        </div>
        {message && <p role="status" className="text-sm">{message}</p>}
        {account?.storage && (
          <p className="text-xs text-[var(--secondary)]">
            {staff ? 'Fotoğrafınızı, unvanınızı ve kısa tanıtımınızı yalnızca büronuzdaki ekip görür.' : 'Fotoğrafınızı yalnızca siz görürsünüz.'}
          </p>
        )}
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
        <SaveNote />
      </div>
      {file && <PhotoDialog file={file} close={() => setFile(null)} upload={(blob) => send('PUT', blob)} />}
    </section>
  );
}

/** Her harfte değil, alandan çıkınca veya Enter'a basınca kaydeder. */
function TextField({ id, text, value, max, placeholder, commit }: {
  id: string;
  text: string;
  value: string;
  max: number;
  placeholder: string;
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
        onChange={(event) => setDraft(event.target.value)} onBlur={done}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); done(); } }} />
    </div>
  );
}
