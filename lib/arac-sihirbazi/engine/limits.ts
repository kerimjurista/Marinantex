import { PdfEngineError } from './types';

// K11: Tüm sayısal sınırlar tek yerde. Aşılınca motor TOO_LARGE / TOO_MANY_PAGES fırlatır.
export const LIMITS = {
  maxFileBytes: 100 * 1024 * 1024,
  maxFiles: 20,
  maxTotalBytes: 200 * 1024 * 1024,
  maxPages: 1000,
  /** Bölünen parçaların toplamı. Ortak görseller her parçaya kopyalandığı için girdiden büyük olabilir. */
  maxArchiveBytes: 400 * 1024 * 1024,
  /** PDF → Görsel çıktısının toplamı. Kullanıcı 500 MB'ta uyarılır; bunun üstünde işlem durur. */
  maxImageOutputBytes: 1024 * 1024 * 1024,
  /** Tek tuvalin piksel sayısı (kabaca 4 bayt/piksel bellek). Hem çizilen sayfa hem yüklenen görsel için. */
  maxCanvasPixels: 100_000_000,
  /** PDF → Görsel ve sıkıştırmada aynı anda bellekte duran sayfa tuvali. */
  renderBatch: 3,
} as const;

export type Limits = { readonly [K in keyof typeof LIMITS]: number };

/** Telefonda ve belleği az bilgisayarda: hepsi yarıya iner. */
export const REDUCED_LIMITS: Limits = Object.fromEntries(
  Object.entries(LIMITS).map(([name, value]) => [name, Math.max(1, Math.floor(value / 2))]),
) as Limits;

let active: Limits = LIMITS;

/** Geçerli sınırlar. Arayüz ve worker ayrı kopyalar tutar; arayüz her istekte kendi sınırlarını gönderir. */
export function activeLimits(): Limits {
  return active;
}

export function applyLimits(limits: Limits): void {
  active = limits;
}

/** Yalnızca boyutlara bakar: Uint8Array da, tarayıcıdaki File ({ size }) özeti de verilebilir. */
export function assertInputLimits(inputs: readonly { byteLength: number }[], limits: Limits = active): void {
  if (inputs.length > limits.maxFiles) {
    throw new PdfEngineError('TOO_LARGE', { limit: 'fileCount', max: limits.maxFiles, actual: inputs.length });
  }
  let total = 0;
  for (const input of inputs) {
    if (input.byteLength > limits.maxFileBytes) {
      throw new PdfEngineError('TOO_LARGE', { limit: 'fileSize', max: limits.maxFileBytes, actual: input.byteLength });
    }
    total += input.byteLength;
  }
  if (total > limits.maxTotalBytes) {
    throw new PdfEngineError('TOO_LARGE', { limit: 'totalSize', max: limits.maxTotalBytes, actual: total });
  }
}

export function assertPageLimit(pageCount: number, limits: Limits = active): void {
  if (pageCount > limits.maxPages) {
    throw new PdfEngineError('TOO_MANY_PAGES', { max: limits.maxPages, actual: pageCount });
  }
}
