'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { BotCheck } from '@/components/auth/bot-check';
import { useGuest } from '@/components/guest/context';
import { MaskReview } from '@/components/hukuk-ai/mask-review';
import '@/components/hukuk-ai/workspace.css';
import { DialogError, DialogFrame } from '@/components/tools/udf/dialog-frame';
import type { DocumentRow } from '@/lib/dashboard/case-document-list';
import {
  joinSources, MAX_SUMMARY_DOCUMENTS, nameSources, staleReason, suggestDocuments, SUMMARY_LIMIT, summarySections,
  type SavedSummary, type SummarySource,
} from '@/lib/dashboard/case-summary';
import { formatDateTR } from '@/lib/date';
import { loadCaseDocument } from '@/lib/hukuk-ai/case-documents';
import { documentBlock } from '@/lib/hukuk-ai/files';
import { emptyVault, maskText, type Masked } from '@/lib/hukuk-ai/pseudonyms';
import { restoreText } from '@/lib/hukuk-ai/restore';
import { muted, panel, quietButton, solidButton } from './action-menu';

type Ready = { masked: Masked; sources: SummarySource[]; notes: string[] };
type View =
  | { name: 'closed' }
  | { name: 'choose' }
  | { name: 'reading'; text: string }
  | { name: 'review'; ready: Ready }
  | { name: 'working'; ready: Ready; approved: Masked };

