import type { PersonalizationPatch } from './settings';

export type SaveQueueState = 'saving' | 'saved' | 'error';

/**
 * Seçimleri kısa bir beklemeyle toplayıp sırayla gönderir. Önceki kayıt bitmeden yenisi
 * gönderilmez; yoksa geç işlenen eski istek yeni seçimin üzerine yazabilir.
 * `send` hesabın değiştiğini görürse `false` döndürür, bekleyen seçimler atılır.
 */
export function createSaveQueue(
  send: (patch: PersonalizationPatch) => Promise<boolean>,
  onState: (state: SaveQueueState) => void,
  delay = 500,
) {
  let pending: PersonalizationPatch = {};
  let running = 0;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waiting = () => Object.keys(pending).length > 0;
  const report = (state: SaveQueueState) => {
    if (!closed) onState(state);
  };

  /** `leaving`: sayfa kapanıyor, sıra beklenirse seçim kaybolur. */
  async function flush(leaving = false): Promise<void> {
    clearTimeout(timer);
    if (!waiting() || (running > 0 && !leaving)) return;
    const patch = pending;
    pending = {};
    running += 1;
    let failed = false;
    try {
      if (!(await send(patch))) {
        pending = {};
        return;
      }
    } catch {
      failed = true;
    } finally {
      running -= 1;
    }
    const newer = waiting();
    // Bu arada yapılan yeni seçimler eskilerin üzerine yazılır; ikisi birden gider.
    if (failed) pending = { ...patch, ...pending };
    if (newer) return flush();
    report(failed ? 'error' : 'saved');
  }

  return {
    add(patch: PersonalizationPatch) {
      pending = { ...pending, ...patch };
      report('saving');
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), delay);
    },
    flush,
    /** Bekleyen seçim gönderilir, sonraki durumlar ekrana yansıtılmaz. */
    close() {
      closed = true;
      void flush();
    },
  };
}
