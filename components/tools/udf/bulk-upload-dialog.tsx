'use client';

import { usePdfUpload, type PrepareUpload } from '@/components/dashboard/pdf-upload';
import { isPdf } from '@/lib/dashboard/pdf-upload';
import { saveDocument, DocumentError } from '@/lib/arac-sihirbazi/hooks/documents';
import { readDocumentFacts, type DocumentFacts } from '@/lib/dashboard/document-facts';
import { useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { uploadUdfToCase } from '@/components/tools/save-udf-to-case';
import { BULK_FILES, listBulkFiles, type BulkFile } from '@/lib/udf/bulk-files';
import { useCaseSelect } from './case-select';
import { DialogError, DialogFrame } from './dialog-frame';

export type Row = BulkFile & { id: string; state: 'waiting' | 'working' | 'done' | 'skipped' | 'failed'; note?: string };

const STATE_TEXT: Record<Row['state'], string> = {
  waiting: 'Bekliyor',
  working: 'Yükleniyor...',
  done: 'Eklendi',
  skipped: 'Atlandı',
  failed: 'Eklenemedi',
};

/** Belgelerin gittiği yer. Verilmezse büronun dosyasıdır; misafir ve bireysel hesapta sekmedeki örnek dosyadır. */
export type CaseStore = { existing: () => Set<string>; save: (file: File, facts: DocumentFacts) => Promise<void> };

/** Yüklenirken hata alan dosya yeniden denenebilir, türü desteklenmeyen denenemez. */
export const isPending = (row: Row) => row.state === 'waiting' || (row.state === 'failed' && !row.problem);

/** Davadaki belgelerin ad ve boyutu; aynı evrak ikinci kez eklenmesin diye okunur. */
export async function readExisting(caseId: string): Promise<Set<string>> {
  const response = await fetch(`/api/dashboard/cases/documents?${new URLSearchParams({ caseId })}`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Davanın belge listesi alınamadı. Yetkinizi ve bağlantınızı kontrol edin.');
  const { items } = (await response.json()) as { items: Array<{ fileName: string; fileSize: number }> };
  return new Set(items.map((item) => `${item.fileName.normalize('NFC')}|${item.fileSize}`));
}

/** Belgeyi davaya ekler, aynısı varsa atlar. Eklendiyse true döner; hata satıra yazılır. */
export async function addRowToCase(caseId: string, row: Row, existing: Set<string>, update: (next: Partial<Row>) => void, prepare: PrepareUpload, store?: CaseStore): Promise<boolean> {
  update({ state: 'working', note: undefined });
  try {
    const source = await row.load();
    const file = store ? source : await prepare(source);
    if (!file) {
      update({ state: 'skipped', note: 'Yüklemeden vazgeçildi.' });
      return false;
    }
    const key = `${file.name.normalize('NFC')}|${file.size}`;
    if (existing.has(key)) {
      update({ state: 'skipped', note: 'Aynı ad ve boyutta belge bu davada zaten var.' });
      return false;
    }
    // Küçültülen kopyada imza bilgisi kalmaz; tarih seçilen asıl belgeden okunur.
    const found = await readDocumentFacts(source);
    if (store) await store.save(file, found);
    else if (isPdf(file)) {
      await saveDocument({ caseId, fileName: file.name, blob: file, mimeType: 'application/pdf', found });
    } else await uploadUdfToCase(caseId, file, false, found);
    existing.add(key);
    update({ state: 'done' });
    return true;
  } catch (cause) {
    update({ state: 'failed', note: cause instanceof DocumentError ? cause.reason || 'PDF kaydedilemedi.' : cause instanceof Error ? cause.message : 'Dosya eklenemedi.' });
    return false;
  }
}

export function BulkRows({ rows }: { rows: Row[] }) {
  const count = (state: Row['state']) => rows.filter((row) => row.state === state).length;
  if (!rows.length) return null;
  return (
    <>
      <p role="status" className="text-sm font-medium">
        {rows.length} dosya: {count('done')} eklendi, {count('skipped')} atlandı, {count('failed')} eklenemedi, {count('waiting') + count('working')} bekliyor.
      </p>
      <ul className="max-h-[40vh] space-y-2 overflow-y-auto text-sm">
        {rows.map((row) => (
          <li key={row.id} className="rounded-lg border border-[var(--border)] p-2">
            <div className="flex justify-between gap-3">
              <span className="min-w-0 break-words">{row.name}</span>
              <span className={row.state === 'failed' ? 'shrink-0 text-red-700' : 'shrink-0 text-[var(--secondary)]'}>{STATE_TEXT[row.state]}</span>
            </div>
            {row.note && <p className="text-xs text-[var(--secondary)]">{row.note}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}

export function BulkUploadDialog({ caseId, caseField, close, onUploaded, store }: {
  caseId: string;
  store?: CaseStore;
  caseField?: ReactNode;
  close: () => void;
  onUploaded?: (caseId: string) => void;
}) {
  const pdfUpload = usePdfUpload();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const pending = rows.filter(isPending).length;
  const count = (state: Row['state']) => rows.filter((row) => row.state === state).length;

  async function choose(files: File[]) {
    if (!files.length) return;
    setError('');
    setBusy(true);
    const listed = await listBulkFiles(files);
    setRows(listed.map((file) => ({ ...file, id: file.name, state: file.problem ? 'failed' : 'waiting', note: file.problem })));
    if (!listed.length) setError('Seçilen ZIP dosyası boş.');
    setBusy(false);
  }

  async function upload() {
    setError('');
    setBusy(true);
    const update = (index: number, next: Partial<Row>) =>
      setRows((current) => current.map((row, position) => (position === index ? { ...row, ...next } : row)));
    let uploaded = false;
    try {
      const existing = store ? store.existing() : await readExisting(caseId);
      for (const [index, row] of rows.entries()) {
        if (!isPending(row)) continue;
        uploaded = (await addRowToCase(caseId, row, existing, (next) => update(index, next), pdfUpload.prepare, store)) || uploaded;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Davanın belge listesi alınamadı.');
    }
    setBusy(false);
    if (uploaded) onUploaded?.(caseId);
  }

  return (
    <DialogFrame title="Davaya toplu belge ekle" close={close} busy={busy} wide onFiles={(files) => void choose(files)}>
      {pdfUpload.dialog}
      <p className="text-sm text-[var(--secondary)]">
        {store ? 'Belgenin yalnız metni alınır ve bu sekmede saklanır.' : 'PDF seçimi 100 MB, kayıt 5 MB. Büyük PDF’ler cihazınızda hazırlanır.'} Belgenin tarihi ve türü adından, e-imzasından veya metninden okunur.
      </p>
      <p className="text-sm text-[var(--secondary)]">
        UYAP’tan indirdiğiniz evrakı birlikte seçin veya bu pencereye sürükleyin. ZIP dosyası seçerseniz içindekiler tek tek eklenir. Davada zaten bulunan belge ikinci kez eklenmez.
      </p>
      {caseField && (
        <fieldset disabled={busy} className="space-y-3">
          <legend className="sr-only">Dava dosyası</legend>
          {caseField}
        </fieldset>
      )}
      <Button variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
        Dosyaları seç
      </Button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={BULK_FILES}
        aria-label="Davaya eklenecek dosyalar"
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          void choose(files);
        }}
      />
      <DialogError>{error}</DialogError>
      <BulkRows rows={rows} />
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={close}>
          Kapat
        </Button>
        <Button disabled={busy || !caseId || !pending} onClick={() => void upload()}>
          {pending ? `${pending} belgeyi ${count('waiting') + count('working') ? 'ekle' : 'yeniden dene'}` : 'Belgeleri ekle'}
        </Button>
      </div>
    </DialogFrame>
  );
}

export function BulkUploadWithCase({ initialCaseId, close, onUploaded }: { initialCaseId: string; close: () => void; onUploaded: (caseId: string) => void }) {
  const { caseId, field } = useCaseSelect(initialCaseId);
  return <BulkUploadDialog caseId={caseId} caseField={field} close={close} onUploaded={onUploaded} />;
}
