'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { TRASH_DAYS } from '@/lib/dashboard/trash-days';
import type { TrashItem, TrashKind } from '@/lib/dashboard/record-trash';
import { formatDateTR } from '@/lib/date';

type Trash = { canRestore: boolean; canPurge: boolean; items: TrashItem[] };
const NETWORK = 'Bağlantı kurulamadı. İnternetinizi kontrol edip yeniden deneyin.';
/** Bir istekte silinebilecek en çok belge (sunucudaki sınırla aynı). */
const BATCH = 50;

const TABS: Record<string, { kind: TrashKind; label: string; one: string; note: string }> = {
  belgeler: {
    kind: 'documents',
    label: 'Belgeler',
    one: 'Belge',
    note: `Dosyalardan silinen belgeler ${TRASH_DAYS} gün burada kalır. Süre dolunca kalıcı olarak silinir ve geri getirilemez.`,
  },
  dosyalar: { kind: 'cases', label: 'Dosyalar', one: 'Dosya', note: 'Silinen dosyalar siz kalıcı silene kadar burada kalır.' },
  muvekkiller: { kind: 'clients', label: 'Müvekkiller', one: 'Müvekkil', note: 'Silinen müvekkiller siz kalıcı silene kadar burada kalır.' },
  gorevler: { kind: 'tasks', label: 'Görevler', one: 'Görev', note: 'Sildiğiniz görevler siz kalıcı silene kadar burada kalır.' },
  takvim: { kind: 'events', label: 'Takvim', one: 'Takvim kaydı', note: 'Silinen takvim ve dosya geçmişi kayıtları kalıcı silinene kadar burada kalır.' },
};

async function call(url: string, method = 'GET', body?: object) {
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(() => {
    throw new Error(NETWORK);
  });
  const payload = (await response.json().catch(() => ({}))) as Partial<Trash> & { error?: string; warning?: string };
  if (!response.ok) throw new Error(payload.error ?? (response.status === 409 ? 'Kayıt bu sırada değişti. Yeniden deneyin.' : 'İşlem tamamlanamadı.'));
  return payload;
}

async function restore(kind: TrashKind, item: TrashItem): Promise<string | void> {
  if (kind === 'documents') await call('/api/dashboard/cases/documents/trash', 'POST', { caseId: item.caseId, documentId: item.id });
  else if (kind === 'cases') await call('/api/dashboard/cases/detail', 'PATCH', { caseId: item.id, updatedAt: item.updatedAt, action: 'restore' });
  else return (await call('/api/dashboard/trash', 'POST', { kind, id: item.id, action: 'restore' })).warning;
}

async function purge(kind: TrashKind, items: TrashItem[]) {
  if (kind !== 'documents') {
    for (const item of items) await call('/api/dashboard/trash', 'DELETE', { kind, id: item.id });
    return;
  }
  for (const caseId of new Set(items.map((item) => item.caseId))) {
    const ids = items.filter((item) => item.caseId === caseId).map((item) => item.id);
    for (let start = 0; start < ids.length; start += BATCH) {
      await call('/api/dashboard/cases/documents/trash', 'DELETE', { caseId, documentIds: ids.slice(start, start + BATCH) });
    }
  }
}

