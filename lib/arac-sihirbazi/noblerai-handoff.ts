import { uploadLimit } from '@/lib/dashboard/document-parts';
// Sihirbazın çıktısını Noblerai ekranına taşır. Dosya yalnızca bu sekmenin belleğinde durur;
// tarayıcı deposuna ya da sunucuya yazılmaz. Noblerai sayfasının paketine girdiği için bağımlılığı yoktur.

/** Noblerai'nin okuyabildiği türler ve sınırlar (lib/hukuk-ai/files.ts). */
const READABLE = new Set(['pdf', 'txt', 'jpg', 'png']);
const MAX_PAGES = 60;
/** Bu süre içinde alınmayan dosya unutulur; sonraki bir ziyarette beklenmedik biçimde eklenmesin. */
const TTL = 60_000;
/**
 * İlk alınıştan sonra dosyanın bellekte kalma süresi. Sayfa geçişinde Noblerai ekranı iki kez kurulabiliyor:
 * dosyayı alan ilk kopya hemen kapanırsa ikincisi de alabilmeli. Her kopya dosyayı en fazla bir kez ekler.
 */
const GRACE = 10_000;

let waiting: { file: File; taken: boolean } | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function forgetAfter(delay: number): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    waiting = null;
  }, delay);
}

export type NobleraiBlocker = 'type' | 'locked' | 'size' | 'pages';

export function nobleraiBlocker(output: { extension: string; size: number; pageCount: number | null; locked?: boolean }): NobleraiBlocker | null {
  if (!READABLE.has(output.extension)) return 'type';
  if (output.locked) return 'locked';
  if (output.size > uploadLimit(output.extension)) return 'size';
  return output.extension === 'pdf' && (output.pageCount ?? 0) > MAX_PAGES ? 'pages' : null;
}

export function offerNobleraiFile(file: File): void {
  waiting = { file, taken: false };
  forgetAfter(TTL);
}

export function takeNobleraiFile(): File | undefined {
  if (!waiting) return undefined;
  if (!waiting.taken) {
    waiting.taken = true;
    forgetAfter(GRACE);
  }
  return waiting.file;
}
