import type { JSONContent } from "@tiptap/react";
import type { DocWarning } from "./types";
import type { UdfValidationResult } from "./validateUdf";
import { exportUdfFromEditorJson } from "./exportUdf";

export function sanitizeBaseName(value: string): string {
  const normalized = value
    .normalize("NFC")
    .trim()
    .replaceAll(/[^\p{L}\p{N}_-]+/gu, "-")
    .replaceAll(/-{2,}/g, "-")
    .replaceAll(/^-+|-+$/g, "");

  return normalized || "belge";
}

/** macOS, UDF'yi ZIP sanıp adının sonuna ".zip" ekleyebilir; içerik yine UDF'dir. */
export function isUdfFileName(name: string): boolean {
  return /\.udf(\.zip)?$/i.test(name);
}

export function stripUdfExtension(name: string): string {
  return name.replace(/\.udf(\.zip)?$/i, "");
}

export function triggerDownload(filename: string, payload: Uint8Array | Blob) {
  const blob = payload instanceof Blob
    ? payload
    : new Blob([new Uint8Array(payload)], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 300);
}

export interface DownloadUdfResult {
  filename: string;
  warnings: DocWarning[];
  validation: UdfValidationResult;
}

export function downloadUdfFromEditorJson(
  content: JSONContent,
  options?: {
    documentId?: string;
    fileBaseName?: string;
  },
): DownloadUdfResult {
  const baseName = sanitizeBaseName(
    options?.fileBaseName ?? options?.documentId ?? "belge",
  );
  const filename = `${baseName}.udf`;
  const exported = exportUdfFromEditorJson(content);

  triggerDownload(filename, exported.archive);

  return {
    filename,
    warnings: exported.warnings,
    validation: exported.validation,
  };
}
