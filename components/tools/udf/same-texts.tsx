'use client';

import { useMemo, useState } from 'react';
import type { JSONContent } from '@tiptap/react';
import { plainName, sameTexts } from '@/lib/udf/document-identity';

/** `load`: metni; hesaptaki belgede ancak gerekince indirilir. */
export type SavedCopy = { key: string; name: string; load: () => Promise<JSONContent>; remove?: () => Promise<void> | void };

const AT_ONCE = 5;
const BUTTON =
  'inline-flex h-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] transition hover:bg-[var(--muted)] disabled:opacity-60';

/** Aynı adla birden çok kez duran belgelerden metni de aynı olanları bulur, fazlasını çöp kutusuna taşır. `items` en yeniden eskiye sıralıdır. */
export function SameTexts({ items, onDone }: { items: SavedCopy[]; onDone: () => void }) {
  const [found, setFound] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const suspects = useMemo(() => {
    const names = new Map<string, number>();
    for (const item of items) names.set(plainName(item.name), (names.get(plainName(item.name)) ?? 0) + 1);
    return items.filter((item) => names.get(plainName(item.name))! > 1);
  }, [items]);
  /** Aramadan sonra silinen veya değişen kayıt listeden düşer. */
  const extra = suspects.filter((item) => found?.includes(item.key));

  async function search() {
    setBusy(true);
    setMessage('');
    try {
      const read: Array<SavedCopy & { content: JSONContent }> = [];
      for (let start = 0; start < suspects.length; start += AT_ONCE) {
        read.push(...(await Promise.all(suspects.slice(start, start + AT_ONCE).map(async (item) => ({ ...item, content: await item.load() })))));
      }
      const keys = sameTexts(read).flatMap(([, ...rest]) => rest.filter((item) => item.remove).map((item) => item.key));
      setFound(keys);
      if (!keys.length) setMessage('Aynı adlı belgelerin metinleri birbirinden farklı, fazla kayıt yok.');
    } catch {
      setMessage('Belgeler karşılaştırılamadı. Biraz sonra yeniden deneyin.');
    } finally {
      setBusy(false);
    }
  }

  async function clean() {
    setBusy(true);
    let moved = 0;
    try {
      for (const item of extra) {
        await item.remove?.();
        moved += 1;
      }
      setMessage(`${moved} fazla kayıt çöp kutusuna taşındı.`);
    } catch {
      setMessage(`${moved} kayıt taşındı, kalanı taşınamadı. Biraz sonra yeniden deneyin.`);
    } finally {
      setFound(null);
      setBusy(false);
      onDone();
    }
  }

  if (!suspects.length && !message) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm" data-same-texts>
      <p role="status" className="min-w-0 flex-1 basis-60">
        {extra.length ? `${extra.length} kaydın adı ve metni bir başkasıyla aynı. En yenileri kalır, fazlaları çöp kutusuna gider.` : message || 'Aynı adla birden çok duran belgeler var.'}
      </p>
      {extra.length > 0 ? (
        <button type="button" className={BUTTON} disabled={busy} onClick={() => void clean()}>
          {busy ? 'Taşınıyor...' : 'Fazlaları çöpe taşı'}
        </button>
      ) : (
        suspects.length > 0 && !message && (
          <button type="button" className={BUTTON} disabled={busy} onClick={() => void search()}>
            {busy ? 'Karşılaştırılıyor...' : 'Aynı metinleri bul'}
          </button>
        )
      )}
    </div>
  );
}
