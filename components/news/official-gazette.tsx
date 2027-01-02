'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, FileText } from 'lucide-react';
import { ACTION, ACTION_MAIN, Article, SaveButton, SELECTED, ShareButton, SourceLink, type OpenDocument } from '@/components/news/article';
import { Badge, type BadgeVariant } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { calendarLabel, istanbulDate, timeZone, todayKey } from '@/lib/date';
import { NO_SUMMARY } from '@/lib/news/display';
import { GAZETTE_WINDOW_DAYS, shiftDay } from '@/lib/news/gazette-types';
import type { GazetteDay, GazetteItem, GazetteKind, GazetteNote, GazetteNotes } from '@/lib/news/gazette-types';
import type { LiveNewsItem } from '@/lib/news/types';
import { cn } from '@/lib/utils';

const HOME = 'https://www.resmigazete.gov.tr/';
const FIRST_COUNT = 6;
// Yoğun günlerde tam gazete 260 MB'ı bulur; sayfa içinde açılırsa tarayıcı takılır.
const EMBED_BYTES = 60_000_000;
const VARIANTS: Partial<Record<GazetteKind, BadgeVariant>> = {
  kanun: 'critical', kararname: 'critical', aym: 'orange', yargitay: 'orange', danistay: 'orange',
  yonetmelik: 'blue', teblig: 'blue', genelge: 'blue', cumhurbaskani: 'blue',
};
const GROUPS: Array<{ id: string; label: string; kinds: GazetteKind[] }> = [
  { id: 'kanun', label: 'Kanun', kinds: ['kanun', 'kararname'] },
  { id: 'yargi', label: 'Yargı kararı', kinds: ['aym', 'yargitay', 'danistay'] },
  { id: 'yonetmelik', label: 'Yönetmelik', kinds: ['yonetmelik'] },
  { id: 'teblig', label: 'Tebliğ', kinds: ['teblig', 'genelge'] },
  { id: 'cumhurbaskani', label: 'Cumhurbaşkanı kararı', kinds: ['cumhurbaskani', 'andlasma', 'atama'] },
  { id: 'diger', label: 'Diğer', kinds: ['kurul', 'diger'] },
];
const chip = (active: boolean) => cn(
  'inline-flex min-h-[40px] shrink-0 items-center gap-1.5 !rounded-[10px] border px-3.5 text-[13px] font-medium transition-colors',
  active
    ? SELECTED
    : 'border-[var(--border)] text-[var(--text)] hover:border-[color-mix(in_srgb,var(--primary),transparent_50%)]',
);

