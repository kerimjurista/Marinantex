import { AlignmentType, Document, Footer, Header, ImageRun, LevelFormat, Packer, PageBreak, PageNumber, Paragraph, Table, TableCell, TableRow, TextRun, VerticalMergeType, type ISectionOptions } from 'docx';
import JSZip from 'jszip';
import { beforeAll, describe, expect, it } from 'vitest';
import { docxToUdf, udfToDocx } from '@/lib/arac-sihirbazi/engine/convert';
import { docxToPdf } from '@/lib/arac-sihirbazi/engine/docx';
import { inspectUdf, udfToPdf } from '@/lib/arac-sihirbazi/engine/udf';
import { ctx, pageTexts, randomBytes } from './fixtures';
import { png, useNodeEngine } from './node-raster';

// Word ↔ UDF. Örnek belgeleri testin kendisi üretir; içerikleri uydurmadır.

beforeAll(useNodeEngine);

async function word(sections: ISectionOptions[]) {
  const doc = new Document({
    styles: { default: { document: { run: { font: 'Times New Roman', size: 24 } } } },
    numbering: { config: [{ reference: 'madde', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
    sections,
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}
const body = (...children: ISectionOptions['children'][number][]): ISectionOptions[] => [{ children }];
const cell = (text: string, options: object = {}) => new TableCell({ ...options, children: [new Paragraph(text)] });
const line = (text: string) => new Paragraph(text);
const xmlOf = async (bytes: Uint8Array, name = 'content.xml') => (await JSZip.loadAsync(bytes)).file(name)!.async('string');
const toUdf = (bytes: Uint8Array) => docxToUdf(bytes, {}, ctx());
const textOf = async (output: { bytes: Uint8Array }) => (await pageTexts(output.bytes)).map((text) => text.replace(/\s+/g, ' '));

/** Yazıların UDF'teki konumları boşluksuz ilerlemeli; yoksa UYAP metni kaydırır. */
function expectOffsets(xml: string) {
  let cursor = 0;
  for (const match of xml.matchAll(/startOffset="(\d+)" length="(\d+)"/g)) {
    expect(Number(match[1])).toBe(cursor);
    cursor += Number(match[2]);
  }
}

describe('Word → UDF', () => {
  it('dilekçe, UYAP biçimine geçer ve geri dönünce aynı metni verir', async () => {
    const source = await word([
      {
        headers: { default: new Header({ children: [line('ÖRNEK HUKUK BÜROSU')] }) },
        footers: { default: new Footer({ children: [new Paragraph({ children: [new TextRun({ children: ['Sayfa ', PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES] })] })] }) },
        children: [
          new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'İSTANBUL ANADOLU İŞ MAHKEMESİ’NE', bold: true })] }),
          new Paragraph({ alignment: AlignmentType.JUSTIFIED, children: [new TextRun('Şüphelinin '), new TextRun({ text: 'ğ, ı, İ', italics: true }), new TextRun(' harfleri korunur.')] }),
          new Paragraph({ text: 'Birinci madde', numbering: { reference: 'madde', level: 0 } }),
          new Paragraph({ text: 'İkinci madde', numbering: { reference: 'madde', level: 0 } }),
          new Table({ rows: [new TableRow({ children: [cell('Kalem'), cell('Tutar')] }), new TableRow({ children: [cell('Kıdem'), cell('252.310,75')] })] }),
          line('Saygılarımla.'),
        ],
      },
    ]);
    const output = await toUdf(source);
    await inspectUdf(output.bytes);
    const xml = await xmlOf(output.bytes);
    expectOffsets(xml);
    expect(xml).toContain('<header');
    expect(xml).toContain('pageNumber-spec="BSP32_40"');
    expect(xml).toMatch(/Hanging="18" TabSet="18:0:0"/);
    // Toplam sayfa sayısı UYAP'ta görünmüyor; bu bildirilir.
    expect(output.notes).toEqual(['udfPageTotal']);

    const again = await udfToDocx(output.bytes, {}, ctx());
    expect(again.notes).toEqual([]);
    const [before] = await textOf(await docxToPdf(source, {}, ctx()));
    const [viaUdf] = await textOf(await udfToPdf(output.bytes, {}, ctx()));
    const [after] = await textOf(await docxToPdf(again.bytes, {}, ctx()));
    for (const part of ['ÖRNEK HUKUK BÜROSU', 'İSTANBUL ANADOLU İŞ MAHKEMESİ’NE', 'Şüphelinin ğ, ı, İ harfleri korunur.', '1. Birinci madde', '2. İkinci madde', '252.310,75', 'Saygılarımla.', 'Sayfa 1 / 1']) {
      for (const text of [before, viaUdf, after]) expect(text).toContain(part);
    }
  });

  it('yalnızca ilk sayfadaki antet ilk sayfada kalır', async () => {
    const source = await word([
      {
        properties: { titlePage: true },
        headers: { first: new Header({ children: [line('ANTET')] }), default: new Header({ children: [line('')] }) },
        children: [line('Bir'), new Paragraph({ children: [new PageBreak(), new TextRun('İki')] })],
      },
    ]);
    const output = await toUdf(source);
    expect(await xmlOf(output.bytes)).toContain('startPage="1" stopPage="1"');
    // Antetin olmadığı sayfalarda üst boşluk belgenin kendi boşluğudur.
    expect(await xmlOf(output.bytes)).toContain('topMargin="72"');
    const pages = await textOf(await udfToPdf(output.bytes, {}, ctx()));
    expect(pages[0]).toContain('ANTET');
    expect(pages[1]).not.toContain('ANTET');
    expect(output.notes).toEqual([]);
  });

  it('boş ilk sayfa üst bilgisi, kapakta anteti kapatır', async () => {
    const source = await word([{ properties: { titlePage: true }, headers: { first: new Header({ children: [line('')] }), default: new Header({ children: [line('DEVAM')] }) }, children: [line('Bir')] }]);
    const xml = await xmlOf((await toUdf(source)).bytes);
    expect(xml).toContain('startPage="2"');
    // Üst bilgisiz ilk sayfanın gövdesi yine 72 puntodan başlar.
    const top = Number(/topMargin="([\d.]+)"/.exec(xml)![1]);
    const above = Number(/SpaceAbove="([\d.]+)"/.exec(xml)![1]);
    expect(top + above).toBeCloseTo(72, 1);
  });

  it('kapak bölümünde olmayan üst bilgi sonraki bölümden alınır ve bildirilir', async () => {
    const source = await word([{ children: [line('Kapak')] }, { headers: { default: new Header({ children: [line('ASIL ANTET')] }) }, children: [line('Gövde')] }]);
    const output = await toUdf(source);
    expect(await xmlOf(output.bytes)).toContain('ASIL ANTET');
    expect(output.notes).toContain('udfHeaders');
  });

  it('hücredeki sayfa sonu yazılmaz, metni kalır; içteki tablo ve birleşik hücre bildirilir', async () => {
    const inner = new Table({ rows: [new TableRow({ children: [cell('iç A'), cell('iç B')] })] });
    const source = await word(
      body(
        new Table({
          rows: [
            new TableRow({ children: [new TableCell({ verticalMerge: VerticalMergeType.RESTART, children: [new Paragraph({ children: [new TextRun('önce'), new PageBreak(), new TextRun('sonra')] })] }), new TableCell({ children: [inner, line('')] })] }),
            new TableRow({ children: [cell('', { verticalMerge: VerticalMergeType.CONTINUE }), cell('alt')] }),
          ],
        }),
        line('Son'),
      ),
    );
    const output = await toUdf(source);
    const xml = await xmlOf(output.bytes);
    expect(xml).not.toContain('<page-break>');
    expectOffsets(xml);
    for (const part of ['önce', 'sonra', 'iç A\tiç B', 'alt', 'Son']) expect(xml).toContain(part);
    expect(output.notes).toEqual(expect.arrayContaining(['udfNested', 'udfTables']));
  });

  it('punto ile verilen satır aralığı orana çevrilir', async () => {
    const source = await word(body(new Paragraph({ text: 'Tam 18 nk', spacing: { line: 360, lineRule: 'exact' } }), new Paragraph({ text: 'Bir buçuk', spacing: { line: 360 } })));
    const xml = await xmlOf((await toUdf(source)).bytes);
    expect(xml).toContain('LineSpacing="0.3"');
    expect(xml).toContain('LineSpacing="0.5"');
  });

  it('görsel taşınır; açılamayan görsel belgeyi düşürmez, bildirilir', async () => {
    const image = png(40, 20, (context) => context.fillRect(0, 0, 40, 20));
    const picture = (data: Uint8Array) => new Paragraph({ children: [new ImageRun({ type: 'png', data, transformation: { width: 80, height: 40 } })] });
    const good = await toUdf(await word(body(picture(image), line('Yazı'))));
    expect(await xmlOf(good.bytes)).toMatch(/<image imageData="iVBOR[^"]+" width="60" height="30"/);
    const word2 = await udfToDocx(good.bytes, {}, ctx());
    expect(Object.keys((await JSZip.loadAsync(word2.bytes)).files).filter((name) => name.startsWith('word/media/') && name.endsWith('.png'))).toHaveLength(1);
    const bad = await toUdf(await word(body(picture(randomBytes()), line('Yazı kalır'))));
    expect(bad.notes).toContain('images');
    expect(await xmlOf(bad.bytes)).toContain('Yazı kalır');
  });

  it('boş belge, yanlış tür ve iptal açık hata verir', async () => {
    await expect(toUdf(await word(body(line(''))))).rejects.toMatchObject({ code: 'UNSUPPORTED_DOCUMENT', details: { reason: 'empty' } });
    await expect(toUdf(randomBytes())).rejects.toMatchObject({ code: 'UNSUPPORTED_DOCUMENT' });
    const udf = (await toUdf(await word(body(line('x'))))).bytes;
    await expect(toUdf(udf)).rejects.toMatchObject({ details: { reason: 'notWord' } });
    await expect(udfToDocx(await word(body(line('x'))), {}, ctx())).rejects.toMatchObject({ details: { reason: 'notUdf' } });
    const cancelled = ctx();
    cancelled.controller.abort();
    await expect(docxToUdf(await word(body(line('x'))), {}, cancelled)).rejects.toMatchObject({ code: 'ABORTED' });
  });
});
