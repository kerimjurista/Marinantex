export interface DocumentComment {
  id: string;
  body: string;
  selectedText: string;
  createdAt: string;
  resolved: boolean;
  replies: DocumentCommentReply[];
  from?: number;
  to?: number;
}

export interface DocumentCommentReply {
  id: string;
  body: string;
  createdAt: string;
}

export type DocumentCommentFilter = "ALL" | "OPEN" | "RESOLVED";

function toFinitePosition(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const rounded = Math.floor(value);
  if (rounded <= 0) return undefined;
  return rounded;
}

function toSafeIsoDate(input: unknown, fallbackIso: string): string {
  if (typeof input !== "string") return fallbackIso;
  const trimmed = input.trim();
  if (!trimmed) return fallbackIso;
  return Number.isFinite(Date.parse(trimmed)) ? trimmed : fallbackIso;
}

function normalizeCommentReplyRecord(
  value: unknown,
  fallbackIso: string,
): DocumentCommentReply | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const body = typeof input.body === "string" ? input.body.trim() : "";
  if (!body) return null;

  const createdAt = toSafeIsoDate(input.createdAt, fallbackIso);
  const idRaw = typeof input.id === "string" ? input.id.trim() : "";
  const id =
    idRaw ||
    `reply-${createdAt}-${body
      .toLocaleLowerCase("tr")
      .replace(/\s+/g, "-")
      .slice(0, 24)}`;

  return {
    id,
    body,
    createdAt,
  };
}

function normalizeCommentReplies(
  input: unknown,
  fallbackIso: string,
): DocumentCommentReply[] {
  if (!Array.isArray(input)) return [];

  const seen = new Set<string>();
  const replies: DocumentCommentReply[] = [];
  input.forEach((item) => {
    const reply = normalizeCommentReplyRecord(item, fallbackIso);
    if (!reply) return;
    if (seen.has(reply.id)) return;
    seen.add(reply.id);
    replies.push(reply);
  });

  replies.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return replies;
}

function normalizeCommentRecord(value: unknown): DocumentComment | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;

  const body = typeof input.body === "string" ? input.body.trim() : "";
  if (!body) return null;

  const selectedText =
    typeof input.selectedText === "string" && input.selectedText.trim().length > 0
      ? input.selectedText.trim()
      : "(seçim kaydı yok)";

  const createdAtRaw = typeof input.createdAt === "string" ? input.createdAt : "";
  const createdAt =
    createdAtRaw && Number.isFinite(Date.parse(createdAtRaw))
      ? createdAtRaw
      : new Date(0).toISOString();
  const idRaw = typeof input.id === "string" ? input.id.trim() : "";
  const id =
    idRaw ||
    `comment-${createdAt}-${body
      .toLocaleLowerCase("tr")
      .replace(/\s+/g, "-")
      .slice(0, 24)}`;

  const from = toFinitePosition(input.from);
  const to = toFinitePosition(input.to);
  const replies = normalizeCommentReplies(input.replies, createdAt);

  return {
    id,
    body,
    selectedText,
    createdAt,
    resolved: input.resolved === true,
    replies,
    from,
    to,
  };
}

export function normalizeDocumentComments(input: unknown): DocumentComment[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const normalized: DocumentComment[] = [];

  for (const item of input) {
    const comment = normalizeCommentRecord(item);
    if (!comment) continue;
    if (seen.has(comment.id)) continue;
    seen.add(comment.id);
    normalized.push(comment);
  }

  normalized.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return normalized;
}

export function filterDocumentComments(
  comments: DocumentComment[],
  filter: DocumentCommentFilter,
): DocumentComment[] {
  if (filter === "OPEN") {
    return comments.filter((item) => !item.resolved);
  }
  if (filter === "RESOLVED") {
    return comments.filter((item) => item.resolved);
  }
  return comments;
}
