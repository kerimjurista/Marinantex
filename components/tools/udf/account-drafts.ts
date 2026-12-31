import type { JSONContent } from '@tiptap/react';
import type { Letterhead } from '@/apps/web/lib/editor/udf';
import { sameContent } from '@/lib/udf/browser-documents';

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
/** İçeriği indirmeden, taslağın hesapta değişip değişmediğini söyler. */
export const fetchRevision = (id: string) => request<{ revision: number }>(`${DRAFTS}?${new URLSearchParams({ id, revision: '1' })}`).then((body) => body.revision);
export const deleteDraft = (id: string) => request<{ ok: true }>(`${DRAFTS}?${new URLSearchParams({ id })}`, { method: 'DELETE' });
/** Sunucunun kabul ettiği en büyük belge; bkz. `MAX_DRAFT_BYTES`. */
const ACCOUNT_LIMIT = 4 * 1024 * 1024;
export async function saveDraftToAccount(draft: StoredDraft & { keepPrevious: boolean }): Promise<{ revision: number; updatedAt: string }> {
  const body = put(draft);
  // Sığmayacak belge her duraklamada boşuna yollanmaz.
  if (typeof body.body === 'string' && body.body.length > ACCOUNT_LIMIT) throw new AccountStorageError('Belge hesapta saklanamayacak kadar büyük.', 'TOO_LARGE');
  return request(DRAFTS, body);
}
export const fetchLetterhead = () => request<{ letterhead: Letterhead | null }>(LETTERHEAD).then((body) => body.letterhead);
export const saveLetterheadToAccount = ({ header, footer, numbering }: Letterhead) => request<{ ok: true }>(LETTERHEAD, put({ header, footer, numbering }));

export type DraftSyncEvent =
  /** `replaced`: taslak başka yerde de değişmişti; oradaki hâli eski sürümlere ayrıldı. */
  | { type: 'saved'; draft: DraftIdentity; snapshot: DraftSnapshot; updatedAt: string; upToDate: boolean; replaced: boolean }
  | { type: 'failed'; draft: DraftIdentity; code: string; message: string };

type OpenDraft = DraftIdentity & { keepPrevious?: boolean; detached?: boolean };

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MAX_CONFLICTS = 3;
const KNOWN_LIMIT = 4;

