'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { JSONContent } from '@tiptap/react';
import { BookText, CalendarCheck2, CalendarDays, FilePlus2, FileText, Files, FolderOpen, LayoutGrid, LayoutTemplate, Loader2, PencilLine, Rows3, Scale, Search, Sparkles, Trash2, X } from 'lucide-react';
import { deleteDraft, fetchDraft, listDrafts, type DraftListItem } from '@/components/tools/udf/account-drafts';
import { SameTexts, type SavedCopy } from '@/components/tools/udf/same-texts';
import { UdfTrash, useUdfTrash } from '@/components/tools/udf/udf-trash';
import { LawLibrary } from '@/components/tools/udf/law-library';
import { PetitionLibrary } from '@/components/tools/udf/petition-library';
import { useLibrary } from '@/components/tools/udf/use-library';
import { restoreImages } from '@/lib/udf/image-vault';
import { documentId, draftStorageKey, isBlank, readDocuments, recentKey, removeDocument, templatesKey, writeDocuments, type BrowserDocument } from '@/lib/udf/browser-documents';
import { moveToBrowserTrash } from '@/lib/udf/browser-trash';
import { readOldDocuments, removeOldDocument } from '@/lib/udf/old-editor-documents';
import { LAWS } from '@/lib/udf/laws';
import { FREQUENT_PETITIONS, PETITIONS } from '@/lib/udf/petitions';

type Place = 'open' | 'account' | 'browser' | 'old' | 'template';
type Row = { key: string; place: Place; name: string; savedAt: string; text: string; load: () => Promise<JSONContent>; open: () => void; remove?: () => Promise<void> | void };

/** Editörde açık duran veya son yazılan belge. */
export type CurrentDocument = { id: string; name: string; savedAt: string; content: JSONContent };

const DATE_TIME = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const DAY = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' });
const WEEK = 7 * 24 * 60 * 60 * 1000;

const PLACES: Record<Place, { label: string; tone: string }> = {
  open: { label: 'Son açık belge', tone: 'border-emerald-500/40 bg-emerald-500/10' },
  account: { label: 'Hesabımda', tone: 'border-blue-500/40 bg-blue-500/10' },
  browser: { label: 'Bu tarayıcıda', tone: 'border-amber-500/40 bg-amber-500/10' },
  old: { label: 'Eski editörden', tone: 'border-violet-500/40 bg-violet-500/10' },
  template: { label: 'Dilekçem', tone: 'border-cyan-500/40 bg-cyan-500/10' },
};
type Tab = 'documents' | 'petitions' | 'mine' | 'laws' | 'trash';
const FILTERS: Array<{ id: Place | 'all'; label: string }> = [
  { id: 'all', label: 'Tüm Belgeler' },
  { id: 'account', label: 'Hesabımda' },
  { id: 'browser', label: 'Bu tarayıcıda' },
  { id: 'old', label: 'Eski editörden' },
];
const NO_ROOM = 'Tarayıcıda çöp kutusu için yer yok. Çöp kutusunu boşaltıp yeniden deneyin.';
const CARD = 'rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-[0_16px_34px_rgba(15,23,42,0.06)]';
const SMALL_BUTTON =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] transition hover:bg-[var(--muted)] disabled:opacity-60';
const DARK_BUTTON =
  'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white transition [background:var(--ink-accent,#1a4447)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60';

/** Belgenin aranacak ve kartta gösterilecek ilk sözleri. */
function plainText(node: JSONContent, limit = 4000): string {
  if (node.type === 'text') return node.text ?? '';
  let text = '';
  for (const child of node.content ?? []) {
    text += plainText(child, limit) + (child.type === 'text' ? '' : ' ');
    if (text.length > limit) break;
  }
  return text;
}
/** Bu tarayıcıda en son yazılan belge; öteki sekmede açık olabilir. */
function readOpenDraft(owner: string): BrowserDocument | null {
  try {
    const draft = JSON.parse(window.localStorage.getItem(draftStorageKey(owner)) ?? 'null') as BrowserDocument | null;
    return draft?.id && draft.content?.type === 'doc' && !isBlank(draft.content) ? { ...draft, id: documentId(draft), name: draft.name?.trim() || 'Yeni belge' } : null;
  } catch {
    return null;
  }
}
const fold = (text: string) => text.toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();

