import type { JSONContent } from '@tiptap/react';
import type { Letterhead } from '@/apps/web/lib/editor/udf';

export type DraftIdentity = { id: string; revision: number };
export type DraftSnapshot = { name: string; content: JSONContent };
export type DraftListItem = { id: string; name: string; updatedAt: string };
export type DraftVersionItem = { id: string; name: string; savedAt: string };
export type StoredDraft = DraftIdentity & DraftSnapshot;

const DRAFTS = '/api/udf/drafts';
const LETTERHEAD = '/api/udf/letterhead';

export class AccountStorageError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}

export async function request<Result>(url: string, init?: RequestInit): Promise<Result> {
  const response = await fetch(url, { cache: 'no-store', ...init }).catch(() => {
    throw new AccountStorageError('Hesaba bağlanılamadı.', 'OFFLINE');
  });
  const body = (await response.json().catch(() => null)) as (Result & { error?: string; code?: string }) | null;
  if (response.ok && body) return body;
  const code = body?.code ?? (response.status === 413 ? 'TOO_LARGE' : response.status === 404 ? 'NOT_FOUND' : 'FAILED');
  throw new AccountStorageError(body?.error ?? 'Hesaptaki kayıtlara ulaşılamadı.', code);
}

export function put(body: unknown): RequestInit {
  return { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

export const listDrafts = () => request<{ items: DraftListItem[] }>(DRAFTS).then((body) => body.items);
export const listVersions = (id: string) =>
  request<{ items: DraftVersionItem[] }>(`${DRAFTS}?${new URLSearchParams({ id, versions: '1' })}`).then((body) => body.items);
export const fetchDraft = (id: string, version?: string) =>
  request<StoredDraft>(`${DRAFTS}?${new URLSearchParams({ id, ...(version ? { version } : {}) })}`);
export const deleteDraft = (id: string) => request<{ ok: true }>(`${DRAFTS}?${new URLSearchParams({ id })}`, { method: 'DELETE' });
export const saveDraftToAccount = (draft: StoredDraft & { keepPrevious: boolean }) => request<{ revision: number; updatedAt: string }>(DRAFTS, put(draft));
export const fetchLetterhead = () => request<{ letterhead: Letterhead | null }>(LETTERHEAD).then((body) => body.letterhead);
export const saveLetterheadToAccount = ({ header, footer, numbering }: Letterhead) => request<{ ok: true }>(LETTERHEAD, put({ header, footer, numbering }));

export type DraftSyncEvent =
  | { type: 'saved'; draft: DraftIdentity; updatedAt: string; upToDate: boolean }
  /** Taslak başka yerde değişmiş; buradaki hâli yeni bir taslak oldu. */
  | { type: 'forked'; draft: DraftIdentity; name: string }
  | { type: 'failed'; draft: DraftIdentity; code: string; message: string };

type OpenDraft = DraftIdentity & { keepPrevious?: boolean; detached?: boolean };

/** Açık taslağı hesaba yazar. Aynı anda tek istek gider; belge değişse de bekleyen kayıt kendi taslağına yazılır. */
export class AccountDraftSync {
  current: OpenDraft | null = null;
  enabled = false;
  private readonly pending = new Map<OpenDraft, DraftSnapshot>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;

  constructor(
    private readonly report: (event: DraftSyncEvent) => void,
    private readonly save: typeof saveDraftToAccount = saveDraftToAccount,
    private readonly delay = 2500,
  ) {}

  /** Başka bir belge açıldı. Boş kimlik, ilk değişiklikte yeni taslak oluşturur. */
  attach(identity: DraftIdentity | null, keepPrevious = false) {
    if (identity && identity === this.current) return;
    this.current = identity ? { id: identity.id, revision: identity.revision, keepPrevious } : null;
    if (this.pending.size) void this.flush();
  }

  /** Silinen taslağa bekleyen kayıt yazılmaz. */
  forget(id: string) {
    for (const draft of this.pending.keys()) if (draft.id === id) this.pending.delete(draft);
    if (this.current?.id === id) {
      this.current.detached = true;
      this.current = null;
    }
  }

  queue(snapshot: DraftSnapshot): DraftIdentity {
    this.current ??= { id: crypto.randomUUID(), revision: 0 };
    if (this.enabled) {
      this.pending.set(this.current, snapshot);
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.flush(), this.delay);
    }
    return this.current;
  }

  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run() {
    const failed = new Set<OpenDraft>();
    for (;;) {
      const next = [...this.pending].find(([draft]) => !failed.has(draft));
      if (!next || !this.enabled) return;
      const [draft, snapshot] = next;
      this.pending.delete(draft);
      try {
        const saved = await this.save({ id: draft.id, revision: draft.revision, ...snapshot, keepPrevious: draft.keepPrevious ?? false });
        draft.revision = saved.revision;
        draft.keepPrevious = false;
        if (!draft.detached) this.report({ type: 'saved', draft, updatedAt: saved.updatedAt, upToDate: !this.pending.has(draft) });
      } catch (cause) {
        if (draft.detached) continue;
        const code = cause instanceof AccountStorageError ? cause.code : 'FAILED';
        const newest = this.pending.get(draft) ?? snapshot;
        if (code === 'CONFLICT') {
          const name = `${newest.name.slice(0, 150)} (kopya)`;
          draft.id = crypto.randomUUID();
          draft.revision = 0;
          this.pending.set(draft, { ...newest, name });
          this.report({ type: 'forked', draft, name });
          continue;
        }
        if (code === 'STORAGE_OFF') this.enabled = false;
        // Bağlantı sorununda içerik bekler, sonraki değişiklikte yeniden denenir.
        if (code === 'OFFLINE' || code === 'FAILED') this.pending.set(draft, newest);
        failed.add(draft);
        this.report({ type: 'failed', draft, code, message: cause instanceof Error ? cause.message : 'Taslak hesaba kaydedilemedi.' });
      }
    }
  }
}
