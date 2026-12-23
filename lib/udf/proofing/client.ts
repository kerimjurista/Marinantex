import type { Issue } from './types';

export type ProofingRequest = { texts: string[] };
export type ProofingReply = { type: 'checked'; text: string; issues: Issue[] } | { type: 'idle' } | { type: 'failed' };

/** Son denetlenen paragraflar; belge kapanıp açılınca yeniden denetlenmez. */
const CACHE_LIMIT = 5000;

/** Yazım denetimini arka planda yürütür. Metin tarayıcıdan çıkmaz. */
export class ProofingClient {
  private worker: Worker | null = null;
  private readonly results = new Map<string, Issue[]>();
  private readonly waiting = new Set<string>();
  private listener: (() => void) | null = null;
  private pendingNotice: number | null = null;
  failed = false;
  onFail: (() => void) | null = null;

  /** Yeni sonuç gelince haber verilecek tek dinleyici. */
  listen(listener: () => void): () => void {
    this.listener = listener;
    return () => {
      if (this.listener === listener) this.listener = null;
    };
  }

  /** Bilinen sonuç; denetlenmemişse `undefined`. */
  result(text: string): Issue[] | undefined {
    return this.results.get(text);
  }

  get busy(): boolean {
    return this.waiting.size > 0 && !this.failed;
  }

  request(texts: string[]): void {
    const fresh = [...new Set(texts)].filter((text) => !this.results.has(text) && !this.waiting.has(text));
    if (!fresh.length || this.failed) return;
    fresh.forEach((text) => this.waiting.add(text));
    this.start()?.postMessage({ texts: fresh } satisfies ProofingRequest);
  }

  stop(): void {
    this.worker?.terminate();
    this.worker = null;
    this.waiting.clear();
  }

  private start(): Worker | null {
    if (this.worker) return this.worker;
    try {
      this.worker = new Worker(new URL('./proofing.worker.ts', import.meta.url));
    } catch {
      this.fail();
      return null;
    }
    this.worker.onerror = () => this.fail();
    this.worker.onmessage = ({ data }: MessageEvent<ProofingReply>) => {
      if (data.type === 'failed') return this.fail();
      if (data.type === 'checked') {
        this.waiting.delete(data.text);
        this.results.set(data.text, data.issues);
        if (this.results.size > CACHE_LIMIT) this.results.delete(this.results.keys().next().value!);
      }
      this.notify(data.type === 'idle');
    };
    return this.worker;
  }

  private fail(): void {
    this.failed = true;
    this.stop();
    this.onFail?.();
  }

  /** Uzun belgede her paragraf için ekran yenilenmez. */
  private notify(now: boolean): void {
    if (now) {
      if (this.pendingNotice !== null) window.clearTimeout(this.pendingNotice);
      this.pendingNotice = null;
      this.listener?.();
    } else this.pendingNotice ??= window.setTimeout(() => {
      this.pendingNotice = null;
      this.listener?.();
    }, 150);
  }
}
