import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FileText, Search } from 'lucide-react';
import { useReturnFocus } from '@/components/ui/workspace-dialog';
import { useFieldErrors } from '@/components/ui/field-errors';
import type { useGuest } from '@/components/guest/context';
import { loadCaseDocument, searchCaseDocuments, type CaseGroup, type Origin } from '@/lib/hukuk-ai/case-documents';
import { approvalProblem, maskRisks, prepareDocument, riskRanges } from '@/lib/hukuk-ai/redact';

/** Henüz onaylanmamış belge. İçerik her zaman maskelenmiş metindir. */
export type PendingDocument = { name: string; content: string; origin: Origin };
type Guest = ReturnType<typeof useGuest>;

function Sheet({ title, close, busy, wide, children }: { title: string; close: () => void; busy?: boolean; wide?: boolean; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useReturnFocus();
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={'noblerai-dialog hai-sheet' + (wide ? ' noblerai-pdf' : '')}
      aria-labelledby="hai-sheet-title"
      onKeyDown={(event) => event.key === 'Escape' && event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <h2 id="hai-sheet-title">{title}</h2>
      {children}
    </dialog>
  );
}

export function DocumentPicker({ guest, close, onPick }: { guest: Guest; close: () => void; onPick: (document: PendingDocument) => void }) {
  const [query, setQuery] = useState('');
  const [groups, setGroups] = useState<CaseGroup[] | null>(null);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reading, setReading] = useState('');
  const [failure, setFailure] = useState('');
  const local = useRef(guest);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    let current = true;
    setLoading(true);
    const timer = setTimeout(
      async () => {
        try {
          const result = await searchCaseDocuments(local.current, query.trim(), page);
          if (!current) return;
          setGroups((old) => (page > 1 && old ? [...old, ...result.groups] : result.groups));
          setMore(result.more);
          setFailure('');
        } catch (error) {
          if (current) setFailure(error instanceof Error ? error.message : 'Dosya listesi alınamadı.');
        } finally {
          if (current) setLoading(false);
        }
      },
      page > 1 ? 0 : 250,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, page]);
  async function pick(caseId: string, documentId: string) {
    if (reading) return;
    setReading(documentId);
    setFailure('');
    try {
      const { origin, text } = await loadCaseDocument(local.current, caseId, documentId);
      if (live.current) onPick({ name: origin.name, origin, content: prepareDocument(text) });
    } catch (error) {
      if (!live.current) return;
      setFailure(error instanceof Error ? error.message : 'Belge okunamadı.');
      setReading('');
    }
  }
  return (
    <Sheet title="Dosyadan belge seç" close={close} wide>
      <p>Belge bu cihazda okunur ve maskelenir. Siz onaylamadan Noblerai’ye gönderilmez.</p>
      <div className="hai-find">
        <Search aria-hidden="true" />
        <input
          type="search"
          autoFocus
          aria-label="Dosya adı veya koduyla ara"
          placeholder="Dosya adı veya kodu"
          maxLength={120}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
        />
      </div>
      {failure && <p role="alert" className="hai-alert">{failure}</p>}
      <p role="status" className="hai-count">
        {reading ? 'Belge bu cihazda okunuyor…' : loading ? 'Dosyalar yükleniyor…' : groups && !groups.length ? 'Eşleşen dosya yok.' : groups ? groups.length + ' dosya gösteriliyor.' : ''}
      </p>
      {groups?.map((group) => (
        <section key={group.id} className="hai-case" aria-label={[group.code, group.title].filter(Boolean).join(' · ')}>
          <h3>{[group.code, group.title].filter(Boolean).join(' · ')}</h3>
          {group.error ? (
            <p>{group.error}</p>
          ) : group.documents.length ? (
            <ul>
              {group.documents.map((item) => (
                <li key={item.id}>
                  {item.block ? (
                    <div className="hai-blocked">
                      <span>{item.name}</span>
                      <small>{item.block}</small>
                    </div>
                  ) : (
                    <button type="button" disabled={!!reading} onClick={() => void pick(group.id, item.id)}>
                      <FileText aria-hidden="true" />
                      {item.name}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p>Bu dosyada belge yok.</p>
          )}
        </section>
      ))}
      <footer>
        {more && (
          <button type="button" disabled={loading || !!reading} onClick={() => setPage(page + 1)}>
            Daha fazla dosya
          </button>
        )}
        <button type="button" onClick={close}>Vazgeç</button>
      </footer>
    </Sheet>
  );
}

export function DocumentReview({ document: pending, close, approve }: { document: PendingDocument; close: () => void; approve: (content: string) => void }) {
  const [content, setContent] = useState(pending.content);
  const field = useRef<HTMLTextAreaElement>(null);
  const problems = useFieldErrors();
  const checked = useDeferredValue(content);
  const risks = useMemo(() => riskRanges(checked), [checked]);
  const { origin } = pending;
  function show(start: number, end: number) {
    const node = field.current;
    if (!node) return;
    node.focus();
    node.setSelectionRange(start, end);
    // Tarayıcı seçimi kendiliğinden görünür alana kaydırmaz.
    node.scrollTop = Math.max(0, (start / Math.max(1, content.length)) * node.scrollHeight - node.clientHeight / 2);
  }
  return (
    <Sheet title="Belgeyi kontrol edin" close={close} wide>
      <p className="hai-origin">
        <b>{pending.name}</b>
        {origin.caseTitle && <> · {[origin.caseCode, origin.caseTitle].filter(Boolean).join(' · ')}</>}
      </p>
      <p className="hai-warn">
        Bu metin Google Gemini’ye gönderilir ve model geliştirmede kullanılabilir. Kalan kişisel bilgileri silin.
      </p>
      {risks.length > 0 && (
        <div className="hai-risks" role="group" aria-label="Kişisel bilgi olabilecek bölümler">
          <span>{risks.length} bölümde kişisel bilgi olabilir:</span>
          {risks.slice(0, 6).map((risk) => (
            <button type="button" key={risk.start} onClick={() => show(risk.start, risk.end)}>
              {checked.slice(risk.start, risk.end).replace(/\s+/g, ' ').slice(0, 32)}
            </button>
          ))}
          <button type="button" className="hai-mask" onClick={() => setContent(maskRisks(content))}>Tümünü maskele</button>
        </div>
      )}
      <label htmlFor="hai-review-text" className="hai-label">Gönderilecek metin</label>
      <textarea
        id="hai-review-text"
        ref={field}
        rows={11}
        {...problems.field('content')}
        value={content}
        onChange={(event) => setContent(event.target.value)}
      />
      {problems.message('content')}
      <p>Onayladıktan sonra yapılacak işlemi seçersiniz. Bu pencerede hiçbir şey gönderilmez.</p>
      <footer>
        <button type="button" onClick={close}>Vazgeç</button>
        <button
          type="button"
          className="hai-main"
          onClick={() => {
            if (!problems.check({ content: approvalProblem(content) })) approve(content.trim());
          }}
        >
          Kontrol ettim, gönder
        </button>
      </footer>
    </Sheet>
  );
}
