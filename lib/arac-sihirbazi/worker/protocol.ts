import { applyLimits, type Limits } from '../engine/limits';
import { toEngineError } from '../engine/runtime';
import type { EngineErrorCode, EngineErrorDetails } from '../engine/types';
import { engineOps, isOpName, type OpName } from './ops';

// Worker mesaj protokolü.
//   İstek:  { id, op, payload: { input }, options, limits }
//   Yanıt:  { id, kind: 'progress', progress } | { id, kind: 'result', result }
//           | { id, kind: 'error', code, details }
//   İptal:  { id, kind: 'cancel' }
// id null olan hata, worker'da yakalanmamış bir hatadır: bekleyen tüm çağrılar düşürülür.

export interface RunRequest {
  id: number;
  op: OpName;
  payload: { input: Uint8Array | Uint8Array[] };
  options: unknown;
  /** Arayüzün cihaza göre seçtiği sınırlar; worker kendi başına bilemez. */
  limits: Limits;
}
export interface CancelRequest {
  id: number;
  kind: 'cancel';
}
export type WorkerRequest = RunRequest | CancelRequest;

export type WorkerResponse =
  | { id: number; kind: 'progress'; progress: number }
  | { id: number; kind: 'result'; result: unknown }
  | { id: number | null; kind: 'error'; code: EngineErrorCode; details?: EngineErrorDetails };

export type Post = (message: WorkerResponse, transfer: Transferable[]) => void;

export function isWorkerResponse(value: unknown): value is WorkerResponse {
  if (!value || typeof value !== 'object') return false;
  const { id, kind } = value as { id?: unknown; kind?: unknown };
  return (id === null || typeof id === 'number') && (kind === 'progress' || kind === 'result' || kind === 'error');
}

/** Sonuçtaki büyük bayt dizilerini toplar; kopyalanmadan aktarılırlar. */
export function collectTransferables(value: unknown, found: Transferable[] = [], depth = 0): Transferable[] {
  if (depth > 4 || !value || typeof value !== 'object') return found;
  if (value instanceof Uint8Array) {
    if (value.byteOffset === 0 && value.byteLength === value.buffer.byteLength && value.buffer instanceof ArrayBuffer && !found.includes(value.buffer)) {
      found.push(value.buffer);
    }
    return found;
  }
  for (const item of Array.isArray(value) ? value : Object.values(value)) collectTransferables(item, found, depth + 1);
  return found;
}

export function createWorkerHandler(post: Post) {
  const running = new Map<number, AbortController>();

  async function run(request: RunRequest) {
    const controller = new AbortController();
    running.set(request.id, controller);
    try {
      const operation = engineOps[request.op] as (input: unknown, options: unknown, ctx: unknown) => Promise<unknown>;
      const result = await operation(request.payload.input, request.options ?? {}, {
        signal: controller.signal,
        onProgress: (progress: number) => {
          if (!controller.signal.aborted) post({ id: request.id, kind: 'progress', progress }, []);
        },
      });
      if (controller.signal.aborted) {
        post({ id: request.id, kind: 'error', code: 'ABORTED' }, []);
        return;
      }
      post({ id: request.id, kind: 'result', result }, collectTransferables(result));
    } catch (error) {
      const engineError = controller.signal.aborted ? toEngineError(new DOMException('', 'AbortError')) : toEngineError(error);
      post({ id: request.id, kind: 'error', code: engineError.code, details: engineError.details }, []);
    } finally {
      running.delete(request.id);
    }
  }

  return {
    onMessage(data: unknown): void {
      if (!data || typeof data !== 'object') return;
      const message = data as Partial<RunRequest & CancelRequest>;
      if (typeof message.id !== 'number') return;
      if (message.kind === 'cancel') {
        running.get(message.id)?.abort();
        return;
      }
      if (!isOpName(message.op) || !message.payload) {
        post({ id: message.id, kind: 'error', code: 'INVALID_OPTIONS', details: { reason: 'op' } }, []);
        return;
      }
      if (message.limits) applyLimits(message.limits);
      void run(message as RunRequest);
    },
    /** Global onerror / onunhandledrejection: UI sonsuza kadar "yükleniyor"da kalmasın. */
    onFatal(): void {
      for (const controller of running.values()) controller.abort();
      running.clear();
      post({ id: null, kind: 'error', code: 'INTERNAL' }, []);
    },
    runningCount: () => running.size,
  };
}
