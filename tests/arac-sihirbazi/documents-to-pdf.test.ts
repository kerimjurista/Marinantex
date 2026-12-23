import {
  AlignmentType,
  Document,
  Footer,
  FootnoteReferenceRun,
  Header,
  ImageRun,
  LevelFormat,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  type ISectionOptions,
} from 'docx';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { sniffTextEncoding, sniffWord } from '@/lib/arac-sihirbazi/engine/document-type';
import { docxToPdf, inspectWord } from '@/lib/arac-sihirbazi/engine/docx';
import { readPageLines } from '@/lib/arac-sihirbazi/engine/editor';
import { decodeTextFile, inspectText, textToPdf } from '@/lib/arac-sihirbazi/engine/plain-text';
import type { TextToPdfOptions } from '@/lib/arac-sihirbazi/engine/text-layout';
import { renderEach } from '@/lib/arac-sihirbazi/engine/render';
import { describeNotes } from '@/lib/arac-sihirbazi/tools/document-notes';
import { describeError } from '@/lib/arac-sihirbazi/hooks/errors';
import { ctx, makeA4, pageTexts, randomBytes } from './fixtures';
import { pixelReader, png, useNodeEngine } from './node-raster';

// Örnek Word dosyalarını testin kendisi üretir: docx paketiyle ya da elle yazılmış XML ile.

beforeAll(useNodeEngine);

const linesOf = async (bytes: Uint8Array, page = 1) => (await readPageLines(bytes, { page }, ctx())).lines;
const convert = (bytes: Uint8Array) => docxToPdf(bytes, {}, ctx());

async function word(children: ISectionOptions['children'], options: { sections?: Partial<ISectionOptions>; more?: ConstructorParameters<typeof Document>[0] | object } = {}) {
  const doc = new Document({ styles: { default: { document: { run: { font: 'Times New Roman', size: 24 } } } }, ...options.more, sections: [{ ...options.sections, children }] });
  return new Uint8Array(await Packer.toBuffer(doc));
}

/** Yalnızca gövdesi verilen en küçük docx. */
async function raw(body: string, files: Record<string, string> = {}) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body>${body}</w:body></w:document>`);
  for (const [name, content] of Object.entries(files)) zip.file(name, content);
  return zip.generateAsync({ type: 'uint8array' });
}
const run = (text: string, props = '') => `<w:r><w:rPr>${props}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
const p = (content: string, props = '') => `<w:p><w:pPr>${props}</w:pPr>${content}</w:p>`;

