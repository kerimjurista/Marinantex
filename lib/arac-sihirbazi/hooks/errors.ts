import { messages } from '../messages';

/** Arayüzde taşınan hata: motor kodu ya da arayüz kodu (FILE_UNREADABLE) + ayrıntı. */
export interface WizardError {
  code: string;
  details?: Record<string, string | number | boolean>;
}

const t = messages.errors;

/** Bu kadar yanlış denemeden sonra kullanıcıdan parolayı doğrulaması istenir. */
const PASSWORD_ATTEMPTS = 3;

function num(value: unknown): number {
  return typeof value === 'number' ? value : Number(value) || 0;
}

/** Aynı ayarlarla yeniden denemenin işe yarayabileceği geçici sorunlar. */
const TEMPORARY = new Set(['TIMEOUT', 'INTERNAL', 'RESOURCE_UNAVAILABLE']);

export function isTemporary(error: WizardError | null): boolean {
  return error !== null && TEMPORARY.has(error.code);
}

/** Hata kodunu eylem odaklı Türkçe mesaja çevirir. Bilinmeyen kodlar yedek mesaja düşer. */
export function describeError(error: WizardError | null | undefined, context: { pageCount?: number | null } = {}): string {
  if (!error) return t.fallback;
  const details = error.details ?? {};
  switch (error.code) {
    case 'TOO_LARGE': {
      const limit = details.limit;
      if (limit === 'fileCount' || limit === 'fileSize' || limit === 'totalSize' || limit === 'archiveSize' || limit === 'imageOutput' || limit === 'imagePixels') {
        return t.TOO_LARGE[limit](num(details.max), num(details.actual));
      }
      if (limit === 'sheetSize') return t.TOO_LARGE.sheetSize;
      return limit === 'pagePixels' ? t.TOO_LARGE.pagePixels : t.TOO_LARGE.fallback;
    }
    case 'UNSUPPORTED_IMAGE': {
      const reason = details.reason;
      return reason === 'heic' || reason === 'broken' ? t.UNSUPPORTED_IMAGE[reason] : t.UNSUPPORTED_IMAGE.fallback;
    }
    case 'UNSUPPORTED_DOCUMENT': {
      const reasons: Record<string, string> = t.UNSUPPORTED_DOCUMENT;
      return reasons[String(details.reason)] ?? t.UNSUPPORTED_DOCUMENT.broken;
    }
    case 'WRONG_PASSWORD':
      if (details.restrictedOnly) return t.WRONG_PASSWORD.restrictedOnly;
      return num(details.attempts) >= PASSWORD_ATTEMPTS ? t.WRONG_PASSWORD.repeated(num(details.attempts)) : t.WRONG_PASSWORD.wrong;
    case 'NO_TEXT_LAYER':
      return details.ocr ? t.NO_TEXT_LAYER.ocr : t.NO_TEXT_LAYER.scanned;
    case 'TOO_MANY_PAGES':
      return t.TOO_MANY_PAGES(num(details.max), details.actual === undefined ? null : num(details.actual));
    case 'INVALID_RANGE': {
      const reason = details.reason;
      if (reason === 'outOfBounds') return t.INVALID_RANGE.outOfBounds(context.pageCount ?? null);
      if (reason === 'empty' || reason === 'syntax' || reason === 'zero' || reason === 'reversed') return t.INVALID_RANGE[reason];
      return t.INVALID_RANGE.fallback;
    }
    default: {
      const message = (t as Record<string, unknown>)[error.code];
      return typeof message === 'string' ? message : t.fallback;
    }
  }
}

/** Herhangi bir yakalanmış hatayı WizardError'a çevirir (PdfEngineError, DOMException, Error). */
export function toWizardError(error: unknown): WizardError {
  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code: unknown }).code === 'string') {
    const { code, details } = error as { code: string; details?: WizardError['details'] };
    return details ? { code, details } : { code };
  }
  if (error instanceof DOMException && error.name === 'AbortError') return { code: 'ABORTED' };
  if (error instanceof DOMException && (error.name === 'NotReadableError' || error.name === 'NotFoundError')) return { code: 'FILE_UNREADABLE' };
  return { code: 'INTERNAL' };
}
