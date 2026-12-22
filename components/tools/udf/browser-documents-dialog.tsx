'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { readDocuments, removeDocument, type BrowserDocument } from '@/lib/udf/browser-documents';
import { DialogFrame } from './dialog-frame';

const DATE_TIME = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

/** Bu tarayıcıda duran eski taslaklar veya kullanıcının şablonları. */
export function BrowserDocumentsDialog({ title, description, empty, storageKey, close, onOpen }: {
  title: string;
  description: string;
  empty: string;
  storageKey: string;
  close: () => void;
  onOpen: (item: BrowserDocument) => void;
}) {
  const [items, setItems] = useState(() => readDocuments(window.localStorage, storageKey));
  const [deleting, setDeleting] = useState<string | null>(null);

  return (
    <DialogFrame title={title} close={close}>
      <p className="text-sm text-[var(--secondary)]">{description}</p>
      {items.length === 0 && <p className="text-sm">{empty}</p>}
      <ul className="max-h-[60vh] divide-y divide-[var(--border)] overflow-y-auto">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-2 py-3">
            <div className="min-w-0 flex-1 basis-40">
              <p className="break-words text-sm font-medium">{item.name}</p>
              <p className="text-xs text-[var(--secondary)]">{DATE_TIME.format(new Date(item.savedAt))}</p>
            </div>
            {deleting === item.id ? (
              <>
                <span className="text-sm">Silinsin mi?</span>
                <Button size="sm" variant="outline" onClick={() => setDeleting(null)}>
                  Vazgeç
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => {
                    setItems(removeDocument(window.localStorage, storageKey, item.id));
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
