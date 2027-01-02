'use client';

import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, FileText } from 'lucide-react';
import { Badge, type BadgeVariant } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { calendarLabel, todayKey } from '@/lib/date';
import { GAZETTE_WINDOW_DAYS, shiftDay } from '@/lib/news/gazette-types';
import type { GazetteDay, GazetteItem, GazetteKind, GazetteNotes } from '@/lib/news/gazette-types';

const HOME = 'https://www.resmigazete.gov.tr/';
const FIRST_COUNT = 5;
const VARIANTS: Partial<Record<GazetteKind, BadgeVariant>> = {
  kanun: 'critical', kararname: 'critical', aym: 'orange', yargitay: 'orange', danistay: 'orange',
  yonetmelik: 'blue', teblig: 'blue', genelge: 'blue', cumhurbaskani: 'blue',
};
const LINK = 'inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-2,var(--bg))] sm:min-h-9';

type Doc = { title: string; url: string };
// Yoğun günlerde tam gazete 260 MB'ı bulur; sayfa içinde açılırsa tarayıcı takılır.
const EMBED_BYTES = 60_000_000;

async function read<T>(date: string | null, part: 'liste' | 'alinti' | 'ozet', signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/dashboard/news/stream?gazete=${date ?? 'son'}&icerik=${part}`, { cache: 'no-store', signal });
  if (!response.ok) throw new Error('gazette');
  return (await response.json()) as T;
}

/** Telefonlar PDF'i sayfa içinde göstermez veya yalnız ilk sayfasını çizer; orada bağlantı yeni sekmede açılır. */
const canEmbed = () => navigator.pdfViewerEnabled !== false && window.matchMedia('(min-width: 768px) and (pointer: fine)').matches;

const sizeLabel = (bytes: number | null) => (bytes && bytes >= 1_000_000 ? ` (${Math.round(bytes / 1_000_000)} MB)` : '');

export function OfficialGazette() {
  const [date, setDate] = useState<string | null>(null);
  const [day, setDay] = useState<GazetteDay | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [excerpts, setExcerpts] = useState<GazetteNotes>({});
  const [summaries, setSummaries] = useState<GazetteNotes>({});
  const [pending, setPending] = useState({ alinti: true, ozet: true });
  const [showAll, setShowAll] = useState(false);
  const [doc, setDoc] = useState<Doc | null>(null);
  const request = useRef<AbortController | null>(null);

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
    void (async () => {
      try {
        const payload = await read<{ day: GazetteDay | null }>(next, 'liste', signal);
        if (signal.aborted) return;
        setDay(payload.day);
        setState('ready');
        if (!payload.day) return;
        const shown = payload.day.date;
        const fill = async (part: 'alinti' | 'ozet', apply: (notes: GazetteNotes) => void) => {
          const notes = await read<{ notes: GazetteNotes }>(shown, part, signal).then((value) => value.notes, () => ({}));
          if (signal.aborted) return;
          apply(notes);
          setPending((value) => ({ ...value, [part]: false }));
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
  const older = shiftDay(shown, -1);
  const newer = shiftDay(shown, 1);
  const items = day?.issues.flatMap((issue) => issue.items) ?? [];
  const featured = [...items].sort((a, b) => b.score - a.score).slice(0, FIRST_COUNT);
  const open = (event: MouseEvent, next: Doc, bytes: number | null = 0) => {
    if (bytes === null || bytes > EMBED_BYTES || event.metaKey || event.ctrlKey || event.shiftKey || !canEmbed()) return;
    event.preventDefault();
    setDoc(next);
  };

  const row = (item: GazetteItem) => {
    const excerpt = excerpts[item.id];
    const note = summaries[item.id] ?? excerpt;
    const waiting = !note && (pending.ozet || (pending.alinti && !item.isPdf));
    return (
      <li key={item.id} className="border-t border-[var(--border)] py-4 first:border-t-0">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--secondary)]">
          <Badge variant={VARIANTS[item.kind] ?? 'muted'}>{item.label}</Badge>
          {excerpt?.effective ? <span>Yürürlük: {excerpt.effective}</span> : null}
        </div>
        <h3 className="mt-2 break-words !text-[17px] font-semibold !leading-6 text-[var(--text)]">{item.title}</h3>
        {note ? (
          <p className="mt-1.5 break-words text-sm leading-6 text-[var(--text)]">
            <span className="text-[var(--secondary)]">{note.origin === 'metin' ? 'Metinden: ' : 'Yapay zekâ özeti: '}</span>
            {note.origin === 'metin' ? `“${note.text}”` : note.text}
          </p>
        ) : (
          <p className="mt-1.5 text-sm text-[var(--secondary)]">
            {waiting ? 'Özet hazırlanıyor…' : 'Bu belgenin özeti yok. Resmî metni açıp okuyabilirsiniz.'}
          </p>
        )}
        <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`${item.isPdf ? 'PDF’yi aç' : 'Resmî metni aç'}: ${item.title}`}
          onClick={(event) => open(event, item)} className={LINK + ' mt-2'}>
          <FileText aria-hidden className="h-4 w-4" />
          {item.isPdf ? 'PDF’yi aç' : 'Resmî metni aç'}
        </a>
      </li>
    );
  };

  return (
    <Card className="border-[var(--border)] shadow-sm">
      <CardContent className="!p-5 sm:!p-6">
        <section aria-labelledby="resmi-gazete">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="resmi-gazete" className="text-xl font-semibold tracking-tight text-[var(--text)]">Resmî Gazete</h2>
              <p className="mt-1 text-sm text-[var(--secondary)]" aria-live="polite">
                {calendarLabel(shown)}
                {day?.number ? ` · Sayı ${day.number}` : ''}
                {items.length ? ` · ${items.length} düzenleme ve karar` : ''}
              </p>
            </div>
            <div className="flex gap-2">
              <Button type="button" size="icon" variant="outline" aria-label="Önceki gün"
                disabled={older <= shiftDay(today, -GAZETTE_WINDOW_DAYS)} onClick={() => load(older)}>
                <ChevronLeft aria-hidden className="h-4 w-4" />
              </Button>
              <Button type="button" size="icon" variant="outline" aria-label="Sonraki gün"
                disabled={newer > today} onClick={() => load(newer)}>
                <ChevronRight aria-hidden className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {state === 'loading' ? <p role="status" className="mt-4 text-sm text-[var(--secondary)]">Resmî Gazete okunuyor…</p> : null}
          {state === 'error' ? (
            <div role="alert" className="mt-4 space-y-3 text-sm">
              <p>Resmî Gazete sitesine şu anda ulaşılamıyor. Gazeteyi kendi sitesinden açabilirsiniz.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => load(date)}>Yeniden dene</Button>
                <a href={HOME} target="_blank" rel="noopener noreferrer" className={LINK}>resmigazete.gov.tr <ExternalLink aria-hidden className="h-4 w-4" /></a>
              </div>
            </div>
          ) : null}
          {state === 'ready' && !day ? <p className="mt-4 text-sm">{shown === today ? 'Bugünün sayısı henüz yayımlanmadı.' : 'Bu tarihte yayımlanmış bir sayı bulunamadı.'}</p> : null}

          {day ? (
            <>
              {date === null && day.date < today ? <p className="mt-3 text-sm text-[var(--text)]">Bugünün sayısı henüz yayımlanmadı; son yayımlanan sayı gösteriliyor.</p> : null}
              <div className="mt-4 flex flex-wrap gap-2">
                {day.issues.map((issue) => (
                  <a key={issue.id} href={issue.pdfUrl} target="_blank" rel="noopener noreferrer" className={LINK}
                    onClick={(event) => open(event, { title: `${calendarLabel(day.date)} · ${issue.name}`, url: issue.pdfUrl }, issue.pdfBytes)}>
                    <FileText aria-hidden className="h-4 w-4" />
                    {issue.name}: tam PDF{sizeLabel(issue.pdfBytes)}
                  </a>
                ))}
              </div>
              {showAll ? day.issues.map((issue) => (
                <div key={issue.id} className="mt-4">
                  {day.issues.length > 1 ? <p className="text-sm font-semibold text-[var(--secondary)]">{issue.name}</p> : null}
                  <ul>{issue.items.map(row)}</ul>
                </div>
              )) : <ul className="mt-2">{featured.map(row)}</ul>}
              {items.length > FIRST_COUNT ? (
                <Button type="button" size="sm" variant="outline" className="!min-h-[44px]" aria-expanded={showAll} onClick={() => setShowAll((value) => !value)}>
                  {showAll ? 'Yalnız öne çıkanları göster' : `Tümünü göster (${items.length})`}
                </Button>
              ) : null}
              {Object.keys(summaries).length ? <p className="mt-4 text-xs leading-5 text-[var(--secondary)]">Yapay zekâ özetleri hata içerebilir. Resmî metin esastır.</p> : null}
            </>
          ) : null}
        </section>
      </CardContent>
      {doc ? <DocumentViewer doc={doc} close={() => setDoc(null)} /> : null}
    </Card>
  );
}

function DocumentViewer({ doc, close }: { doc: Doc; close: () => void }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <WorkspaceDialog label={doc.title} close={close}>
      <div className="flex h-[88vh] w-full flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] p-4">
          <h2 className="line-clamp-2 text-sm font-semibold leading-6">{doc.title}</h2>
          <div className="flex shrink-0 gap-2">
            <a href={doc.url} target="_blank" rel="noopener noreferrer" className={LINK}>Yeni sekmede aç <ExternalLink aria-hidden className="h-4 w-4" /></a>
            <Button type="button" size="sm" variant="outline" onClick={close}>Kapat</Button>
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
