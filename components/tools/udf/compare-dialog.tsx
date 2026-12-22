'use client';

import { useMemo, useState } from 'react';
import type { JSONContent } from '@tiptap/react';
import { compareDocuments, type DiffPart } from '@/apps/web/lib/editor/review/compareDocuments';
import { mapEditorJsonToDocModel } from '@/apps/web/lib/editor/udf';
import { Button } from '@/components/ui/button';
import { DialogError, DialogFrame } from './dialog-frame';
import { OPENABLE_FILES, openDocumentFile, type OpenedFile } from './files';

function Part({ part }: { part: DiffPart }) {
  if (part.type === 'added') return <ins className="bg-green-100 text-green-900 no-underline">{part.text}</ins>;
  if (part.type === 'removed') return <del className="bg-red-100 text-red-900">{part.text}</del>;
  return <span>{part.text}</span>;
}

export function CompareDialog({ name, content, close }: { name: string; content: JSONContent; close: () => void }) {
  const [other, setOther] = useState<OpenedFile | null>(null);
  const [otherIsNewer, setOtherIsNewer] = useState(false);
  const [onlyChanges, setOnlyChanges] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const rows = useMemo(() => {
    if (!other) return null;
    const open = mapEditorJsonToDocModel(content);
    const chosen = mapEditorJsonToDocModel(other.content);
    return otherIsNewer ? compareDocuments(open, chosen) : compareDocuments(chosen, open);
  }, [content, other, otherIsNewer]);
  const count = (type: string) => rows?.filter((row) => row.type === type).length ?? 0;
  const visible = rows?.filter((row) => !onlyChanges || row.type !== 'same') ?? [];

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      setOther(await openDocumentFile(file));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Dosya açılamadı.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogFrame title="Belgeyi karşılaştır" close={close} busy={busy} wide>
      <label className="block space-y-1 text-sm">
        <span>“{name}” ile karşılaştırılacak UDF veya Word dosyası</span>
        <input
          type="file"
          accept={OPENABLE_FILES}
          className="block"
          onChange={(event) => {
            void pick(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </label>
      <DialogError>{error}</DialogError>
      {rows && other && (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              Yeni sürüm
              <select
                value={otherIsNewer ? 'other' : 'open'}
                onChange={(event) => setOtherIsNewer(event.target.value === 'other')}
                className="h-9 max-w-60 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2"
              >
                <option value="open">Açık belge: {name}</option>
                <option value="other">Seçilen dosya: {other.name}</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={onlyChanges} onChange={(event) => setOnlyChanges(event.target.checked)} />
              Yalnızca farkları göster
            </label>
          </div>
          <p role="status" className="text-sm font-medium">
            {count('changed') + count('added') + count('removed')
              ? `${count('changed')} satır değişmiş, ${count('added')} satır eklenmiş, ${count('removed')} satır silinmiş.`
              : 'İki belgenin metni aynı.'}
          </p>
          {visible.length > 0 && (
            <ol className="max-h-[50vh] space-y-2 overflow-y-auto rounded-lg border bg-white p-4 text-sm text-black">
              {visible.map((row, index) => (
                <li key={index} className="whitespace-pre-wrap break-words">
                  {row.parts.map((part, partIndex) => (
                    <Part key={partIndex} part={part} />
                  ))}
                </li>
              ))}
            </ol>
          )}
          <p className="text-xs text-[var(--secondary)]">
            Kırmızı ve üstü çizili metin silinmiş, yeşil metin eklenmiştir. Biçim, görsel ve antet farkları gösterilmez.
          </p>
        </>
      )}
      <div className="flex justify-end">
        <Button variant="outline" disabled={busy} onClick={close}>
          Kapat
        </Button>
      </div>
    </DialogFrame>
  );
}
