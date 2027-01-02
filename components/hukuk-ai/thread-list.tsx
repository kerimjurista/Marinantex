'use client';
import { Archive, ArchiveRestore, PenLine, Pin, PinOff, RotateCcw, Search, Trash2 } from 'lucide-react';
import { memo, useMemo, useRef, useState } from 'react';
import { FreshPageIcon } from '@/components/layout/side-icons';
import type { Thread } from '@/lib/hukuk-ai/context';
import type { HistoryState } from '@/lib/hukuk-ai/history.server';
import { historyLabels, threadDate } from '@/lib/hukuk-ai/local-tools';
import { Menu } from './menu';

export type View = 'all' | 'archive' | 'bin';
/** Liste işlemleri; kimliği değişmez, böylece soru yazılırken liste yeniden çizilmez. */
export type ThreadActs = {
  open: (id: string) => void;
  peek: (id: string) => void;
  change: (thread: Thread, op: string) => void;
  fresh: () => void;
  retry: () => void;
  view: (view: View) => void;
};
const groups = ['Sabitlenenler', 'Bugün', 'Dün', 'Son 7 gün', 'Son 30 gün', 'Daha eski'];
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' });
const moment = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'long', timeStyle: 'short' });
function group(thread: Thread, today: number) {
  const age = (today - Date.parse(dayFormat.format(new Date(thread.updated_at)))) / 86400000;
  return thread.pinned ? 0 : age < 1 ? 1 : age < 2 ? 2 : age < 7 ? 3 : age < 30 ? 4 : 5;
}
const views: [View, string][] = [['all', 'Tümü'], ['archive', 'Arşiv'], ['bin', 'Çöp kutusu']];

const Row = memo(function Row({ thread, active, locked, acts }: { thread: Thread; active: boolean; locked: boolean; acts: ThreadActs }) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const date = new Date(thread.updated_at);
  return (
    <li className={'hai-thread' + (active ? ' is-active' : '')}>
      <button
        type="button"
        disabled={locked}
        aria-current={active || undefined}
        title={`${thread.title}\n${moment.format(date)}`}
        onPointerEnter={() => { timer.current = setTimeout(() => acts.peek(thread.id), 70); }}
        onPointerLeave={() => clearTimeout(timer.current)}
        onPointerDown={() => acts.peek(thread.id)}
        onClick={() => acts.open(thread.id)}
      >
        <span>{thread.title}</span>
        <time className="sr-only" dateTime={thread.updated_at}>{threadDate(thread.updated_at)}</time>
      </button>
      <Menu label={'Sohbet işlemleri: ' + thread.title} disabled={locked}>
        <button type="button" onClick={() => acts.change(thread, 'pin')}>{thread.pinned ? <PinOff /> : <Pin />}{thread.pinned ? 'Sabitlemeyi kaldır' : 'Sabitle'}</button>
        <button type="button" onClick={() => acts.change(thread, 'rename')}><PenLine />Adını değiştir</button>
        <button type="button" onClick={() => acts.change(thread, 'archive')}>{thread.archived ? <ArchiveRestore /> : <Archive />}{thread.archived ? 'Arşivden çıkar' : 'Arşivle'}</button>
        <button type="button" onClick={() => acts.change(thread, 'delete')}><Trash2 />Sohbeti sil</button>
      </Menu>
    </li>
  );
});

