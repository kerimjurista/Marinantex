import { beforeAll, describe, expect, it } from 'vitest';
import { createEngineClient, type WorkerLike } from '@/lib/arac-sihirbazi/worker/client';
import { collectTransferables, createWorkerHandler, type WorkerRequest, type WorkerResponse } from '@/lib/arac-sihirbazi/worker/protocol';
import { PdfEngineError } from '@/lib/arac-sihirbazi/engine/types';
import { makeA4, makeLarge, makeScanned, useNodePdfJs } from './fixtures';

beforeAll(() => useNodePdfJs());

/** Gerçek Worker yerine, mesajları structuredClone ve transfer ile taşıyan sahte worker. */
function fakeWorker() {
  const listeners: { message: Array<(event: MessageEvent) => void>; error: Array<(event: Event) => void> } = { message: [], error: [] };
  const received: WorkerRequest[] = [];
  const handler = createWorkerHandler((message: WorkerResponse, transfer) => {
    const data = structuredClone(message, { transfer });
    setTimeout(() => listeners.message.forEach((listener) => listener({ data } as MessageEvent)));
  });
  let terminated = false;
  const worker: WorkerLike & { received: WorkerRequest[]; crash: () => void; fatal: () => void; terminated: () => boolean; emit: (data: unknown) => void } = {
    received,
    postMessage(message, transfer) {
      const data = structuredClone(message, { transfer });
      received.push(data);
      setTimeout(() => handler.onMessage(data));
    },
    addEventListener(type: 'message' | 'error', listener: (event: never) => void) {
      (listeners[type] as Array<(event: never) => void>).push(listener);
    },
    terminate() {
      terminated = true;
    },
    crash: () => listeners.error.forEach((listener) => listener(new Event('error'))),
    fatal: () => handler.onFatal(),
    terminated: () => terminated,
    emit: (data) => listeners.message.forEach((listener) => listener({ data } as MessageEvent)),
  };
  return worker;
}

describe('worker protokolü', () => {
  it('bilinmeyen işlem INVALID_OPTIONS ile reddedilir, id\'siz mesaj yok sayılır', async () => {
    const posted: WorkerResponse[] = [];
    const handler = createWorkerHandler((message) => posted.push(message));
    handler.onMessage({ id: 7, op: 'formatDisk', payload: { input: new Uint8Array(1) }, options: {} });
    handler.onMessage({ op: 'inspect' });
    handler.onMessage('ready');
    expect(posted).toEqual([{ id: 7, kind: 'error', code: 'INVALID_OPTIONS', details: { reason: 'op' } }]);
  });

  it('sonuçtaki bayt dizileri transferable olarak toplanır', () => {
    const a = new Uint8Array(4);
    const b = new Uint8Array(8);
    expect(collectTransferables({ files: [{ bytes: a }, { bytes: b }] })).toEqual([a.buffer, b.buffer]);
    expect(collectTransferables({ bytes: b.subarray(1) })).toEqual([]);
  });
});

describe('engine client', () => {
  it('çağrı sonucu döner, ilerleme gelir, arayüzdeki orijinal baytlar korunur', async () => {
    const worker = fakeWorker();
    const client = createEngineClient(() => worker);
    const a = await makeA4(2);
    const progress: number[] = [];
    const result = await client.call('mergePdfs', [a, a], {}, { onProgress: (p) => progress.push(p) });
    expect(result.pageCount).toBe(4);
    expect(result.bytes).toBeInstanceOf(Uint8Array);
    expect(a.byteLength).toBeGreaterThan(0);
    expect(progress.length).toBeGreaterThan(0);
    expect(client.pendingCount()).toBe(0);
  });

  it('motor hatası kodu ve ayrıntısıyla PdfEngineError olarak gelir', async () => {
    const client = createEngineClient(() => fakeWorker());
    await expect(client.call('extractText', await makeScanned(), {})).rejects.toMatchObject({ code: 'NO_TEXT_LAYER' });
    await expect(client.call('inspect', new Uint8Array([1, 2, 3]), {})).rejects.toBeInstanceOf(PdfEngineError);
  });

  it('iptal: Promise hemen ABORTED ile düşer ve worker\'a cancel gider', async () => {
    const worker = fakeWorker();
    const client = createEngineClient(() => worker);
    const controller = new AbortController();
    const large = await makeLarge();
    const pending = client.call('mergePdfs', [large, large], {}, {
      signal: controller.signal,
      onProgress: (p) => {
        if (p > 0) controller.abort();
      },
    });
    await expect(pending).rejects.toMatchObject({ code: 'ABORTED' });
    expect(worker.received.some((message) => 'kind' in message && message.kind === 'cancel')).toBe(true);
  });

  it('her çağrı benzersiz id alır', async () => {
    const worker = fakeWorker();
    const client = createEngineClient(() => worker);
    const bytes = await makeA4(1);
    await Promise.all([client.call('inspect', bytes, {}), client.call('inspect', bytes, {}), client.call('inspect', bytes, {})]);
    expect(new Set(worker.received.map((message) => message.id)).size).toBe(3);
  });

  it('worker çökerse ya da yakalanmamış hata olursa bekleyenler INTERNAL ile düşer (sonsuz yükleniyor yok)', async () => {
    const worker = fakeWorker();
    const client = createEngineClient(() => worker);
    const large = await makeLarge();
    const crashed = client.call('mergePdfs', [large, large], {});
    worker.crash();
    await expect(crashed).rejects.toMatchObject({ code: 'INTERNAL' });
    expect(worker.terminated()).toBe(true);

    const second = fakeWorker();
    const client2 = createEngineClient(() => second);
    const fatal = client2.call('mergePdfs', [large, large], {});
    second.emit({ id: null, kind: 'error', code: 'INTERNAL' });
    await expect(fatal).rejects.toMatchObject({ code: 'INTERNAL' });
  });

  it('pdf.js\'in kendi el sıkışma mesajı yok sayılır', async () => {
    const worker = fakeWorker();
    const client = createEngineClient(() => worker);
    const call = client.call('inspect', await makeA4(1), {});
    worker.emit({ sourceName: 'worker', targetName: 'main', action: 'ready', data: null });
    await expect(call).resolves.toMatchObject({ pageCount: 1 });
  });
});
