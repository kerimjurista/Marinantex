// Motor katmanının ortak tipleri. Bu katman React, DOM, window ve kullanıcı metni içermez;
// yalnızca hata KODU üretir. Türkçe mesaj eşlemesi arayüz katmanındadır (messages.ts).

export const ENGINE_ERROR_CODES = [
  'ENCRYPTED',
  'WRONG_PASSWORD',
  'UNSUPPORTED_ENCRYPTION',
  'CORRUPT',
  'NOT_A_PDF',
  'TOO_LARGE',
  'TOO_MANY_PAGES',
  'INVALID_RANGE',
  'EMPTY_RESULT',
  'NO_TEXT_LAYER',
  // PDF → Excel: belgede tablo bulunamadı.
  'NO_TABLES',
  'UNSUPPORTED_IMAGE',
  'SIGNED_DOCUMENT',
  'OUT_OF_MEMORY',
  'ABORTED',
  // Sözlüğe eklenenler: geçersiz seçenek, eksik tarayıcı yeteneği, indirilemeyen yardımcı dosya ve
  // sınıflandırılamayan iç hata.
  'INVALID_OPTIONS',
  'UNSUPPORTED_BROWSER',
  'RESOURCE_UNAVAILABLE',
  // Worker'dan uzun süre haber gelmedi (worker/client.ts).
  'TIMEOUT',
  // Word ya da metin dosyası okunamadı (details.reason: doc, locked, rtf, broken, notWord, notText, notUdf, notExcel, xls, lockedExcel, empty).
  'UNSUPPORTED_DOCUMENT',
  // PDF düzenleyici: sayfadaki yazı güvenle silinemiyor ya da değiştirilemiyor.
  'TEXT_NOT_EDITABLE',
  'INTERNAL',
] as const;

export type EngineErrorCode = (typeof ENGINE_ERROR_CODES)[number];

export type EngineErrorDetails = Record<string, string | number | boolean>;

export class PdfEngineError extends Error {
  readonly code: EngineErrorCode;
  readonly details?: EngineErrorDetails;

  constructor(code: EngineErrorCode, details?: EngineErrorDetails) {
    // Mesaj yalnızca koddur; dosya adı veya içerik asla hataya yazılmaz (KVKK).
    super(code);
    this.name = 'PdfEngineError';
    this.code = code;
    this.details = details;
  }
}

export function isEngineErrorCode(value: unknown): value is EngineErrorCode {
  return typeof value === 'string' && (ENGINE_ERROR_CODES as readonly string[]).includes(value);
}

export interface EngineContext {
  signal: AbortSignal;
  onProgress: (percent: number) => void;
}

export interface PdfOutput {
  bytes: Uint8Array;
  pageCount: number;
}

export interface PageSize {
  width: number;
  height: number;
  rotation: number;
}
