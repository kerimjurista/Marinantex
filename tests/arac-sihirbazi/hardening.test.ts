import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activeLimits, applyLimits, assertInputLimits, assertPageLimit, LIMITS, REDUCED_LIMITS } from '@/lib/arac-sihirbazi/engine/limits';
import { createCheckpoint } from '@/lib/arac-sihirbazi/engine/runtime';
import { ENGINE_ERROR_CODES } from '@/lib/arac-sihirbazi/engine/types';
import { classifyDevice } from '@/lib/arac-sihirbazi/hooks/device';
import { describeError, isTemporary } from '@/lib/arac-sihirbazi/hooks/errors';
import { createEngineClient, SILENCE_TIMEOUT_MS, type WorkerLike } from '@/lib/arac-sihirbazi/worker/client';
import { createWorkerHandler, type WorkerRequest, type WorkerResponse } from '@/lib/arac-sihirbazi/worker/protocol';

afterEach(() => {
  applyLimits(LIMITS);
  vi.useRealTimers();
});

/** Mesajı alan ama kendiliğinden hiç yanıt vermeyen worker: dışarıdan öldürülmüş worker böyle görünür. */
function silentWorker() {
  let onMessage: (event: MessageEvent) => void = () => {};
  let onError: (event: Event) => void = () => {};
  const received: WorkerRequest[] = [];
  const terminate = vi.fn();
  const worker: WorkerLike = {
    postMessage: (message) => void received.push(message),
    addEventListener(type: 'message' | 'error', listener: (event: never) => void) {
      if (type === 'message') onMessage = listener as typeof onMessage;
      else onError = listener as typeof onError;
    },
    terminate,
  };
  return { worker, received, terminate, send: (data: WorkerResponse) => onMessage({ data } as MessageEvent), crash: () => onError(new Event('error')) };
}

describe('ölü ya da takılmış worker', () => {
  beforeEach(() => void vi.useFakeTimers());

  it('60 saniye ses gelmezse TIMEOUT ile düşer, worker bırakılır, sonraki çağrı yenisini açar', async () => {
    const workers = [silentWorker(), silentWorker()];
    let opened = 0;
    const client = createEngineClient(() => workers[opened++].worker);
    const first = client.call('inspect', new Uint8Array(1), {});
    const failed = expect(first).rejects.toMatchObject({ code: 'TIMEOUT' });
    await vi.advanceTimersByTimeAsync(SILENCE_TIMEOUT_MS - 1);
    expect(client.pendingCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await failed;
    expect(workers[0].terminate).toHaveBeenCalledOnce();

    const second = client.call('inspect', new Uint8Array(1), {});
    expect(opened).toBe(2);
    // Bırakılan worker'ın geç hatası yeni işi düşürmez.
    workers[0].crash();
    expect(client.pendingCount()).toBe(1);
    workers[1].send({ id: workers[1].received[0].id, kind: 'result', result: 'tamam' });
    await expect(second).resolves.toBe('tamam');
  });

  it('ilerleme geldikçe süre baştan başlar; bekleyen iş yokken worker kapatılmaz', async () => {
    const { worker, received, terminate, send } = silentWorker();
    const client = createEngineClient(() => worker);
    const call = client.call('inspect', new Uint8Array(1), {});
    for (let i = 0; i < 5; i++) {
      await vi.advanceTimersByTimeAsync(SILENCE_TIMEOUT_MS - 10_000);
      send({ id: received[0].id, kind: 'progress', progress: 10 });
    }
    send({ id: received[0].id, kind: 'result', result: 'tamam' });
    await expect(call).resolves.toBe('tamam');
    await vi.advanceTimersByTimeAsync(SILENCE_TIMEOUT_MS * 3);
    expect(terminate).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('yüzde değişmese de uzun işte ilerleme yinelenir', async () => {
    const sent: number[] = [];
    const checkpoint = createCheckpoint({ signal: new AbortController().signal, onProgress: (value) => sent.push(value) });
    await checkpoint(1);
    await checkpoint(1.1);
    expect(sent).toEqual([1]);
    vi.setSystemTime(Date.now() + 6_000);
    const step = checkpoint(1.2);
    await vi.advanceTimersByTimeAsync(10);
    await step;
    expect(sent).toEqual([1, 1]);
  });
});

describe('cihaza göre sınırlar', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';

  it('telefon, tablet ve belleği az bilgisayar ayırt edilir', () => {
    expect(classifyDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', maxTouchPoints: 5 })).toBe('mobile');
    expect(classifyDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)', maxTouchPoints: 5, deviceMemory: 8 })).toBe('mobile');
    expect(classifyDevice({ userAgent: mac, maxTouchPoints: 5 })).toBe('mobile');
    expect(classifyDevice({ userAgent: mac, maxTouchPoints: 0 })).toBe('normal');
    expect(classifyDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 10, deviceMemory: 4 })).toBe('lowMemory');
    expect(classifyDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 0, deviceMemory: 8 })).toBe('normal');
  });

  it('kısıtlı cihazda bütün sınırlar yarıya iner ve gerçekten uygulanır', () => {
    expect(REDUCED_LIMITS).toMatchObject({ maxFileBytes: 50 * 1024 * 1024, maxTotalBytes: 100 * 1024 * 1024, maxFiles: 10, maxPages: 500, renderBatch: 1 });
    const file = [{ byteLength: 60 * 1024 * 1024 }];
    expect(() => assertInputLimits(file)).not.toThrow();
    applyLimits(REDUCED_LIMITS);
    expect(() => assertInputLimits(file)).toThrow(/TOO_LARGE/);
    expect(() => assertPageLimit(501)).toThrow(/TOO_MANY_PAGES/);
  });

  it('arayüzün sınırları worker isteğiyle gider ve worker tarafında uygulanır', () => {
    const { worker, received } = silentWorker();
    applyLimits(REDUCED_LIMITS);
    void createEngineClient(() => worker).call('inspect', new Uint8Array(1), {}).catch(() => {});
    expect(received[0]).toMatchObject({ limits: REDUCED_LIMITS });
    applyLimits(LIMITS);
    createWorkerHandler(() => {}).onMessage(received[0]);
    expect(activeLimits()).toEqual(REDUCED_LIMITS);
  });
});

describe('hata mesajları', () => {
  it('her motor kodu, kullanıcıya ne yapacağını da söyler', () => {
    const action = /seçin|deneyin|yenileyin|kaldırın|bırakın|onaylayın|isteyin|kontrol edin|yazın|başlatabilirsiniz|doğrulayın|kullanın/i;
    for (const code of ENGINE_ERROR_CODES) {
      // Taranmış belgede öneri, mesajın altındaki OCR kutusudur.
      if (code === 'NO_TEXT_LAYER') continue;
      expect(describeError({ code }), code).toMatch(action);
    }
  });

  it('aynı ayarlarla yeniden deneme yalnızca geçici sorunlarda önerilir', () => {
    expect(isTemporary({ code: 'TIMEOUT' })).toBe(true);
    expect(isTemporary({ code: 'INTERNAL' })).toBe(true);
    expect(isTemporary({ code: 'WRONG_PASSWORD' })).toBe(false);
    expect(isTemporary({ code: 'CORRUPT' })).toBe(false);
    expect(isTemporary(null)).toBe(false);
  });
});
