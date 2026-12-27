import { afterEach, expect, it, vi } from 'vitest';
import { fetchSavedPdf } from '@/lib/hukuk-ai/pdf-download';
import { PART_BYTES } from '@/lib/dashboard/document-parts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const source = new Blob(['%PDF-', new Uint8Array(PART_BYTES - 5), '%%EOF']);
function part(index: number, size = source.size) {
  return new Response(source.slice(index * PART_BYTES, (index + 1) * PART_BYTES), {
    headers: { 'Content-Type': 'application/octet-stream', 'X-Pdf-Size': String(size), 'X-Pdf-Part': String(index) },
  });
}

it('yalnız zaman aşımına uğrayan parçayı tekrar ister ve tam PDF üretir', async () => {
  vi.useFakeTimers();
  let started!: () => void;
  const waiting = new Promise<void>(resolve => { started = resolve; });
  const request = vi.fn().mockResolvedValueOnce(part(0))
    .mockImplementationOnce((_, options) => new Promise((_resolve, reject) => {
      started();
      options.signal.addEventListener('abort', () => reject(Error('timeout')));
    })).mockResolvedValueOnce(part(1));
  vi.stubGlobal('fetch', request);
  const pending = fetchSavedPdf('/workspace', 'thread', 'doc');
  await waiting;
  await vi.advanceTimersByTimeAsync(35001);
  const result = await pending;
  expect(request.mock.calls.map(([, opts]) => JSON.parse(opts.body).part)).toEqual([0,1,1]);
  expect(result.type).toBe('application/pdf');
  expect(Buffer.from(await result.arrayBuffer()).equals(Buffer.from(await source.arrayBuffer()))).toBe(true);
});

it('izin hatasını tekrar denemez', async () => {
  const request = vi.fn().mockResolvedValue(new Response(null, { status: 403 }));
  vi.stubGlobal('fetch', request);
  await expect(fetchSavedPdf('/workspace','thread','doc')).rejects.toThrow();
  expect(request).toHaveBeenCalledOnce();
});

it('parça sırası, boyut veya içerik eksikse PDF indirmez', async () => {
  for (const second of [part(0), part(1, source.size + 1), new Response('', {headers: part(1).headers})]) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(part(0)).mockImplementation(async () => second.clone()));
    await expect(fetchSavedPdf('/workspace','thread','doc')).rejects.toThrow();
  }
});
