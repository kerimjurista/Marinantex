export type DocumentRevisionStatus = "OPEN" | "ACCEPTED" | "REJECTED";
export type DocumentRevisionSource = "MANUAL" | "AI";

export interface DocumentRevision {
  id: string;
  selectedText: string;
  proposedText: string;
  note: string;
  createdAt: string;
  status: DocumentRevisionStatus;
  source: DocumentRevisionSource;
  resolvedAt?: string;
  from?: number;
  to?: number;
}

export type DocumentRevisionFilter = "ALL" | DocumentRevisionStatus;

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

function normalizeStatus(value: unknown): DocumentRevisionStatus {
  if (value === "ACCEPTED" || value === "REJECTED") {
    return value;
  }
  return "OPEN";
}

function normalizeSource(value: unknown): DocumentRevisionSource {
  if (value === "AI") return "AI";
  return "MANUAL";
}

function normalizeRevisionRecord(value: unknown): DocumentRevision | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const selectedText = typeof input.selectedText === "string" ? input.selectedText.trim() : "";
  const proposedText = typeof input.proposedText === "string" ? input.proposedText.trim() : "";
  if (!selectedText || !proposedText) return null;
  const note = typeof input.note === "string" ? input.note.trim() : "";
  const createdAtRaw = typeof input.createdAt === "string" ? input.createdAt : "";
  const createdAt =
    createdAtRaw && Number.isFinite(Date.parse(createdAtRaw))
      ? createdAtRaw
      : new Date(0).toISOString();
  const idRaw = typeof input.id === "string" ? input.id.trim() : "";
  const id =
    idRaw ||
    `rv-${createdAt}-${selectedText
      .toLocaleLowerCase("tr")
      .replace(/\s+/g, "-")
      .slice(0, 24)}`;
  const status = normalizeStatus(input.status);
  const resolvedAt =
    status === "OPEN" ? undefined : toSafeIsoDate(input.resolvedAt, createdAt);
  const source = normalizeSource(input.source);
  const from = toFinitePosition(input.from);
  const to = toFinitePosition(input.to);

  return {
    id,
    selectedText,
    proposedText,
    note,
    createdAt,
    status,
    source,
    resolvedAt,
    from,
    to,
  };
}

export function normalizeDocumentRevisions(input: unknown): DocumentRevision[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const normalized: DocumentRevision[] = [];

  for (const item of input) {
    const revision = normalizeRevisionRecord(item);
    if (!revision) continue;
    if (seen.has(revision.id)) continue;
    seen.add(revision.id);
    normalized.push(revision);
  }

  normalized.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return normalized;
}

export function filterDocumentRevisions(
  revisions: DocumentRevision[],
  filter: DocumentRevisionFilter,
): DocumentRevision[] {
  if (filter === "ALL") return revisions;
  return revisions.filter((item) => item.status === filter);
}
