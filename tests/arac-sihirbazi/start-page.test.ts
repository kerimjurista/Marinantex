import { Document, Packer, Paragraph } from 'docx';
import JSZip from 'jszip';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { docxToUdf, pdfToXlsx } from '@/lib/arac-sihirbazi/engine/convert';
import { PdfEngineError } from '@/lib/arac-sihirbazi/engine/types';
import { identifyFiles, inspectFile } from '@/lib/arac-sihirbazi/hooks/inspect-file';
import { FORGET_AFTER_MS, handedFiles, handTo, holdFiles, pickedFiles, pickFiles, type PickedFiles } from '@/lib/arac-sihirbazi/hooks/picked-files';
import { messages } from '@/lib/arac-sihirbazi/messages';
import { TOOLS, toolsForFiles, type AcceptedKind } from '@/lib/arac-sihirbazi/registry';
import { engineOps, type OpName } from '@/lib/arac-sihirbazi/worker/ops';
import { ctx, makeA4, makeEncrypted, makeSigned, randomBytes, truncate } from './fixtures';
import { useNodeEngine } from './node-raster';

beforeAll(() => useNodeEngine());

const calls: OpName[] = [];
/** Worker yerine motoru doğrudan çağırır. */
const client = {
  call: (op: OpName, input: never, options: never) => {
    calls.push(op);
    return (engineOps[op] as (input: never, options: never, context: unknown) => Promise<unknown>)(input, options, ctx());
  },
} as unknown as NonNullable<Parameters<typeof identifyFiles>[1]>;

const file = (name: string, content: Uint8Array | string) => new File([content as BlobPart], name);
const identify = (...files: File[]) => identifyFiles(files, client);
const word = async () => new Uint8Array(await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph('Dilekçe')] }] })));
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));

describe('dosyanın türünü bulma', () => {
  it('her tür tanınır; PDF’in sayfa sayısı, parolası ve imzası gelir', async () => {
    const docx = await word();
    const udf = (await docxToUdf(docx, {}, ctx())).bytes;
    const pdf = await makeA4(3);
    expect(await identify(file('a.pdf', pdf))).toMatchObject({ kind: 'pdf', info: { pageCount: 3, encrypted: false } });
    expect(await identify(file('a.docx', docx))).toMatchObject({ kind: 'word' });
    expect(await identify(file('a.udf', udf))).toMatchObject({ kind: 'udf' });
    expect(await identify(file('a.xlsx', (await pdfToXlsx(pdf, { content: 'all' } as never, ctx())).bytes))).toMatchObject({ kind: 'excel' });
    expect(await identify(file('a.png', PNG))).toMatchObject({ kind: 'image', info: { image: { width: 1, height: 1 } } });
    expect(await identify(file('a.txt', 'Şikâyet dilekçesi'))).toMatchObject({ kind: 'text' });
    expect(await identify(file('p.pdf', await makeEncrypted()))).toMatchObject({ kind: 'pdf', info: { encrypted: true } });
    expect(await identify(file('i.pdf', await makeSigned()))).toMatchObject({ kind: 'pdf', info: { hasSignature: true } });
  });

  it('uzantı yanlış ya da eksikse içeriğe bakılır', async () => {
    const docx = await word();
    const udf = (await docxToUdf(docx, {}, ctx())).bytes;
    expect(await identify(file('dilekce.udf', docx))).toMatchObject({ kind: 'word' });
    expect(await identify(file('dilekce.docx', udf))).toMatchObject({ kind: 'udf' });
    expect(await identify(file('dilekce', udf))).toMatchObject({ kind: 'udf' });
    expect(await identify(file('resim.pdf', PNG))).toMatchObject({ kind: 'image' });
    expect(await identify(file('belge.txt', await makeA4(1)))).toMatchObject({ kind: 'pdf' });
  });

  it('kullanılamayan dosyada nedeni söylenir', async () => {
    const zip = await new JSZip().file('a.txt', 'x').generateAsync({ type: 'uint8array' });
    const ole = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Array(600).fill(0)]);
    const reason = async (...files: File[]) => identify(...files).then(() => 'geçti', (error: PdfEngineError) => String(error.details?.reason ?? error.code));
    expect(await reason(file('arsiv.zip', zip))).toBe('unknown');
    expect(await reason(file('sayfa.html', '<p>x</p>'))).toBe('unknown');
    expect(await reason(file('veri.bin', randomBytes()))).toBe('unknown');
    expect(await reason(file('bos.docx', ''))).toBe('notWord');
    expect(await reason(file('bos.txt', ''))).toBe('empty');
    expect(await reason(file('bozuk.udf', zip))).toBe('notUdf');
    expect(await reason(file('eski.xls', ole))).toBe('xls');
    expect(await reason(file('eski.doc', ole))).toBe('doc');
    expect(await reason(file('sahte.pdf', 'merhaba'))).toBe('fakePdf');
    expect(await reason(file('bozuk.pdf', truncate(await makeA4(3), 0.3)))).toBe('CORRUPT');
    for (const key of ['unknown', 'mixed', 'fakePdf'] as const) expect(messages.errors.UNSUPPORTED_DOCUMENT[key].length).toBeGreaterThan(20);
  });

  it('birden fazla dosya yalnızca hepsi PDF ya da hepsi görselse kabul edilir', async () => {
    const pdf = await makeA4(1);
    const docx = await word();
    expect(await identify(file('a.pdf', pdf), file('b.pdf', pdf))).toEqual({ kind: 'pdf', info: null });
    expect(await identify(file('a.png', PNG), file('b.png', PNG))).toEqual({ kind: 'image', info: null });
    for (const files of [[file('a.pdf', pdf), file('b.png', PNG)], [file('a.docx', docx), file('b.docx', docx)], [file('a.pdf', pdf), file('b.bin', randomBytes())]])
      await expect(identify(...files)).rejects.toMatchObject({ details: { reason: 'mixed' } });
  });

  it('zaman aşımında başka tür denenmez; denetlenen dosya araçta yeniden okunmaz', async () => {
    const failing = { call: vi.fn().mockRejectedValue(new PdfEngineError('TIMEOUT')) };
    await expect(identifyFiles([file('a.docx', await word())], failing as never)).rejects.toMatchObject({ code: 'TIMEOUT' });
    expect(failing.call).toHaveBeenCalledTimes(1);

    const pdf = file('a.pdf', await makeA4(2));
    const found = await identify(pdf);
    calls.length = 0;
    expect(await inspectFile(pdf, 'pdf', undefined, client)).toBe(found.info);
    expect(calls).toEqual([]);
  });
});

