import { afterEach, expect, it, vi } from 'vitest';
import { extractRaw } from '@/lib/hukuk-ai/files';

const { getDocument } = vi.hoisted(() => ({ getDocument: vi.fn() }));
vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument }));
const file = new File(['%PDF-1.7'], 'deneme.pdf');
const stalled = new Promise<never>(() => {});
const task = (promise: Promise<unknown>) => ({ promise, destroy: vi.fn(async () => {}) });
const page = { cleanup: vi.fn(), getTextContent: async () => ({ items: [{ str: 'Tutanak' }] }) };

afterEach(() => {
  vi.useRealTimers();
  getDocument.mockReset();
});

it('okuyucu açılmazsa yeni baytlarla bir kez daha dener', async () => {
  vi.useFakeTimers();
  const first = task(stalled);
  const second = task(Promise.resolve({ numPages: 1, getPage: async () => page }));
  getDocument.mockReturnValueOnce(first).mockReturnValueOnce(second);
  const read = extractRaw(file);
  await vi.advanceTimersByTimeAsync(10001);
  expect(await read).toContain('Tutanak');
  expect(getDocument).toHaveBeenCalledTimes(2);
  expect(getDocument.mock.calls[0][0].data).not.toBe(getDocument.mock.calls[1][0].data);
  expect(first.destroy).toHaveBeenCalledOnce();
  expect(second.destroy).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('iki kez takılan okuyucuyu sonlandırır ve açık hata verir', async () => {
  vi.useFakeTimers();
  getDocument.mockImplementation(() => task(stalled));
  const result = expect(extractRaw(file)).rejects.toThrow('PDF okuyucusu yanıt vermedi');
  await vi.advanceTimersByTimeAsync(40001);
  await result;
  expect(getDocument).toHaveBeenCalledTimes(2);
});

it('ikinci sayfa takılırsa kısmi metin döndürmez', async () => {
  vi.useFakeTimers();
  const loading = task(Promise.resolve({ numPages: 2, getPage: async (i: number) => i === 1 ? page : stalled }));
  getDocument.mockReturnValueOnce(loading);
  const result = expect(extractRaw(file)).rejects.toThrow('Belge gönderilmedi');
  await vi.advanceTimersByTimeAsync(30001);
  await result;
  expect(loading.destroy).toHaveBeenCalledOnce();
});

it('parola hatasında otomatik yeniden deneme yapmaz', async () => {
  getDocument.mockImplementation(() => task(Promise.reject(new Error('Parola'))));
  await expect(extractRaw(file)).rejects.toThrow('Parola');
  expect(getDocument).toHaveBeenCalledOnce();
});

it('eksik sayfa bildirimi isteyen kullanıcıya diğer sayfaları numaralarıyla verir', async () => {
  getDocument.mockReturnValueOnce(task(Promise.resolve({
    numPages: 3,
    getPage: async (i: number) => { if (i === 2) throw Error('okunamadı'); return page; },
  })));
  const skipped: number[] = [];
  const text = await extractRaw(file, undefined, skipped);
  expect(skipped).toEqual([2]);
  expect(text).toBe('Okunamayan PDF sayfaları: 2.\n[Sayfa 1] Tutanak\n[Sayfa 3] Tutanak');
});