export function DocumentsHome({ owner, accountOn, accountDraftId, current, busy, busyText, error, onDismissError, onContinue, onNew, onPickFile, onTemplate, onOpen, onOpenDraft, onDraftDeleted }: {
  owner: string;
  accountOn: boolean;
  /** Açık belgenin hesaptaki kaydı; listede ikinci kez görünmez. */
  accountDraftId: string | null;
  current: CurrentDocument | null;
  busy: boolean;
  busyText: string;
  error: string;
  onDismissError: () => void;
  onContinue: () => void;
  onNew: () => void;
  onPickFile: () => void;
  onTemplate: (id: string) => void;
  onOpen: (item: BrowserDocument, place: 'browser' | 'old' | 'template') => void;
  onOpenDraft: (id: string) => void;
  onDraftDeleted: (id: string) => void;
}) {
  const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '');
  const [filter, setFilter] = useState<Place | 'all'>('all');
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(window.location.search).has('cop') ? 'trash' : 'documents'));
  /** Belge listesinin göründüğü bölümler. */
  const list = tab === 'documents' || tab === 'mine';
  const [view, setView] = useState<'table' | 'cards'>('table');
  const [recent, setRecent] = useState(() => readDocuments(window.localStorage, recentKey(owner)));
  const [stored, setStored] = useState(() => readOpenDraft(owner));
  const [old, setOld] = useState(() => readOldDocuments(window.localStorage));
  const templates = useLibrary(templatesKey(owner), accountOn ? 'template' : undefined, { owner, from: 'template' });
  const trash = useUdfTrash(owner, accountOn);
  /** Çöp Kutusu sayfasından gelindi; telefonda bölüm ekranın altında kalmasın. */
  const linked = useRef(tab === 'trash');
  const [draftRound, setDraftRound] = useState(0);
  const [drafts, setDrafts] = useState<DraftListItem[] | null>(null);
  const [problem, setProblem] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => {
    if (!accountOn) return;
    let active = true;
    listDrafts().then(
      (items) => active && setDrafts(items),
      () => {
        if (!active) return;
        setDrafts([]);
        setProblem('Hesabınızdaki taslaklara ulaşılamadı, yalnız bu tarayıcıdakiler görünüyor.');
      },
    );
    return () => {
      active = false;
    };
  }, [accountOn, draftRound]);

  // Öteki sekmede yazılan, silinen veya kapatılan belgeler burada da görünsün.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      setRecent(readDocuments(window.localStorage, recentKey(owner)));
      setStored(readOpenDraft(owner));
      setDraftRound((value) => value + 1);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== recentKey(owner) && event.key !== draftStorageKey(owner)) return;
      setRecent(readDocuments(window.localStorage, recentKey(owner)));
      setStored(readOpenDraft(owner));
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, [owner]);

  const rows = useMemo<Row[]>(() => {
    const fromBrowser = (place: 'browser' | 'old' | 'template', items: BrowserDocument[], remove: (item: BrowserDocument) => Promise<void> | void) =>
      items.map((item): Row => ({
        key: `${place}:${item.id}`,
        place,
        name: item.name,
        savedAt: item.savedAt,
        text: plainText(item.content),
        load: async () => (await restoreImages(item.content)).content,
        open: () => onOpen(item, place),
        remove: () => remove(item),
      }));
    const discard = (item: BrowserDocument) => {
      const store = window.localStorage;
      const before = readDocuments(store, recentKey(owner));
      return moveToBrowserTrash(store, owner, item, 'browser', () => void removeDocument(store, recentKey(owner), item.id), () => void writeDocuments(store, recentKey(owner), before));
    };
    // Buradaki kopya hesaptakinden yeniyse tek satır olurlar ve o hâl açılır. Eskiyse ayrı durur: hesaba gidenler zaten kalkmıştır, kalan gitmemiş yazıdır.
    const merged = new Set<string>();
    const newerCopy = (draft: DraftListItem) => {
      const copy = recent.find((item) => item.account?.id === draft.id && Date.parse(item.savedAt) > Date.parse(draft.updatedAt));
      if (copy) merged.add(copy.id);
      return copy;
    };
    // Öteki sekmede açık olan belge; hesaptaysa zaten listededir.
    const elsewhere = stored && stored.id !== current?.id && !drafts?.some((draft) => draft.id === stored.id) && !(accountOn && !drafts) ? stored : null;
    const fromAccount = (drafts ?? []).filter((draft) => !current || (draft.id !== accountDraftId && draft.id !== current.id)).map((draft) => ({ draft, copy: newerCopy(draft) }));
    return [
      ...(current ? [{ key: 'open', place: 'open' as const, name: current.name, savedAt: current.savedAt, text: plainText(current.content), load: async () => current.content, open: onContinue }] : []),
      ...(elsewhere ? fromBrowser('browser', [elsewhere], () => undefined).map((row) => ({ ...row, remove: undefined })) : []),
      ...fromAccount.map(({ draft, copy }): Row => ({
          key: `account:${draft.id}`,
          place: 'account',
          name: copy?.name ?? draft.name,
          savedAt: copy?.savedAt ?? draft.updatedAt,
          text: copy ? plainText(copy.content) : '',
          load: async () => (copy ? (await restoreImages(copy.content)).content : (await fetchDraft(draft.id)).content),
          open: () => (copy ? onOpen(copy, 'browser') : onOpenDraft(draft.id)),
          remove: async () => {
            await deleteDraft(draft.id);
            setDrafts((items) => items?.filter((item) => item.id !== draft.id) ?? null);
            onDraftDeleted(draft.id);
            // Hesaba gitmemiş yazı da çöpten geri alınabilsin; çöpte yer yoksa listede ayrı belge olarak kalır.
            if (copy) discard(copy);
            setRecent(readDocuments(window.localStorage, recentKey(owner)));
          },
        })),
      ...fromBrowser('browser', recent.filter((item) => item.id !== current?.id && item.id !== elsewhere?.id && !merged.has(item.id)), (item) => {
        if (!discard(item)) throw new Error(NO_ROOM);
        setRecent(readDocuments(window.localStorage, recentKey(owner)));
      }),
      ...fromBrowser('old', old.filter((item) => item.id !== current?.id), (item) => {
        // Eski kaydın yerine konması zor; önce çöpe yazılır, olmazsa belgeye dokunulmaz.
        if (!moveToBrowserTrash(window.localStorage, owner, item, 'old', () => undefined, () => undefined)) throw new Error(NO_ROOM);
        removeOldDocument(window.localStorage, item.id);
        setOld((items) => items.filter((other) => other.id !== item.id));
      }),
      ...fromBrowser('template', templates.items, templates.remove),
    ].sort((a, b) => Number(b.place === 'open') - Number(a.place === 'open') || b.savedAt.localeCompare(a.savedAt));
  }, [accountDraftId, accountOn, current, drafts, stored, old, onContinue, onDraftDeleted, onOpen, onOpenDraft, owner, recent, templates]);

  const documents = rows.filter((row) => row.place !== 'template');
  const copies = documents.filter((row) => row.place !== 'old').map(({ key, name, load, remove }): SavedCopy => ({ key, name, load, remove }));
  const wanted = fold(query);
  const own = rows.filter((row) => row.place === 'template');
  const visible = (tab === 'mine' ? own : filter === 'all' ? documents : rows.filter((row) => row.place === filter || (row.place === 'open' && filter === (accountOn ? 'account' : 'browser')))).filter(
    (row) => !wanted || fold(`${row.name} ${row.text}`).includes(wanted),
  );
  const today = DAY.format(new Date());
  const stats: Array<{ label: string; value: number; icon: ReactNode; tone: string; badge: string }> = [
    { label: 'Toplam Belge', value: documents.length, icon: <Files className="h-4 w-4" />, tone: 'border-[var(--border)] bg-[var(--muted)]', badge: '[background:var(--ink-accent,#1a4447)]' },
    { label: 'Bugün', value: documents.filter((row) => DAY.format(new Date(row.savedAt)) === today).length, icon: <PencilLine className="h-4 w-4" />, tone: 'border-blue-500/25 bg-blue-500/10', badge: 'bg-blue-600' },
    { label: 'Son 7 gün', value: documents.filter((row) => Date.now() - Date.parse(row.savedAt) < WEEK).length, icon: <CalendarCheck2 className="h-4 w-4" />, tone: 'border-amber-500/25 bg-amber-500/10', badge: 'bg-amber-600' },
    { label: 'Dilekçelerim', value: templates.items.length, icon: <LayoutTemplate className="h-4 w-4" />, tone: 'border-emerald-500/25 bg-emerald-500/10', badge: 'bg-emerald-700' },
  ];
  const loading = accountOn && !drafts;
  const filters = FILTERS.filter(({ id }) => id === 'all' || rows.some((row) => row.place === id) || (id === 'account' && accountOn));

  async function remove(row: Row) {
    setProblem('');
    try {
      await row.remove?.();
      void trash.refresh();
    } catch (cause) {
      setProblem(cause instanceof Error && cause.message === NO_ROOM ? NO_ROOM : 'Belge silinemedi. Biraz sonra yeniden deneyin.');
    }
    setDeleting(null);
  }

  const badge = (place: Place) => <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium text-[var(--text)] ${PLACES[place].tone}`}>{PLACES[place].label}</span>;
  const actions = (row: Row) =>
    deleting === row.key ? (
      <span className="inline-flex flex-wrap items-center justify-end gap-2">
        <span className="text-xs">Çöp kutusuna taşınsın mı?</span>
        <button type="button" className={SMALL_BUTTON} onClick={() => setDeleting(null)}>
          Vazgeç
        </button>
        <button type="button" className="inline-flex h-9 items-center rounded-lg bg-red-700 px-3 text-xs font-medium text-white hover:bg-red-800" onClick={() => void remove(row)}>
          Sil
        </button>
      </span>
    ) : (
      <span className="inline-flex items-center justify-end gap-2">
        <button type="button" disabled={busy} className={SMALL_BUTTON} aria-label={`${row.name} belgesini aç`} onClick={row.open}>
          {row.place === 'open' ? 'Devam et' : 'Aç'}
        </button>
        {row.remove && (
          <button type="button" disabled={busy} className={`${SMALL_BUTTON} !px-2`} aria-label={`${row.name} belgesini sil`} title="Sil" onClick={() => setDeleting(row.key)}>
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </span>
    );
  const card = (row: Row) => (
    <article key={row.key} className="flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0_8px_22px_rgba(15,23,42,0.05)]">
      <div className="flex items-start justify-between gap-2">
        <p className="line-clamp-2 min-w-0 break-words font-medium">{row.name}</p>
        {badge(row.place)}
      </div>
      {row.text.trim() && <p className="mt-2 line-clamp-3 break-words text-xs leading-5 text-[var(--secondary)]">{row.text.slice(0, 220)}</p>}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
        <span className="text-xs text-[var(--secondary)]">{DATE_TIME.format(new Date(row.savedAt))}</span>
        {actions(row)}
      </div>
    </article>
  );
  const quickStart = 'group flex flex-col items-start justify-start rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(15,23,42,0.10)] disabled:cursor-not-allowed disabled:opacity-60';
  const accents = ['from-blue-800 to-blue-600', 'from-emerald-800 to-emerald-600', 'from-violet-800 to-violet-600'];

  return (
    <div className="absolute inset-0 z-30 overflow-y-auto bg-[var(--background-page,var(--muted))] text-[var(--text)]" data-documents-home>
      <div className="relative mx-auto w-full max-w-7xl space-y-6 px-4 pb-24 pt-8 max-md:pt-16 md:px-8 md:pt-10">
        <section className={`${CARD} relative overflow-hidden !rounded-[30px] p-6 md:p-8`}>
          <div className="relative flex flex-col gap-8 xl:flex-row xl:items-end xl:justify-between">
            <div className="max-w-2xl space-y-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--muted)] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--secondary)]">
                <Sparkles className="h-3.5 w-3.5 text-blue-600" aria-hidden />
                UDF Editörü
              </span>
              <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Belgelerini yönet, ara ve tek adımda düzenlemeye geç</h1>
              <p className="text-sm leading-6 text-[var(--secondary)] md:text-base">
                UYAP’ın UDF dosyalarını, Word ve PDF belgelerini aç, düzenle ve UDF, PDF veya Word olarak indir.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button type="button" disabled={busy} className={DARK_BUTTON} onClick={onNew}>
                  <FilePlus2 className="h-4 w-4" aria-hidden />
                  Belge Oluştur
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium transition hover:bg-[var(--muted)] disabled:opacity-60"
                  onClick={onPickFile}
                >
                  <FolderOpen className="h-4 w-4" aria-hidden />
                  Dosya Aç
                </button>
                {busy && (
                  <span role="status" className="inline-flex items-center gap-2 text-sm text-[var(--secondary)]">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    {busyText}
                  </span>
                )}
              </div>
            </div>
            <dl className="grid w-full grid-cols-2 gap-3 xl:w-[560px] xl:grid-cols-4">
              {stats.map((item) => (
                <div key={item.label} className={`rounded-2xl border px-3 py-4 ${item.tone}`}>
                  <dt className="text-xs text-[var(--secondary)]">
                    <span aria-hidden className={`mb-2 flex h-8 w-8 items-center justify-center rounded-lg text-white ${item.badge}`}>
                      {item.icon}
                    </span>
                    {item.label}
                  </dt>
                  <dd className="text-xl font-semibold">{item.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {[error, problem || templates.problem].filter(Boolean).map((message) => (
          <div key={message} role="alert" className="flex items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <p>{message}</p>
            {message === error && (
              <button type="button" aria-label="Hatayı kapat" onClick={onDismissError}>
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}

        <nav ref={(node) => { if (node && linked.current) { linked.current = false; node.scrollIntoView(); } }} aria-label="Belge bölümleri" className="grid grid-cols-2 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 sm:flex">
          {([['documents', 'Belgelerim', documents.length, Files], ['petitions', 'Hazır dilekçeler', PETITIONS.length, BookText], ['mine', 'Dilekçelerim', own.length, LayoutTemplate], ['laws', 'Kanunlar', LAWS.length, Scale], ['trash', 'Çöp Kutusu', trash.items.length, Trash2]] as const).map(([id, label, count, Icon]) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => setTab(id)}
              className={`inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl px-3 text-sm sm:px-4 font-semibold transition ${tab === id ? 'text-white [background:var(--ink-accent,#1a4447)]' : 'text-[var(--text)] hover:bg-[var(--muted)]'}`}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
              <span className={`text-xs font-medium ${tab === id ? 'text-white/80' : 'text-[var(--secondary)]'}`}>{count}</span>
            </button>
          ))}
        </nav>

        {tab === 'petitions' && (
          <section aria-label="Hazır dilekçeler" className={`${CARD} p-5 md:p-6`}>
            <PetitionLibrary busy={busy} onPick={onTemplate} />
          </section>
        )}

        {tab === 'trash' && (
          <section aria-label="Çöp Kutusu" className={`${CARD} p-5 md:p-6`}>
            <UdfTrash
              trash={trash}
              onRestored={() => {
                setRecent(readDocuments(window.localStorage, recentKey(owner)));
                templates.refresh();
                setDraftRound((value) => value + 1);
              }}
            />
          </section>
        )}

        {tab === 'laws' && (
          <section aria-label="Kanunlar" className={`${CARD} p-5 md:p-6`}>
            <LawLibrary />
          </section>
        )}

        {list && <section className={`${CARD} p-5 md:p-6`}>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <label className="relative block flex-1">
              <span className="sr-only">Belgelerde ara</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--secondary)]" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Belge adı veya içindeki bir sözü ara..."
                className="!h-11 w-full !rounded-xl !border !border-[var(--border)] !bg-[var(--surface)] !pl-10 !pr-3 text-sm text-[var(--text)]"
              />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <div role="group" aria-label="Görünüm" className="inline-flex h-11 items-center rounded-xl border border-[var(--border)] bg-[var(--muted)] p-1">
                {([['table', 'Tablo', Rows3], ['cards', 'Kartlar', LayoutGrid]] as const).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={view === id}
                    onClick={() => setView(id)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition ${view === id ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm' : 'text-[var(--secondary)] hover:text-[var(--text)]'}`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden />
                    {label}
                  </button>
                ))}
              </div>
              <span role="status" className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--muted)] px-3 text-xs font-medium text-[var(--secondary)]">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                Görünen belge: {visible.length}
              </span>
            </div>
          </div>
          {tab === 'documents' && <div role="group" aria-label="Belgeleri süz" className="mt-3 flex flex-wrap gap-2">
            {filters.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={filter === option.id}
                onClick={() => setFilter(option.id)}
                className={`inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition ${
                  filter === option.id ? 'border-transparent text-white [background:var(--ink-accent,#1a4447)]' : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--muted)]'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>}
          {tab === 'documents' && !loading && <SameTexts items={copies} onDone={() => void trash.refresh()} />}
          {tab === 'mine' && (
            <p className="mt-3 text-sm text-[var(--secondary)]">Kendi dilekçenizi bir kez kaydedin, her seferinde yeni bir belge olarak açılsın. Asıl kayıt değişmez.</p>
          )}
          {tab === 'documents' && <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <button type="button" disabled={busy} className={quickStart} onClick={onNew}>
              <span className="mb-3 inline-flex h-8 items-center rounded-lg bg-gradient-to-r from-slate-900 to-slate-700 px-2.5 text-[11px] font-semibold text-white">Boş Sayfa</span>
              <span className="block text-sm font-semibold">Boş Belge</span>
              <span className="mt-1 block text-xs leading-5 text-[var(--secondary)]">Sıfırdan temiz bir belgeyle başla.</span>
            </button>
            {FREQUENT_PETITIONS.map((template, index) => (
              <button key={template.id} type="button" disabled={busy} className={quickStart} onClick={() => onTemplate(template.id)}>
                <span className={`mb-3 inline-flex h-8 items-center rounded-lg bg-gradient-to-r px-2.5 text-[11px] font-semibold text-white ${accents[index % accents.length]}`}>Hazır Dilekçe</span>
                <span className="block text-sm font-semibold">{template.name}</span>
                <span className="mt-1 block text-xs leading-5 text-[var(--secondary)]">Başlıkları ve doldurulacak alanları hazır gelir.</span>
              </button>
            ))}
          </div>}
        </section>}

        {loading && tab === 'documents' && (
          <section role="status" className={`${CARD} flex items-center gap-2 p-6 text-sm text-[var(--secondary)]`}>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Hesabınızdaki belgeler alınıyor...
          </section>
        )}
        {list && visible.length > 0 && (
          <section aria-label={tab === 'mine' ? 'Dilekçelerim' : 'Belgeler'} className={`${CARD} overflow-hidden`}>
            {view === 'table' && (
              <div className="hidden overflow-x-auto md:block">
                <table className="min-w-full">
                  <thead className="bg-[var(--muted)]">
                    <tr>
                      {['Belge', 'Son Düzenleme', 'Yeri'].map((title) => (
                        <th key={title} className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-[var(--secondary)]">
                          {title}
                        </th>
                      ))}
                      <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-[var(--secondary)]">İşlem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((row) => (
                      <tr key={row.key} className="border-t border-[var(--border)] hover:bg-[var(--muted)]">
                        <td className="max-w-md px-5 py-4">
                          <p className="break-words font-medium">{row.name}</p>
                          {row.text.trim() && <p className="mt-0.5 line-clamp-1 break-all text-xs text-[var(--secondary)]">{row.text.slice(0, 160)}</p>}
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-sm">{DATE_TIME.format(new Date(row.savedAt))}</td>
                        <td className="px-5 py-4">{badge(row.place)}</td>
                        <td className="px-5 py-4 text-right">{actions(row)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className={`grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3 ${view === 'table' ? 'md:hidden' : ''}`}>{visible.map(card)}</div>
          </section>
        )}
        {list && !(loading && tab === 'documents') && visible.length === 0 && (
          <section className={`${CARD} p-8 text-center`}>
            <span aria-hidden className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--muted)]">
              <FileText className="h-6 w-6" />
            </span>
            {wanted ? (
              <>
                <h2 className="mt-4 text-lg font-semibold">Aramanıza uygun belge bulunamadı</h2>
                <p className="mt-1 text-sm text-[var(--secondary)]">Arama sözünü veya süzgeci değiştirin.</p>
              </>
            ) : tab === 'mine' ? (
              <>
                <h2 className="mt-4 text-lg font-semibold">Henüz kendi dilekçeniz yok</h2>
                <p className="mt-1 text-sm text-[var(--secondary)]">Bir belgeyi açıp Dilekçeler menüsünden “Bu belgeyi Dilekçelerim’e ekle”yi seçin.</p>
              </>
            ) : (
              <>
                <h2 className="mt-4 text-lg font-semibold">Burada henüz belge yok</h2>
                <p className="mt-1 text-sm text-[var(--secondary)]">Yazdığınız belgeler kendiliğinden kaydedilir ve burada görünür.</p>
                <button type="button" disabled={busy} className={`${DARK_BUTTON} mt-5`} onClick={onNew}>
                  <FilePlus2 className="h-4 w-4" aria-hidden />
                  İlk Belgeni Oluştur
                </button>
              </>
            )}
          </section>
        )}
        {list && <p className="text-xs leading-5 text-[var(--secondary)]">
          “Bu tarayıcıda” yazan belgeler yalnız bu cihazda durur. Ortak bilgisayarda işiniz bitince silin.
        </p>}
      </div>
    </div>
  );
}
