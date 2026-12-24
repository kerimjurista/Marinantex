import { useEffect, useState } from 'react';
import { readDocuments, removeDocument, writeDocuments, type BrowserDocument } from '@/lib/udf/browser-documents';
import { moveToBrowserTrash, type TrashSource } from '@/lib/udf/browser-trash';
import { AccountStorageError } from './account-drafts';
import { removeFromAccount, syncLibrary, type LibraryKind } from './account-library';

/** Tarayıcıdaki kayıtlar; hesapta saklama açıksa hesapla eşitlenir. `trash` verilirse silinenler çöp kutusuna gider. */
export function useLibrary(storageKey: string, account?: LibraryKind, trash?: { owner: string; from: TrashSource }) {
  const [items, setItems] = useState<BrowserDocument[]>(() => readDocuments(window.localStorage, storageKey));
  /** "off": bu kayıtlar yalnız tarayıcıda. */
  const [state, setState] = useState<'off' | 'loading' | 'on'>(account ? 'loading' : 'off');
  const [problem, setProblem] = useState('');
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!account) return;
    let open = true;
    syncLibrary(window.localStorage, storageKey, account).then(
      (result) => {
        if (!open) return;
        setItems(result.items);
        setProblem(result.problem);
        setState('on');
      },
      (cause: unknown) => {
        if (!open) return;
        setState('off');
        if (!(cause instanceof AccountStorageError) || cause.code !== 'STORAGE_OFF') setProblem('Hesaba ulaşılamadı, yalnız bu tarayıcıdakiler görünüyor.');
      },
    );
    return () => {
      open = false;
    };
  }, [account, storageKey, round]);

  async function remove(item: BrowserDocument) {
    setProblem('');
    if (item.inAccount) {
      try {
        await removeFromAccount(item.id);
      } catch {
        setProblem('Silinemedi, hesaba ulaşılamadı. Biraz sonra yeniden deneyin.');
        return;
      }
    }
    const store = window.localStorage;
    const before = readDocuments(store, storageKey);
    const take = () => void removeDocument(store, storageKey, item.id);
    // Hesaptaki kayıt sunucunun çöp kutusuna gitti, tarayıcıda ikinci kopyası tutulmaz.
    if (!trash || item.inAccount) take();
    else if (!moveToBrowserTrash(store, trash.owner, item, trash.from, take, () => void writeDocuments(store, storageKey, before))) {
      setProblem('Tarayıcıda çöp kutusu için yer yok. Çöp kutusunu boşaltıp yeniden deneyin.');
      return;
    }
    setItems((all) => all.filter((other) => other.id !== item.id));
  }

  /** Tarayıcıya yeni kayıt yazıldıktan sonra çağrılır. */
  function refresh() {
    setItems(readDocuments(window.localStorage, storageKey));
    setRound((value) => value + 1);
  }

  return { items, state, problem, remove, refresh };
}
