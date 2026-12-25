'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { BulkRows, type CaseStore } from './bulk-upload-dialog';
import { DialogError, DialogFrame } from './dialog-frame';
import { useCaseRows } from './use-case-rows';

const EXTENSION_FILE = '/assets/uyap-eklentisi.zip';

type ExtensionMessage = { source?: string; type?: string; id?: string; connection?: string; file?: { name: string; base64: string } };

const send = (message: Record<string, unknown>) => window.postMessage({ source: 'lexlieu-app', ...message }, window.location.origin);

async function toFile({ name, base64 }: { name: string; base64: string }): Promise<File> {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return new File([bytes], name);
}

/** Eklentinin UYAP sekmesinden gönderdiği evrakı açık davaya ekler. Kod: extensions/uyap. */
export function UyapExtensionDialog({ caseId, caseTitle, close, onUploaded, store }: {
  caseId: string;
  caseTitle: string;
  close: () => void;
  onUploaded: () => void;
  store?: CaseStore;
}) {
  const [accepted, setAccepted] = useState(false);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected' | 'missing'>('idle');
  const [error, setError] = useState('');
  // Başka bir davanın penceresine ait geç kalmış yanıt veya belge bu davaya karışmasın.
  const [connection] = useState(() => crypto.randomUUID());
  const closed = useRef(false);
  const { dialog, rows, busy, failed, prepare, addFiles, retry } = useCaseRows(caseId, onUploaded, store);

  useEffect(() => {
    async function receive(event: MessageEvent<ExtensionMessage>) {
      if (event.source !== window || event.origin !== window.location.origin || event.data?.source !== 'lexlieu-uyap-extension') return;
      if (event.data.connection !== connection) return;
      if (event.data.type === 'connected') setStatus('connected');
      if (event.data.type !== 'file' || !event.data.file) return;
      const { id, file } = event.data;
      try {
        const added = await addFiles([await toFile(file)]);
        const problem = added.find((row) => row.state === 'failed');
        send({ type: 'result', id, state: problem ? 'failed' : added.some((row) => row.state === 'done') ? 'done' : 'skipped', note: problem?.note });
      } catch {
        send({ type: 'result', id, state: 'failed', note: 'Belge okunamadı.' });
      }
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [addFiles, connection]);

  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      send({ type: 'disconnect', connection });
    };
  }, [connection]);

  useEffect(() => {
    if (status !== 'connecting') return;
    const timer = setTimeout(() => setStatus('missing'), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  const connect = useCallback(async () => {
    setError('');
    try {
      const fileNames = await prepare();
      if (closed.current) return;
      setStatus('connecting');
      send({ type: 'connect', connection, caseId, title: caseTitle, fileNames });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Davanın belge listesi alınamadı.');
    }
  }, [caseId, caseTitle, connection, prepare]);

  return (
    <DialogFrame title="Chrome eklentisiyle UYAP’tan çek" close={close} busy={busy} wide>
      {dialog}
      <p className="text-sm">
        Eklenecek dava: <strong>{caseTitle}</strong>
      </p>
      {status === 'connected' ? (
        <div role="status" className="space-y-2 rounded-lg border border-[var(--border)] p-3 text-sm">
          <p className="font-medium">Eklenti bağlandı. Bu pencereyi açık bırakın.</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>UYAP Avukat Portal sekmesine geçin. Sekme eklentiden önce açıldıysa yenileyin.</li>
            <li>Bu davanın dosyasını açıp evrak listesini görüntüleyin.</li>
            <li>Sağ alttaki “Lexlieu’ya aktar” kutusunda gereken evrakı seçip aktarın. Bir seferde en çok 20 evrak seçilir.</li>
          </ol>
        </div>
      ) : (
        <>
          <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            <p className="font-medium">UYAP erişiminiz kapatılabilir</p>
            <p>
              UYAP, 8 Ekim 2026 tarihli duyurusunda otomatik ve yoğun işlem yapan kullanıcıların portala erişimini engelleyebileceğini bildirdi. Eklenti yalnızca seçtiğiniz evrakı, tek tek ve bekleyerek indirir. Ancak bu da otomatik işlemdir ve engellenmeyeceğiniz garanti edilemez.
            </p>
            <p>E-imzanızı paylaşmayın, aynı anda farklı yerlerden giriş yapmayın ve UYAP’ta çalışan başka eklentileri kapatın.</p>
            <label className="flex items-start gap-2 font-medium">
              <input type="checkbox" className="mt-1" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} />
              Bu riski biliyorum, eklentiyi kendi UYAP hesabımla kullanmak istiyorum.
            </label>
          </div>
          <p className="text-sm text-[var(--secondary)]">
            Eklenti kendi açtığınız UYAP oturumunda çalışır. Şifrenizi, e-imzanızı veya PIN kodunuzu istemez ve görmez.
          </p>
        </>
      )}
      {status === 'missing' && (
        <div role="alert" className="space-y-2 rounded-lg border border-[var(--border)] p-3 text-sm">
          <p className="font-medium">Eklenti bu tarayıcıda bulunamadı.</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              <a href={EXTENSION_FILE} download className="font-medium underline">
                Eklenti dosyasını indirin
              </a>{' '}
              ve ZIP’i bir klasöre çıkarın.
            </li>
            <li>Chrome’da adres çubuğuna chrome://extensions yazın ve “Geliştirici modu”nu açın.</li>
            <li>“Paketlenmemiş öğe yükle” ile çıkardığınız klasörü seçin.</li>
            <li>Bu sayfayı yenileyip yeniden deneyin.</li>
          </ol>
        </div>
      )}
      <DialogError>{error}</DialogError>
      <BulkRows rows={rows} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={close}>
          Kapat
        </Button>
        {failed > 0 && (
          <Button variant="outline" disabled={busy} onClick={() => void retry()}>
            {failed} belgeyi yeniden dene
          </Button>
        )}
        {status !== 'connected' && (
          <Button disabled={!accepted || status === 'connecting'} onClick={() => void connect()}>
            {status === 'connecting' ? 'Eklenti aranıyor...' : 'Eklentiye bağlan'}
          </Button>
        )}
      </div>
    </DialogFrame>
  );
}