export const ThreadList = memo(function ThreadList({ threads, trash, status, view, current, locked, quota, hidden, early, acts }: {
  threads: Thread[];
  trash: HistoryState['trash'];
  status: 'loading' | 'ready' | 'error';
  view: View;
  current: string;
  locked: boolean;
  quota: string;
  hidden: boolean;
  /** İlk boyama: dar ekranda açılıp kapanmasın diye ekran ölçülene kadar orada gizli durur. */
  early: boolean;
  acts: ThreadActs;
}) {
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState('');
  const [code, setCode] = useState('');
  const today = Date.parse(dayFormat.format(new Date()));
  const labels = useMemo(() => [...new Set(threads.flatMap((thread) => historyLabels(thread.title)))].sort(), [threads]);
  const buckets = useMemo(() => {
    const result = groups.map(() => [] as Thread[]);
    const needle = search.trim().toLocaleLowerCase('tr');
    for (const thread of threads) {
      const own = historyLabels(thread.title);
      if ((!tag || own.includes(tag)) && (!code || own.includes(code)) && thread.archived === (view === 'archive') && thread.title.toLocaleLowerCase('tr').includes(needle))
        result[group(thread, today)].push(thread);
    }
    return result;
  }, [view, search, threads, today, tag, code]);
  const ready = status === 'ready';
  const bin = view === 'bin';
  const [left, limit] = quota.split(' / ').map(Number);
  return (
    <aside className="hai-side hai-threads" aria-label="Sohbetler" hidden={hidden} data-early={early || undefined}>
      <div className="hai-threads-top">
        <div className="hai-threads-title">
          <h2>Sohbetler</h2>
        </div>
        <button type="button" className="hai-fresh" disabled={locked} onClick={acts.fresh}><FreshPageIcon />Yeni sohbet</button>
        <label className="hai-find">
          <Search aria-hidden />
          <input type="search" aria-label="Sohbet ara" placeholder="Sohbet ara" value={search} disabled={bin} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <div className="hai-views" role="group" aria-label="Gösterilen sohbetler">
          {views.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => acts.view(id)}>
              {label}{id === 'bin' && trash.length > 0 && <small>{trash.length}</small>}
            </button>
          ))}
        </div>
        {!bin && labels.length > 0 && (
          <div className="hai-labels">
            <select aria-label="Etiket" value={tag} onChange={(event) => setTag(event.target.value)}>
              <option value="">Tüm etiketler</option>
              {labels.filter((label) => label.startsWith('#')).map((label) => <option key={label}>{label}</option>)}
            </select>
            <select aria-label="Dosya kodu" value={code} onChange={(event) => setCode(event.target.value)}>
              <option value="">Tüm dosya kodları</option>
              {labels.filter((label) => label.startsWith('+')).map((label) => <option key={label}>{label}</option>)}
            </select>
          </div>
        )}
      </div>
      <div className="hai-threads-list">
        {status === 'loading' && <div className="hai-rows-wait" role="status"><span className="sr-only">Sohbetler yükleniyor…</span>{[72, 54, 83, 61, 77, 48, 66].map((width) => <i key={width} style={{ width: `${width}%` }} />)}</div>}
        {status === 'error' && <button type="button" className="hai-again" onClick={acts.retry}>Geçmişi yeniden yükle</button>}
        {ready && bin && (
          <>
            <p>{trash.length ? 'Sohbetler siz kalıcı silene kadar burada kalır.' : 'Çöp kutusu boş.'}</p>
            <ul>
              {trash.map((thread) => (
                <li key={thread.id} className="hai-thread hai-binned">
                  <b>{thread.title}</b>
                  <small>{new Date(thread.deletedAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' })} tarihinde silindi</small>
                  <div>
                    <button type="button" disabled={locked} onClick={() => acts.change(thread, 'restore')}><RotateCcw />Geri al<span className="sr-only">: {thread.title}</span></button>
                    <button type="button" disabled={locked} onClick={() => acts.change(thread, 'purge')}><Trash2 />Kalıcı sil<span className="sr-only">: {thread.title}</span></button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
        {ready && !bin && !buckets.some((items) => items.length) && (
          <p>{search || tag || code ? 'Eşleşen başlık yok.' : view === 'archive' ? 'Arşiv boş.' : 'İlk yanıtınızdan sonra sohbetiniz burada görünecek.'}</p>
        )}
        {ready && !bin && groups.map((label, i) => buckets[i].length > 0 && (
          <section key={label} aria-label={label}>
            <h3>{label}</h3>
            <ul>{buckets[i].map((thread) => <Row key={thread.id} thread={thread} active={thread.id === current} locked={locked} acts={acts} />)}</ul>
          </section>
        ))}
      </div>
      {limit > 0 && (
        <div className="hai-threads-foot">
          <span>Bugün kalan soru</span><b>{left} / {limit}</b>
          <i style={{ '--kalan': `${Math.min(100, (left / limit) * 100)}%` } as React.CSSProperties} aria-hidden />
        </div>
      )}
    </aside>
  );
});
