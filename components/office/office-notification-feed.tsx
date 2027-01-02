'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { timeZone } from '@/lib/date';
import type { OfficeNotification } from '@/lib/office/notifications';
import { cn } from '@/lib/utils';

const TABS = [
  { id: 'all', label: 'Tümü' },
  { id: 'messages', label: 'Mesajlar' },
  { id: 'tasks', label: 'Görevler' },
  { id: 'documents', label: 'Belgeler' },
] as const;

type Feed = { userId: string; items: OfficeNotification[] };
const seenKey = (userId: string) => 'lexlieu.office.seen.' + userId;

async function load(): Promise<Feed> {
  const response = await fetch('/api/office/notifications', { cache: 'no-store' }).catch(() => null);
  const payload = await response?.json().catch(() => null);
  if (!response?.ok || !payload) throw new Error(payload?.error ?? 'Bildirimler alınamadı. Bağlantınızı kontrol edin.');
  return payload as Feed;
}

export function OfficeNotificationFeed() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('all');
  const [seen, setSeen] = useState(0);
  const feed = useQuery({ queryKey: ['office', 'notifications'], queryFn: load, refetchInterval: 60000, staleTime: 0 });
  const userId = feed.data?.userId;
  const items = feed.data?.items ?? [];
  const isNew = (item: OfficeNotification) => Date.parse(item.createdAt) > seen;
  const unread = items.filter(isNew).length;
  const shown = items.filter((item) => tab === 'all' || item.category === tab);

  useEffect(() => {
    if (!userId) return;
    try {
      setSeen(Number(localStorage.getItem(seenKey(userId))) || 0);
    } catch {
      // Depolama kapalıysa okunma bilgisi yalnızca bu ekranda kalır.
    }
  }, [userId]);

  function markSeen() {
    const newest = Math.max(seen, ...items.map((item) => Date.parse(item.createdAt)));
    setSeen(newest);
    try {
      localStorage.setItem(seenKey(userId!), String(newest));
    } catch {
      // Yukarıdaki gibi.
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={tab === item.id}
              onClick={() => setTab(item.id)}
              className={cn(
                'rounded-md border px-3 py-2 text-xs font-medium',
                tab === item.id ? 'border-slate-900 bg-slate-900 text-white' : 'border-border bg-white text-slate-700',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        {unread > 0 && (
          <Button type="button" size="sm" variant="outline" onClick={markSeen}>
            {unread} yeni bildirimi okundu yap
          </Button>
        )}
      </div>

      {feed.isError && (
        <p role="alert" className="text-sm text-slate-700">
          {feed.data ? 'Bildirimler yenilenemedi; son okunan hâli görünüyor.' : feed.error.message}{' '}
          <button type="button" className="min-h-[44px] underline" onClick={() => void feed.refetch()}>Tekrar dene</button>
        </p>
      )}
      {feed.isLoading && <p className="text-sm text-slate-600">Yükleniyor...</p>}
      {feed.data && !shown.length && (
        <p className="text-sm text-slate-600">{tab === 'all' ? 'Son iki haftada bildirim yok.' : 'Son iki haftada bu türde bildirim yok.'} Ekip mesajları, size verilen görevler ve yeni belgeler burada görünür.</p>
      )}
      <ul className="space-y-2 text-sm">
        {shown.map((item) => (
          <li key={item.category + item.id}>
            <Link
              href={item.actionUrl as Route}
              className={cn('block rounded-xl border p-3 shadow-sm', isNew(item) ? 'border-blue-200 bg-blue-50' : 'border-border bg-white')}
            >
              <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-medium text-slate-800">{item.title}{isNew(item) && <span className="sr-only"> (yeni)</span>}</span>
                <span className="text-xs text-slate-500">{new Date(item.createdAt).toLocaleString('tr-TR', { timeZone, dateStyle: 'short', timeStyle: 'short' })}</span>
              </span>
              <span className="mt-1 block whitespace-pre-line break-words text-slate-600">{item.detail}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