/** Açık taslağı hesaba yazar. Aynı anda tek istek gider; belge değişse de bekleyen kayıt kendi taslağına yazılır. */
export class AccountDraftSync {
  current: OpenDraft | null = null;
  enabled = false;
  private readonly pending = new Map<OpenDraft, DraftSnapshot>();
  /** Bu sekmenin açtığı veya yolladığı son içerikler; hesapta bunlardan biri duruyorsa kimsenin yazısı ezilmez. */
  private known: JSONContent[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;

  constructor(
    private readonly report: (event: DraftSyncEvent) => void,
    private readonly save: typeof saveDraftToAccount = saveDraftToAccount,
    private readonly delay = 2500,
    private readonly read: typeof fetchDraft = fetchDraft,
  ) {}

  /** Başka bir belge açıldı. Boş kimlik, ilk değişiklikte yeni taslak oluşturur. */
  attach(identity: DraftIdentity | null, keepPrevious = false, content?: JSONContent) {
    if (identity && identity === this.current) return;
    if (content) this.remember(content);
    this.current = identity ? { id: identity.id, revision: identity.revision, keepPrevious } : null;
    if (this.pending.size) void this.flush();
  }

  /** Yazılmayı bekleyen veya yolda olan kayıt yok. */
  get idle(): boolean {
    return !this.pending.size && !this.running;
  }

  /** Açık taslağın yeni hâli başka sekmeden alındı; buradaki eski hâl artık yollanmaz. */
  supersede() {
    if (!this.current) return;
    this.pending.delete(this.current);
    this.current.detached = true;
  }

  private remember(content: JSONContent) {
    this.known = [content, ...this.known.filter((item) => item !== content)].slice(0, KNOWN_LIMIT);
  }

  /** Silinen taslağa bekleyen kayıt yazılmaz. */
  forget(id: string) {
    for (const draft of this.pending.keys()) if (draft.id === id) this.pending.delete(draft);
    if (this.current?.id === id) {
      this.current.detached = true;
      this.current = null;
    }
  }

  /** `id`: belgenin tarayıcıdaki kimliği. Hesapta da onunla durur; iki sekmede açılan belge iki taslak olmaz. */
  queue(snapshot: DraftSnapshot, id = ''): DraftIdentity {
    this.current ??= { id: UUID.test(id) ? id : crypto.randomUUID(), revision: 0 };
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
    const conflicts = new Map<OpenDraft, number>();
    const replaced = new Set<OpenDraft>();
    const renewed = new Set<OpenDraft>();
    for (;;) {
      const next = [...this.pending].find(([draft]) => !failed.has(draft));
      if (!next || !this.enabled) return;
      const [draft, snapshot] = next;
      this.pending.delete(draft);
      try {
        const saved = await this.save({ id: draft.id, revision: draft.revision, ...snapshot, keepPrevious: draft.keepPrevious ?? false });
        // Aynı taslak bu arada yeniden açılmış olabilir.
        for (const same of [draft, this.current, ...this.pending.keys()]) if (same?.id === draft.id) same.revision = Math.max(same.revision, saved.revision);
        draft.keepPrevious = false;
        this.remember(snapshot.content);
        if (!draft.detached) this.report({ type: 'saved', draft, snapshot, updatedAt: saved.updatedAt, upToDate: ![...this.pending.keys()].some(({ id }) => id === draft.id), replaced: replaced.delete(draft) });
      } catch (cause) {
        if (draft.detached) continue;
        let code = cause instanceof AccountStorageError ? cause.code : 'FAILED';
        if (code === 'MISSING' && draft.revision === 0 && !renewed.has(draft)) {
          // Aynı kimlikli eski taslak çöp kutusunda; o geri gelmez, bu yazı yeni taslak olur.
          renewed.add(draft);
          draft.id = crypto.randomUUID();
          this.pending.set(draft, this.pending.get(draft) ?? snapshot);
          continue;
        }
        if (code === 'CONFLICT') {
          // Belge tek kalır: buradaki hâl yazılır, başka yerde yazılan eski sürümlerde durur.
          const round = (conflicts.get(draft) ?? 0) + 1;
          conflicts.set(draft, round);
          code = 'FAILED';
          if (round <= MAX_CONFLICTS) {
            try {
              const stored = await this.read(draft.id);
              if (draft.detached) continue;
              draft.revision = stored.revision;
              // Yanıtı yolda kaybolan kendi kaydımız da çakışma görünür.
              if (!this.known.some((content) => sameContent(content, stored.content))) {
                draft.keepPrevious = true;
                replaced.add(draft);
              }
              // Okunurken yazılan veya başka sekmeden alınan yeni hâl korunur.
              this.pending.set(draft, this.pending.get(draft) ?? snapshot);
              this.remember(snapshot.content);
              continue;
            } catch (problem) {
              if (draft.detached) continue;
              if (problem instanceof AccountStorageError && problem.code !== 'CONFLICT') code = problem.code;
            }
          }
        }
        // Yanıt kaybolduysa içerik yine de yazılmış olabilir.
        if (code === 'OFFLINE' || code === 'FAILED') this.remember(snapshot.content);
        if (code === 'STORAGE_OFF') this.enabled = false;
        // Bağlantı sorununda içerik bekler, sonraki değişiklikte yeniden denenir.
        if (code === 'OFFLINE' || code === 'FAILED') this.pending.set(draft, this.pending.get(draft) ?? snapshot);
        failed.add(draft);
        this.report({ type: 'failed', draft, code, message: cause instanceof Error ? cause.message : 'Taslak hesaba kaydedilemedi.' });
      }
    }
  }
}
