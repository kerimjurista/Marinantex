'use client';

import { fold, matchesKeyword } from '@/lib/news/topics';
import { useGuest } from '@/components/guest/context';
import { choice, optionalStorage } from '@/lib/browser-preferences';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { Route } from 'next';
import { OfficialGazette } from '@/components/news/official-gazette';
import { Badge } from '@/components/ui/badge';
import type { BadgeVariant } from '@/components/ui/badge';
import { timeZone } from '@/lib/date';
import { NO_SUMMARY } from '@/lib/news/display';
import { isRecentPublication, publicationLabel } from '@/lib/news/publication';
import { WORKSPACE_LABELS } from '@/lib/news/topics';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type {
  DashboardNewsPayload,
  LiveNewsItem,
  NewsCategory,
  NewsSeverity,
  NewsSourceHealth,
  WorkspaceTag,
} from '@/lib/news/types';

const REFRESH_INTERVAL_MS = 3 * 60 * 1000;
const NEWS_REQUEST_TIMEOUT_MS = 30000;
const NEWS_INTERACTION_TIMEOUT_MS = 12000;
const NEWS_READ_STORAGE_KEY = 'dashboard.news.readIds.v1';
const NEWS_SAVED_STORAGE_KEY = 'dashboard.news.saved.v2';
const NEWS_SAVED_IDS_STORAGE_KEY = 'dashboard.news.savedIds.v1';
const NEWS_MUTED_TAGS_STORAGE_KEY = 'dashboard.news.mutedTags.v1';
const TAG_MUTE_WINDOW_DAYS = 30;
const ALL_FILTER = 'all';
const SHARED_MESSAGE = 'Haber ekip sohbetine paylaşıldı.';

const CATEGORY_LABELS: Record<NewsCategory, string> = {
  Mevzuat: 'Mevzuat',
  Duyuru: 'Duyuru',
  Ictihat: 'İçtihat',
  Sektorel: 'Genel',
};

const CATEGORY_VARIANTS: Record<NewsCategory, BadgeVariant> = {
  Mevzuat: 'blue',
  Duyuru: 'muted',
  Ictihat: 'orange',
  Sektorel: 'outline',
};

const SEVERITY_VARIANTS: Record<NewsSeverity, BadgeVariant> = {
  kritik: 'critical',
  orta: 'warning',
  bilgi: 'muted',
};

const DEFAULT_KEYWORDS = ['kira artışı', 'işten çıkarma', 'kişisel veri ihlali', 'ticari faiz', 'teminat mektubu'];
const CATEGORY_CHIPS: Array<{ id: NewsCategory | typeof ALL_FILTER; label: string }> = [
  { id: ALL_FILTER, label: 'Tüm Başlıklar' },
  { id: 'Mevzuat', label: 'Mevzuat' },
  { id: 'Ictihat', label: 'İçtihat' },
  { id: 'Duyuru', label: 'Duyuru' },
  { id: 'Sektorel', label: 'Genel' },
];

type NewsInteractionAction = 'mark_read' | 'mark_unread' | 'mark_saved' | 'mark_unsaved' | 'mark_shared';

/** Kaydedilen haber akıştan çıksa da listelenebilsin diye başlığı ve kaynağıyla tutulur. */
type SavedNews = Pick<LiveNewsItem, 'id' | 'title' | 'source' | 'sourceUrl'>;

type NewsInteractionsGetPayload = {
  states?: Record<string, { isRead: boolean; isSaved: boolean }>;
  saved?: SavedNews[];
  error?: string;
};

type NewsInteractionsPostPayload = {
  state?: { newsId: string; isRead: boolean; isSaved: boolean };
  error?: string;
};

type NewsSharePayload = {
  ok?: boolean;
  threadId?: string;
  redirectUrl?: string;
  error?: string;
};

type MutedTagRecord = {
  tag: string;
  mutedUntil: string;
};

function normalize(text: string) {
  return text.toLocaleLowerCase('tr-TR');
}

