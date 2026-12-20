export interface DocumentBookmark {
  id: string;
  name: string;
  selectedText: string;
  createdAt: string;
  from?: number;
  to?: number;
}

export interface DocumentBookmarkReference {
  id: string;
  bookmarkId: string;
  label: string;
  createdAt: string;
}

function toFinitePosition(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const rounded = Math.floor(value);
  if (rounded <= 0) return undefined;
  return rounded;
}

function normalizeBookmarkRecord(value: unknown): DocumentBookmark | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const nameRaw = typeof input.name === "string" ? input.name.trim() : "";
  const selectedTextRaw =
    typeof input.selectedText === "string" ? input.selectedText.trim() : "";

  if (!nameRaw && !selectedTextRaw) return null;

  const createdAtRaw = typeof input.createdAt === "string" ? input.createdAt : "";
  const createdAt =
    createdAtRaw && Number.isFinite(Date.parse(createdAtRaw))
      ? createdAtRaw
      : new Date(0).toISOString();

  const idRaw = typeof input.id === "string" ? input.id.trim() : "";
  const fallbackName = nameRaw || selectedTextRaw || "Yer Isareti";
  const id =
    idRaw ||
    `bm-${createdAt}-${fallbackName
      .toLocaleLowerCase("tr")
      .replace(/\s+/g, "-")
      .slice(0, 24)}`;

  const from = toFinitePosition(input.from);
  const to = toFinitePosition(input.to);

  return {
    id,
    name: nameRaw || selectedTextRaw || "Yer Isareti",
    selectedText: selectedTextRaw || "(seçim kaydı yok)",
    createdAt,
    from,
    to,
  };
}

function normalizeBookmarkReferenceRecord(
  value: unknown,
): DocumentBookmarkReference | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const bookmarkId =
    typeof input.bookmarkId === "string" ? input.bookmarkId.trim() : "";
  const labelRaw = typeof input.label === "string" ? input.label.trim() : "";
  if (!bookmarkId || !labelRaw) return null;

  const createdAtRaw = typeof input.createdAt === "string" ? input.createdAt : "";
  const createdAt =
    createdAtRaw && Number.isFinite(Date.parse(createdAtRaw))
      ? createdAtRaw
      : new Date(0).toISOString();
  const idRaw = typeof input.id === "string" ? input.id.trim() : "";
  const id =
    idRaw ||
    `xref-${createdAt}-${bookmarkId
      .toLocaleLowerCase("tr")
      .replace(/\s+/g, "-")
      .slice(0, 24)}`;

  return {
    id,
    bookmarkId,
    label: labelRaw,
    createdAt,
  };
}

export function normalizeDocumentBookmarks(input: unknown): DocumentBookmark[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const normalized: DocumentBookmark[] = [];

  for (const item of input) {
    const bookmark = normalizeBookmarkRecord(item);
    if (!bookmark) continue;
    if (seen.has(bookmark.id)) continue;
    seen.add(bookmark.id);
    normalized.push(bookmark);
  }

  normalized.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return normalized;
}

export function normalizeDocumentBookmarkReferences(
  input: unknown,
): DocumentBookmarkReference[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const normalized: DocumentBookmarkReference[] = [];

  for (const item of input) {
    const reference = normalizeBookmarkReferenceRecord(item);
    if (!reference) continue;
    if (seen.has(reference.id)) continue;
    seen.add(reference.id);
    normalized.push(reference);
  }

  normalized.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return normalized;
}
