import { useEffect, useRef, useState } from 'react';
import { FileText, Search } from 'lucide-react';
import type { useGuest } from '@/components/guest/context';
import { loadCaseDocument, searchCaseDocuments, type CaseGroup, type Origin } from '@/lib/hukuk-ai/case-documents';
import type { Masked } from '@/lib/hukuk-ai/pseudonyms';
import { Sheet } from './sheet';

/** İçerik her zaman etiketli metindir; ham metin saklanmaz. */
/** Cihazdan seçilen PDF; yalnız kullanıcı "Orijinal PDF'yi de sakla" derse yüklenir. */
type Original = { original?: File; keep?: boolean };
export type ChosenDocument = { name: string; content: string; origin: Origin } & Original;
export type PendingDocument = { name: string; origin: Origin; masked: Masked } & Original;
type Guest = ReturnType<typeof useGuest>;

export function DocumentPicker({ guest, mask, close, onPick }: { guest: Guest; mask: (text: string) => Masked; close: () => void; onPick: (document: PendingDocument) => void }) {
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
      if (live.current) onPick({ name: origin.name, origin, masked: mask(text) });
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
