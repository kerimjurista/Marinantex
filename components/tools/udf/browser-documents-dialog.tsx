'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { BrowserDocument } from '@/lib/udf/browser-documents';
import type { TrashSource } from '@/lib/udf/browser-trash';
import type { LibraryKind } from './account-library';
import { DialogError, DialogFrame } from './dialog-frame';
import { useLibrary } from './use-library';

const DATE_TIME = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

/** Bu tarayıcıda duran eski taslaklar veya kullanıcının kendi dilekçeleri. */
export function BrowserDocumentsDialog({ title, description, empty, storageKey, trash, account, accountDescription, close, onOpen }: {
  title: string;
  description: string;
  empty: string;
  storageKey: string;
  /** Silinenlerin gideceği çöp kutusu. */
  trash: { owner: string; from: TrashSource };
  /** Verilirse kayıtlar hesapla eşitlenir. */
  account?: LibraryKind;
  /** Hesapta saklanırken açıklamanın yerine geçer. */
  accountDescription?: string;
  close: () => void;
  onOpen: (item: BrowserDocument) => void;
}) {
  const { items, state, problem, remove } = useLibrary(storageKey, account, trash);
  const [deleting, setDeleting] = useState<string | null>(null);

  return (
    <DialogFrame title={title} close={close}>
      <p className="text-sm text-[var(--secondary)]">{state === 'on' && accountDescription ? accountDescription : description}</p>
      {state === 'loading' && <p role="status" className="text-sm text-[var(--secondary)]">Hesaptaki kayıtlar alınıyor...</p>}
      <DialogError>{problem}</DialogError>
      {items.length === 0 && state !== 'loading' && <p className="text-sm">{empty}</p>}
      <ul className="max-h-[60vh] divide-y divide-[var(--border)] overflow-y-auto">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-2 py-3">
            <div className="min-w-0 flex-1 basis-40">
              <p className="break-words text-sm font-medium">{item.name}</p>
              <p className="text-xs text-[var(--secondary)]">{DATE_TIME.format(new Date(item.savedAt))}</p>
            </div>
            {deleting === item.id ? (
              <>
                <span className="text-sm">Çöp kutusuna taşınsın mı?</span>
                <Button size="sm" variant="outline" onClick={() => setDeleting(null)}>
                  Vazgeç
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => {
                    void remove(item);
                    setDeleting(null);
                  }}
                >
                  Sil
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" onClick={() => onOpen(item)}>
                  Aç
                </Button>
                <Button size="sm" variant="outline" aria-label={`${item.name} belgesini sil`} onClick={() => setDeleting(item.id)}>
                  Sil
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="flex justify-end">
        <Button variant="outline" onClick={close}>
          Kapat
        </Button>
      </div>
    </DialogFrame>
  );
}
