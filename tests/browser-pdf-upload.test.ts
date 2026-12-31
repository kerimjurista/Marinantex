import { PDFDocument, PDFName } from 'pdf-lib';
import { expect, it, vi } from 'vitest';
import { inspect } from '@/lib/arac-sihirbazi/engine/inspect';
import { compressPdf } from '@/lib/arac-sihirbazi/engine/optimize';
import { MAX_PDF } from '@/lib/dashboard/document-parts';
import { optimizeUpload, PDF_SELECTION, type PdfEngine } from '@/lib/dashboard/pdf-upload';
import { extractRaw } from '@/lib/hukuk-ai/files';

const signal = new AbortController().signal;
const ctx = { signal, onProgress: () => {} };
const engine = (call: unknown) => ({ call } as PdfEngine);
const source = (size: number) => ({ name: 'tarama.PDF', size, arrayBuffer: async () => new ArrayBuffer(4) } as File);
const inspectOk = { pageCount: 1, hasSignature: false, encrypted: false };

it('100 MB kabul edilir, bir bayt fazlası okunmadan reddedilir', async () => {
  expect(PDF_SELECTION).toBe(100 * 1024 * 1024);
  const call = vi.fn().mockResolvedValue({ ...inspectOk, encrypted: true });
  const large = source(PDF_SELECTION + 1);
  large.arrayBuffer = vi.fn();
  const over = await optimizeUpload(large, MAX_PDF, engine(call), signal, vi.fn());
  expect(over.message).toContain('100 MB');
  expect(large.arrayBuffer).not.toHaveBeenCalled();
  await expect(extractRaw(large)).rejects.toThrow('100 MB');
  expect(call).not.toHaveBeenCalled();
  const protectedFile = await optimizeUpload(source(PDF_SELECTION), MAX_PDF, engine(call), signal, vi.fn());
  expect(protectedFile.message).toContain('parola');
  expect(call).toHaveBeenCalledOnce();
});

it.each(['range','field','perms'])('imza işaretli PDF yeniden yazılmaz: %s', async kind => {
  const doc = await PDFDocument.create();
  doc.addPage();
  if (kind === 'perms') doc.catalog.set(PDFName.of('Perms'),doc.context.obj({}));
  else doc.context.register(doc.context.obj(kind === 'field' ? { FT:'Sig' } : { ByteRange:[0,10,100,200] }));
  const file = new File([new Uint8Array(await doc.save())], 'imza.pdf');
  const call = vi.fn((_op, data) => inspect(data));
  const result = await optimizeUpload(file, MAX_PDF, engine(call), signal, vi.fn());
  expect(result.message).toContain('İmza');
  expect(result.candidate).toBeUndefined();
  expect(call.mock.calls.map(args => args[0])).toEqual(['inspect']);
});

it('sıkıştırılabilir akışta belge bilgilerini ve orijinal baytları korur',async()=>{
  const doc = await PDFDocument.create();
  doc.setTitle('Tutanak');
  const page = doc.addPage();
  page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream('q Q\n'.repeat(600000))));
  const file = new File([new Uint8Array(await doc.save())],'belge.pdf');
  const original = await file.arrayBuffer();
  const call = (op:string, input:Uint8Array, options:{level:'hafif'}) =>
    op === 'inspect' ? inspect(input) : compressPdf(input,options,ctx);
  const {candidate} = await optimizeUpload(file, MAX_PDF, engine(call), signal, vi.fn());
  expect(candidate?.raster).toBe(false);
  expect(candidate!.file.size).toBeLessThan(file.size);
  expect((await PDFDocument.load(await candidate!.file.arrayBuffer())).getTitle()).toBe('Tutanak');
  expect(Buffer.from(await file.arrayBuffer()).equals(Buffer.from(original))).toBe(true);
});

it('dengeli ve güçlü seçenekler arasından sınırı geçen veya sayfa kaybeden kopyayı kullanmaz',async()=>{
  const call = vi.fn(async (op, _bytes, options) => op === 'inspect' ? inspectOk :
    {pageCount:options.level === 'agresif' ? 0 : 1, bytes:new Uint8Array(options.level === 'orta' ? MAX_PDF : MAX_PDF+1)});
  const result = await optimizeUpload(source(PDF_SELECTION),MAX_PDF,engine(call),signal,vi.fn());
  expect(result.candidate?.raster).toBe(true);
  expect(result.candidate?.file.size).toBe(MAX_PDF);
  const portal = await optimizeUpload(source(PDF_SELECTION),4*1024*1024,engine(call),signal,vi.fn());
  expect(portal.candidate).toBeUndefined();
  expect(portal.message).toContain('4 MB');
});

it.each([
  [MAX_PDF, MAX_PDF, undefined],
  [MAX_PDF, MAX_PDF - 1, false],
  [MAX_PDF + 1, MAX_PDF, false],
  [MAX_PDF + 1, MAX_PDF + 1, true],
] as const)('asıl %i, kayıpsız %i bayt olduğunda ilk uygun aşamada durur', async (size, lossless, raster) => {
  const levels: string[] = [];
  const call = vi.fn(async (op, _bytes, options) => {
    if (op === 'inspect') return inspectOk;
    levels.push(options.level);
    return { pageCount: 1, bytes: new Uint8Array(options.level === 'hafif' ? lossless : MAX_PDF) };
  });
  const result = await optimizeUpload(source(size), MAX_PDF, engine(call), signal, vi.fn());
  expect(result.candidate?.raster).toBe(raster);
  expect(levels).toEqual(raster ? ['hafif', 'orta'] : ['hafif']);
});

it('150 DPI sığmadığında 110 DPI öncesinde uygun ara çözünürlükte durur', async () => {
  const stages: unknown[] = [];
  const call = vi.fn(async (op, _bytes, options) => {
    if (op === 'inspect') return inspectOk;
    stages.push(options.uploadDpi ?? options.level);
    return { pageCount: 1, bytes: new Uint8Array(options.uploadDpi === 125 ? 100 : 201) };
  });
  const result = await optimizeUpload(source(500), 200, engine(call), signal, vi.fn());
  expect(stages).toEqual(['hafif', 'orta', 135, 125]);
  expect(result.candidate?.raster).toBe(true);
});

it('alanı yeterli küçük belgede önce 200 DPI dener, sığmazsa 150 DPI kullanır', async () => {
  const stages: unknown[] = [];
  const call = vi.fn(async (op, _bytes, options) => {
    if (op === 'inspect') return { ...inspectOk, pageSizes: [{ width: 595, height: 842 }] };
    stages.push(options.uploadDpi ?? options.level);
    const fits = options.level === 'orta' && !options.uploadDpi;
    return { pageCount: 1, bytes: new Uint8Array(fits ? 100 : MAX_PDF + 1) };
  });
  const result = await optimizeUpload(source(MAX_PDF + 5), MAX_PDF, engine(call), signal, vi.fn());
  expect(stages).toEqual(['hafif', 200, 'orta']);
  expect(result.candidate?.raster).toBe(true);
});
