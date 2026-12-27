'use client';

import { useEffect, useRef, useState } from 'react';
import type { Editor, JSONContent } from '@tiptap/react';
import { ArrowDown, ArrowUp, Paperclip, Trash2 } from 'lucide-react';
import { findExhibits, missingExhibits, writeExhibits } from '@/apps/web/lib/editor/exhibits';
import { sanitizeBaseName, triggerDownload } from '@/apps/web/lib/editor/udf';
import { insertPlainText } from '@/apps/web/lib/editor/word-tools';
import { Button } from '@/components/ui/button';
import { DialogError, DialogFrame } from './dialog-frame';
import { EXHIBIT_FILES, ExhibitError, MAX_EXHIBIT_PAGES, isExhibitFile, readExhibitPages } from './exhibit-pages';
import { createPdf } from './files';

export type ExhibitRow = { id: string; name: string; was: number | null; file: File | null };

/** Belgedeki listeyi okur; daha önce seçilen dosyalar aynı adlı satırda kalır. */
export function readExhibitRows(editor: Editor, previous: ExhibitRow[]): ExhibitRow[] {
  const exhibits = findExhibits(editor.state.doc)?.exhibits ?? [];
  const rest = [...previous];
  return exhibits.map(({ name, was }) => {
    const at = rest.findIndex((row) => row.name === name);
    const [known] = at < 0 ? [] : rest.splice(at, 1);
    return { id: known?.id ?? crypto.randomUUID(), name, was, file: known?.file ?? null };
  });
}

const nameFromFile = (file: File) => file.name.normalize('NFC').replace(/(?:\.udf\.zip|\.[^.]+)$/i, '').replace(/[_]+/g, ' ').trim() || 'Belge';
const SIZE = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });

