'use client';

import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { buildLetterhead, type Letterhead, type LetterheadForm, type PageNumbering } from '@/apps/web/lib/editor/udf';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { letterheadKey } from '@/lib/udf/browser-documents';
import { fetchLetterhead, saveLetterheadToAccount } from './account-drafts';
import { DialogError, DialogFrame } from './dialog-frame';

const MAX_LOGO_BYTES = 300 * 1024;
const LOGO_HEIGHT_PT = 54;
const MAX_LOGO_WIDTH_PT = 220;
const FIELD = 'w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3';

const EMPTY_FORM: LetterheadForm = {
  officeName: '',
  details: '',
  alignment: 'center',
  logo: null,
  firstPageOnly: true,
  footerText: '',
  numbering: 'none',
};

function readSaved(key: string): Letterhead | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) ?? 'null') as Letterhead | null;
    return value && ('header' in value || 'footer' in value) ? value : null;
  } catch {
    return null;
  }
}

async function readLogo(file: File): Promise<LetterheadForm['logo']> {
  if (file.type !== 'image/png' && file.type !== 'image/jpeg') throw new Error('Logo PNG veya JPEG olmalı.');
  if (file.size > MAX_LOGO_BYTES) throw new Error('Logo en fazla 300 KB olabilir.');
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Logo okunamadı.'));
    reader.readAsDataURL(file);
  });
  const image = new window.Image();
  image.src = url;
  await image.decode().catch(() => {
    throw new Error('Logo okunamadı.');
  });
  const ratio = image.naturalWidth / image.naturalHeight;
  const widthPt = Math.min(MAX_LOGO_WIDTH_PT, LOGO_HEIGHT_PT * ratio);
  return { mime: file.type, base64: url.slice(url.indexOf(',') + 1), widthPt, heightPt: widthPt / ratio };
}

export function LetterheadDialog({ owner, account, current, close, onApply }: {
  owner: string;
  /** Antet tarayıcının yanında hesapta da saklanır. */
  account: boolean;
  current: Letterhead;
  close: () => void;
  onApply: (letterhead: Letterhead, warning?: string) => void;
}) {
  const storageKey = letterheadKey(owner);
  const [form, setForm] = useState<LetterheadForm>(() => ({ ...EMPTY_FORM, numbering: current.numbering }));
  const [saved, setSaved] = useState(() => readSaved(storageKey));
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <Key extends keyof LetterheadForm>(key: Key, value: LetterheadForm[Key]) => setForm((previous) => ({ ...previous, [key]: value }));
  const hasCurrent = Boolean(current.header || current.footer);

  useEffect(() => {
    if (!account) return;
    let active = true;
    fetchLetterhead()
      .then((stored) => {
        if (active && stored) setSaved(stored);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [account]);

  /** Hesaba yazılamadıysa uyarı metnini, sorun yoksa boş metni döndürür. */
  async function storeInAccount(letterhead: Letterhead): Promise<string> {
    if (!account) return '';
    try {
      await saveLetterheadToAccount(letterhead);
      return '';
    } catch (cause) {
      return `${cause instanceof Error ? cause.message : 'Antet hesaba kaydedilemedi.'} Antet yalnızca bu tarayıcıda saklandı.`;
    }
  }

  function store(letterhead: Letterhead): boolean {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(letterhead));
      setSaved(letterhead);
      return true;
    } catch {
      setError('Antet bu tarayıcıda saklanamadı. Logoyu küçültüp tekrar deneyin.');
      return false;
    }
  }

  async function pickLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    try {
      set('logo', await readLogo(file));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Logo okunamadı.');
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const letterhead = buildLetterhead(form);
    if (!remember || (!letterhead.header && !letterhead.footer)) {
      onApply(letterhead);
      return;
    }
    if (!store(letterhead)) return;
    setBusy(true);
    onApply(letterhead, await storeInAccount(letterhead));
  }

  return (
    <DialogFrame title="Antet ve altbilgi" close={close} busy={busy}>
      <div className="flex flex-wrap gap-2">
        {saved && (
          <Button type="button" onClick={() => onApply(saved)}>
            Kayıtlı büro antetini uygula
          </Button>
        )}
        {hasCurrent && (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!store(current)) return;
                void storeInAccount(current).then((warning) => {
                  setError(warning);
                  if (!warning) setMessage('Bu belgenin anteti büro anteti olarak saklandı.');
                });
              }}
            >
              Bu belgenin antetini sakla
            </Button>
            <Button type="button" variant="outline" onClick={() => onApply({ header: null, footer: null, numbering: current.numbering })}>
              Anteti kaldır
            </Button>
          </>
        )}
      </div>
      {message && <p role="status" className="text-sm text-[var(--secondary)]">{message}</p>}
      <form onSubmit={(event) => void submit(event)} className="space-y-4 border-t border-[var(--border)] pt-4">
        <p className="text-sm font-medium">Yeni antet yaz</p>
        <label className="block space-y-1 text-sm">
          <span>Büro adı</span>
          <Input value={form.officeName} maxLength={120} onChange={(event) => set('officeName', event.target.value)} />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Adres, telefon ve diğer satırlar</span>
          <textarea
            value={form.details}
            maxLength={600}
            rows={3}
            className={`${FIELD} py-2`}
            onChange={(event) => set('details', event.target.value)}
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span>Hizalama</span>
            <select
              value={form.alignment}
              className={`${FIELD} h-10`}
              onChange={(event) => set('alignment', event.target.value as LetterheadForm['alignment'])}
            >
              <option value="left">Sola</option>
              <option value="center">Ortaya</option>
              <option value="right">Sağa</option>
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>Sayfa numarası</span>
            <select
              value={form.numbering}
              className={`${FIELD} h-10`}
              onChange={(event) => set('numbering', event.target.value as PageNumbering)}
            >
              <option value="none">Yok</option>
              <option value="current">1</option>
              <option value="total">1/2</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="space-y-1">
            <span className="block">Logo (PNG veya JPEG)</span>
            <input type="file" accept="image/png,image/jpeg" onChange={(event) => void pickLogo(event)} />
          </label>
          {form.logo && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`data:${form.logo.mime};base64,${form.logo.base64}`} alt="Seçilen logo" className="h-12 w-auto rounded bg-white" />
              <Button type="button" variant="outline" size="sm" onClick={() => set('logo', null)}>
                Logoyu kaldır
              </Button>
            </>
          )}
        </div>
        <label className="block space-y-1 text-sm">
          <span>Altbilgi metni</span>
          <Input value={form.footerText} maxLength={200} onChange={(event) => set('footerText', event.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.firstPageOnly} onChange={(event) => set('firstPageOnly', event.target.checked)} />
          Antet yalnızca ilk sayfada görünsün
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
          {account ? 'Hesabımda büro anteti olarak sakla' : 'Bu tarayıcıda büro anteti olarak sakla'}
        </label>
        <DialogError>{error}</DialogError>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>
            Vazgeç
          </Button>
          <Button type="submit" disabled={busy}>Belgeye uygula</Button>
        </div>
      </form>
    </DialogFrame>
  );
}
