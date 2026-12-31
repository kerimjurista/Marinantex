import { useReturnFocus } from '@/components/ui/workspace-dialog';
import { useEffect, useRef, useState } from 'react';

export const backupChoice =
  'Google hizmetleri yanıt vermezse yalnızca son anonim metin sorumu Cloudflare’deki ücretsiz yedek modele gönder. Belge ve sohbet geçmişi gönderilmez.';

export function Permission({
  visitor,
  onAccept,
  onCancel,
  initial,
  pending,
  error,
}: {
  pending: boolean;
  error: string;
  visitor: boolean;
  onAccept: (allow: boolean) => void;
  onCancel: () => void;
  initial: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useReturnFocus();
  const [allow, setAllow] = useState(initial);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="noblerai-dialog"
      aria-labelledby="permission-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <h2 id="permission-title">Noblerai’ye hoş geldiniz</h2>
      <p>Yalnızca anonim içerik paylaşın. Ad, T.C. kimlik numarası, dosya numarası, adres veya büro sırrı girmeyin.</p>
      <p>
        Sorunuz, sohbet bağlamı ve seçtiğiniz belge metni Google’ın yapay zekâ hizmetinde (Gemini, yanıt vermezse Gemma) işlenir. <strong>İçerik incelenebilir ve model geliştirmek için saklanabilir.</strong>
      </p>
      <p>
        {visitor
          ? 'Misafir sohbetiniz sayfadan ayrılınca silinir.'
          : 'Sohbet ve belge metinleri hesabınıza kaydedilir. Geçmişten silebilirsiniz.'}{' '}
        <a className="underline" href="/bilgi#kvkk" target="_blank" rel="noreferrer">
          Veri işleme ve silme talebi
        </a>
      </p>
      <label className="flex gap-3 items-start">
        <input
          className="mt-1 size-4 shrink-0"
          type="checkbox"
          disabled={pending}
          checked={allow}
          onChange={(e) => setAllow(e.target.checked)}
        />
        {backupChoice}
      </label>
      {error && <p role="alert">{error}</p>}
      <footer>
        <button disabled={pending} onClick={onCancel}>
          Vazgeç
        </button>
        <button disabled={pending} className="hai-main" onClick={() => onAccept(allow)}>
          {pending ? 'Kaydediliyor…' : 'Kabul et ve devam et'}
        </button>
      </footer>
    </dialog>
  );
}

export function PdfEditor({ initial, close }: { initial: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useReturnFocus();
  const [title, setTitle] = useState('Noblerai');
  const [text, setText] = useState(() =>
    initial
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/^[-*] /gm, '• '),
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function save() {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(false);
    try {
      const { download } = await import('@/lib/hukuk-ai/files');
      await download(text.trim(), 'pdf', title.trim() || 'Noblerai');
      close();
    } catch {
      setError(true);
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="noblerai-dialog noblerai-pdf"
      aria-labelledby="pdf-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <h2 id="pdf-title">PDF oluştur</h2>
      <p>
        Metni düzenleyin veya kendi metninizi yapıştırın. PDF bu cihazda hazırlanır ve soru hakkınız azalmaz.
      </p>
      <input
        aria-label="PDF başlığı"
        value={title}
        maxLength={96}
        onChange={(e) => setTitle(e.target.value)}
      />
      <textarea
        autoFocus
        aria-label="PDF metni"
        value={text}
        maxLength={100000}
        onChange={(e) => setText(e.target.value)}
        placeholder="Belge metninizi buraya yazın…"
      />
      {error && <p role="alert">PDF hazırlanamadı. Metniniz korunuyor. Lütfen yeniden deneyin.</p>}
      <footer>
        <button disabled={busy} onClick={close}>
          Kapat
        </button>
        <button className="hai-main" disabled={busy || !text.trim()} onClick={save}>
          {busy ? 'Hazırlanıyor…' : 'PDF indir'}
        </button>
      </footer>
    </dialog>
  );
}
