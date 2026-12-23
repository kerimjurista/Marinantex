'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTR } from '@/lib/date';

type TrashItem = { id: string; fileName: string; fileSize: number; deletedAt: string; daysLeft: number; purging: boolean };
type Trash = { canManage: boolean; items: TrashItem[] };

const API = '/api/dashboard/cases/documents/trash';
/** Bir istekte silinebilecek en çok belge (sunucudaki sınırla aynı). */
const BATCH = 50;
const NETWORK = 'Bağlantı kurulamadı. İnternetinizi kontrol edip yeniden deneyin.';

const number = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
const sizeLabel = (bytes: number) =>
  bytes < 1048576 ? `${number.format(Math.max(bytes / 1024, 0.1))} KB` : `${number.format(bytes / 1048576)} MB`;

/** Dosyanın çöp kutusu; düğmedeki sayı ile açılan liste aynı sorguyu paylaşır. */
export function useDocumentTrash(caseId: string) {
  return useQuery<Trash, Error>({
    queryKey: ['dashboard', 'case-detail', caseId, 'documents-trash'],
    // Belgeyi başka biri de silmiş olabilir; çöp kutusu her açılışta tazelenir.
    refetchOnMount: 'always',
    queryFn: async () => {
      const response = await fetch(`${API}?caseId=${encodeURIComponent(caseId)}`, { cache: 'no-store' }).catch(() => {
        throw new Error(NETWORK);
      });
      const payload = (await response.json().catch(() => ({}))) as Partial<Trash> & { error?: string };
      if (!response.ok || !payload.items) throw new Error(payload.error ?? 'Çöp kutusu açılamadı.');
      return { canManage: payload.canManage === true, items: payload.items };
    },
  });
}

async function send(method: 'POST' | 'DELETE', body: object) {
  const response = await fetch(API, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {
    throw new Error(NETWORK);
  });
  const payload = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(payload.error ?? 'İşlem tamamlanamadı.');
}

export function DocumentTrash({ caseId, close, onChanged }: { caseId: string; close: () => void; onChanged: () => void }) {
  const { data, isLoading, error, refetch } = useDocumentTrash(caseId);
  const [asking, setAsking] = useState<TrashItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const title = useRef<HTMLDivElement>(null);
  useEffect(() => title.current?.focus(), []);

  const items = data?.items ?? [];
  const canManage = data?.canManage === true;

  async function run(work: () => Promise<void>, done: string) {
    setBusy(true);
    setMessage(null);
    try {
      await work();
      setMessage(done);
    } catch (problem) {
      setMessage(problem instanceof Error ? problem.message : NETWORK);
    } finally {
      await refetch();
      onChanged();
      setBusy(false);
      // İşlem yapılan satır kalktı; klavye odağı kaybolmasın.
      title.current?.focus();
    }
  }

  const restore = (item: TrashItem) =>
    run(() => send('POST', { caseId, documentId: item.id }), `“${item.fileName}” geri alındı.`);

  const purge = (selected: TrashItem[]) =>
    run(
      async () => {
        for (let start = 0; start < selected.length; start += BATCH) {
          await send('DELETE', { caseId, documentIds: selected.slice(start, start + BATCH).map((item) => item.id) });
        }
      },
      selected.length === 1 ? `“${selected[0].fileName}” kalıcı olarak silindi.` : `${selected.length} belge kalıcı olarak silindi.`,
    );

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div ref={title} tabIndex={-1} className="outline-none">
            <CardTitle>Çöp Kutusu</CardTitle>
          </div>
          <div className="flex flex-wrap gap-2">
            {canManage && items.length > 1 && (
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setAsking(items)}>
                Tümünü kalıcı sil
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" onClick={close}>
              Belgelere dön
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent aria-busy={busy || isLoading}>
        <p className="mb-3 text-xs text-slate-600">
          Silinen belgeler 15 gün burada kalır. Süre dolunca kalıcı olarak silinir ve geri getirilemez.
        </p>
        <p role="status" className={message ? 'mb-3 text-sm font-medium text-slate-900' : 'sr-only'}>{message}</p>
        {isLoading ? (
          <Skeleton className="h-14 w-full" />
        ) : error && !data ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-orange-600">{error.message}</p>
            <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>Tekrar dene</Button>
          </div>
        ) : items.length === 0 ? (
          <p className="text-sm text-slate-500">Çöp kutusu boş.</p>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.id} className="rounded-md border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-slate-900">{item.fileName}</p>
                    <p className="text-xs text-slate-600">
                      {sizeLabel(item.fileSize)} · {formatDateTR(item.deletedAt)} tarihinde silindi
                    </p>
                    <p className="text-xs font-medium text-slate-700">
                      {item.purging ? 'Silme yarım kaldı, yeniden denenecek' : `${item.daysLeft} gün kaldı`}
                    </p>
                  </div>
                  {canManage && (
                    <div className="flex flex-wrap gap-2">
                      {!item.purging && (
                        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void restore(item)}>
                          <RotateCcw size={14} aria-hidden className="mr-1.5" />
                          Geri al<span className="sr-only">: {item.fileName}</span>
                        </Button>
                      )}
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setAsking([item])}>
                        <Trash2 size={14} aria-hidden className="mr-1.5" />
                        Kalıcı sil<span className="sr-only">: {item.fileName}</span>
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {asking && (
        <ConfirmDialog
          title={asking.length === 1 ? 'Belge kalıcı olarak silinsin mi?' : `${asking.length} belge kalıcı olarak silinsin mi?`}
          action="Kalıcı sil"
          cancel={() => setAsking(null)}
          confirm={() => {
            const selected = asking;
            setAsking(null);
            void purge(selected);
          }}
        >
          {asking.length === 1 && <p className="break-words font-medium">{asking[0].fileName}</p>}
          <p>Bu işlem geri alınamaz.</p>
        </ConfirmDialog>
      )}
    </Card>
  );
}
