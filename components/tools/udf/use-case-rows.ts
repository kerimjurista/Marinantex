'use client';

import { usePdfUpload } from '@/components/dashboard/pdf-upload';
import { useCallback, useEffect, useRef, useState } from 'react';
import { listBulkFiles } from '@/lib/udf/bulk-files';
import { addRowToCase, isPending, readExisting, type CaseStore, type Row } from './bulk-upload-dialog';

/** Pencere açıkken sonradan gelen dosyaları sırayla davaya ekler ve durumlarını tutar. */
export function useCaseRows(caseId: string, onUploaded: () => void, store?: CaseStore) {
  const { prepare: preparePdf, dialog } = usePdfUpload();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const existing = useRef(new Set<string>());
  // Üst bileşen her çizimde yeni işlev verebilir; izleme bu yüzden baştan başlamamalı.
  const storeRef = useRef(store);
  const uploadedRef = useRef(onUploaded);
  useEffect(() => {
    uploadedRef.current = onUploaded;
    storeRef.current = store;
  }, [onUploaded, store]);

  const uploadRows = useCallback(
    async (targets: Row[]): Promise<Row[]> => {
      let uploaded = false;
      const results = new Map(targets.map((row) => [row.id, row]));
      for (const row of targets) {
        if (!isPending(row)) continue;
        const update = (next: Partial<Row>) => {
          results.set(row.id, { ...results.get(row.id)!, ...next });
          setRows((current) => current.map((item) => (item.id === row.id ? { ...item, ...next } : item)));
        };
        uploaded = (await addRowToCase(caseId, row, existing.current, update, preparePdf, storeRef.current)) || uploaded;
      }
      if (uploaded) uploadedRef.current();
      return [...results.values()];
    },
    [caseId, preparePdf],
  );

  /** Davadaki belgeleri okur; dosya eklemeden önce çağrılır. Belge adlarını döndürür. */
  const prepare = useCallback(async () => {
    existing.current = storeRef.current?.existing() ?? (await readExisting(caseId));
    return [...existing.current].map((key) => key.slice(0, key.lastIndexOf('|')));
  }, [caseId]);

  const addFiles = useCallback(
    async (files: File[]) => {
      setBusy(true);
      try {
        const listed = await listBulkFiles(files);
        const added = listed.map((file): Row => ({ ...file, id: crypto.randomUUID(), state: file.problem ? 'failed' : 'waiting', note: file.problem }));
        setRows((current) => [...added, ...current]);
        return await uploadRows(added);
      } finally {
        setBusy(false);
      }
    },
    [uploadRows],
  );

  async function retry() {
    setBusy(true);
    await uploadRows(rows.filter(isPending));
    setBusy(false);
  }

  return { dialog, rows, busy, failed: rows.filter((row) => row.state === 'failed' && isPending(row)).length, prepare, addFiles, retry };
}
