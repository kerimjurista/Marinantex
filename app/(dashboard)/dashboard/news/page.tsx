'use client';

import { fold, matchesKeyword } from '@/lib/news/topics';
import { useGuest } from '@/components/guest/context';
import { choice, optionalStorage } from '@/lib/browser-preferences';

import { Check, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { Route } from 'next';
import { ACTION, ACTION_MAIN, Article, SaveButton, SELECTED, ShareButton, SourceLink } from '@/components/news/article';
import { gazetteSavedDate, OfficialGazette } from '@/components/news/official-gazette';
import { Badge } from '@/components/ui/badge';
import type { BadgeVariant } from '@/components/ui/badge';
import { timeZone } from '@/lib/date';
import { NO_SUMMARY } from '@/lib/news/display';
import { isRecentPublication, publicationLabel } from '@/lib/news/publication';
import { WORKSPACE_LABELS } from '@/lib/news/topics';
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
  { id: ALL_FILTER, label: 'Tümü' },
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
  const [tab, setTab] = useState<'gazete' | 'haberler' | 'kayitlar'>('gazete');
  const [showFilters, setShowFilters] = useState(false);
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
  }, [items, categoryFilter, keywordFilter, mutedTagSet, search, severityFilter, workspaceFilter]);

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

  const filtered = !!search.trim() || [categoryFilter, workspaceFilter, severityFilter, keywordFilter].some((value) => value !== ALL_FILTER);
  function clearFilters() {
    setSearch('');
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

  const copied = (ok: boolean) => setActionMessage(ok ? 'Bağlantı kopyalandı.' : 'Bağlantı kopyalanamadı. “Kaynağa git” ile açıp adresi kopyalayabilirsiniz.');
  const extraFilters = [workspaceFilter, severityFilter, keywordFilter].filter((value) => value !== ALL_FILTER).length;
  const tabs = [
    { id: 'gazete', label: 'Resmî Gazete' },
    { id: 'haberler', label: 'Haberler' },
    { id: 'kayitlar', label: savedNews.length ? `Kaydedilenler (${savedNews.length})` : 'Kaydedilenler' },
  ] as const;
  const select = 'h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]';
  const panel = 'rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm';

  function newsArticle(item: LiveNewsItem) {
    const isRead = readIds.includes(item.id);
    const isBusy = busyItemIds.includes(item.id);
    const isExpanded = expandedSummaryId === item.id;
    const isNew = !isRead && item.dateVerified && isRecentPublication(item.publishedAt, Date.now(), 1);
    return (
      <li key={item.id}>
        <Article
          title={item.title}
          meta={<>
            <Badge variant={CATEGORY_VARIANTS[item.category]}>{CATEGORY_LABELS[item.category]}</Badge>
            {item.severity !== 'bilgi' ? <Badge variant={SEVERITY_VARIANTS[item.severity]}>{severityLabel(item.severity)}</Badge> : null}
            {isNew ? <Badge variant="success">Yeni</Badge> : null}
            <span>{item.source} · {publicationLabel(item)}</span>
          </>}
          summary={item.summary !== NO_SUMMARY ? item.summary : undefined}
          actions={<>
            <SaveButton title={item.title} saved={savedIds.includes(item.id)} busy={isBusy} onToggle={() => toggleSave(item)} />
            <ShareButton title={item.title} url={item.sourceUrl} busy={isBusy} onTeam={visitor ? undefined : () => void shareItem(item)} onCopied={copied} />
            <SourceLink href={item.sourceUrl} title={item.title} />
            <button type="button" aria-pressed={isRead} disabled={isBusy} onClick={() => toggleRead(item)} className={ACTION}>
              <Check aria-hidden className="h-[18px] w-[18px]" />{isRead ? 'Okundu' : 'Okundu yap'}
            </button>
          </>}
        >
          {item.detailText ? (
            <>
              {isExpanded ? <p className="mt-3 max-w-[44rem] break-words text-[15px] leading-[1.7] text-[var(--text)]">{item.detailText}</p> : null}
              <button type="button" aria-expanded={isExpanded} onClick={() => setExpandedSummaryId((prev) => (prev === item.id ? null : item.id))}
                className="mt-1 min-h-[44px] text-sm font-medium text-[color-mix(in_srgb,var(--primary),var(--text)_25%)] underline-offset-4 hover:underline">
                {isExpanded ? 'Ayrıntıyı kapat' : 'Ayrıntıyı oku'}
              </button>
            </>
          ) : null}
          {item.impactCases.length > 0 ? (
            <div className="mt-4 max-w-[44rem] rounded-2xl bg-[color-mix(in_srgb,var(--primary),transparent_94%)] p-4">
              <p className="text-sm font-semibold text-[var(--text)]">İlgili olabilecek dosyalar</p>
              <ul className="mt-2 space-y-1 text-sm text-[var(--secondary)]">
                {item.impactCases.map((affected) => (
                  <li key={`${item.id}-${affected.id}`}><span className="font-medium text-[var(--text)]">{affected.title}</span> · {affected.reason}</li>
                ))}
              </ul>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={ACTION_MAIN} onClick={() => addToCase(item)} disabled={isBusy}>Bu dosyalara not ekle</button>
                <button type="button" className={ACTION_MAIN} onClick={() => openTasksForImpactedCases(item)} disabled={isBusy}>Bu dosyalara görev aç</button>
              </div>
            </div>
          ) : null}
          {item.tags.length > 0 ? (
            <div className="-ml-2 mt-2 flex flex-wrap">
              {item.tags.slice(0, 6).map((tag) => (
                <button key={`${item.id}-${tag}`} type="button" aria-label={`${tag} etiketindeki haberleri göster`}
                  onClick={() => { setSearch(tag); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  className="min-h-[36px] rounded-full px-2 text-[13px] text-[var(--secondary)] hover:text-[var(--text)] hover:underline">
                  #{tag}
                </button>
              ))}
            </div>
          ) : null}
        </Article>
      </li>
    );
  }

  return (
    <section className="mx-auto w-full max-w-[920px] space-y-4 text-[15px]">
      <div role="group" aria-label="Haberler bölümleri" className="flex gap-1 overflow-x-auto rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-1 [scrollbar-width:none] sm:w-fit">
        {tabs.map((entry) => (
          <button key={entry.id} type="button" aria-pressed={tab === entry.id} onClick={() => setTab(entry.id)}
            className={`min-h-[44px] flex-1 shrink-0 whitespace-nowrap !rounded-[10px] px-3 text-sm font-medium transition-colors sm:px-6 ${
              tab === entry.id ? SELECTED : 'text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--primary),transparent_92%)]'
            }`}>
            {entry.label}
          </button>
        ))}
      </div>

      {actionMessage ? (
        <div role="status" className="sticky top-20 z-20 flex flex-wrap items-center gap-x-3 rounded-2xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface),var(--primary)_6%)] px-4 py-3 text-sm text-[var(--text)] shadow-lg">
          {actionMessage}
          {chatUrl && actionMessage === SHARED_MESSAGE ? <Link href={chatUrl as Route} className="font-medium underline underline-offset-4">Sohbeti aç</Link> : null}
        </div>
      ) : null}

      {/* Bölüm değişince okunan gün ve kaydırılan yer kaybolmasın diye sayfada kalır. */}
      <div hidden={tab !== 'gazete'}>
        <OfficialGazette savedIds={savedIds} busyIds={busyItemIds} onSave={(item) => void toggleSave(item)} onTeam={visitor ? undefined : (item) => void shareItem(item)} onCopied={copied} />
      </div>

      {tab === 'kayitlar' ? (
        <section aria-labelledby="kaydedilenler" className={panel}>
          <header className="px-5 py-6 sm:px-8">
            <h2 id="kaydedilenler" className="font-serif !text-[28px] !font-medium !leading-tight sm:!text-[34px]">Kaydedilenler</h2>
            {savedNews.length ? null : <p className="mt-3 max-w-[40rem] leading-7 text-[var(--secondary)]">Henüz haber kaydetmediniz. Bir haberin veya Resmî Gazete başlığının altındaki Kaydet düğmesine basınca burada durur.</p>}
          </header>
          {savedNews.length ? (
            <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
              {savedNews.map((saved) => {
                const gazetteDate = gazetteSavedDate(saved.id);
                const current = items.find((item) => item.id === saved.id);
                return (
                  <li key={saved.id}>
                    <Article title={saved.title} meta={<span>{saved.source}{gazetteDate ? ` · ${gazetteDate}` : current ? ` · ${publicationLabel(current)}` : ''}</span>}
                      summary={current && current.summary !== NO_SUMMARY ? current.summary : undefined}
                      actions={<>
                        <SaveButton title={saved.title} saved busy={busyItemIds.includes(saved.id)} onToggle={() => toggleSave(saved)} />
                        <ShareButton title={saved.title} url={saved.sourceUrl} onTeam={visitor || !current ? undefined : () => void shareItem(current)} onCopied={copied} />
                        <SourceLink href={saved.sourceUrl} title={saved.title} />
                      </>} />
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>
      ) : null}

      {tab === 'haberler' ? (
        <section aria-labelledby="haberler" className={panel}>
          <header className="space-y-5 px-5 py-6 sm:px-8 sm:pt-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="haberler" className="font-serif !text-[28px] !font-medium !leading-tight sm:!text-[34px]">Kurumlardan haberler</h2>
                <p className="mt-1 text-sm text-[var(--secondary)]">
                  {lastSyncedAt ? `${filteredItems.length} haber · ${unreadCount} okunmamış · Son güncelleme ${formatDateTime(lastSyncedAt)}` : isLoading ? 'Kaynaklar taranıyor…' : 'Haberler alınamadı.'}
                </p>
              </div>
              <button type="button" className={ACTION_MAIN} disabled={isRefreshing || isLoading} onClick={() => loadNews(true)}>
                <RefreshCw aria-hidden className={`h-[18px] w-[18px] ${isRefreshing ? 'motion-safe:animate-spin' : ''}`} />{isRefreshing ? 'Yenileniyor…' : 'Yenile'}
              </button>
            </div>

            <div className="flex gap-2">
              <Input aria-label="Haberlerde ara" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Kanun, tebliğ, KVKK, Yargıtay…" className="!rounded-[10px] !px-4" />
              <button type="button" aria-expanded={showFilters} aria-label={extraFilters ? `Süzgeçler, ${extraFilters} seçili` : 'Süzgeçler'} onClick={() => setShowFilters((value) => !value)} className={`${ACTION_MAIN} shrink-0`}>
                <SlidersHorizontal aria-hidden className="h-[18px] w-[18px]" /><span className="hidden sm:inline">Süz</span>{extraFilters ? <span>{extraFilters}</span> : null}
              </button>
            </div>
            {showFilters ? (
              <div className="grid gap-2 sm:grid-cols-3">
                <select aria-label="Çalışma alanı" value={workspaceFilter} onChange={(event) => setWorkspaceFilter(event.target.value as WorkspaceTag | typeof ALL_FILTER)} className={select}>
                  <option value={ALL_FILTER}>Çalışma alanı: tümü</option>
                  {(Object.keys(WORKSPACE_LABELS) as WorkspaceTag[]).map((workspace) => <option key={workspace} value={workspace}>{WORKSPACE_LABELS[workspace]}</option>)}
                </select>
                <select aria-label="Önem seviyesi" value={severityFilter} onChange={(event) => setSeverityFilter(event.target.value as NewsSeverity | typeof ALL_FILTER)} className={select}>
                  <option value={ALL_FILTER}>Önem seviyesi: tümü</option>
                  <option value="kritik">Kritik</option>
                  <option value="orta">Orta</option>
                  <option value="bilgi">Bilgi</option>
                </select>
                <select aria-label="Anahtar kelime" value={keywordFilter} onChange={(event) => setKeywordFilter(event.target.value)} className={select}>
                  <option value={ALL_FILTER}>Anahtar kelime: tümü</option>
                  {followupKeywords.map((keyword) => <option key={keyword} value={keyword}>{keyword}</option>)}
                </select>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {CATEGORY_CHIPS.map((chip) => {
                const count = chip.id === ALL_FILTER ? items.length : items.filter((item) => item.category === chip.id).length;
                const isActive = categoryFilter === chip.id;
                if (lastSyncedAt && !count && !isActive && chip.id !== ALL_FILTER) return null;
                return (
                  <button key={chip.id} type="button" aria-pressed={isActive} onClick={() => setCategoryFilter(chip.id)}
                    className={`min-h-[40px] !rounded-[10px] border px-3.5 text-[13px] font-medium transition-colors ${isActive ? SELECTED : 'border-[var(--border)] text-[var(--text)] hover:border-[color-mix(in_srgb,var(--primary),transparent_50%)]'}`}>
                    {chip.label}{lastSyncedAt ? ` ${count}` : ''}
                  </button>
                );
              })}
              {pickedTag ? (
                <button type="button" className={ACTION} onClick={() => { muteTagForThirtyDays(pickedTag); setSearch(''); }}>#{pickedTag} haberlerini 30 gün gizle</button>
              ) : null}
              {activeMutedTagRecords.length > 0 ? (
                <button type="button" className={ACTION} onClick={() => { setMutedTagRecords([]); setActionMessage('Gizlenen etiketler yeniden gösteriliyor.'); }}>Gizlenen etiketleri göster ({activeMutedTagRecords.length})</button>
              ) : null}
            </div>
          </header>

          <div className="border-t border-[var(--border)]">
            {loadError ? (
              <p role="alert" className="border-b border-[var(--border)] px-5 py-4 text-sm text-[var(--error)] sm:px-8">
                {items.length ? 'Haberler yenilenemedi; son okunan hâli görünüyor.' : loadError}{' '}
                <button type="button" className="min-h-[44px] underline" disabled={isRefreshing} onClick={() => void loadNews(items.length > 0)}>Tekrar dene</button>
              </p>
            ) : null}
            {isLoading ? (
              <div role="status" className="space-y-8 px-5 py-8 sm:px-8">
                <span className="sr-only">Haberler yükleniyor…</span>
                {[1, 2, 3].map((value) => (
                  <div key={value} aria-hidden="true" className="space-y-3 motion-safe:animate-pulse">
                    <div className="h-5 w-32 rounded-full bg-[var(--border)]" /><div className="h-6 w-3/4 rounded bg-[var(--border)]" /><div className="h-4 w-1/2 rounded bg-[var(--border)]" />
                  </div>
                ))}
              </div>
            ) : filteredItems.length ? (
              <ul className="divide-y divide-[var(--border)]">{filteredItems.map(newsArticle)}</ul>
            ) : items.length ? (
              <div className="flex flex-wrap items-center gap-3 px-5 py-8 sm:px-8">
                <p className="text-[var(--secondary)]">Bu seçimle eşleşen haber bulunamadı.</p>
                {filtered ? <button type="button" className={ACTION_MAIN} onClick={clearFilters}>Seçimleri temizle</button> : null}
              </div>
            ) : (
              <nav aria-label="Resmî haber kaynakları" className="px-5 py-8 sm:px-8">
                <p className="mb-3">{loadError ? '' : 'Şu anda listelenecek haber yok. '}Duyurulara doğrudan ulaşabilirsiniz.</p>
                <div className="flex flex-wrap gap-4 text-sm font-medium underline underline-offset-4">
                  <a href="https://www.anayasa.gov.tr/" target="_blank" rel="noopener noreferrer">Anayasa Mahkemesi</a>
                  <a href="https://www.kvkk.gov.tr/" target="_blank" rel="noopener noreferrer">KVKK</a>
                  <a href="https://www.barobirlik.org.tr/" target="_blank" rel="noopener noreferrer">Türkiye Barolar Birliği</a>
                </div>
              </nav>
            )}
          </div>
          {sources.length ? (
            <details className="border-t border-[var(--border)] px-5 py-4 sm:px-8">
              <summary className="min-h-[28px] cursor-pointer text-sm font-medium text-[var(--secondary)]">Kaynakların durumu ({sources.filter((source) => source.success).length}/{sources.length})</summary>
              <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
                {sources.map((source) => (
                  <li key={source.id} className="flex items-center justify-between py-1.5 text-sm">
                    {source.name}<Badge variant={source.success ? 'success' : 'critical'}>{source.success ? 'Ulaşıldı' : 'Ulaşılamadı'}</Badge>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>
      ) : null}
    </section>
  );
}
