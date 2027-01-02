import type { CaseStatus } from '@/types';

export interface DashboardCaseItem {
  caseCode?: string | null;
  inTrash?:boolean;
  id: string;
  title: string;
  clientName: string;
  clients?: Array<{
    id: string;
    fullName: string;
    publicRefCode: string;
    fileNo: string | null;
    relationRefCode: string;
  }>;
  fileNo?: string | null;
  status: CaseStatus;
  updatedAt: string;
  lastNoteAt: string | null;
  lastTaskAt: string | null;
}

export interface DashboardCaseStats {
  total: number;
  open: number;
  inProgress: number;
  closed: number;
  archived: number;
  /** Çöp kutusundaki dosyalar; diğer sayılara girmez, yalnız "Arşiv" listesinde görünür. */
  trashed?: number;
}

export interface DashboardCasesQueryParams {
  itemsOnly?: boolean;
  query?: string;
  statusFilter?: 'all' | CaseStatus;
  quickView?: 'all' | 'open' | 'active' | 'updated_this_week' | 'high_risk';
  sortBy?: 'updated_desc' | 'updated_asc' | 'title_asc';
  page?: number;
  pageSize?: number;
}

export interface DashboardCasesResult {
  items: DashboardCaseItem[];
  /** Dosyaları çöp kutusuna taşıyabilir mi (avukat). */
  canDelete?: boolean;
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  stats: DashboardCaseStats;
}

export async function fetchDashboardCases(params: DashboardCasesQueryParams = {}): Promise<DashboardCasesResult> {
  const searchParams = new URLSearchParams();

  searchParams.set('page', String(params.page ?? 1));
  searchParams.set('pageSize', String(params.pageSize ?? 20));
  if (params.itemsOnly) searchParams.set('itemsOnly', '1');
  searchParams.set('status', params.statusFilter ?? 'all');
  searchParams.set('quickView', params.quickView ?? 'all');
  searchParams.set('sortBy', params.sortBy ?? 'updated_desc');

  if (params.query?.trim()) {
    searchParams.set('q', params.query.trim());
  }

  const response = await fetch(`/api/dashboard/cases/list?${searchParams.toString()}`, {
    cache: 'no-store',
  });

  const responseText = await response.text();
  let payload: DashboardCasesResult & { error?: string };

  if (!responseText) {
    payload = { error: 'Sunucudan boş yanıt alındı.' } as DashboardCasesResult & { error?: string };
  } else {
    try {
      payload = JSON.parse(responseText) as DashboardCasesResult & { error?: string };
    } catch {
      payload = { error: 'Sunucudan beklenmeyen yanıt alındı.' } as DashboardCasesResult & { error?: string };
    }
  }

  if (!response.ok) {
    throw new Error(payload.error ?? 'Dosya listesi alınamadı.');
  }

  return {
    items: payload.items ?? [],
    canDelete: payload.canDelete === true,
    pagination: payload.pagination ?? { page: 1, pageSize: 20, total: 0, totalPages: 1 },
    stats: payload.stats ?? { total: 0, open: 0, inProgress: 0, closed: 0, archived: 0 },
  };
}

/** Seçim listeleri için bütün dosyalar; sunucu bir istekte en çok yüz dosya verir. */
export async function fetchAllDashboardCases(params: DashboardCasesQueryParams = {}) {
  const found = new Map<string, DashboardCasesResult['items'][number]>();
  for (let page = 1; ; page++) {
    const { items } = await fetchDashboardCases({ ...params, page, pageSize: 100, itemsOnly: true });
    for (const item of items) found.set(item.id, item);
    if (items.length < 100) return [...found.values()];
  }
}