export function ExhibitsDialog({ editor, title, initial, readContent, close, onRows, onDone }: {
  editor: Editor;
  title: string;
  initial: ExhibitRow[];
  readContent: () => JSONContent;
  close: () => void;
  /** Seçilen dosyalar pencere kapanınca da hatırlanır. */
  onRows: (rows: ExhibitRow[]) => void;
  onDone: (message: string, warnings: string[]) => void;
}) {
  const [rows, setRows] = useState(() => readExhibitRows(editor, initial));
  const [covers, setCovers] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const stopRef = useRef<AbortController | null>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<string | null>(null);
  const busy = Boolean(progress);
  useEffect(() => () => stopRef.current?.abort(), []);

  const update = (id: string, patch: Partial<ExhibitRow>) => setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  const move = (index: number, step: number) =>
    setRows((current) => {
      const next = [...current];
      const [row] = next.splice(index, 1);
      if (row) next.splice(index + step, 0, row);
      return next;
    });

  function pick(files: File[], target: string | null) {
    const usable = files.filter((file) => isExhibitFile(file.name));
    setError(usable.length < files.length ? 'Yalnız PDF, JPG, PNG, UDF ve DOCX dosyaları eklenebilir.' : '');
    if (target) {
      const [file] = usable;
      const row = rows.find((item) => item.id === target);
      if (file) update(target, { file, ...(row?.name.trim() ? {} : { name: nameFromFile(file) }) });
    } else setRows((current) => [...current, ...usable.map((file) => ({ id: crypto.randomUUID(), name: nameFromFile(file), was: null, file }))]);
    setTarget(null);
  }

  function openPicker(id: string | null) {
    setTarget(id);
    if (pickRef.current) {
      pickRef.current.multiple = !id;
      pickRef.current.click();
    }
  }

  /** Listeyi belgeye yazar; satırlar artık belgedeki numaralarını taşır. */
  function write(): { rows: ExhibitRow[]; warnings: string[] } {
    const { removedReferences } = writeExhibits(editor, rows.map(({ name, was }) => ({ name: name.trim(), was })));
    const written = rows.map((row, index) => ({ ...row, name: row.name.trim(), was: index + 1 }));
    setRows(written);
    onRows(written);
    const missing = missingExhibits(editor.state.doc, written.length);
    return {
      rows: written,
      warnings: [
        ...(removedReferences.length ? [`Listeden çıkardığınız ${removedReferences.map((number) => `Ek-${number}`).join(', ')} metinde hâlâ geçiyor. O yerleri elle düzeltin.`] : []),
        ...(missing.length ? [`Metinde geçen ${missing.map((number) => `Ek-${number}`).join(', ')} ek listesinde yok.`] : []),
      ],
    };
  }

  const unnamed = rows.some((row) => !row.name.trim());
  const withFiles = rows.filter((row) => row.file).length;

  async function downloadPdf() {
    const stop = new AbortController();
    stopRef.current = stop;
    setError('');
    setProgress('Belge hazırlanıyor...');
    try {
      const written = write();
      const attachments = [];
      let used = 0;
      for (const [index, row] of written.rows.entries()) {
        if (!row.file) continue;
        const label = `Ek-${index + 1}`;
        const pages = await readExhibitPages(row.file, MAX_EXHIBIT_PAGES - used, (page, total) => setProgress(`${label} hazırlanıyor, sayfa ${page}/${total}`), stop.signal);
        used += pages.length;
        attachments.push({ label: label.toLocaleUpperCase('tr-TR'), name: row.name, pages });
      }
      setProgress('PDF birleştiriliyor...');
      const { blob, warnings } = await createPdf(readContent(), title, attachments, covers);
      stop.signal.throwIfAborted();
      triggerDownload(`${sanitizeBaseName(title)} ve ekleri.pdf`, blob);
      const without = written.rows.flatMap((row, index) => (row.file ? [] : [`Ek-${index + 1}`]));
      onDone(`${attachments.length} ek ile tek PDF indirildi (${SIZE.format(blob.size / 1024 / 1024)} MB)`, [
        ...written.warnings,
        ...(without.length ? [`${without.join(', ')} için dosya seçilmedi, PDF’e girmedi.`] : []),
        ...warnings,
      ]);
    } catch (cause) {
      if (stop.signal.aborted) return;
      setError(cause instanceof ExhibitError ? cause.message : 'PDF oluşturulamadı. Lütfen tekrar deneyin.');
    } finally {
      setProgress('');
    }
  }

  return (
    <DialogFrame title="Ekler" close={close} busy={busy} wide onFiles={(files) => pick(files, null)}>
      <p className="text-sm text-[var(--secondary)]">
        Ekler sıraya göre numaralanır ve “EKLER” başlığının altına yazılır. Sırayı değiştirince metindeki “Ek-1” gibi atıflar da değişir.
      </p>
      <input
        ref={pickRef}
        type="file"
        accept={EXHIBIT_FILES}
        aria-label="Ek dosyası"
        className="hidden"
        onChange={(event) => {
          pick(Array.from(event.target.files ?? []), target);
          event.target.value = '';
        }}
      />
      {rows.length === 0 && <p className="text-sm">Henüz ek yok. Dosyaları birlikte seçebilir, bu pencereye sürükleyebilir veya yalnız adını yazabilirsiniz.</p>}
      <ol className="max-h-[44vh] divide-y divide-[var(--border)] overflow-y-auto">
        {rows.map((row, index) => (
          <li key={row.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <span className="w-12 shrink-0 font-medium">Ek-{index + 1}</span>
            <div className="min-w-0 flex-1 basis-52">
              <input
                aria-label={`Ek-${index + 1} adı`}
                placeholder="Örnek: Vekâletname"
                value={row.name}
                maxLength={200}
                disabled={busy}
                className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2"
                onChange={(event) => update(row.id, { name: event.target.value })}
              />
              {row.file && <p className="mt-0.5 truncate text-xs text-[var(--secondary)]">{row.file.name}</p>}
            </div>
            <span className="flex items-center gap-1">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => openPicker(row.id)}>
                <Paperclip className="h-4 w-4" aria-hidden />
                {row.file ? 'Değiştir' : 'Dosya seç'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || unnamed}
                title="Listeyi yazar ve imlecin olduğu yere atıf ekler"
                aria-label={`Ek-${index + 1} atfını metne yaz`}
                onClick={() => {
                  // Yeni numaralar belgeye geçtikten sonra yazılır; önce yazılırsa eski numara sanılıp değişebilir.
                  const { warnings } = write();
                  insertPlainText(editor, `(Ek-${index + 1})`);
                  onDone(`(Ek-${index + 1}) metne yazıldı`, warnings);
                }}
              >
                Atıf yaz
              </Button>
              <button type="button" className="p-1.5 disabled:opacity-40" aria-label={`Ek-${index + 1} yukarı`} disabled={busy || index === 0} onClick={() => move(index, -1)}>
                <ArrowUp className="h-4 w-4" />
              </button>
              <button type="button" className="p-1.5 disabled:opacity-40" aria-label={`Ek-${index + 1} aşağı`} disabled={busy || index === rows.length - 1} onClick={() => move(index, 1)}>
                <ArrowDown className="h-4 w-4" />
              </button>
              <button type="button" className="p-1.5 disabled:opacity-40" aria-label={`Ek-${index + 1} listeden çıkar`} disabled={busy} onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}>
                <Trash2 className="h-4 w-4" />
              </button>
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => openPicker(null)}>
          Dosyaları seç
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => setRows((current) => [...current, { id: crypto.randomUUID(), name: '', was: null, file: null }])}>
          Yalnız ad ekle
        </Button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={covers} disabled={busy} onChange={(event) => setCovers(event.target.checked)} />
          Her ekin önüne kapak sayfası koy
        </label>
      </div>
      <DialogError>{error}</DialogError>
      {progress && <p role="status" className="text-sm">{progress}</p>}
      <p className="text-xs text-[var(--secondary)]">
        Tek PDF’te dilekçenin yazısı seçilebilir kalır, ekler sayfa görüntüsü olarak konur. Ekteki elektronik imza PDF’e geçmez, imzalı aslını ayrıca gönderin. Dosyalar bu cihazda işlenir.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={() => (busy ? stopRef.current?.abort() : close())}>
          {busy ? 'Durdur' : 'Vazgeç'}
        </Button>
        <Button
          variant="outline"
          disabled={busy || unnamed}
          onClick={() => {
            const { warnings } = write();
            onDone(rows.length ? 'Ek listesi belgeye yazıldı' : 'Ek listesi boşaltıldı', warnings);
          }}
        >
          Listeyi belgeye yaz
        </Button>
        <Button disabled={busy || unnamed || !withFiles} onClick={() => void downloadPdf()}>
          Eklerle tek PDF indir
        </Button>
      </div>
    </DialogFrame>
  );
}
