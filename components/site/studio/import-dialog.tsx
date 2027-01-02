'use client';

import { useEffect, useRef, useState } from 'react';
import type { JSONContent } from '@tiptap/core';
import { FileUp } from 'lucide-react';
import { DialogError, DialogFrame } from '@/components/tools/udf/dialog-frame';
import { fetchDraft, listDrafts } from '@/components/tools/udf/account-drafts';
import { Button } from '@/components/ui/button';
import { formatDateTR } from '@/lib/date';
import { documentId, draftStorageKey, isBlank, readDocuments, recentKey, type BrowserDocument } from '@/lib/udf/browser-documents';
import { restoreImages } from '@/lib/udf/image-vault';

type Item = { id: string; name: string; at: string; load: () => Promise<JSONContent> };

/** Editörde açık duran belge ve bu tarayıcıdaki öncekiler. */
function localItems(owner: string): Item[] {
  let open: Partial<BrowserDocument> | null = null;
  try {
    open = JSON.parse(localStorage.getItem(draftStorageKey(owner)) ?? 'null') as Partial<BrowserDocument> | null;
  } catch {
    // Bozuk kayıt atlanır.
  }
  const documents = readDocuments(localStorage, recentKey(owner));
  if (open?.content?.type === 'doc' && !isBlank(open.content)) documents.unshift({ id: open.id ?? 'acik', name: open.name?.trim() || 'Yeni belge', content: open.content, savedAt: open.savedAt ?? '', account: open.account });
  return documents.map((item) => ({ id: documentId(item), name: item.name, at: item.savedAt, load: async () => (await restoreImages(item.content)).content }));
}

export function ImportDialog({ owner, replaces, close, take }: {
  owner: string;
  /** Yazıda silinecek bir metin var. */
  replaces: boolean;
  close: () => void;
  take: (name: string, content: JSONContent) => Promise<void>;
}) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let gone = false;
    const local = localItems(owner);
    // Büro hesabı olmayan üyenin belgeleri yalnız tarayıcıdadır; hesap listesi gelmezse onlar gösterilir.
    listDrafts().then((drafts) => drafts.map((draft): Item => ({ id: draft.id, name: draft.name, at: draft.updatedAt, load: async () => (await fetchDraft(draft.id)).content })), () => []).then((drafts) => {
      if (gone) return;
      const all = [...local, ...drafts.filter((draft) => !local.some((item) => item.id === draft.id))];
      setItems(all.filter((item, at) => all.findIndex((other) => other.id === item.id) === at).sort((a, b) => b.at.localeCompare(a.at)));
    });
    return () => { gone = true; };
  }, [owner]);

  async function run(load: () => Promise<{ name: string; content: JSONContent }>) {
    setBusy(true);
    setError('');
    try {
      const { name, content } = await load();
      await take(name, content);
      close();
    } catch (reason) {
      setError(reason instanceof Error && reason.message ? reason.message : 'Belge açılamadı.');
      setBusy(false);
    }
  }
  async function openFile(files: File[]) {
    const [file] = files;
    if (!file) return;
    const { isOpenableFile, openDocumentFile } = await import('@/components/tools/udf/files');
    if (!isOpenableFile(file.name)) return setError('UDF veya Word dosyası seçin.');
    await run(() => openDocumentFile(file));
  }

  return (
    <DialogFrame title="Belgeden al" close={close} busy={busy} onFiles={(files) => void openFile(files)}>
      <div className="rounded-xl border border-dashed border-[var(--secondary)] p-4 text-center text-sm">
        <input ref={picker} type="file" accept=".udf,.zip,.docx,.doc" hidden data-kind="yazi-belgesi" onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ''; void openFile(files); }} />
        <Button variant="outline" disabled={busy} onClick={() => picker.current?.click()}><FileUp size={17} aria-hidden />UDF veya Word dosyası seç</Button>
        <p className="mt-2 text-[var(--secondary)]">Dosyayı buraya da bırakabilirsiniz.</p>
      </div>
      {replaces && <p className="text-sm">Belge, yazının şimdiki metninin yerine geçer.</p>}
      {busy && <p role="status" className="text-sm">Belge yazıya çevriliyor…</p>}
      <DialogError>{error}</DialogError>
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">UDF Editörü’ndeki belgeleriniz</h3>
        {!items ? <p role="status" className="text-sm">Belgeler yükleniyor…</p> : items.length ? (
          <ul className="max-h-64 divide-y divide-[var(--border)] overflow-y-auto rounded-xl border border-[var(--border)]">
            {items.map((item) => (
              <li key={item.id}>
                <button type="button" disabled={busy} onClick={() => void run(async () => ({ name: item.name, content: await item.load() }))} className="flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-[color-mix(in_srgb,var(--text)_6%,transparent)] disabled:opacity-50">
                  <span className="min-w-0 break-words font-medium">{item.name}</span>
                  {item.at && <span className="shrink-0 text-[var(--secondary)]">{formatDateTR(item.at)}</span>}
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-[var(--secondary)]">Kayıtlı belge yok.</p>}
      </section>
      <div className="flex justify-end"><Button variant="outline" disabled={busy} onClick={close}>Vazgeç</Button></div>
    </DialogFrame>
  );
}
