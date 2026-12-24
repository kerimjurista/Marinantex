'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { daysLeft, TRASH_DAYS } from '@/lib/dashboard/trash-days';
import { purgeFromBrowserTrash, readBrowserTrash, restoreFromBrowserTrash, type TrashSource } from '@/lib/udf/browser-trash';
import { AccountStorageError, request } from './account-drafts';

type AccountKind = 'draft' | 'template' | 'paragraph';
type AccountTrash = { id: string; name: string; kind: AccountKind; deletedAt: string };
type TrashEntry = { key: string; id: string; name: string; place: string; deletedAt: string; source: { account: AccountKind } | { browser: TrashSource } };

const TRASH = '/api/udf/trash';
const DATE = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const PLACES: Record<TrashSource, string> = { browser: 'Bu tarayıcıda', old: 'Eski editörden', template: 'Dilekçem, bu tarayıcıda', paragraph: 'Hazır paragraf, bu tarayıcıda' };
const ACCOUNT_PLACES: Record<AccountKind, string> = { draft: 'Hesabımda', template: 'Dilekçem, hesabımda', paragraph: 'Hazır paragraf, hesabımda' };

/** Editörün çöp kutusu: hesaptan ve bu tarayıcıdan silinen belgeler birlikte. */
export function useUdfTrash(owner: string, accountOn: boolean) {
  const [items, setItems] = useState<TrashEntry[]>([]);
  const [problem, setProblem] = useState('');
  const round = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++round.current;
    const here = readBrowserTrash(window.localStorage, owner).map((item): TrashEntry => ({
      key: `browser:${item.id}`, id: item.id, name: item.name, place: PLACES[item.from] ?? PLACES.browser, deletedAt: item.deletedAt, source: { browser: item.from },
    }));
    let account: TrashEntry[] = [];
    let failure = '';
    if (accountOn) {
      try {
        account = (await request<{ items: AccountTrash[] }>(TRASH)).items.map((item) => ({
          key: `account:${item.id}`, id: item.id, name: item.name, place: ACCOUNT_PLACES[item.kind], deletedAt: item.deletedAt, source: { account: item.kind },
        }));
      } catch (cause) {
        if (!(cause instanceof AccountStorageError) || cause.code !== 'STORAGE_OFF') failure = 'Hesabınızdaki çöp kutusuna ulaşılamadı, yalnız bu tarayıcıdan silinenler görünüyor.';
      }
    }
    if (current !== round.current) return;
    setProblem(failure);
    setItems([...here, ...account].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)));
  }, [accountOn, owner]);
  useEffect(() => void refresh(), [refresh]);

  const call = async (item: TrashEntry, method: 'POST' | 'DELETE') => {
    if ('account' in item.source) {
      await request(`${TRASH}?${new URLSearchParams({ kind: item.source.account, id: item.id })}`, { method });
      return;
    }
    const done = method === 'POST' ? restoreFromBrowserTrash(window.localStorage, owner, item.id) : purgeFromBrowserTrash(window.localStorage, owner, item.id);
    if (!done) throw new Error(method === 'POST' ? 'Belge geri alınamadı. Tarayıcıda yer kalmamış olabilir.' : 'Belge silinemedi.');
  };
  return { items, problem, refresh, restore: (item: TrashEntry) => call(item, 'POST'), purge: (item: TrashEntry) => call(item, 'DELETE') };
}

const BUTTON =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] transition hover:bg-[var(--muted)] disabled:opacity-60';

export function UdfTrash({ trash, onRestored }: { trash: ReturnType<typeof useUdfTrash>; onRestored: () => void }) {
  const { items, problem, refresh, restore, purge } = trash;
  const [asking, setAsking] = useState<TrashEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const title = useRef<HTMLHeadingElement>(null);

  async function run(work: () => Promise<void>, done: string) {
    setBusy(true);
    setMessage('');
    try {
      await work();
      setMessage(done);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'İşlem tamamlanamadı.');
    } finally {
      await refresh();
      setBusy(false);
      // İşlem yapılan satır kalktı; klavye odağı kaybolmasın.
      title.current?.focus();
    }
  }

  return (
    <div aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 ref={title} tabIndex={-1} className="text-lg font-semibold outline-none">Çöp Kutusu</h2>
        {items.length > 1 && (
          <button type="button" className={BUTTON} disabled={busy} onClick={() => setAsking(items)}>
            Çöp kutusunu boşalt
          </button>
        )}
      </div>
      <p className="mt-1 text-sm text-[var(--secondary)]">
        Silinen belgeler ve hazır paragraflar {TRASH_DAYS} gün burada kalır. Süre dolunca kalıcı olarak silinir ve geri getirilemez.
      </p>
      <p role="status" className={message ? 'mt-3 text-sm font-medium' : 'sr-only'}>{message}</p>
      {problem && <p role="alert" className="mt-3 text-sm">{problem}</p>}
      {items.length === 0 && !problem && <p className="mt-5 text-sm text-[var(--secondary)]">Çöp kutusu boş.</p>}
      <ul className="mt-4 divide-y divide-[var(--border)]">
        {items.map((item) => (
          <li key={item.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 flex-1 basis-52">
              <p className="break-words font-medium">{item.name}</p>
              <p className="text-xs text-[var(--secondary)]">
                {item.place} · {DATE.format(new Date(item.deletedAt))} tarihinde silindi · {daysLeft(item.deletedAt)} gün kaldı
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={BUTTON}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await restore(item);
                    onRestored();
                  }, `“${item.name}” geri alındı.`)
                }
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                Geri al<span className="sr-only">: {item.name}</span>
              </button>
              <button type="button" className={BUTTON} disabled={busy} onClick={() => setAsking([item])}>
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
                Kalıcı sil<span className="sr-only">: {item.name}</span>
              </button>
            </div>
          </li>
        ))}
      </ul>
      {asking && (
        <ConfirmDialog
          title={asking.length === 1 ? 'Kayıt kalıcı olarak silinsin mi?' : `${asking.length} kayıt kalıcı olarak silinsin mi?`}
          action="Kalıcı sil"
          cancel={() => setAsking(null)}
          confirm={() => {
            const selected = asking;
            setAsking(null);
            void run(
              async () => {
                for (const item of selected) await purge(item);
              },
              selected.length === 1 ? `“${selected[0].name}” kalıcı olarak silindi.` : `${selected.length} kayıt kalıcı olarak silindi.`,
            );
          }}
        >
          {asking.length === 1 && <p className="break-words font-medium">{asking[0].name}</p>}
          <p>Belgeler eski sürümleriyle birlikte silinir. Bu işlem geri alınamaz.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
