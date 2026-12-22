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

/** Girdi kopyalanır, kopyanın belleği worker'a aktarılır: arayüzdeki orijinal bayt kalır (K8). */
function copyInput(input: Uint8Array | Uint8Array[]): { input: Uint8Array | Uint8Array[]; transfer: ArrayBuffer[] } {
  const list = Array.isArray(input) ? input : [input];
  const copies = list.map((bytes) => new Uint8Array(bytes));
  return { input: Array.isArray(input) ? copies : copies[0], transfer: copies.map((bytes) => bytes.buffer as ArrayBuffer) };
}

export function createEngineClient(createWorker: () => WorkerLike) {
  let worker: WorkerLike | null = null;
  let nextId = 1;
  const pending = new Map<number, Pending>();

  function failAll(error: PdfEngineError) {
    for (const entry of pending.values()) {
      entry.cleanup();
      entry.reject(error);
    }
    pending.clear();
  }

  function settle(message: WorkerResponse) {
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
    worker?.terminate();
    worker = null;
  }

  function ensureWorker(): WorkerLike {
    if (worker) return worker;
    const created = createWorker();
    created.addEventListener('message', (event: MessageEvent) => {
      // pdf.js'in kendi el sıkışma mesajları gibi bize ait olmayanlar yok sayılır.
      if (isWorkerResponse(event.data)) settle(event.data);
    });
    created.addEventListener('error', () => {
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
      target.postMessage({ id, op, payload: { input: copied.input }, options }, copied.transfer);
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
