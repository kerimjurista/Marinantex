'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { uploadUdfToCase } from '@/components/tools/save-udf-to-case';
import { BULK_FILES, listBulkFiles, type BulkFile } from '@/lib/udf/bulk-files';
import { useCaseSelect } from './case-select';
import { DialogError, DialogFrame } from './dialog-frame';

type Row = BulkFile & { state: 'waiting' | 'working' | 'done' | 'skipped' | 'failed'; note?: string };

const STATE_TEXT: Record<Row['state'], string> = {
  waiting: 'Bekliyor',
  working: 'Yükleniyor...',
  done: 'Eklendi',
  skipped: 'Atlandı',
  failed: 'Eklenemedi',
};

/** Yüklenirken hata alan dosya yeniden denenebilir, türü desteklenmeyen denenemez. */
const isPending = (row: Row) => row.state === 'waiting' || (row.state === 'failed' && !row.problem);

/** Davadaki belgelerin ad ve boyutu; aynı evrak ikinci kez eklenmesin diye okunur. */
async function readExisting(caseId: string): Promise<Set<string>> {
  const response = await fetch(`/api/dashboard/cases/documents?${new URLSearchParams({ caseId })}`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Davanın belge listesi alınamadı. Yetkinizi ve bağlantınızı kontrol edin.');
  const { items } = (await response.json()) as { items: Array<{ fileName: string; fileSize: number }> };
  return new Set(items.map((item) => `${item.fileName}|${item.fileSize}`));
}

export function BulkUploadDialog({ caseId, caseField, close, onUploaded }: {
  caseId: string;
  caseField?: ReactNode;
  close: () => void;
  onUploaded?: (caseId: string) => void;
}) {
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
    setRows(listed.map((file) => ({ ...file, state: file.problem ? 'failed' : 'waiting', note: file.problem })));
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
      const existing = await readExisting(caseId);
      for (const [index, row] of rows.entries()) {
        if (!isPending(row)) continue;
        update(index, { state: 'working', note: undefined });
        try {
          const file = await row.load();
          const key = `${file.name}|${file.size}`;
          if (existing.has(key)) {
            update(index, { state: 'skipped', note: 'Aynı ad ve boyutta belge bu davada zaten var.' });
            continue;
          }
          await uploadUdfToCase(caseId, file);
          existing.add(key);
          uploaded = true;
          update(index, { state: 'done' });
        } catch (cause) {
          update(index, { state: 'failed', note: cause instanceof Error ? cause.message : 'Dosya eklenemedi.' });
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Davanın belge listesi alınamadı.');
    }
    setBusy(false);
    if (uploaded) onUploaded?.(caseId);
  }

  return (
    <DialogFrame title="Davaya toplu belge ekle" close={close} busy={busy} wide>
      <p className="text-sm text-[var(--secondary)]">
        UYAP’tan indirdiğiniz evrakı birlikte seçin. ZIP dosyası seçerseniz içindekiler tek tek eklenir. Davada zaten bulunan belge ikinci kez eklenmez.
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
      {rows.length > 0 && (
        <>
          <p role="status" className="text-sm font-medium">
            {rows.length} dosya: {count('done')} eklendi, {count('skipped')} atlandı, {count('failed')} eklenemedi, {count('waiting') + count('working')} bekliyor.
          </p>
          <ul className="max-h-[40vh] space-y-2 overflow-y-auto text-sm">
            {rows.map((row) => (
              <li key={row.name} className="rounded-lg border border-[var(--border)] p-2">
                <div className="flex justify-between gap-3">
                  <span className="min-w-0 break-words">{row.name}</span>
                  <span className={row.state === 'failed' ? 'shrink-0 text-red-700' : 'shrink-0 text-[var(--secondary)]'}>{STATE_TEXT[row.state]}</span>
                </div>
                {row.note && <p className="text-xs text-[var(--secondary)]">{row.note}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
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
