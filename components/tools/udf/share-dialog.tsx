'use client';

import { useRef, useState } from 'react';
import { triggerDownload } from '@/apps/web/lib/editor/udf';
import { Button } from '@/components/ui/button';
import { DialogError, DialogFrame } from './dialog-frame';

export type ShareFormat = 'pdf' | 'udf' | 'docx';
const FORMATS: { id: ShareFormat; label: string; hint: string }[] = [
  { id: 'pdf', label: 'PDF', hint: 'Okumak ve göndermek için' },
  { id: 'udf', label: 'UDF', hint: 'UYAP’ta açmak için' },
  { id: 'docx', label: 'Word', hint: 'Karşı taraf düzenlesin diye' },
];

/** Dosyayı bilgisayarın veya telefonun kendi paylaşma penceresine verir; Lexlieu'ya yüklemez. */
export function ShareDialog({
  build,
  close,
  onDone,
}: {
  build: (format: ShareFormat) => Promise<File>;
  close: () => void;
  /** `downloaded`: paylaşma penceresi açılamadı, dosya indirildi. */
  onDone: (downloaded: boolean) => void;
}) {
  const [format, setFormat] = useState<ShareFormat>('pdf');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const files = useRef(new Map<ShareFormat, File>());

  async function share() {
    setError('');
    setBusy(true);
    try {
      const file = files.current.get(format) ?? (await build(format));
      files.current.set(format, file);
      if (!navigator.canShare?.({ files: [file] })) {
        triggerDownload(file.name, file);
        onDone(true);
        return;
      }
      await navigator.share({ files: [file], title: file.name });
      onDone(false);
    } catch (cause) {
      const name = cause instanceof DOMException ? cause.name : '';
      // Dosya geç hazırlanırsa tarayıcı ikinci bir tıklama ister.
      if (name === 'NotAllowedError') setReady(true);
      else if (name !== 'AbortError') setError('Paylaşılamadı. Dosyayı indirip e-postanıza ekleyin.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogFrame title="Paylaş" close={close} busy={busy}>
      <fieldset className="space-y-2 text-sm">
        <legend className="mb-2">Belge hangi biçimde gönderilsin?</legend>
        {FORMATS.map((item) => (
          <label key={item.id} className="flex cursor-pointer items-center gap-3 rounded-md border border-[var(--border)] px-3 py-2">
            <input
              type="radio"
              name="share-format"
              checked={format === item.id}
              onChange={() => {
                setFormat(item.id);
                setReady(false);
              }}
            />
            <span className="font-medium">{item.label}</span>
            <span className="text-[var(--secondary)]">{item.hint}</span>
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-[var(--secondary)]">Dosya cihazınızın paylaşma penceresine verilir, kime gideceğini orada seçersiniz. Yorumlar dosyaya yazılmaz.</p>
      {ready && <p role="status">Dosya hazır. Göndermek için “Paylaş”a bir kez daha basın.</p>}
      <DialogError>{error}</DialogError>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={close}>
          Vazgeç
        </Button>
        <Button type="button" disabled={busy} onClick={() => void share()}>
          {busy ? 'Hazırlanıyor...' : 'Paylaş'}
        </Button>
      </div>
    </DialogFrame>
  );
}
