import { activeLimits, LIMITS } from '../engine/limits';
import { PdfEngineError } from '../engine/types';
import type { OpInput, OpName, OpOptions, OpResult } from './ops';
import { isWorkerResponse, type WorkerRequest, type WorkerResponse } from './protocol';

// Arayüzün motoru çağırdığı TEK yol (K3). Her çağrı benzersiz id alır, Promise döner,
// AbortSignal ile iptal edilebilir ve ilerleme yüzdesi bildirir.

export interface WorkerLike {
  postMessage(message: WorkerRequest, transfer: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  addEventListener(type: 'error', listener: (event: Event) => void): void;
  terminate(): void;
}

export interface CallOptions {
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: PdfEngineError) => void;
  onProgress?: (percent: number) => void;
  cleanup: () => void;
}

/** Worker bu süre boyunca hiç haber vermezse (ilerleme, sonuç, hata) ölmüş ya da takılmış sayılır. */
export const SILENCE_TIMEOUT_MS = 60_000;
/**
 * Süre tek zamanlayıcıyla değil, küçük adımlarla sayılır: bilgisayar uykudan uyanınca geçen süre
 * bir anda dolmuş sayılıp süren iş haksız yere kesilmesin.
 */
const SILENCE_STEP_MS = 5_000;

/** Girdi kopyalanır, kopyanın belleği worker'a aktarılır: arayüzdeki orijinal bayt kalır (K8). */
function copyInput(input: Uint8Array | Uint8Array[]): { input: Uint8Array | Uint8Array[]; transfer: ArrayBuffer[] } {
  const list = Array.isArray(input) ? input : [input];
  const copies = list.map((bytes) => new Uint8Array(bytes));
  return { input: Array.isArray(input) ? copies : copies[0], transfer: copies.map((bytes) => bytes.buffer as ArrayBuffer) };
}

export function createEngineClient(createWorker: () => WorkerLike, limits = activeLimits) {
  let worker: WorkerLike | null = null;
  let nextId = 1;
  const pending = new Map<number, Pending>();
  let watchdog: ReturnType<typeof setInterval> | null = null;
  let silentFor = 0;

  function failAll(error: PdfEngineError) {
    for (const entry of pending.values()) {
      entry.cleanup();
      entry.reject(error);
    }
    pending.clear();
  }

  function stopWatchdog() {
    if (watchdog !== null) clearInterval(watchdog);
    watchdog = null;
  }

  function startWatchdog() {
    if (watchdog !== null) return;
    silentFor = 0;
    watchdog = setInterval(() => {
      if (pending.size === 0) {
        stopWatchdog();
        return;
      }
      silentFor += SILENCE_STEP_MS;
      if (silentFor < SILENCE_TIMEOUT_MS) return;
      failAll(new PdfEngineError('TIMEOUT'));
      reset();
    }, SILENCE_STEP_MS);
  }

  function settle(message: WorkerResponse) {
    silentFor = 0;
    if (message.id === null) {
      // Worker içinde yakalanmamış hata: bekleyen her şey düşer, worker yenilenir.
      failAll(new PdfEngineError('INTERNAL'));
      reset();
      return;
    }
    const entry = pending.get(message.id);
    if (!entry) return;
    if (message.kind === 'progress') {
      entry.onProgress?.(message.progress);
      return;
    }
    pending.delete(message.id);
    entry.cleanup();
    if (message.kind === 'result') entry.resolve(message.result);
    else entry.reject(new PdfEngineError(message.code, message.details));
  }

  function reset() {
    stopWatchdog();
    worker?.terminate();
    worker = null;
  }

  function ensureWorker(): WorkerLike {
    if (worker) return worker;
    const created = createWorker();
    created.addEventListener('message', (event: MessageEvent) => {
      // pdf.js'in kendi el sıkışma mesajları gibi bize ait olmayanlar yok sayılır.
      if (worker === created && isWorkerResponse(event.data)) settle(event.data);
    });
    created.addEventListener('error', () => {
      // Bırakılmış worker'ın geç gelen hatası yenisinin işini düşürmesin.
      if (worker !== created) return;
      failAll(new PdfEngineError('INTERNAL'));
      reset();
    });
    worker = created;
    return created;
  }

  function call<K extends OpName>(op: K, input: OpInput<K>, options: OpOptions<K>, callOptions: CallOptions = {}): Promise<OpResult<K>> {
    const { signal, onProgress } = callOptions;
    if (signal?.aborted) return Promise.reject(new PdfEngineError('ABORTED'));
    const target = ensureWorker();
    const id = nextId++;
    return new Promise<OpResult<K>>((resolve, reject) => {
      const onAbort = () => {
        if (!pending.has(id)) return;
        pending.delete(id);
        target.postMessage({ id, kind: 'cancel' }, []);
        reject(new PdfEngineError('ABORTED'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        onProgress,
        cleanup: () => signal?.removeEventListener('abort', onAbort),
      });
      const copied = copyInput(input as Uint8Array | Uint8Array[]);
      startWatchdog();
      target.postMessage({ id, op, payload: { input: copied.input }, options, limits: limits() }, copied.transfer);
    });
  }

  return {
    call,
    terminate() {
      failAll(new PdfEngineError('ABORTED'));
      reset();
    },
    pendingCount: () => pending.size,
  };
}

let shared: ReturnType<typeof createEngineClient> | null = null;

/** Tarayıcıda paylaşılan motor istemcisi. Worker ilk çağrıda açılır. */
export function getEngineClient() {
  if (!shared) {
    shared = createEngineClient(
      () => new Worker(new URL('./pdf.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike,
    );
  }
  return shared;
}

/** Yükleme iptal edildiğinde diğer araçların işlerini kesmemek için ayrı worker. */
export function createUploadClient() {
  return createEngineClient(
    () => new Worker(new URL('./pdf.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike,
    () => ({ ...activeLimits(), maxFileBytes: LIMITS.maxFileBytes, renderBatch: 1 }),
  );
}