describe('Word → PDF', () => {
  it('biçimler, hizalama ve Türkçe harfler korunur; metin seçilebilir kalır', async () => {
    const output = await convert(
      await word([
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'İŞ MAHKEMESİ HÂKİMLİĞİ’NE', bold: true })] }),
        new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: 'Şahin Çelik', italics: true, color: 'CC0000', size: 32 })] }),
        new Paragraph('Ödeme: ₺1.250'),
      ]),
    );
    const [title, right, plain] = await linesOf(output.bytes);
    expect(title).toMatchObject({ text: 'İŞ MAHKEMESİ HÂKİMLİĞİ’NE', bold: true, family: 'serif' });
    expect(title.left + title.width / 2).toBeCloseTo(595.28 / 2, 0);
    expect(right).toMatchObject({ text: 'Şahin Çelik', italic: true, color: '#cc0000', fontSize: 16 });
    expect(right.left + right.width).toBeCloseTo(595.28 - 72, 0);
    expect(plain.text).toBe('Ödeme: ₺1.250');
    expect(output.notes).toEqual([]);
  });

  it('numaralı liste, dipnot, üst/alt bilgi ve sayfa numarası', async () => {
    const output = await convert(
      await word(
        [
          new Paragraph({ numbering: { reference: 'n', level: 0 }, children: [new TextRun('Birinci madde'), new FootnoteReferenceRun(1)] }),
          new Paragraph({ numbering: { reference: 'n', level: 0 }, text: 'İkinci madde' }),
          new Paragraph({ children: [new PageBreak()] }),
          new Paragraph('Son sayfa'),
        ],
        {
          sections: {
            headers: { default: new Header({ children: [new Paragraph('Örnek Büro')] }) },
            footers: { default: new Footer({ children: [new Paragraph({ children: [new TextRun({ children: ['Sayfa ', PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES] })] })] }) },
          },
          more: {
            numbering: { config: [{ reference: 'n', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.' }] }] },
            footnotes: { 1: { children: [new Paragraph('4857 sayılı Kanun')] } },
          },
        },
      ),
    );
    expect(output.pageCount).toBe(2);
    const [first, second] = await pageTexts(output.bytes);
    for (const text of ['1.', 'Birinci madde', '2.', 'İkinci madde', 'Örnek Büro', 'Sayfa 1 / 2']) expect(first).toContain(text);
    for (const text of ['Son sayfa', 'Örnek Büro', 'Sayfa 2 / 2', '4857 sayılı Kanun']) expect(second).toContain(text);
    expect(output.notes).toEqual(['notes']);
    expect(describeNotes(output.notes)[0]).toContain('Dipnotlar');
  });

  it('uzun tablo sayfalara bölünür, başlık satırı yinelenir, hiçbir satır kaybolmaz', async () => {
    const row = (cells: string[], tableHeader = false) => new TableRow({ tableHeader, children: cells.map((text) => new TableCell({ children: [new Paragraph(text)] })) });
    const output = await convert(await word([new Table({ rows: [row(['Kalem', 'Tutar'], true), ...Array.from({ length: 90 }, (_, index) => row([`Alacak ${index + 1}.`, '10,00']))] })]));
    expect(output.pageCount).toBeGreaterThan(1);
    const texts = await pageTexts(output.bytes);
    for (const text of texts) expect(text).toContain('Kalem');
    const all = texts.join(' ');
    for (let i = 1; i <= 90; i++) expect(all).toContain(`Alacak ${i}.`);
  });

  it('görsel doğru renkte ve boyutta; yatay sayfa yatay kalır', async () => {
    const image = png(20, 20, (context) => {
      context.fillStyle = '#ff8800';
      context.fillRect(0, 0, 20, 20);
    });
    const output = await convert(
      await word([new Paragraph({ children: [new ImageRun({ type: 'png', data: image, transformation: { width: 96, height: 96 } })] })], { sections: { properties: { page: { size: { orientation: PageOrientation.LANDSCAPE, width: 11906, height: 16838 } } } } }),
    );
    const page = (await PDFDocument.load(output.bytes)).getPage(0);
    expect(page.getWidth()).toBeGreaterThan(page.getHeight());
    let rendered: Uint8Array | null = null;
    await renderEach(output.bytes, { dpi: 72, format: 'png', pages: [1] }, ctx(), (result) => {
      rendered = result.bytes;
    });
    const view = await pixelReader(rendered as unknown as Uint8Array);
    const [red, green, blue] = view.at(72 + 36, 72 + 36);
    expect([red > 240, green > 120 && green < 150, blue < 20]).toEqual([true, true, true]);
    expect(view.at(72 + 80, 72 + 36)).toEqual([255, 255, 255]);
  });

  it('izlenen değişiklik, gizli yazı, sekme ve alan kodu doğru işlenir', async () => {
    const output = await convert(
      await raw(
        p(run('Kalan ') + `<w:ins>${run('eklenen ')}</w:ins><w:del><w:r><w:delText>silinen</w:delText></w:r></w:del>` + run('gizliyazi', '<w:vanish/>')) +
          p('<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>9</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>' + run(' numara')) +
          p(`${run('A')}<w:r><w:tab/></w:r>${run('B')}`),
      ),
    );
    const lines = await linesOf(output.bytes);
    expect(lines[0].text.trim()).toBe('Kalan eklenen');
    expect(lines[1].text).toBe('1 numara');
    expect(lines.find((line) => line.text === 'B')?.left).toBeGreaterThan(100);
    expect(output.notes).toContain('revisions');
  });

  it('yazı tiplerinde olmayan karakter söylenir', async () => {
    const output = await convert(await raw(p(run('Metin 电 son'))));
    expect((await pageTexts(output.bytes))[0]).toContain('□');
    expect(output.notes).toContain('missingGlyphs');
  });

  it('eski .doc, parolalı, RTF, bozuk, başka tür ve boş dosya nedenini söyler', async () => {
    const reason = async (bytes: Uint8Array) => {
      const error = await inspectWord(bytes).then(() => docxToPdf(bytes, {}, ctx())).then(() => null, (cause) => cause);
      expect(error?.code).toBe('UNSUPPORTED_DOCUMENT');
      expect(describeError(error).length).toBeGreaterThan(10);
      return error.details.reason;
    };
    const ole = new Uint8Array(1024);
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(await reason(ole)).toBe('doc');
    const locked = new Uint8Array(ole);
    locked.set(Buffer.from('EncryptedPackage', 'utf16le'), 300);
    expect(await reason(locked)).toBe('locked');
    expect(await reason(new TextEncoder().encode('{\\rtf1 merhaba}'))).toBe('rtf');
    expect(await reason((await raw(p(run('x')))).slice(0, 300))).toBe('broken');
    expect(await reason(await makeA4(1))).toBe('notWord');
    const zip = new JSZip();
    zip.file('a.txt', 'x');
    expect(await reason(await zip.generateAsync({ type: 'uint8array' }))).toBe('notWord');
    expect(await reason(await raw(p('')))).toBe('empty');
  });

  it('iptal edilebilir ve ilerleme bildirir', async () => {
    const bytes = await raw(p(run('Merhaba')).repeat(50));
    const context = ctx();
    context.controller.abort();
    await expect(docxToPdf(bytes, {}, context)).rejects.toMatchObject({ code: 'ABORTED' });
    const steps: number[] = [];
    await docxToPdf(bytes, {}, ctx((value) => steps.push(value)));
    expect(steps.at(-1)).toBe(100);
    expect([...steps].sort((a, b) => a - b)).toEqual(steps);
  });
});

describe('Metin → PDF', () => {
  const options: TextToPdfOptions = { family: 'serif', fontSize: 12, spacing: 1.5, marginMm: 25, pageSize: 'a4', justify: false, pageNumbers: false };
  const text = (value: string, change: Partial<TextToPdfOptions> = {}) => textToPdf(new TextEncoder().encode(value), { ...options, ...change }, ctx());

  it('satırlar, boş satırlar ve Türkçe harfler korunur; ₺ basılır', async () => {
    const { bytes, pageCount, notes } = await text('İlk satır ğüşöçı\r\n\r\nToplam: ₺5\tson');
    expect(pageCount).toBe(1);
    const lines = await linesOf(bytes);
    expect(lines[0].text).toBe('İlk satır ğüşöçı');
    expect(lines[1].top - lines[0].top).toBeGreaterThan(30);
    expect(lines.map((line) => line.text).join(' ')).toContain('Toplam: ₺5');
    expect(lines[0].left).toBeCloseTo((25 / 25.4) * 72, 0);
    expect(notes).toEqual([]);
  });

  it('uzun metin sayfalara akar, kenar boşluğunu aşmaz, sayfa numarası basılır', async () => {
    const { bytes, pageCount } = await text(`${'Müvekkil duruşmaya katıldı. '.repeat(400)}SONSÖZ`, { justify: true, pageNumbers: true });
    expect(pageCount).toBeGreaterThan(2);
    const texts = await pageTexts(bytes);
    expect(texts.join(' ')).toContain('SONSÖZ');
    texts.forEach((page, index) => expect(page).toContain(String(index + 1)));
    for (const line of await linesOf(bytes)) expect(line.left + line.width).toBeLessThan(595.28 - (25 / 25.4) * 72 + 1);
  });

  it('kodlama tanınır: UTF-8, UTF-16 ve eski Türkçe Windows; ikili dosya reddedilir', async () => {
    const turkish = 'Şığ öğe İĞ';
    expect(decodeTextFile(new TextEncoder().encode(`\ufeff${turkish}`))).toBe(turkish);
    expect(decodeTextFile(new Uint8Array(Buffer.from(`\ufeff${turkish}`, 'utf16le')))).toBe(turkish);
    expect(decodeTextFile(new Uint8Array([0xde, 0xfd, 0xf0, 0x20, 0xdd, 0xd0]))).toBe('Şığ İĞ');
    expect(sniffTextEncoding(randomBytes())).toBeNull();
    await expect(inspectText(await makeA4(1))).rejects.toMatchObject({ code: 'UNSUPPORTED_DOCUMENT', details: { reason: 'notText' } });
    await expect(inspectText(new TextEncoder().encode(' \n '))).rejects.toMatchObject({ details: { reason: 'empty' } });
    expect(sniffWord(await raw(p(run('x'))))).toBe('zip');
  });

  it('geçersiz seçenek reddedilir', async () => {
    await expect(text('x', { fontSize: 400 })).rejects.toMatchObject({ code: 'INVALID_OPTIONS' });
    await expect(text('x', { spacing: Number.NaN })).rejects.toMatchObject({ code: 'INVALID_OPTIONS' });
  });
});
