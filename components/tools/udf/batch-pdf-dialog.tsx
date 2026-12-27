'use client';

import { useRef, useState } from 'react';
import { buildZipArchive } from '@/apps/web/lib/editor/udf/zip';
import { triggerDownload } from '@/apps/web/lib/editor/udf';
import { Button } from '@/components/ui/button';
import { useCaseSelect } from './case-select';
import { DialogError, DialogFrame } from './dialog-frame';
import { OPENABLE_FILES, createPdf, fetchCaseDocument, isOpenableFile, openDocumentFile } from './files';

const MAX_FILES = 50;

type Row = { name: string; state: 'waiting' | 'working' | 'done' | 'failed'; notes: string[] };
type Source = { name: string; load: () => Promise<File> };

const STATE_TEXT: Record<Row['state'], string> = { waiting: 'Sırada', working: 'Çevriliyor...', done: 'Hazır', failed: 'Çevrilemedi' };

/** Aynı adlı dosyalar arşivde birbirinin üzerine yazılmasın. */
function uniqueName(base: string, used: Set<string>): string {
  const clean = base.replaceAll(/[\\/:*?"<>|]+/g, '-').trim() || 'belge';
  let name = `${clean}.pdf`;
  for (let index = 2; used.has(name.toLocaleLowerCase('tr')); index += 1) name = `${clean} (${index}).pdf`;
  used.add(name.toLocaleLowerCase('tr'));
  return name;
}

function CasePicker({ initialCaseId, busy, onPick }: { initialCaseId: string; busy: boolean; onPick: (caseId: string) => void }) {
  const { caseId, field } = useCaseSelect(initialCaseId);
  return (
    <>
      {field}
      <Button type="button" variant="outline" disabled={busy || !caseId} onClick={() => onPick(caseId)}>
        Davadaki belgeleri çevir
      </Button>
    </>
  );
}

export function BatchPdfDialog({ canUseCases, initialCaseId, close }: { canUseCases: boolean; initialCaseId: string; close: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  async function convert(sources: Source[]) {
    if (!sources.length) return setError('Çevrilecek UDF veya Word dosyası bulunamadı.');
    if (sources.length > MAX_FILES) return setError(`Tek seferde en fazla ${MAX_FILES} dosya çevrilebilir. Seçilen: ${sources.length}.`);
    setBusy(true);
    setError('');
    const next: Row[] = sources.map(({ name }) => ({ name, state: 'waiting', notes: [] }));
    const update = (index: number, change: Partial<Row>) => {
      next[index] = { ...next[index]!, ...change };
      setRows([...next]);
    };
    const used = new Set<string>();
    const results: Array<{ name: string; data: Uint8Array }> = [];
    for (const [index, source] of sources.entries()) {
      update(index, { state: 'working' });
      try {
        const opened = await openDocumentFile(await source.load());
        const { blob, warnings } = await createPdf(opened.content, opened.name);
        results.push({ name: uniqueName(opened.name, used), data: new Uint8Array(await blob.arrayBuffer()) });
        update(index, { state: 'done', notes: [...new Set([...opened.warnings, ...warnings])] });
      } catch (cause) {
        update(index, { state: 'failed', notes: [cause instanceof Error ? cause.message : 'Dosya okunamadı.'] });
      }
    }
    const [first] = results;
    if (results.length === 1 && first) triggerDownload(first.name, first.data);
    else if (results.length) triggerDownload('pdf-okuma-kopyalari.zip', buildZipArchive(results));
    setBusy(false);
  }

  async function convertCase(caseId: string) {
    setError('');
    setBusy(true);
    try {
      const response = await fetch(`/api/dashboard/cases/documents?${new URLSearchParams({ caseId })}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('list');
      const { items } = (await response.json()) as { items: Array<{ id: string; fileName: string }> };
      await convert(
        items.filter((item) => isOpenableFile(item.fileName)).map((item) => ({ name: item.fileName, load: () => fetchCaseDocument(caseId, item.id) })),
      );
    } catch {
      setError('Davanın belge listesi alınamadı.');
    } finally {
      setBusy(false);
    }
  }

  const done = rows.filter((row) => row.state === 'done').length;
  return (
    <DialogFrame title="Toplu PDF" close={close} busy={busy} wide onFiles={(files) => void convert(files.map((file) => ({ name: file.name, load: async () => file })))}>
      <p className="text-sm text-[var(--secondary)]">
        UDF ve Word dosyaları cihazınızda PDF’e çevrilir ve tek bir ZIP dosyası olarak iner.
      </p>
      <Button disabled={busy} onClick={() => inputRef.current?.click()}>
        Dosyaları seç
      </Button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={OPENABLE_FILES}
        aria-label="PDF’e çevrilecek dosyalar"
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          void convert(files.map((file) => ({ name: file.name, load: async () => file })));
        }}
      />
      {canUseCases && (
        <fieldset disabled={busy} className="space-y-3 border-t border-[var(--border)] pt-4">
          <legend className="sr-only">Davadaki belgeler</legend>
          <p className="text-sm font-medium">Veya bir davanın bütün UDF ve Word belgelerini çevir</p>
          <CasePicker initialCaseId={initialCaseId} busy={busy} onPick={(caseId) => void convertCase(caseId)} />
        </fieldset>
      )}
      <DialogError>{error}</DialogError>
      {rows.length > 0 && (
        <>
          <p role="status" className="text-sm font-medium">
            {rows.length} dosyadan {done} tanesi çevrildi.
          </p>
          <ul className="max-h-[40vh] space-y-2 overflow-y-auto text-sm">
            {rows.map((row, index) => (
              <li key={index} className="rounded-lg border border-[var(--border)] p-2">
                <div className="flex justify-between gap-3">
                  <span className="min-w-0 break-words">{row.name}</span>
                  <span className={row.state === 'failed' ? 'shrink-0 text-red-700' : 'shrink-0 text-[var(--secondary)]'}>{STATE_TEXT[row.state]}</span>
                </div>
                {row.notes.map((note) => (
                  <p key={note} className="text-xs text-[var(--secondary)]">
                    {note}
                  </p>
                ))}
              </li>
            ))}
          </ul>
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
