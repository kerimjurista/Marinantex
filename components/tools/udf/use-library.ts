import { useEffect, useState } from 'react';
import { readDocuments, removeDocument, type BrowserDocument } from '@/lib/udf/browser-documents';
import { AccountStorageError } from './account-drafts';
import { removeFromAccount, syncLibrary, type LibraryKind } from './account-library';

/** Tarayıcıdaki kayıtlar; hesapta saklama açıksa hesapla eşitlenir. */
export function useLibrary(storageKey: string, account?: LibraryKind) {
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
    removeDocument(window.localStorage, storageKey, item.id);
    setItems((all) => all.filter((other) => other.id !== item.id));
  }

  /** Tarayıcıya yeni kayıt yazıldıktan sonra çağrılır. */
  function refresh() {
    setItems(readDocuments(window.localStorage, storageKey));
    setRound((value) => value + 1);
  }

  return { items, state, problem, remove, refresh };
}