export function TrashWorkspace() {
  const wanted = useSearchParams()?.get('tur') ?? '';
  const tab = wanted in TABS ? wanted : 'belgeler';
  const { kind, one, note } = TABS[tab];
  const router = useRouter();
  const queries = useQueryClient();
  const { data, isLoading, error, refetch } = useQuery<Trash, Error>({
    queryKey: ['dashboard', 'trash', kind],
    refetchOnMount: 'always',
    queryFn: async () => {
      const payload = await call(`/api/dashboard/trash?kind=${kind}`);
      return { canRestore: payload.canRestore === true, canPurge: payload.canPurge === true, items: payload.items ?? [] };
    },
  });
  const [asking, setAsking] = useState<TrashItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const title = useRef<HTMLDivElement>(null);
  const items = data?.items ?? [];
  const canPurge = data?.canPurge === true;
  const canRestore = data?.canRestore === true;

  async function run(work: () => Promise<string | void>, done: string) {
    setBusy(true);
    setMessage('');
    try {
      setMessage((await work()) || done);
    } catch (problem) {
      setMessage(problem instanceof Error ? problem.message : NETWORK);
    } finally {
      // Kaydın döndüğü veya çıktığı listeler de değişti.
      await queries.invalidateQueries({ queryKey: ['dashboard'] });
      setBusy(false);
      // İşlem yapılan satır kalktı; klavye odağı kaybolmasın.
      title.current?.focus();
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div ref={title} tabIndex={-1} className="outline-none">
            <CardTitle>Çöp Kutusu</CardTitle>
          </div>
          {canPurge && kind === 'documents' && items.length > 1 && (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setAsking(items)}>
              Tümünü kalıcı sil
            </Button>
          )}
        </div>
        <nav aria-label="Çöp kutusu bölümleri" className="flex flex-wrap gap-2 pt-2">
          {Object.entries(TABS).map(([id, { label }]) => (
            <button
              key={id}
              type="button"
              disabled={busy}
              aria-current={id === tab ? 'page' : undefined}
              onClick={() => {
                setMessage('');
                router.replace(`/dashboard/trash?tur=${id}` as Route, { scroll: false });
              }}
              className={`inline-flex h-10 items-center rounded-lg border px-4 text-sm font-medium ${id === tab ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
            >
              {label}
            </button>
          ))}
          <Link href={'/tools/udf?cop' as Route} className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">
            UDF belgeleri
          </Link>
          <Link href={'/tools/hukuk-ai?cop' as Route} className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Noblerai sohbetleri
          </Link>
        </nav>
      </CardHeader>
      <CardContent aria-busy={busy || isLoading}>
        <p className="mb-3 text-sm text-slate-600">{note}</p>
        {data && !canPurge && <p className="mb-3 text-sm text-slate-600">{canRestore ? 'Kalıcı silme' : 'Geri alma ve kalıcı silme'} avukat hesabıyla yapılır.</p>}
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
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 p-3">
                <div className="min-w-0 flex-1 basis-52">
                  <p className="break-words text-sm font-medium text-slate-900">{item.name}</p>
                  {item.detail && <p className="break-words text-xs text-slate-600">{item.detail}</p>}
                  <p className="text-xs text-slate-600">
                    {kind === 'cases' ? `Son işlem: ${formatDateTR(item.deletedAt)}` : `${formatDateTR(item.deletedAt)} tarihinde silindi`}
                    {item.daysLeft !== undefined && ` · ${item.purging ? 'Silme yarım kaldı, yeniden denenecek' : `${item.daysLeft} gün kaldı`}`}
                  </p>
                </div>
                {canRestore && (
                  <div className="flex flex-wrap gap-2">
                    {!item.purging && (
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run(() => restore(kind, item), `“${item.name}” geri alındı.`)}>
                        <RotateCcw size={14} aria-hidden className="mr-1.5" />
                        Geri al<span className="sr-only">: {item.name}</span>
                      </Button>
                    )}
                    {canPurge && (
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setAsking([item])}>
                        <Trash2 size={14} aria-hidden className="mr-1.5" />
                        Kalıcı sil<span className="sr-only">: {item.name}</span>
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {asking && (
        <ConfirmDialog
          title={asking.length === 1 ? `${one} kalıcı olarak silinsin mi?` : `${asking.length} belge kalıcı olarak silinsin mi?`}
          action="Kalıcı sil"
          cancel={() => setAsking(null)}
          confirm={() => {
            const selected = asking;
            setAsking(null);
            void run(() => purge(kind, selected), selected.length === 1 ? `“${selected[0].name}” kalıcı olarak silindi.` : `${selected.length} belge kalıcı olarak silindi.`);
          }}
        >
          {asking.length === 1 && <p className="break-words font-medium">{asking[0].name}</p>}
          {kind === 'cases' && <p>Dosyanın belgeleri, görevleri, notları, duruşmaları, zaman çizelgesi ile ücret, masraf ve tahsilat kayıtları da silinir. Müvekkil kaydı, gönderilmiş mesajlar ve Noblerai sohbetleri kalır.</p>}
          {kind === 'clients' && <p>İletişim bilgileri, davetleri ve dosyalarla bağlantısı da silinir. Dosyalar, gönderilmiş mesajlar, dosya kartına yazılmış müvekkil adı ve müvekkilin portal hesabı kalır.</p>}
          {kind === 'tasks' && <p>Takvim hatırlatmaları da silinir. Görev bir dosyaya bağlıysa dosyanın geçmişindeki “görev oluşturuldu” notu kalır.</p>}
          <p>Bu işlem geri alınamaz.</p>
        </ConfirmDialog>
      )}
    </Card>
  );
}