async function read<T>(date: string | null, part: 'liste' | 'alinti' | 'ozet', signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/dashboard/news/stream?gazete=${date ?? 'son'}&icerik=${part}`, { cache: 'no-store', signal });
  if (!response.ok) throw new Error('gazette');
  return (await response.json()) as T;
}

/** Telefonlar PDF'i sayfa içinde göstermez veya yalnız ilk sayfasını çizer; orada bağlantı yeni sekmede açılır. */
const canEmbed = () => navigator.pdfViewerEnabled !== false && window.matchMedia('(min-width: 768px) and (pointer: fine)').matches;
const sizeLabel = (bytes: number | null) => (bytes && bytes >= 1_000_000 ? `${Math.round(bytes / 1_000_000)} MB` : '');
const part = (date: string, options: Intl.DateTimeFormatOptions) => istanbulDate(date).toLocaleDateString('tr-TR', { timeZone, ...options });

/** Kaydetme ve paylaşma haberlerle aynı yoldan geçer. */
function toNews(item: GazetteItem, note: GazetteNote | undefined, date: string): LiveNewsItem {
  const court = ['aym', 'yargitay', 'danistay'].includes(item.kind);
  return {
    id: 'rg-' + item.id, title: item.title.slice(0, 500), source: 'Resmî Gazete', sourceUrl: item.url,
    publishedAt: istanbulDate(date).toISOString(), dateVerified: true, category: court ? 'Ictihat' : 'Mevzuat', severity: 'bilgi',
    tags: [], workspaces: [], summary: note?.text ?? NO_SUMMARY, detailText: '', highlights: [], impactCases: [], actionDraft: [], isWhitelistedSource: true,
  };
}

/** Kaydedilen Gazete maddesinin yayın günü kendi numarasında yazar. */
export function gazetteSavedDate(id: string) {
  const day = /^rg-(\d{4})(\d\d)(\d\d)/.exec(id);
  return day ? calendarLabel(`${day[1]}-${day[2]}-${day[3]}`) : null;
}

export function OfficialGazette({ savedIds, busyIds, onSave, onTeam, onCopied }: {
  savedIds: string[];
  busyIds: string[];
  onSave: (item: LiveNewsItem) => void;
  onTeam?: (item: LiveNewsItem) => void;
  onCopied: (ok: boolean) => void;
}) {
  const [date, setDate] = useState<string | null>(null);
  const [day, setDay] = useState<GazetteDay | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [excerpts, setExcerpts] = useState<GazetteNotes>({});
  const [summaries, setSummaries] = useState<GazetteNotes>({});
  const [pending, setPending] = useState({ alinti: true, ozet: true });
  const [showAll, setShowAll] = useState(false);
  const [group, setGroup] = useState<string | null>(null);
  const [doc, setDoc] = useState<{ title: string; url: string } | null>(null);
  const request = useRef<AbortController | null>(null);
  const strip = useRef<HTMLDivElement>(null);

  const load = useCallback((next: string | null) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setDate(next);
    setState('loading');
    setDay(null);
    setExcerpts({});
    setSummaries({});
    setPending({ alinti: true, ozet: true });
    setShowAll(false);
    setGroup(null);
    void (async () => {
      try {
        const payload = await read<{ day: GazetteDay | null }>(next, 'liste', signal);
        if (signal.aborted) return;
        setDay(payload.day ?? null);
        setState('ready');
        if (!payload.day) return;
        const shownDate = payload.day.date;
        const fill = async (kind: 'alinti' | 'ozet', apply: (notes: GazetteNotes) => void) => {
          const notes = await read<{ notes: GazetteNotes }>(shownDate, kind, signal).then((value) => value.notes, () => ({}));
          if (signal.aborted) return;
          apply(notes);
          setPending((value) => ({ ...value, [kind]: false }));
        };
        void fill('alinti', setExcerpts);
        void fill('ozet', setSummaries);
      } catch {
        if (!signal.aborted) setState('error');
      }
    })();
  }, []);

  useEffect(() => {
    load(null);
    return () => request.current?.abort();
  }, [load]);

  const today = todayKey();
  const shown = day?.date ?? date ?? today;
  const days = Array.from({ length: GAZETTE_WINDOW_DAYS }, (_, index) => shiftDay(today, index - GAZETTE_WINDOW_DAYS + 1));
  useEffect(() => {
    // Yalnız gün şeridi kayar, sayfa yerinde kalır.
    const row = strip.current;
    const active = row?.querySelector<HTMLElement>('[aria-current]');
    if (row && active) row.scrollLeft = active.offsetLeft - row.clientWidth / 2 + active.clientWidth / 2;
  }, [shown]);

  const items = day?.issues.flatMap((issue) => issue.items) ?? [];
  const groups = GROUPS.map((entry) => ({ ...entry, count: items.filter((item) => entry.kinds.includes(item.kind)).length })).filter((entry) => entry.count);
  const sorted = [...items].sort((a, b) => b.score - a.score);
  const matching = group ? sorted.filter((item) => groups.find((entry) => entry.id === group)?.kinds.includes(item.kind)) : sorted;
  const visible = showAll ? matching : matching.slice(0, FIRST_COUNT);
  const open: OpenDocument = (event, title, url, bytes = 0) => {
    if (bytes === null || bytes > EMBED_BYTES || event.metaKey || event.ctrlKey || event.shiftKey || !canEmbed()) return;
    event.preventDefault();
    setDoc({ title, url });
  };

  const article = (item: GazetteItem, index: number) => {
    const excerpt = excerpts[item.id];
    const note = summaries[item.id] ?? excerpt;
    const waiting = !note && (pending.ozet || (pending.alinti && !item.isPdf));
    const news = toNews(item, note, shown);
    const label = item.isPdf ? 'PDF’yi aç' : 'Metni oku';
    return (
      <li key={item.id}>
        <Article
          lead={index === 0 && !group}
          title={note?.headline ?? item.title}
          official={note?.headline ? item.title : undefined}
          meta={<><Badge variant={VARIANTS[item.kind] ?? 'muted'}>{item.label}</Badge>{excerpt?.effective ? <span>Yürürlük: {excerpt.effective}</span> : null}</>}
          summary={note ? (
            <>
              {note.origin === 'metin' ? `“${note.text}”` : note.text}
              <span className="mt-1.5 block text-xs text-[var(--secondary)]">{note.origin === 'metin' ? 'Resmî metinden alıntı' : 'Noblerai özeti'}</span>
            </>
          ) : waiting ? (
            <span role="status" className="block space-y-2 pt-1"><span className="sr-only">Özet hazırlanıyor…</span>
              <span aria-hidden className="block h-3.5 w-full rounded bg-[var(--border)] motion-safe:animate-pulse" />
              <span aria-hidden className="block h-3.5 w-2/3 rounded bg-[var(--border)] motion-safe:animate-pulse" />
            </span>
          ) : <span className="text-sm text-[var(--secondary)]">Bu belgenin özeti yok. Resmî metni açıp okuyabilirsiniz.</span>}
          actions={<>
            <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`${label}: ${item.title}`} onClick={(event) => open(event, item.title, item.url)} className={cn(ACTION_MAIN, 'ml-2.5 mr-0.5 sm:ml-3.5 sm:mr-1')}>
              <FileText aria-hidden className="hidden h-[18px] w-[18px] sm:block" />{label}
            </a>
            <SaveButton title={item.title} saved={savedIds.includes(news.id)} busy={busyIds.includes(news.id)} onToggle={() => onSave(news)} />
            <ShareButton title={note?.headline ?? item.title} url={item.url} busy={busyIds.includes(news.id)} onTeam={onTeam && (() => onTeam(news))} onCopied={onCopied} />
            {/* Telefonda belge düğmesi zaten kaynağı açar. */}
            <SourceLink href={item.url} title={item.title} className="hidden md:inline-flex" />
          </>}
        />
      </li>
    );
  };

  return (
    <section aria-labelledby="resmi-gazete" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
      <header className="px-5 pt-6 sm:px-8 sm:pt-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div aria-live="polite">
            <p className="text-[13px] font-medium text-[color-mix(in_srgb,var(--primary),var(--text)_25%)]">Resmî Gazete{day?.number ? ` · Sayı ${day.number}` : ''}</p>
            <h2 id="resmi-gazete" className="mt-1 font-serif !text-[32px] !font-medium !leading-tight text-[var(--text)] sm:!text-[40px]">
              {part(shown, { day: 'numeric', month: 'long', year: 'numeric' })}
            </h2>
            <p className="mt-1 text-sm text-[var(--secondary)]">{part(shown, { weekday: 'long' })}{items.length ? ` · ${items.length} düzenleme ve karar` : ''}</p>
          </div>
          {day?.issues.length === 1 ? (
            <a href={day.issues[0]!.pdfUrl} target="_blank" rel="noopener noreferrer" className={ACTION_MAIN}
              onClick={(event) => open(event, calendarLabel(day.date), day.issues[0]!.pdfUrl, day.issues[0]!.pdfBytes)}>
              <FileText aria-hidden className="h-[18px] w-[18px]" />Gazetenin tamamı
              <span className="text-xs font-normal text-[var(--secondary)]">{sizeLabel(day.issues[0]!.pdfBytes)}</span>
            </a>
          ) : null}
        </div>

        <div ref={strip} role="group" aria-label="Gün seçin" className="-mx-5 mt-6 flex gap-1.5 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:-mx-8 sm:px-8">
          {days.map((value) => {
            const active = value === shown;
            return (
              <button key={value} type="button" aria-current={active ? 'date' : undefined} aria-label={calendarLabel(value)} onClick={() => load(value)}
                className={cn('flex min-h-[60px] min-w-[54px] flex-1 shrink-0 flex-col items-center justify-center !rounded-[10px] border text-center transition-colors',
                  active ? SELECTED : 'border-transparent text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--primary),transparent_92%)]')}>
                <span className={cn('text-xs', active ? 'text-white' : 'text-[var(--secondary)]')}>{value === today ? 'Bugün' : part(value, { weekday: 'short' })}</span>
                <span className="text-lg font-semibold leading-6">{Number(value.slice(8))}</span>
              </button>
            );
          })}
        </div>

        {day && day.issues.length > 1 ? (
          <div className="mt-5">
            <p className="text-sm text-[var(--secondary)]">Bu gün {day.issues.length} sayı yayımlandı. PDF’leri:</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {day.issues.map((issue) => (
                <a key={issue.id} href={issue.pdfUrl} target="_blank" rel="noopener noreferrer" aria-label={`${issue.name}, tam PDF`} className={chip(false)}
                  onClick={(event) => open(event, `${calendarLabel(day.date)} · ${issue.name}`, issue.pdfUrl, issue.pdfBytes)}>
                  <FileText aria-hidden className="h-4 w-4" />{issue.name}
                  <span className="text-xs font-normal text-[var(--secondary)]">{sizeLabel(issue.pdfBytes)}</span>
                </a>
              ))}
            </div>
          </div>
        ) : null}

        {groups.length > 1 && items.length > 3 ? (
          <div role="group" aria-label="Türe göre süz" className="-mx-5 mt-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] sm:-mx-8 sm:flex-wrap sm:px-8">
            {[{ id: null, label: 'Öne çıkanlar', count: 0 }, ...groups].map((entry) => (
              <button key={entry.label} type="button" aria-pressed={group === entry.id} className={chip(group === entry.id)} onClick={() => { setGroup(entry.id); setShowAll(false); }}>
                {entry.label}{entry.count ? <span className={group === entry.id ? 'text-white' : 'text-[var(--secondary)]'}>{entry.count}</span> : null}
              </button>
            ))}
          </div>
        ) : null}
        {day && date === null && day.date < today ? <p className="mt-4 text-sm text-[var(--text)]">Bugünün sayısı henüz yayımlanmadı; son yayımlanan sayı gösteriliyor.</p> : null}
      </header>

      <div className="mt-6 border-t border-[var(--border)]">
        {state === 'loading' ? (
          <div role="status" className="space-y-8 px-5 py-8 sm:px-8">
            <span className="sr-only">Resmî Gazete okunuyor…</span>
            {[1, 2, 3].map((value) => (
              <div key={value} aria-hidden className="space-y-3 motion-safe:animate-pulse">
                <div className="h-5 w-24 rounded-full bg-[var(--border)]" /><div className="h-7 w-4/5 max-w-[40rem] rounded bg-[var(--border)]" /><div className="h-4 w-3/5 max-w-[30rem] rounded bg-[var(--border)]" />
              </div>
            ))}
          </div>
        ) : null}
        {state === 'error' ? (
          <div role="alert" className="space-y-4 px-5 py-8 text-[15px] sm:px-8">
            <p>Resmî Gazete sitesine şu anda ulaşılamıyor. Gazeteyi kendi sitesinden açabilirsiniz.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={ACTION_MAIN} onClick={() => load(date)}>Yeniden dene</button>
              <a href={HOME} target="_blank" rel="noopener noreferrer" className={ACTION}><ExternalLink aria-hidden className="h-[18px] w-[18px]" />resmigazete.gov.tr</a>
            </div>
          </div>
        ) : null}
        {state === 'ready' && !day ? <p className="px-5 py-8 text-[15px] sm:px-8">{shown === today ? 'Bugünün sayısı henüz yayımlanmadı.' : 'Bu tarihte yayımlanmış bir sayı bulunamadı.'}</p> : null}
        {day ? <ul className="divide-y divide-[var(--border)]">{visible.map(article)}</ul> : null}
        {matching.length > FIRST_COUNT ? (
          <div className="border-t border-[var(--border)] p-5 text-center">
            <button type="button" aria-expanded={showAll} className={ACTION_MAIN} onClick={() => setShowAll((value) => !value)}>
              {showAll ? 'Daha az göster' : `${matching.length - FIRST_COUNT} başlık daha göster`}
            </button>
          </div>
        ) : null}
        {Object.keys(summaries).length ? <p className="border-t border-[var(--border)] px-5 py-4 text-xs leading-5 text-[var(--secondary)] sm:px-8">Noblerai özetleri ve kısa başlıkları hata içerebilir. Resmî metin esastır.</p> : null}
      </div>
      {doc ? <DocumentViewer doc={doc} close={() => setDoc(null)} /> : null}
    </section>
  );
}

function DocumentViewer({ doc, close }: { doc: { title: string; url: string }; close: () => void }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <WorkspaceDialog label={doc.title} close={close}>
      <div className="flex h-[88vh] w-full flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] p-4 pl-6">
          <h2 className="line-clamp-2 pt-2 !text-base font-semibold !leading-6">{doc.title}</h2>
          <div className="flex shrink-0 gap-1">
            <a href={doc.url} target="_blank" rel="noopener noreferrer" className={ACTION}><ExternalLink aria-hidden className="h-[18px] w-[18px]" />Yeni sekmede aç</a>
            <Button type="button" variant="outline" className="!rounded-[10px]" onClick={close}>Kapat</Button>
          </div>
        </div>
        <div className="relative flex-1 bg-white">
          {loaded ? null : <p role="status" className="absolute inset-x-0 top-6 text-center text-sm text-neutral-600">Belge açılıyor… Açılmazsa “Yeni sekmede aç”ı kullanın.</p>}
          <iframe src={doc.url} title={doc.title} referrerPolicy="no-referrer" onLoad={() => setLoaded(true)} className="relative h-full w-full border-0" />
        </div>
      </div>
    </WorkspaceDialog>
  );
}
