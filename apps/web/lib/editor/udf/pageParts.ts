import type { UdfPagePart } from "./types";

/** Antet veya altbilgide görünen bir şey var mı. */
export function hasContent(part: UdfPagePart | null): part is UdfPagePart {
  return Boolean(part?.blocks.some((block) => block.kind !== "paragraph" || block.inlines.length));
}

/** UYAP Editör toplam sayfa sayısını yalnızca altbilgide ayraç tanımlıysa yazar ("1/2"). */
export function formatPageNumber(footerAttrs: Record<string, string>, pageNumber: number, totalPages: number): string {
  const prefix = footerAttrs["pageNumber-foreStr"] ?? "";
  const separator = footerAttrs["pageNumber-seperator"];
  return `${prefix}${pageNumber}${separator ? `${separator}${totalPages}` : ""}`;
}