describe('dosyaya göre araçlar', () => {
  const slugs = (kind: AcceptedKind, count = 1, encrypted = false) => toolsForFiles({ kind, count, encrypted }).map((tool) => tool.slug);

  it('dosya yalnızca onu kabul eden araçlarla eşleşir; hiçbir araç dışarıda kalmaz', () => {
    expect(slugs('word')).toEqual(['word-pdf', 'word-udf']);
    expect(slugs('udf')).toEqual(['udf-pdf', 'udf-word']);
    expect(slugs('excel')).toEqual(['excel-pdf']);
    expect(slugs('image')).toEqual(['gorsel-pdf']);
    expect(slugs('text')).toEqual(['metin-pdf']);
    expect(slugs('pdf')).toHaveLength(18);
    expect(slugs('pdf')).toContain('parola-ekle');
    expect(slugs('pdf')).not.toContain('parola-kaldir');
    const all = (['pdf', 'word', 'udf', 'excel', 'image', 'text'] as const).flatMap((kind) => slugs(kind)).concat(slugs('pdf', 1, true));
    expect([...all].sort()).toEqual(TOOLS.map((tool) => tool.slug).sort());
  });

  it('çok dosyada ve parolalı PDF’te yalnızca çalışan araç kalır', () => {
    expect(slugs('pdf', 3)).toEqual(['pdf-birlestir']);
    expect(slugs('image', 3)).toEqual(['gorsel-pdf']);
    expect(slugs('pdf', 1, true)).toEqual(['parola-kaldir']);
  });

  it('dönüştürme araçlarının çıktı türü bellidir', () => {
    for (const tool of TOOLS) expect(Boolean(tool.output), tool.slug).toBe(['pdfe', 'pdften', 'belge'].includes(tool.category));
    for (const tool of TOOLS.filter((item) => item.output)) expect(tool.output, tool.slug).not.toBe(tool.accepts);
  });
});

describe('seçilen dosyanın araca taşınması', () => {
  const picked = (query = ''): PickedFiles => ({ files: [file('a.pdf', 'x')], kind: 'pdf', info: null, query });
  afterEach(() => {
    vi.useRealTimers();
    pickFiles(null);
  });

  it('dosya yalnızca tıklanan araca verilir, iki kez istenince de gelir', () => {
    const value = picked();
    pickFiles(value);
    expect(handedFiles('pdf-bol')).toBeNull();
    handTo('pdf-bol');
    expect(handedFiles('pdf-bol')).toBe(value.files);
    expect(handedFiles('pdf-bol')).toBe(value.files);
    expect(handedFiles('sikistir')).toBeNull();
    handTo(null);
    expect(handedFiles('pdf-bol')).toBeNull();
  });

  it('geri dönülünce aynı adresin dosyası durur, başka belgenin adresinde gösterilmez', () => {
    pickFiles(picked('?dosya=1&belge=2'));
    expect(pickedFiles('?dosya=1&belge=2')).not.toBeNull();
    expect(pickedFiles('')).toBeNull();
    expect(pickedFiles('?dosya=1&belge=3')).toBeNull();
  });

  it('sayfalar arasında tutulur, araçtan çıkılınca süre dolunca unutulur', () => {
    vi.useFakeTimers();
    pickFiles(picked());
    const start = holdFiles();
    vi.advanceTimersByTime(FORGET_AFTER_MS * 5);
    expect(pickedFiles('')).not.toBeNull();
    start();
    start();
    vi.advanceTimersByTime(FORGET_AFTER_MS - 1);
    const tool = holdFiles();
    vi.advanceTimersByTime(FORGET_AFTER_MS * 5);
    expect(pickedFiles('')).not.toBeNull();
    tool();
    vi.advanceTimersByTime(FORGET_AFTER_MS);
    expect(pickedFiles('')).toBeNull();
  });
});
