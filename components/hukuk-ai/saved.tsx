'use client';
import { useEffect, useState } from 'react';
import { AnswerCard } from './answer';
import { exportText } from '@/lib/hukuk-ai/export';

type Saved = { id: string; title: string; text: string };
const key = (owner: string) => 'lexlieu.noblerai.documents.' + owner;
function read(owner: string): Saved[] {
  return JSON.parse(sessionStorage.getItem(key(owner)) || '[]');
}
async function request(owner: string, offset: number, item?: Saved) {
  const res = await fetch('/api/hukuk-ai/saved?offset=' + offset, {
    method: item ? 'POST' : 'GET',
    cache: 'no-store',
    headers: { 'x-document-owner': owner, 'Content-Type': 'application/json' },
    body: item ? JSON.stringify(item) : undefined,
  });
  if (!res.ok) throw Error();
  return res.json();
}
export async function saveDocument(owner: string, item: Saved) {
  if (owner !== 'guest') {
    if (!(await request(owner, 0, item)).saved) throw Error();
  } else sessionStorage.setItem(key(owner), JSON.stringify([item, ...read(owner).filter((d) => d.id !== item.id)]));
  window.dispatchEvent(new Event('noblerai-documents'));
}
export function SavedAnswers({ owner }: { owner: string }) {
  return <Collection key={owner} owner={owner} />;
}
function Collection({ owner }: { owner: string }) {
  const [rows, set] = useState<Saved[]>([]);
  const [offset, page] = useState(0),
    [more, next] = useState(false),
    [error, fail] = useState(false),
    [loading, busy] = useState(false),
    [retry, reload] = useState(0);
  useEffect(() => {
    let live = true;
    async function update() {
      busy(true);
      fail(false);
      try {
        const result = owner === 'guest' ? { rows: read(owner), more: false } : await request(owner, offset);
        if (live) {
          set(result.rows);
          fail(!!result.partial);
          next(result.more);
        }
      } catch {
        if (live) fail(true);
      } finally {
        if (live) busy(false);
      }
    }
    void update();
    window.addEventListener('noblerai-documents', update);
    return () => {
      live = false;
      window.removeEventListener('noblerai-documents', update);
    };
  }, [owner, offset, retry]);
  return rows.length || loading || error || offset ? (
    <section className="mx-auto max-w-4xl space-y-3 rounded-xl bg-[var(--surface)] p-4">
      <h2>Noblerai belgeleri · {owner === 'guest' ? 'Bu sekme' : 'Hesabım'}</h2>
      {loading && <p role="status">Belgeler yükleniyor…</p>}
      {error && (
        <p role="alert">
          Bazı belgeler alınamadı. <button onClick={() => reload(retry + 1)}>Tekrar dene</button>
        </p>
      )}
      {offset > 0 && (
        <button disabled={loading} onClick={() => page(offset - 8)}>
          Önceki belgeler
        </button>
      )}
      {more && (
        <button disabled={loading} onClick={() => page(offset + 8)}>
          Sonraki belgeler
        </button>
      )}
      {rows.map((row) => (
        <details key={row.id}>
          <summary className="cursor-pointer py-2 font-semibold">{row.title}</summary>
          <AnswerCard text={row.text} />
          <button
            type="button"
            className="my-2 rounded-lg border p-2"
            onClick={async () => {
              await (await import('@/lib/hukuk-ai/files')).download(exportText(row.text), 'docx', row.title);
            }}
          >
            Word indir
          </button>
        </details>
      ))}
    </section>
  ) : null;
}