/** Dosyanın özeti. Belgeler bu cihazda okunup maskelenir; kullanıcı gördüğü metni onaylamadan istek çıkmaz. */
export function CaseSummary({ caseId, documents, saved, save, locked }: {
  caseId: string;
  documents: DocumentRow[];
  saved: SavedSummary | null;
  /** Hata varsa nedenini döndürür. */
  save: (text: string, documentIds: string[]) => Promise<string | null>;
  locked?: boolean;
}) {
  const guest = useGuest();
  const [view, setView] = useState<View>({ name: 'closed' });
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [unsaved, setUnsaved] = useState<{ text: string; ids: string[] } | null>(null);
  const [challenge, setChallenge] = useState<boolean | null>(null);
  const [cycle, setCycle] = useState(0);
  const stop = useRef<AbortController | null>(null);
  const run = useRef(0);
  useEffect(() => () => {
    run.current += 1;
    stop.current?.abort();
  }, []);

  const rows = useMemo(
    () => documents.map((row) => ({ ...row, block: guest ? null : documentBlock(row.name, row.size) })),
    [documents, guest],
  );
  const stale = saved && staleReason(saved, documents);
  const shown = unsaved?.text ?? saved?.text;

  function start() {
    setError('');
    setMessage('');
    setChosen(suggestDocuments(rows.filter((row) => !row.block)));
    setView({ name: 'choose' });
  }
  function close() {
    run.current += 1;
    stop.current?.abort();
    setView({ name: 'closed' });
  }

  async function read() {
    const turn = ++run.current;
    const sources: SummarySource[] = [];
    const notes: string[] = [];
    setError('');
    const picked = rows.filter((row) => chosen.includes(row.id)).sort((a, b) => a.day.localeCompare(b.day));
    for (const [index, row] of picked.entries()) {
      setView({ name: 'reading', text: `${index + 1} / ${picked.length} okunuyor: ${row.name}` });
      try {
        const { text } = await loadCaseDocument(guest, caseId, row.id);
        sources.push({ id: row.id, name: row.name, kind: row.kind, text });
      } catch (cause) {
        notes.push(`“${row.name}” okunamadı ve özete katılmayacak: ${cause instanceof Error ? cause.message : 'bilinmeyen hata.'}`);
      }
      if (turn !== run.current) return;
    }
    if (!sources.length) {
      setError(notes.join(' '));
      setView({ name: 'choose' });
      return;
    }
    const { text, shortened } = joinSources(sources);
    if (shortened.length) notes.push(`Uzun olduğu için yalnız başı ve sonu gönderilecek: ${shortened.join(', ')}.`);
    setView({ name: 'review', ready: { masked: maskText(text, emptyVault()), sources, notes } });
  }

  async function approve(ready: Ready, approved: Masked) {
    const turn = ++run.current;
    setError('');
    setView({ name: 'working', ready, approved });
    const required = await fetch('/api/noblerai/challenge', { cache: 'no-store' })
      .then((response) => response.json())
      .then((data: { required?: boolean }) => data.required === true)
      .catch(() => false);
    // Bu sırada pencere kapatıldıysa metin gönderilmez.
    if (turn !== run.current) return;
    setChallenge(required);
    if (!required) await send(ready, approved, '');
  }

  async function send(ready: Ready, approved: Masked, token: string) {
    const turn = ++run.current;
    const controller = new AbortController();
    stop.current = controller;
    setChallenge(false);
    try {
      const response = await fetch('/api/hukuk-ai/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { 'x-turnstile-token': token } : {}) },
        body: JSON.stringify({ action: 'caseSummary', text: approved.text }),
        signal: controller.signal,
      });
      const payload = (await response.json().catch(() => null)) as { answer?: string; error?: string } | null;
      if (!response.ok || !payload?.answer) throw new Error(payload?.error ?? 'Özet hazırlanamadı. Tekrar deneyin.');
      const text = nameSources(restoreText(payload.answer, approved.vault), ready.sources.map((source) => source.name));
      if (turn !== run.current) return;
      setView({ name: 'closed' });
      await keep(text, ready.sources.map((source) => source.id));
    } catch (cause) {
      if (turn !== run.current) return;
      setError(cause instanceof TypeError ? 'Bağlantı kurulamadı. İnternetinizi kontrol edip tekrar deneyin.' : cause instanceof Error ? cause.message : 'Özet hazırlanamadı.');
      setCycle((value) => value + 1);
      // Onaylanan metin durur; yeniden okumak gerekmez.
      setView({ name: 'review', ready: { ...ready, masked: approved } });
    }
  }

  async function keep(text: string, ids: string[]) {
    const problem = await save(text, ids).catch(() => 'Bağlantı kurulamadı.');
    setUnsaved(problem ? { text, ids } : null);
    setMessage(problem ? '' : 'Özet dosyaya kaydedildi.');
    setError(problem ? `Özet hazırlandı ama kaydedilemedi: ${problem}` : '');
  }

  const tooMany = chosen.length > MAX_SUMMARY_DOCUMENTS;
  return (
    <section className={`${panel} space-y-4 text-sm`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Dosya özeti</h2>
        {!locked && (
          <button type="button" className={solidButton} disabled={!documents.length} onClick={start}>
            <Sparkles size={16} aria-hidden /> {saved ? 'Özeti yenile' : 'Özet hazırla'}
          </button>
        )}
      </div>
      {stale && !unsaved && <p role="status" className="rounded-lg border border-[var(--warning)] p-3 font-medium">{stale}</p>}
      {view.name === 'closed' && error && <p role="alert" className="field-error font-medium">{error}</p>}
      {unsaved && <button type="button" className={quietButton} onClick={() => void keep(unsaved.text, unsaved.ids)}>Yeniden kaydet</button>}
      <p role="status" className="empty:hidden">{message}</p>
      {shown ? (
        <>
          {summarySections(shown).map((section, index) => (
            <div key={index}>
              {section.title && <h3 className="font-semibold">{section.title}</h3>}
              <ul className={section.title ? 'mt-1 list-disc space-y-1 pl-5' : 'space-y-1'}>
                {section.items.map((item, at) => <li key={at} className="break-words">{item}</li>)}
              </ul>
            </div>
          ))}
          <p className={`text-xs ${muted}`} suppressHydrationWarning>
            {saved && !unsaved && `${formatDateTR(saved.at)} tarihinde hazırlandı. `}
            {saved && !unsaved && !saved.documentIds
              ? 'Bu eski özet belgeler okunmadan hazırlanmıştı; “Özeti yenile” ile belgelerden hazırlayabilirsiniz.'
              : 'Yapay zekâ yanılabilir; önemli bilgileri belgenin aslından kontrol edin.'}
          </p>
        </>
      ) : (
        <p className={muted}>
          {documents.length
            ? 'Henüz özet yok. Dava ve cevap dilekçesi, son rapor ve son karar seçili gelir; belgeleri değiştirebilirsiniz.'
            : 'Özet için önce dosyaya belge ekleyin.'}
        </p>
      )}

      {view.name === 'choose' && (
        <DialogFrame title="Hangi belgelerden özet hazırlansın?" close={close}>
          <form
            className="space-y-4 text-sm"
            onSubmit={(event) => {
              event.preventDefault();
              void read();
            }}
          >
            <fieldset className="max-h-[45vh] space-y-1 overflow-y-auto">
              <legend className="sr-only">Belgeler</legend>
              {rows.map((row) => (
                <label key={row.id} className="flex items-start gap-3 rounded-lg p-2 hover:bg-[var(--muted)]">
                  <input
                    type="checkbox"
                    className="mt-1"
                    disabled={!!row.block}
                    checked={chosen.includes(row.id)}
                    onChange={(event) => setChosen((old) => (event.target.checked ? [...old, row.id] : old.filter((id) => id !== row.id)))}
                  />
                  <span className="min-w-0">
                    <span className="block break-words font-medium">{row.name}</span>
                    <span className={`text-xs ${muted}`}>{row.block ?? [row.kind, row.day && formatDateTR(row.day)].filter(Boolean).join(' · ')}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <p className={`text-xs ${muted}`}>Belgeler bu cihazda okunur. Gönderilecek metni maskelenmiş hâliyle önce siz görürsünüz.</p>
            {tooMany && <p role="alert" className="field-error font-medium">En fazla {MAX_SUMMARY_DOCUMENTS} belge seçin.</p>}
            <DialogError>{error}</DialogError>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={quietButton} onClick={close}>Vazgeç</button>
              <button type="submit" className={solidButton} disabled={!chosen.length || tooMany}>Belgeleri oku</button>
            </div>
          </form>
        </DialogFrame>
      )}
      {(view.name === 'reading' || view.name === 'working') && (
        <DialogFrame title="Özet hazırlanıyor" close={close}>
          <p role="status" className="flex items-center gap-2 break-words text-sm">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
            {view.name === 'reading' ? view.text : challenge ? 'Devam etmek için güvenlik kutusunu işaretleyin.' : 'Noblerai belgeleri özetliyor…'}
          </p>
          {view.name === 'working' && challenge && (
            <BotCheck action="noblerai" cycle={cycle} onToken={(token) => token && void send(view.ready, view.approved, token)} />
          )}
          <div className="flex justify-end">
            <button type="button" className={quietButton} onClick={close}>Durdur</button>
          </div>
        </DialogFrame>
      )}
      {view.name === 'review' && (
        // Pencerenin görünümü Noblerai stiline bağlı; sarmalayıcı sayfada yer kaplamaz.
        <div className="hai" style={{ display: 'contents' }}>
          <MaskReview
            title="Gönderilecek metni kontrol edin"
            intro={
              <>
                {error && <p role="alert" className="field-error font-medium">{error}</p>}
                {view.ready.notes.map((note) => <p key={note}>{note}</p>)}
              </>
            }
            label="Gönderilecek metin"
            note="Belge adları gönderilmez. Özet, gerçek adlar bu cihazda yerleştirilerek dosyaya kaydedilir ve günlük düzeltme hakkınızdan birini kullanır."
            action="Maskeli metni gönder"
            limit={SUMMARY_LIMIT}
            initial={view.ready.masked}
            close={close}
            approve={(approved) => void approve(view.ready, approved)}
          />
        </div>
      )}
    </section>
  );
}
