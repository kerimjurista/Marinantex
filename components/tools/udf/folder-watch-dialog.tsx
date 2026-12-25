'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { watchFolder, type WatchedFolder } from '@/lib/udf/folder-watch';
import { BulkRows, type CaseStore } from './bulk-upload-dialog';
import { DialogError, DialogFrame } from './dialog-frame';
import { useCaseRows } from './use-case-rows';

const POLL_MS = 3000;

type FolderPicker = (options: { id: string; mode: 'read' }) => Promise<WatchedFolder>;
const folderPicker = () => (window as unknown as { showDirectoryPicker?: FolderPicker }).showDirectoryPicker;

/** UYAP'a bağlanmaz: kullanıcının kendi indirdiği evrakı seçtiği klasörden alıp açık davaya ekler. */
export function FolderWatchDialog({ caseId, caseTitle, close, onUploaded, store }: {
  caseId: string;
  caseTitle: string;
  close: () => void;
  onUploaded: () => void;
  store?: CaseStore;
}) {
  const [folder, setFolder] = useState<WatchedFolder | null>(null);
  const [error, setError] = useState('');
  const { dialog, rows, busy, failed, prepare, addFiles, retry } = useCaseRows(caseId, onUploaded, store);

  useEffect(() => {
    if (!folder) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function start(target: WatchedFolder) {
      // Önce klasör okunur; belge listesi beklenirken inen evrak "eski" sayılıp kaçmasın.
      const readNew = await watchFolder(target);
      await prepare();
      const tick = async () => {
        const files = await readNew();
        if (stopped) return;
        if (files.length) await addFiles(files);
        if (!stopped) timer = setTimeout(() => void tick().catch(fail), POLL_MS);
      };
      await tick();
    }

    function fail(cause: unknown) {
      if (stopped) return;
      setFolder(null);
      setError(
        cause instanceof DOMException
          ? 'Klasör okunamadı, izleme durdu. Klasör silinmiş veya izni kaldırılmış olabilir. Yeniden seçin.'
          : cause instanceof Error
            ? cause.message
            : 'İzleme durdu. Klasörü yeniden seçin.',
      );
    }

    start(folder).catch(fail);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [folder, prepare, addFiles]);

  async function choose() {
    setError('');
    const pick = folderPicker();
    if (!pick) {
      setError('Bu tarayıcı klasör izlemeyi desteklemiyor. Bilgisayarda Chrome veya Edge kullanın ya da “Birden çok belge ekle” ile devam edin.');
      return;
    }
    try {
      setFolder(await pick.call(window, { id: 'uyap-evrak', mode: 'read' }));
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setError('Klasör açılamadı. Başka bir klasör seçin.');
    }
  }

  return (
    <DialogFrame title="UYAP klasöründen otomatik ekle" close={close} busy={busy} wide>
      {dialog}
      <p className="text-sm">
        Eklenecek dava: <strong>{caseTitle}</strong>
      </p>
      {folder ? (
        <p role="status" className="rounded-lg border border-[var(--border)] p-3 text-sm">
          <strong>“{folder.name}”</strong> klasörü izleniyor. Bu pencere açıkken klasöre inen her evrak bu davaya eklenir. Başka bir davanın evrakını indirmeden önce izlemeyi durdurun.
        </p>
      ) : (
        <ol className="list-decimal space-y-1 pl-5 text-sm text-[var(--secondary)]">
          <li>İndirilenler içinde yalnızca UYAP evrakı için bir klasör açın, örneğin “UYAP”.</li>
          <li>Klasörü aşağıdan seçin ve tarayıcının iznini onaylayın. Klasörde önceden bulunan dosyalar eklenmez.</li>
          <li>UYAP’ta bu davanın evrakını o klasöre indirin. Evrak birkaç saniye içinde, bu sekme arkada kaldıysa bir iki dakika içinde eklenir.</li>
          <li>Evrakın tarihi e-imzasından veya metninden okunur. Okunamazsa listede eklendiği günle görünür, menüsünden düzeltebilirsiniz.</li>
        </ol>
      )}
      <DialogError>{error}</DialogError>
      <BulkRows rows={rows} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={close}>
          Kapat
        </Button>
        {failed > 0 && !folder && (
          <Button variant="outline" disabled={busy} onClick={() => void retry()}>
            {failed} belgeyi yeniden dene
          </Button>
        )}
        {folder ? (
          <Button disabled={busy} onClick={() => setFolder(null)}>
            İzlemeyi durdur
          </Button>
        ) : (
          <Button disabled={busy} onClick={() => void choose()}>
            Klasörü seç ve izle
          </Button>
        )}
      </div>
    </DialogFrame>
  );
}
