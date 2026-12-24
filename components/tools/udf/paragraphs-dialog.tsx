'use client';

import { useState, type FormEvent } from 'react';
import type { JSONContent } from '@tiptap/react';
import { Button } from '@/components/ui/button';
import { saveTemplate, uniqueName, type BrowserDocument } from '@/lib/udf/browser-documents';
import { STARTER_PARAGRAPHS, matches, paragraphsKey, plainText, starterContent, suggestedName } from '@/lib/udf/paragraphs';
import { DialogError, DialogFrame } from './dialog-frame';
import { useLibrary } from './use-library';

const FIELD = 'h-10 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3';
const STARTERS = STARTER_PARAGRAPHS.map(({ name, text }) => ({ id: `hazir:${name}`, name, content: starterContent(text), savedAt: '' }));

/** Sık kullanılan paragraflar. Büro üyelerinde hesapta da saklanır. */
export function ParagraphsDialog({ owner, account, selected, saving, close, onInsert }: {
  owner: string;
  account: boolean;
  /** Editörde seçili metin; yeni paragraf olarak saklanabilir. */
  selected: JSONContent | null;
  /** Doğrudan kaydetme bölümü açık gelir. */
  saving: boolean;
  close: () => void;
  onInsert: (item: BrowserDocument) => void;
}) {
  const key = paragraphsKey(owner);
  const { items, state, problem, remove, refresh } = useLibrary(key, account ? 'paragraph' : undefined, { owner, from: 'paragraph' });
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(saving && Boolean(selected));
  const [name, setName] = useState(() => (selected ? suggestedName(selected) : ''));
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const visible = [...items, ...STARTERS].filter((item) => !query.trim() || matches(item, query.trim()));

  function save(event: FormEvent) {
    event.preventDefault();
    if (!selected || !name.trim()) return;
    const title = uniqueName(name.trim(), items.map((item) => item.name));
    if (!saveTemplate(window.localStorage, key, { id: crypto.randomUUID(), name: title, content: selected, savedAt: new Date().toISOString() })) {
      setError('Paragraf kaydedilemedi, tarayıcıda yer kalmamış. Eski paragraflardan veya Dilekçelerim’den birini silin.');
      return;
    }
    setError('');
    refresh();
    setSaved(`“${title}” kaydedildi.`);
    setAdding(false);
  }

  return (
    <DialogFrame title="Hazır paragraflarım" close={close}>
      {adding && selected ? (
        <form className="space-y-3 rounded-lg border border-[var(--border)] p-3 text-sm" onSubmit={save}>
          <p className="line-clamp-4 text-[var(--secondary)]">{plainText(selected)}</p>
          <label className="block space-y-1">
            <span>Paragrafın adı</span>
            <input autoFocus value={name} maxLength={80} className={FIELD} onChange={(event) => setName(event.target.value)} />
          </label>
          <div className="flex justify-end gap-2">
            <Button size="sm" type="button" variant="outline" onClick={() => setAdding(false)}>
              Vazgeç
            </Button>
            <Button size="sm" type="submit" disabled={!name.trim()}>
              Kaydet
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="min-w-0 flex-1 basis-56 text-[var(--secondary)]">
            {selected ? 'Seçtiğiniz metni buraya ekleyebilirsiniz.' : 'Yeni paragraf eklemek için önce belgede bir metin seçin.'}
          </p>
          <Button size="sm" variant="outline" disabled={!selected} onClick={() => setAdding(true)}>
            Seçili metni kaydet
          </Button>
        </div>
      )}
      <DialogError>{error || problem}</DialogError>
      {state === 'loading' && <p role="status" className="text-sm text-[var(--secondary)]">Hesaptaki paragraflar alınıyor...</p>}
      {saved && <p role="status" className="text-sm">{saved}</p>}
      <input type="search" aria-label="Paragraflarda ara" placeholder="Ad veya metin ara" value={query} className={`${FIELD} text-sm`} onChange={(event) => setQuery(event.target.value)} />
      {visible.length === 0 && <p className="text-sm">Aramaya uyan paragraf yok.</p>}
      <ul className="max-h-[46vh] divide-y divide-[var(--border)] overflow-y-auto">
        {visible.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-2 py-3">
            <div className="min-w-0 flex-1 basis-52">
              <p className="break-words text-sm font-medium">{item.name}</p>
              <p className="line-clamp-2 break-words text-xs text-[var(--secondary)]">{plainText(item.content)}</p>
            </div>
            {deleting === item.id ? (
              <>
                <span className="text-sm">Çöpe taşınsın mı?</span>
                <Button size="sm" variant="outline" onClick={() => setDeleting(null)}>
                  Vazgeç
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => {
                    void remove(item);
                    setDeleting(null);
                  }}
                >
                  Taşı
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" aria-label={`${item.name} paragrafını ekle`} onClick={() => onInsert(item)}>
                  Ekle
                </Button>
                {item.savedAt && (
                  <Button size="sm" variant="outline" aria-label={`${item.name} paragrafını sil`} onClick={() => setDeleting(item.id)}>
                    Sil
                  </Button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-[var(--secondary)]">
        Paragraf, imlecin bulunduğu paragrafın altına eklenir. Sildiğiniz paragrafı UDF giriş ekranındaki Çöp Kutusu’ndan geri alabilirsiniz.{' '}
        {state === 'on' ? 'Paragraflarınız hesabınızda saklanır, giriş yaptığınız her bilgisayarda görünür.' : 'Paragraflar bu tarayıcıda durur, başka bilgisayarda görünmez.'}
      </p>
      <div className="flex justify-end">
        <Button variant="outline" onClick={close}>
          Kapat
        </Button>
      </div>
    </DialogFrame>
  );
}
