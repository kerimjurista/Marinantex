'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  deleteDraft,
  fetchDraft,
  listDrafts,
  listVersions,
  type DraftListItem,
  type DraftVersionItem,
  type StoredDraft,
} from './account-drafts';
import { DialogError, DialogFrame } from './dialog-frame';

const DATE_TIME = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

export function DraftsDialog({ openId, close, onOpen, onDeleted }: {
  openId: string | null;
  close: () => void;
  onOpen: (draft: StoredDraft, oldVersion: boolean) => void;
  onDeleted: (id: string) => void;
}) {
  const [items, setItems] = useState<DraftListItem[] | null>(null);
  const [versions, setVersions] = useState<{ id: string; items: DraftVersionItem[] } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action: () => Promise<void>) {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'İşlem tamamlanamadı.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    listDrafts().then(setItems, (cause: Error) => {
      setItems([]);
      setError(cause.message);
    });
  }, []);

  const open = (id: string, version?: string) => run(async () => onOpen(await fetchDraft(id, version), Boolean(version)));

  return (
    <DialogFrame title="Taslaklarım" close={close} busy={busy}>
      <p className="text-sm text-[var(--secondary)]">
        Taslaklar yalnızca sizin hesabınızda görünür. Eski hâlleri en çok on dakikada bir ayrılır, son 20 sürüm tutulur.
      </p>
      <DialogError>{error}</DialogError>
      {!items && <p className="text-sm">Yükleniyor...</p>}
      {items?.length === 0 && !error && <p className="text-sm">Henüz taslak yok. Yazmaya başlayınca burada görünür.</p>}
      <ul className="max-h-[60vh] divide-y divide-[var(--border)] overflow-y-auto">
        {items?.map((item) => (
          <li key={item.id} className="space-y-2 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-40">
                <p className="break-words text-sm font-medium">
                  {item.name}
                  {item.id === openId && ' (açık)'}
                </p>
                <p className="text-xs text-[var(--secondary)]">{DATE_TIME.format(new Date(item.updatedAt))}</p>
              </div>
              {deleting === item.id ? (
                <>
                  <span className="text-sm">Çöp kutusuna taşınsın mı?</span>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => setDeleting(null)}>
                    Vazgeç
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await deleteDraft(item.id);
                        setItems((previous) => previous?.filter((other) => other.id !== item.id) ?? null);
                        setDeleting(null);
                        onDeleted(item.id);
                      })
                    }
                  >
                    Sil
                  </Button>
                </>
              ) : (
                <>
                  <Button size="sm" disabled={busy} aria-label={`${item.name} taslağını aç`} onClick={() => void open(item.id)}>
                    Aç
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    aria-expanded={versions?.id === item.id}
                    aria-label={`${item.name} taslağının sürümleri`}
                    onClick={() =>
                      versions?.id === item.id
                        ? setVersions(null)
                        : void run(async () => setVersions({ id: item.id, items: await listVersions(item.id) }))
                    }
                  >
                    Sürümler
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy} aria-label={`${item.name} taslağını sil`} onClick={() => setDeleting(item.id)}>
                    Sil
                  </Button>
                </>
              )}
            </div>
            {versions?.id === item.id && (
              <ul className="space-y-1 rounded-lg border border-[var(--border)] p-2 text-sm">
                {versions.items.length === 0 && <li>Eski sürüm yok.</li>}
                {versions.items.map((version) => (
                  <li key={version.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 break-words">
                      {DATE_TIME.format(new Date(version.savedAt))}
                      {version.name !== item.name && ` · ${version.name}`}
                    </span>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void open(item.id, version.id)}>
                      Bu sürüme dön
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </DialogFrame>
  );
}
