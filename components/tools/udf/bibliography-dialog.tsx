'use client';

import { useState, type FormEvent } from 'react';
import type { Editor } from '@tiptap/react';
import { Trash2 } from 'lucide-react';
import { insertFootnote } from '@/apps/web/lib/editor/footnotes';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SOURCE_TYPES, addSource, citationText, findBibliography, formatSource, missingField, removeSource, runsText, type SourceType, type SourceValues } from '@/lib/udf/bibliography';
import { DialogError, DialogFrame } from './dialog-frame';

type Field = { id: string; label: string; placeholder?: string; required?: boolean };

/** Kaynakça belgedeki düz yazıdır; pencere onu okur, yeni künyeyi alfabetik yerine yazar ve kaynağa dipnotla atıf yapar. */
export function BibliographyDialog({ editor, close, announce }: { editor: Editor; close: () => void; announce: (message: string) => void }) {
  const [entries, setEntries] = useState(() => findBibliography(editor.state.doc)?.entries.map((entry) => entry.text) ?? []);
  const [type, setType] = useState<SourceType>('book');
  const [values, setValues] = useState<SourceValues>({});
  const [cite, setCite] = useState(false);
  const [page, setPage] = useState('');
  const [citing, setCiting] = useState<{ text: string; page: string } | null>(null);
  const [error, setError] = useState('');
  const fields: readonly Field[] = SOURCE_TYPES[type].fields;
  const runs = formatSource(type, values);
  const ready = !missingField(type, values);
  const refresh = () => setEntries(findBibliography(editor.state.doc)?.entries.map((entry) => entry.text) ?? []);

  function footnote(source: string, at: string): boolean {
    if (insertFootnote(editor, citationText(source, at))) return true;
    setError('Dipnot eklenemedi. Pencereyi kapatıp imleci bir yazının içine koyun.');
    return false;
  }

  function add(event: FormEvent) {
    event.preventDefault();
    setError('');
    const missing = missingField(type, values);
    if (missing) {
      setError(`“${missing}” alanını doldurun.`);
      return;
    }
    const text = runsText(runs);
    if (cite && !footnote(text, page)) return;
    const added = addSource(editor, runs);
    if (!added && !cite) {
      setError('Bu kaynak kaynakçada zaten var.');
      return;
    }
    announce(added ? 'Kaynak, kaynakçaya eklendi' : 'Dipnot eklendi, kaynak listede zaten vardı');
    setValues({});
    setPage('');
    refresh();
  }

  return (
    <DialogFrame title="Kaynakça" close={close} wide>
      {entries.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-medium">Belgedeki kaynaklar ({entries.length})</h3>
          <ul className="max-h-56 divide-y divide-[var(--border)] overflow-y-auto rounded-md border border-[var(--border)] text-sm">
            {entries.map((text) => (
              <li key={text} className="space-y-2 px-3 py-2">
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1 break-words">{text}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => setCiting(citing?.text === text ? null : { text, page: '' })}>
                    Dipnotla atıf yap
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="!px-2"
                    aria-label={`Kaynağı sil: ${text}`}
                    title="Kaynağı sil"
                    onClick={() => {
                      removeSource(editor, text);
                      refresh();
                    }}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </Button>
                </div>
                {citing?.text === text && (
                  <form
                    className="flex items-end gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      setError('');
                      if (!footnote(text, citing.page)) return;
                      close();
                      announce('Dipnot eklendi');
                    }}
                  >
                    <label className="block space-y-1">
                      <span>Sayfa (boş kalabilir)</span>
                      <Input autoFocus value={citing.page} maxLength={40} placeholder="125" onChange={(event) => setCiting({ text, page: event.target.value })} />
                    </label>
                    <Button type="submit">Dipnotu ekle</Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <form className="space-y-4" onSubmit={add}>
        <label className="block space-y-1 text-sm">
          <span>Yeni kaynağın türü</span>
          <select
            value={type}
            className="h-10 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3"
            onChange={(event) => {
              setType(event.target.value as SourceType);
              setError('');
            }}
          >
            {Object.entries(SOURCE_TYPES).map(([id, item]) => (
              <option key={id} value={id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map((field) => (
            <label key={field.id} className="block space-y-1 text-sm">
              <span>
                {field.label}
                {field.required ? ' *' : ''}
              </span>
              <Input value={values[field.id] ?? ''} placeholder={field.placeholder} maxLength={500} onChange={(event) => setValues({ ...values, [field.id]: event.target.value })} />
            </label>
          ))}
        </div>
        {ready && (
          <p className="rounded-md bg-[var(--muted)] px-3 py-2 text-sm" aria-live="polite">
            {runs.map((run, index) => (run.italic ? <em key={index}>{run.text}</em> : <span key={index}>{run.text}</span>))}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={cite} onChange={(event) => setCite(event.target.checked)} />
            İmlecin olduğu yere dipnot da ekle
          </label>
          {cite && (
            <label className="flex items-center gap-2">
              <span>Sayfa</span>
              <Input className="w-24" value={page} maxLength={40} onChange={(event) => setPage(event.target.value)} />
            </label>
          )}
        </div>
        <p className="text-sm text-[var(--secondary)]">Kaynaklar belgenin sonunda “KAYNAKÇA” başlığı altında alfabetik durur. Düz yazıdır; belgede elle de düzeltebilirsiniz.</p>
        <DialogError>{error}</DialogError>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>
            Kapat
          </Button>
          <Button type="submit">Kaynakçaya ekle</Button>
        </div>
      </form>
    </DialogFrame>
  );
}