function formatDateTime(value: string | null | undefined) {
  if (!value) {
    return '—';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('tr-TR', {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function severityLabel(severity: NewsSeverity) {
  if (severity === 'kritik') {
    return 'Kritik';
  }
  if (severity === 'orta') {
    return 'Orta';
  }
  return 'Bilgi';
}

function truncateText(text: string, maxLength = 240) {
  const normalizedText = text.trim();
  if (normalizedText.length <= maxLength) {
    return normalizedText;
  }
  return `${normalizedText.slice(0, Math.max(maxLength - 3, 0))}...`;
}

function readStoredIds(key: string) {
  if (typeof window === 'undefined') {
    return [] as string[];
  }
  try {
    const raw = optionalStorage.getItem(key);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0);
  } catch {
    return [];
  }
}

function writeStoredIds(key: string, ids: string[]) {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    optionalStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // Ignore storage quota/runtime errors.
  }
}

const toSaved = ({ id, title, source, sourceUrl }: SavedNews): SavedNews => ({ id, title, source, sourceUrl });

function readStoredSaved(): SavedNews[] {
  try {
    const parsed: unknown = JSON.parse(optionalStorage.getItem(NEWS_SAVED_STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return (parsed as Partial<SavedNews>[]).filter(
      (item): item is SavedNews =>
        typeof item?.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.source === 'string' &&
        typeof item.sourceUrl === 'string' &&
        item.sourceUrl.startsWith('https://'),
    );
  } catch {
    return [];
  }
}

function writeStoredSaved(items: SavedNews[]) {
  try {
    optionalStorage.setItem(NEWS_SAVED_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota/runtime errors.
  }
}

function readStoredMutedTagRecords() {
  if (typeof window === 'undefined') {
    return [] as MutedTagRecord[];
  }
  try {
    const raw = optionalStorage.getItem(NEWS_MUTED_TAGS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    const now = Date.now();
    return parsed
      .map((entry) => {
        if (!entry || typeof entry !== 'object') {
          return null;
        }
        const item = entry as Record<string, unknown>;
        const tag = typeof item.tag === 'string' ? item.tag.trim() : '';
        const mutedUntil = typeof item.mutedUntil === 'string' ? item.mutedUntil : '';
        const mutedUntilTs = new Date(mutedUntil).getTime();
        if (!tag || !Number.isFinite(mutedUntilTs) || mutedUntilTs <= now) {
          return null;
        }
        return { tag, mutedUntil };
      })
      .filter((item): item is MutedTagRecord => Boolean(item));
  } catch {
    return [];
  }
}

function writeStoredMutedTagRecords(items: MutedTagRecord[]) {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    optionalStorage.setItem(NEWS_MUTED_TAGS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota/runtime errors.
  }
}

export default function DashboardNewsPage() {
  const router = useRouter();
  const visitor = !!useGuest();
  const [items, setItems] = useState<LiveNewsItem[]>([]);
  const [sources, setSources] = useState<NewsSourceHealth[]>([]);
  const [followupKeywords, setFollowupKeywords] = useState<string[]>(DEFAULT_KEYWORDS);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<NewsCategory | typeof ALL_FILTER>(ALL_FILTER);
  const [workspaceFilter, setWorkspaceFilter] = useState<WorkspaceTag | typeof ALL_FILTER>(ALL_FILTER);
  const [severityFilter, setSeverityFilter] = useState<NewsSeverity | typeof ALL_FILTER>(ALL_FILTER);
  const [keywordFilter, setKeywordFilter] = useState<string | typeof ALL_FILTER>(ALL_FILTER);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [savedNews, setSavedNews] = useState<SavedNews[]>([]);
  const [onlySaved, setOnlySaved] = useState(false);
  const savedIds = useMemo(() => savedNews.map((item) => item.id), [savedNews]);
  const [busyItemIds, setBusyItemIds] = useState<string[]>([]);
  const [expandedSummaryId, setExpandedSummaryId] = useState<string | null>(null);
  const [mutedTagRecords, setMutedTagRecords] = useState<MutedTagRecord[]>([]);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [chatUrl, setChatUrl] = useState<string | null>(null);

  const activeMutedTagRecords = useMemo(() => {
    const now = Date.now();
    return mutedTagRecords.filter((item) => {
      const mutedUntilTs = new Date(item.mutedUntil).getTime();
      return Number.isFinite(mutedUntilTs) && mutedUntilTs > now;
    });
  }, [mutedTagRecords]);

  const mutedTagSet = useMemo(
    () => new Set(activeMutedTagRecords.map((item) => normalize(item.tag))),
    [activeMutedTagRecords],
  );

  const setItemBusy = useCallback((id: string, busy: boolean) => {
    setBusyItemIds((prev) => {
      if (busy) {
        return prev.includes(id) ? prev : [...prev, id];
      }
      return prev.filter((itemId) => itemId !== id);
    });
  }, []);

  const applyInteractionState = useCallback(
    (news: SavedNews, state: { isRead: boolean; isSaved: boolean }) => {
      const newsId = news.id;
      setReadIds((prev) => {
        if (state.isRead) {
          return prev.includes(newsId) ? prev : [...prev, newsId];
        }
        return prev.filter((id) => id !== newsId);
      });
      setSavedNews((prev) => {
        if (state.isSaved) {
          return prev.some((item) => item.id === newsId) ? prev : [toSaved(news), ...prev];
        }
        return prev.filter((item) => item.id !== newsId);
      });
    },
    [],
  );

  const syncInteraction = useCallback(
    async (news: SavedNews, action: NewsInteractionAction) => {
      if(visitor)return;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), NEWS_INTERACTION_TIMEOUT_MS);
      try {
        const response = await fetch('/api/dashboard/news/interactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            newsId: news.id,
            action,
            ...(news.sourceUrl.startsWith('https://') && {
              news: { title: news.title, source: news.source, sourceUrl: news.sourceUrl },
            }),
          }),
          signal: controller.signal,
        });
        const payload = (await response.json()) as NewsInteractionsPostPayload;
        if (!response.ok || !payload.state) {
          throw new Error(payload.error ?? 'Etkileşim kaydedilemedi.');
        }
        applyInteractionState(news, {
          isRead: payload.state.isRead,
          isSaved: payload.state.isSaved,
        });
      } finally {
        clearTimeout(timeout);
      }
    },
    [applyInteractionState,visitor],
  );

  const loadInteractionStates = useCallback(async (newsItems: LiveNewsItem[]) => {
    if(visitor)return;
    const ids = [...new Set(newsItems.map((item) => item.id))];

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), NEWS_INTERACTION_TIMEOUT_MS);
    try {
      const response = await fetch(`/api/dashboard/news/interactions?ids=${encodeURIComponent(ids.join(','))}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      const payload = (await response.json()) as NewsInteractionsGetPayload;
      if (!response.ok) {
        throw new Error(payload.error ?? 'Haber etkileşimleri okunamadı.');
      }

      const stateMap = payload.states ?? {};
      const nextReadIds = ids.filter((id) => stateMap[id]?.isRead);
      setReadIds(nextReadIds);
      setSavedNews(payload.saved ?? []);
    } catch {
      // Keep previous in-memory state if interaction fetch fails.
    } finally {
      clearTimeout(timeout);
    }
  }, [visitor]);

  const loadNews = useCallback(async (silent = false) => {
    if (!silent) {
      setIsLoading(true);
    } else {
      setIsRefreshing(true);
    }
    setLoadError(null);

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), NEWS_REQUEST_TIMEOUT_MS);
      let response: Response;
      try {
        response = await fetch('/api/dashboard/news/stream?limit=120', {
          cache: 'no-store',
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      const payload = (await response.json().catch(() => null)) as (DashboardNewsPayload & { error?: string }) | null;

      if (!response.ok || !payload?.items) {
        throw new Error(payload?.error ?? 'Haber akışı alınamadı.');
      }

      setItems(payload.items);
      // Önceki sürüm yalnızca haber numarasını saklıyordu; akışta duranlar yeni listeye taşınır.
      const oldIds = readStoredIds(NEWS_SAVED_IDS_STORAGE_KEY);
      if (oldIds.length > 0) {
        const found = payload.items.filter((item) => oldIds.includes(item.id)).map(toSaved);
        setSavedNews((prev) => [...prev, ...found.filter((item) => !prev.some((saved) => saved.id === item.id))]);
        writeStoredIds(NEWS_SAVED_IDS_STORAGE_KEY, []);
      }
      setSources(payload.sources ?? []);
      setFollowupKeywords(payload.followupKeywords?.length ? payload.followupKeywords : DEFAULT_KEYWORDS);
      setLastSyncedAt(payload.generatedAt ?? new Date().toISOString());
      void loadInteractionStates(payload.items);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setLoadError('Haber akışı zaman aşımına uğradı. Lütfen tekrar deneyin.');
      } else {
        // Bağlantı kopunca tarayıcının verdiği hata metni İngilizcedir.
        setLoadError(error instanceof Error && !(error instanceof TypeError) ? error.message : 'Haber akışı alınamadı. Bağlantınızı kontrol edin.');
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [loadInteractionStates]);

  useEffect(() => {
    setReadIds(readStoredIds(NEWS_READ_STORAGE_KEY));
    setSavedNews(readStoredSaved());
    setMutedTagRecords(readStoredMutedTagRecords());
  }, []);

  useEffect(() => {
    writeStoredIds(NEWS_READ_STORAGE_KEY, readIds);
  }, [readIds]);

  useEffect(() => {
    writeStoredSaved(savedNews);
  }, [savedNews]);

  useEffect(() => {
    if (activeMutedTagRecords.length === mutedTagRecords.length) {
      return;
    }
    setMutedTagRecords(activeMutedTagRecords);
  }, [activeMutedTagRecords, mutedTagRecords.length]);

  useEffect(() => {
    writeStoredMutedTagRecords(activeMutedTagRecords);
  }, [activeMutedTagRecords]);

  useEffect(() => {
    loadNews(false).catch(() => undefined);
    const timer = setInterval(() => {
      loadNews(true).catch(() => undefined);
    }, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [loadNews]);

  // Yeni açılan sunucunun ilk taraması eksik kalabilir; boş akış kısa süre sonra kendiliğinden yeniden denenir.
  const emptyRetries = useRef(0);
  useEffect(() => {
    if (!lastSyncedAt || items.length > 0 || isLoading || isRefreshing || emptyRetries.current >= 3) return;
    const timer = setTimeout(() => {
      emptyRetries.current += 1;
      loadNews(true).catch(() => undefined);
    }, 17_000);
    return () => clearTimeout(timer);
  }, [isLoading, isRefreshing, items.length, lastSyncedAt, loadNews]);

  useEffect(() => {
    if (!actionMessage) {
      return;
    }

    const timer = setTimeout(() => {
      setActionMessage(null);
      setChatUrl(null);
    }, chatUrl ? 12000 : 4000);

    return () => clearTimeout(timer);
  }, [actionMessage, chatUrl]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (onlySaved && !savedIds.includes(item.id)) {
        return false;
      }

      if (categoryFilter !== ALL_FILTER && item.category !== categoryFilter) {
        return false;
      }

      if (workspaceFilter !== ALL_FILTER && !item.workspaces.includes(workspaceFilter)) {
        return false;
      }

      if (severityFilter !== ALL_FILTER && item.severity !== severityFilter) {
        return false;
      }

      if (keywordFilter !== ALL_FILTER) {
        if (!matchesKeyword(item, keywordFilter)) {
          return false;
        }
      }

      if (mutedTagSet.size > 0 && item.tags.some((tag) => mutedTagSet.has(normalize(tag)))) {
        return false;
      }

      // "yargitay" yazan da "Yargıtay" haberlerini bulur.
      const q = fold(search.trim());
      if (!q) {
        return true;
      }

      const haystack = `${item.title} ${item.summary} ${item.detailText} ${item.source} ${item.tags.join(' ')}`;
      return fold(haystack).includes(q);
    });
  }, [items, categoryFilter, keywordFilter, mutedTagSet, onlySaved, savedIds, search, severityFilter, workspaceFilter]);

  /** Kaydedilmiş ama artık akışta olmayan haberler. */
  const olderSaved = useMemo(() => {
    if (!onlySaved) return [];
    const q = fold(search.trim());
    return savedNews.filter(
      (saved) => !items.some((item) => item.id === saved.id) && fold(`${saved.title} ${saved.source}`).includes(q),
    );
  }, [items, onlySaved, savedNews, search]);

  const healthySourceCount = useMemo(() => sources.filter((source) => source.success).length, [sources]);
  const totalSourceCount = sources.length;
  const unreadCount = useMemo(
    () => filteredItems.filter((item) => !readIds.includes(item.id)).length,
    [filteredItems, readIds],
  );

  async function toggleRead(item: SavedNews) {
    const { id } = item;
    if (busyItemIds.includes(id)) {
      return;
    }
    const wasRead = readIds.includes(id);
    const nextRead = !wasRead;
    applyInteractionState(item, { isRead: nextRead, isSaved: savedIds.includes(id) });
    setItemBusy(id, true);
    try {
      await syncInteraction(item, nextRead ? 'mark_read' : 'mark_unread');
      setActionMessage(nextRead ? 'Haber okundu olarak işaretlendi.' : 'Haber okunmamış olarak işaretlendi.');
    } catch {
      applyInteractionState(item, { isRead: wasRead, isSaved: savedIds.includes(id) });
      setActionMessage('Okundu bilgisi kaydedilemedi. Tekrar deneyin.');
    } finally {
      setItemBusy(id, false);
    }
  }

  async function toggleSave(item: SavedNews) {
    const { id } = item;
    if (busyItemIds.includes(id)) {
      return;
    }
    const wasSaved = savedIds.includes(id);
    const nextSaved = !wasSaved;
    applyInteractionState(item, { isRead: readIds.includes(id), isSaved: nextSaved });
    setItemBusy(id, true);
    try {
      await syncInteraction(item, nextSaved ? 'mark_saved' : 'mark_unsaved');
      setActionMessage(
        !nextSaved
          ? 'Haber kayıtlardan kaldırıldı.'
          : visitor && choice() !== true
            ? 'Haber yalnızca bu sayfa açıkken kayıtlı kalır. Kalıcı olması için Çerez Tercihleri bölümünde “İşlevsel” seçeneğini açın.'
            : 'Haber kaydedildi.',
      );
    } catch {
      applyInteractionState(item, { isRead: readIds.includes(id), isSaved: wasSaved });
      setActionMessage(nextSaved ? 'Haber kaydedilemedi. Tekrar deneyin.' : 'Haber kayıtlardan kaldırılamadı. Tekrar deneyin.');
    } finally {
      setItemBusy(id, false);
    }
  }

  async function shareItem(item: LiveNewsItem) {
    if(visitor){
      try{await navigator.clipboard.writeText(item.sourceUrl);setActionMessage('Haber bağlantısı kopyalandı.')}catch{setActionMessage(item.sourceUrl)}
      return;
    }
    if (busyItemIds.includes(item.id)) {
      return;
    }
    setItemBusy(item.id, true);
    try {
      const response = await fetch('/api/dashboard/news/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newsId: item.id,
          title: item.title,
          source: item.source,
          sourceUrl: item.sourceUrl,
          summary: item.summary,
          detailText: item.detailText ?? '',
          publishedAt: publicationLabel(item),
          category: item.category,
          severity: item.severity,
          workspaces: item.workspaces,
          actionDraft: item.actionDraft,
          impactCases: item.impactCases.map((entry) => ({
            title: entry.title,
            reason: entry.reason,
          })),
          tags: item.tags,
        }),
      });
      const payload = (await response.json()) as NewsSharePayload;
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error ?? 'Haber ekip kanalına paylaşılamadı.');
      }

      applyInteractionState(item, { isRead: true, isSaved: savedIds.includes(item.id) });
      setChatUrl(payload.redirectUrl ?? null);
      setActionMessage(SHARED_MESSAGE);
      // Paylaşım tamamlandı; okundu bilgisi yazılamazsa kullanıcı yeniden paylaşmak zorunda kalmaz.
      await syncInteraction(item, 'mark_shared').catch(() => undefined);
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : 'Paylaşım sırasında hata oluştu.');
    } finally {
      setItemBusy(item.id, false);
    }
  }

  async function addToCase(item: LiveNewsItem) {
    if (busyItemIds.includes(item.id)) {
      return;
    }

    const impactedCases = item.impactCases ?? [];
    if (impactedCases.length === 0) {
      setActionMessage('Bu haber için etkilenen dosya önerisi bulunmuyor.');
      return;
    }

    setItemBusy(item.id, true);
    try {
      const detail = truncateText(item.detailText || (item.summary === NO_SUMMARY ? '' : item.summary), 1800);
      const timelineDescription = [
        `Haber başlığı: ${item.title}`,
        `Kaynak: ${item.source}`,
        `Yayın tarihi: ${publicationLabel(item)}`,
        '',
        ...(detail ? [detail, ''] : []),
        `Kaynak bağlantısı: ${item.sourceUrl}`,
      ].join('\n');

      const settled = await Promise.allSettled(
        impactedCases.map(async (impactedCase) => {
          const response = await fetch('/api/dashboard/cases/timeline', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              caseId: impactedCase.id,
              eventType: 'note',
              title: truncateText(`Haber notu: ${item.title}`, 180),
              description: timelineDescription,
              metadata: {
                origin: 'dashboard_news',
                newsId: item.id,
                sourceUrl: item.sourceUrl,
                severity: item.severity,
                category: item.category,
              },
            }),
          });

          const payload = (await response.json().catch(() => ({}))) as { error?: string };
          if (!response.ok) {
            throw new Error(payload.error ?? `${impactedCase.title} dosyasına not eklenemedi.`);
          }
        }),
      );

      const successCount = settled.filter((result) => result.status === 'fulfilled').length;
      const failedCount = settled.length - successCount;

      if (successCount === 0) {
        const firstError = settled.find((result) => result.status === 'rejected');
        const reason =
          firstError && firstError.status === 'rejected' && firstError.reason instanceof Error
            ? firstError.reason.message
            : 'Haber notu dosyalara eklenemedi.';
        throw new Error(reason);
      }

      setActionMessage(
        failedCount === 0
          ? `Haber notu ${successCount} dosyanın zaman çizelgesine eklendi.`
          : `Haber notu ${successCount} dosyaya eklendi, ${failedCount} dosyada hata oluştu.`,
      );
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : 'Dosyaya ekleme sırasında hata oluştu.');
    } finally {
      setItemBusy(item.id, false);
    }
  }

  async function openTasksForImpactedCases(item: LiveNewsItem) {
    if (busyItemIds.includes(item.id)) {
      return;
    }

    const impactedCaseIds = [...new Set((item.impactCases ?? []).map((entry) => entry.id))];
    if (impactedCaseIds.length === 0) {
      setActionMessage('Bu haber için etkilenen dosya önerisi bulunmuyor.');
      return;
    }

    setItemBusy(item.id, true);
    try {
      const response = await fetch('/api/dashboard/cases/tasks/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseIds: impactedCaseIds,
          title: truncateText(`Haber inceleme görevi: ${item.title}`, 140),
          priority: item.severity === 'kritik' ? 'high' : item.severity === 'orta' ? 'normal' : 'low',
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as { createdCount?: number; error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? 'Haberden görev oluşturulamadı.');
      }

      const createdCount = payload.createdCount ?? impactedCaseIds.length;
      setActionMessage(`${createdCount} dosya için inceleme görevi oluşturuldu.`);
      router.push('/dashboard/tasks');
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : 'Görev oluşturma sırasında hata oluştu.');
    } finally {
      setItemBusy(item.id, false);
    }
  }

  const filtered = !!search.trim() || onlySaved || [categoryFilter, workspaceFilter, severityFilter, keywordFilter].some((value) => value !== ALL_FILTER);
  function clearFilters() {
    setSearch('');
    setOnlySaved(false);
    setCategoryFilter(ALL_FILTER);
    setWorkspaceFilter(ALL_FILTER);
    setSeverityFilter(ALL_FILTER);
    setKeywordFilter(ALL_FILTER);
  }

  const pickedTag = items.flatMap((item) => item.tags).find((tag) => normalize(tag) === normalize(search.trim()));

  function muteTagForThirtyDays(tag: string) {
    const normalizedTag = tag.trim();
    if (!normalizedTag) {
      return;
    }
    const mutedUntil = new Date(Date.now() + TAG_MUTE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
    setMutedTagRecords((prev) => {
      const filtered = prev.filter((item) => normalize(item.tag) !== normalize(normalizedTag));
      return [...filtered, { tag: normalizedTag, mutedUntil }];
    });
    setActionMessage(`"${normalizedTag}" etiketi ${formatDateTime(mutedUntil)} tarihine kadar sessize alındı.`);
  }

  return (
    <section
      className="space-y-4 text-[15px]"
    >
      <Card className="overflow-hidden border-[var(--border)] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--surface),white_20%)_0%,var(--surface)_100%)] shadow-sm">
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <h2 className="text-2xl font-semibold tracking-tight text-[var(--text)]">Haber Akışı</h2>
              <p className="max-w-3xl text-sm leading-6 text-[var(--secondary)]">
                Hukuki gelişmeler resmî kaynak bağlantılarıyla listelenir.
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" disabled={isRefreshing} onClick={() => loadNews(true)}>
              {isRefreshing ? 'Yenileniyor...' : 'Akışı Yenile'}
            </Button>
          </div>

          {isLoading?<div role="status" className="mt-4 rounded-xl bg-[var(--surface)] p-4 text-sm"><span className="inline-block mr-2 h-4 w-4 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin"/>Kaynaklar taranıyor, haberler hazırlanıyor…</div>:          <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)]/70 px-3 py-2">
              <p className="text-[11px] uppercase tracking-[0.08em] text-[var(--secondary)]">Kaynak</p>
              <p className="text-sm font-medium text-[var(--text)]">
                {lastSyncedAt ? `${healthySourceCount} / ${totalSourceCount}` : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)]/70 px-3 py-2">
              <p className="text-[11px] uppercase tracking-[0.08em] text-[var(--secondary)]">Görünen</p>
              <p className="text-sm font-medium text-[var(--text)]">{lastSyncedAt ? filteredItems.length : '—'}</p>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)]/70 px-3 py-2">
              <p className="text-[11px] uppercase tracking-[0.08em] text-[var(--secondary)]">Okunmamış</p>
              <p className="text-sm font-medium text-[var(--text)]">{lastSyncedAt ? unreadCount : '—'}</p>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)]/70 px-3 py-2">
              <p className="text-[11px] uppercase tracking-[0.08em] text-[var(--secondary)]">Son güncelleme</p>
              <p className="text-sm font-medium text-[var(--text)]">{formatDateTime(lastSyncedAt)}</p>
            </div>
          </div>}
        </CardContent>
      </Card>

      <OfficialGazette />

      <Card className="border-[var(--border)] shadow-sm">
        <CardContent className="space-y-3 p-4">
          <Input aria-label="Ara: kanun, tebliğ, KVKK, Yargıtay"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Ara: kanun, tebliğ, KVKK, Yargıtay..."
          />
          {pickedTag ? (
            <Button type="button" size="sm" variant="outline" onClick={() => { muteTagForThirtyDays(pickedTag); setSearch(''); }}>
              #{pickedTag} haberlerini 30 gün gizle
            </Button>
          ) : null}

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <select aria-label="Çalışma alanı"
              value={workspaceFilter}
              onChange={(event) => setWorkspaceFilter(event.target.value as WorkspaceTag | typeof ALL_FILTER)}
              className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]"
            >
              <option value={ALL_FILTER}>Çalışma alanı: tümü</option>
              {(Object.keys(WORKSPACE_LABELS) as WorkspaceTag[]).map((workspace) => (
                <option key={workspace} value={workspace}>
                  {WORKSPACE_LABELS[workspace]}
                </option>
              ))}
            </select>

            <select aria-label="Önem seviyesi"
              value={severityFilter}
              onChange={(event) => setSeverityFilter(event.target.value as NewsSeverity | typeof ALL_FILTER)}
              className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]"
            >
              <option value={ALL_FILTER}>Önem seviyesi: tümü</option>
              <option value="kritik">Kritik</option>
              <option value="orta">Orta</option>
              <option value="bilgi">Bilgi</option>
            </select>

            <select aria-label="Anahtar kelime"
              value={keywordFilter}
              onChange={(event) => setKeywordFilter(event.target.value)}
              className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]"
            >
              <option value={ALL_FILTER}>Anahtar kelime: tümü</option>
              {followupKeywords.map((keyword) => (
                <option key={keyword} value={keyword}>
                  {keyword}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            {CATEGORY_CHIPS.map((chip) => {
              const isActive = categoryFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setCategoryFilter(chip.id)}
                  className={`rounded-full border px-3 py-2 text-xs transition ${
                    isActive
                      ? 'border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary),transparent_88%)] text-[color-mix(in_srgb,var(--primary),var(--text)_30%)]'
                      : 'border-[var(--border)] text-[var(--secondary)] hover:text-[var(--text)]'
                  }`}
                >
                  {chip.label}{lastSyncedAt ? ` (${chip.id === ALL_FILTER ? items.length : items.filter((item) => item.category === chip.id).length})` : ''}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={onlySaved}
              onClick={() => setOnlySaved((prev) => !prev)}
              className={`rounded-full border px-3 py-2 text-xs transition ${
                onlySaved
                  ? 'border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary),transparent_88%)] text-[color-mix(in_srgb,var(--primary),var(--text)_30%)]'
                  : 'border-[var(--border)] text-[var(--secondary)] hover:text-[var(--text)]'
              }`}
            >
              Kaydedilenler ({savedNews.length})
            </button>
            {activeMutedTagRecords.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setMutedTagRecords([]);
                  setActionMessage('Sessize alınan etiketler temizlendi.');
                }}
                className="rounded-full border border-[var(--border)] px-3 py-2 text-xs text-[var(--secondary)] transition hover:text-[var(--text)]"
              >
                Sessiz etiketleri temizle ({activeMutedTagRecords.length})
              </button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {actionMessage ? (
        <div
          role="status"
          className="sticky top-20 z-20 flex flex-wrap items-center gap-x-3 rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface),var(--primary)_4%)] px-3 py-2 text-sm text-[var(--text)] shadow-md"
        >
          {actionMessage}
          {chatUrl && actionMessage === SHARED_MESSAGE ? (
            <Link href={chatUrl as Route} className="font-medium underline underline-offset-4">
              Sohbeti aç
            </Link>
          ) : null}
        </div>
      ) : null}

      {loadError ? (
        <Card className="border-[var(--border)]">
          <CardContent className="pt-6">
            <p role="alert" className="text-sm text-red-700">
              {items.length ? 'Haberler yenilenemedi; son okunan hâli görünüyor.' : loadError}{' '}
              <button type="button" className="min-h-[44px] underline" disabled={isRefreshing} onClick={() => void loadNews(items.length > 0)}>Tekrar dene</button>
            </p>
          </CardContent>
        </Card>
      ) : null}

      {isLoading ? (
        <div role="status" className="space-y-3">
          <span className="sr-only">Haberler yükleniyor…</span>
          {[1, 2, 3].map((i) => (
            <Card key={i} aria-hidden="true" className="border-[var(--border)] bg-[var(--surface)] shadow-sm">
              <CardContent className="space-y-3 pt-6 motion-safe:animate-pulse">
                <div className="h-5 w-32 rounded-full bg-[var(--border)]" />
                <div className="h-5 w-3/4 rounded bg-[var(--border)]" />
                <div className="h-3 w-28 rounded bg-[var(--border)]" />
                <div className="h-16 rounded-xl bg-[var(--border)]" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.length === 0 && olderSaved.length > 0 ? null : filteredItems.length === 0 ? (
            <Card className="border-[var(--border)]">
              <CardContent className="pt-6">
                {items.length || onlySaved ? <div className="flex flex-wrap items-center gap-3"><p className="text-sm text-[var(--secondary)]">{onlySaved && !savedNews.length ? 'Henüz haber kaydetmediniz.' : 'Bu filtrelerle eşleşen haber bulunamadı.'}</p>{filtered ? <Button type="button" size="sm" variant="outline" onClick={clearFilters}>Filtreleri temizle</Button> : null}</div> : (
                  <nav aria-label="Resmî haber kaynakları">
                    <p className="mb-3 text-sm">{loadError ? '' : 'Şu anda listelenecek haber yok. '}Duyurulara doğrudan ulaşabilirsiniz.</p>
                    <div className="flex flex-wrap gap-3 text-sm font-medium underline underline-offset-4">
                      <a href="https://www.resmigazete.gov.tr/" target="_blank" rel="noopener noreferrer">Resmî Gazete</a>
                      <a href="https://www.anayasa.gov.tr/" target="_blank" rel="noopener noreferrer">Anayasa Mahkemesi</a>
                      <a href="https://www.kvkk.gov.tr/" target="_blank" rel="noopener noreferrer">KVKK</a>
                      <a href="https://www.barobirlik.org.tr/" target="_blank" rel="noopener noreferrer">Türkiye Barolar Birliği</a>
                    </div>
                  </nav>
                )}
              </CardContent>
            </Card>
          ) : (
            filteredItems.map((item) => {
              const isRead = readIds.includes(item.id);
              const isSaved = savedIds.includes(item.id);
              const isBusy = busyItemIds.includes(item.id);
              const isSummaryExpanded = expandedSummaryId === item.id;
              const isNew = !isRead && item.dateVerified && isRecentPublication(item.publishedAt, Date.now(), 1);
              const detailText = item.detailText;

              return (
                <Card key={item.id} className="border-[var(--border)] bg-[var(--surface)] shadow-sm">
                  <CardHeader className="space-y-2 pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={CATEGORY_VARIANTS[item.category]}>{CATEGORY_LABELS[item.category]}</Badge>
                        <Badge variant={SEVERITY_VARIANTS[item.severity]}>{severityLabel(item.severity)}</Badge>
                        {isNew&&<Badge variant="success">Yeni</Badge>}
                        {isRead&&<Badge variant="outline">Okundu</Badge>}
                      </div>
                      <p className="text-[11px] text-[var(--secondary)]">{publicationLabel(item)}</p>
                    </div>
                    <CardTitle as="h3" className="text-[17px] leading-snug">{item.title}</CardTitle>
                    <CardDescription>{item.source}</CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-3">
                    {item.summary !== NO_SUMMARY ? (
                      <div className="rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface),var(--primary)_3%)] p-3">
                        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--secondary)]">Kısa Özet</p>
                        <p className="mt-1 text-sm leading-6 text-[var(--text)]">{item.summary}</p>
                      </div>
                    ) : null}

                    {isSummaryExpanded&&detailText&&<p className="rounded-xl border p-3 text-sm leading-6">{detailText}</p>}
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => toggleRead(item)} disabled={isBusy}>
                        {isRead ? 'Okunmamış yap' : 'Okundu yap'}
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => toggleSave(item)} disabled={isBusy}>
                        {isSaved ? 'Kaydı Kaldır' : 'Kaydet'}
                      </Button>
                      {detailText&&<Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-expanded={isSummaryExpanded}
                        onClick={() => setExpandedSummaryId((prev) => (prev === item.id ? null : item.id))}
                      >
                        {isSummaryExpanded ? 'Detayı Kapat' : 'Detay'}
                      </Button>}
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--surface),var(--primary)_8%)]"
                      >
                        Kaynağı aç ↗
                      </a>
                      <Button type="button" size="sm" variant="outline" onClick={() => shareItem(item)} disabled={isBusy}>
                        {visitor ? 'Bağlantıyı kopyala' : 'Ekiple paylaş'}
                      </Button>
                    </div>

                    {item.impactCases.length > 0 ? (
                      <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface),var(--primary)_3%)] p-3">
                        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--secondary)]">İlgili olabilecek dosyalar</p>
                        <ul className="space-y-1 text-xs text-[var(--secondary)]">
                          {item.impactCases.map((affected) => (
                            <li key={`${item.id}-${affected.id}`}>
                              <span className="font-medium text-[var(--text)]">{affected.title}</span> | {affected.reason}
                            </li>
                          ))}
                        </ul>
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" size="sm" variant="outline" onClick={() => addToCase(item)} disabled={isBusy}>
                            Bu dosyalara not ekle
                          </Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => openTasksForImpactedCases(item)} disabled={isBusy}>
                            Bu dosyalara görev aç
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {item.tags.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {item.tags.slice(0, 6).map((tag) => (
                          <button
                            key={`${item.id}-${tag}`}
                            type="button"
                            onClick={() => { setSearch(tag); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                            className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--secondary)] hover:text-[var(--text)]"
                            title="Bu etiketteki haberleri göster"
                            aria-label={`${tag} etiketindeki haberleri göster`}
                          >
                            #{tag}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })
          )}
          {olderSaved.map((saved) => (
            <Card key={saved.id} className="border-[var(--border)] bg-[var(--surface)] shadow-sm">
              <CardHeader className="space-y-2 pb-2">
                <CardTitle as="h3" className="text-[17px] leading-snug">{saved.title}</CardTitle>
                <CardDescription>{saved.source} · Artık güncel akışta değil</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-3">
                <Button type="button" size="sm" variant="outline" onClick={() => toggleSave(saved)} disabled={busyItemIds.includes(saved.id)}>
                  Kaydı Kaldır
                </Button>
                <a href={saved.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium underline underline-offset-4">
                  Kaynağı aç ↗
                </a>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card className="border-[var(--border)] shadow-sm">
        <CardContent className="p-4">
          <details>
            <summary className="cursor-pointer text-sm font-medium text-[var(--text)]">
              Kaynakların durumu
            </summary>
            <div className="mt-3">
              <div className="max-h-[220px] space-y-2 overflow-y-auto">
                {sources.map((source) => (
                  <div key={source.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] px-2.5 py-2">
                    <p className="text-xs font-medium text-[var(--text)]">{source.name}</p>
                    <Badge variant={source.success ? 'success' : 'critical'}>
                      {source.success ? 'Ulaşıldı' : 'Ulaşılamadı'}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          </details>
        </CardContent>
      </Card>
    </section>
  );
}
