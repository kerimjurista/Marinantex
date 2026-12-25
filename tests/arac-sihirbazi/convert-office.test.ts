import JSZip from 'jszip';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseCellValue } from '@/lib/arac-sihirbazi/engine/cell-value';
import { pdfToDocx, pdfToUdf, pdfToXlsx } from '@/lib/arac-sihirbazi/engine/convert';
import { docxToPdf } from '@/lib/arac-sihirbazi/engine/docx';
import type { Block, FlowSection, Paragraph } from '@/lib/arac-sihirbazi/engine/flow';
import { embedFace } from '@/lib/arac-sihirbazi/engine/fonts';
import { formatNumber } from '@/lib/arac-sihirbazi/engine/number-format';
import { provideOcr, type OcrWord } from '@/lib/arac-sihirbazi/engine/ocr';
import { buildFlow, readPdfPages } from '@/lib/arac-sihirbazi/engine/pdf-flow';
import { inspectUdf, udfToPdf } from '@/lib/arac-sihirbazi/engine/udf';
import { parseXml } from '@/lib/arac-sihirbazi/engine/xml';
import { inspectExcel, xlsxToPdf } from '@/lib/arac-sihirbazi/engine/xlsx';
import { describeError } from '@/lib/arac-sihirbazi/hooks/errors';
import { messages } from '@/lib/arac-sihirbazi/messages';
import { describeNotes } from '@/lib/arac-sihirbazi/tools/document-notes';
import { ctx, makeEncrypted, makeScanned, pageInfo, pageTexts, randomBytes } from './fixtures';
import { png, useNodeEngine } from './node-raster';

// PDF ↔ Word, Excel, UDF. Örnek dosyaları testin kendisi üretir; içerikleri uydurmadır.

beforeAll(useNodeEngine);

const EXCEL = { orientation: 'otomatik', gridLines: false } as const;
const LONG = 'Müvekkilimiz ile davalı şirket arasında belirsiz süreli iş sözleşmesi kurulmuş, müvekkil bu tarihten itibaren aralıksız olarak çalışmış ve görevini eksiksiz yerine getirmiştir. Davalı işveren herhangi bir geçerli neden göstermeksizin sözleşmeyi feshetmiştir.';

interface Pen {
  page: PDFPage;
  font: PDFFont;
  bold: PDFFont;
  /** y: sayfanın üstünden. */
  text: (value: string, x: number, y: number, options?: { size?: number; bold?: boolean; right?: boolean }) => void;
  line: (x1: number, y1: number, x2: number, y2: number) => void;
  /** Sözcükleri verilen genişliğe böler; ilk satır girintili olabilir. Bir sonraki satırın y'sini döndürür. */
  paragraph: (value: string, x: number, y: number, width: number, indent?: number) => number;
}

async function draw(...pages: ((pen: Pen) => void | Promise<void>)[]) {
  const doc = await PDFDocument.create();
  const font = await embedFace(doc, { family: 'serif', bold: false, italic: false });
  const bold = await embedFace(doc, { family: 'serif', bold: true, italic: false });
  for (const paint of pages) {
    const page = doc.addPage([595.28, 841.89]);
    const pen: Pen = {
      page,
      font,
      bold,
      text: (value, x, y, options = {}) => {
        const size = options.size ?? 12;
        const face = options.bold ? bold : font;
        page.drawText(value, { x: options.right ? x - face.widthOfTextAtSize(value, size) : x, y: 841.89 - y, size, font: face });
      },
      line: (x1, y1, x2, y2) => page.drawLine({ start: { x: x1, y: 841.89 - y1 }, end: { x: x2, y: 841.89 - y2 }, thickness: 0.5 }),
      paragraph: (value, x, y, width, indent = 0) => {
        let line = '';
        let left = x + indent;
        for (const word of value.split(' ')) {
          const next = line ? `${line} ${word}` : word;
          if (font.widthOfTextAtSize(next, 12) > x + width - left) {
            pen.text(line, left, y);
            y += 18;
            left = x;
            line = word;
          } else line = next;
        }
        pen.text(line, left, y);
        return y + 18;
      },
    };
    await paint(pen);
  }
  return new Uint8Array(await doc.save());
}

/** Çizgili tablo: sütun sınırları xs, satır yüksekliği 20. */
function table(pen: Pen, xs: number[], top: number, rows: string[][], numeric: number[] = []) {
  rows.forEach((row, index) => row.forEach((value, column) => (numeric.includes(column) && index > 0 ? pen.text(value, xs[column + 1] - 5, top + index * 20 + 14, { right: true }) : pen.text(value, xs[column] + 5, top + index * 20 + 14, { bold: index === 0 }))));
  for (let row = 0; row <= rows.length; row++) pen.line(xs[0], top + row * 20, xs[xs.length - 1], top + row * 20);
  for (const x of xs) pen.line(x, top, x, top + rows.length * 20);
  return top + rows.length * 20;
}

async function flowOf(bytes: Uint8Array, notes = new Set<string>()) {
  return buildFlow(await readPdfPages(bytes, { images: true }, notes, ctx()), notes);
}
const textOf = (block: Block | undefined): string => (block?.kind === 'paragraph' ? block.inlines.map((inline) => (inline.kind === 'text' ? inline.text : inline.kind === 'tab' ? '\t' : inline.kind === 'image' ? '[görsel]' : '\n')).join('') : (block?.rows.map((row) => row.cells.map((cell) => cell.blocks.map(textOf).join('\n')).join(' | ')).join('\n') ?? ''));
const paragraphs = (section: FlowSection) => section.blocks.filter((block): block is Paragraph => block.kind === 'paragraph');
const entry = async (bytes: Uint8Array, name: string) => (await JSZip.loadAsync(bytes)).file(name)!.async('string');
const names = async (bytes: Uint8Array) => Object.keys((await JSZip.loadAsync(bytes)).files);

describe('PDF → düzenlenebilir belge', () => {
  it('satırlar paragrafta birleşir, girinti ve sayfa geçişi korunur', async () => {
    const bytes = await draw(
      (pen) => {
        pen.text('DAVA DİLEKÇESİ', 297.64 - pen.bold.widthOfTextAtSize('DAVA DİLEKÇESİ', 14) / 2, 90, { size: 14, bold: true });
        const y = pen.paragraph(LONG, 72, 130, 451, 35);
        pen.paragraph(LONG, 72, y + 10, 451, 35);
      },
      (pen) => void pen.paragraph('İkinci sayfa ayrı başlar.', 72, 90, 451),
    );
    const { sections } = await flowOf(bytes);
    expect(sections).toHaveLength(1);
    const [title, first, second, next] = paragraphs(sections[0]);
    expect([textOf(title), title.align, title.mark.bold]).toEqual(['DAVA DİLEKÇESİ', 'center', true]);
    expect(textOf(first)).toBe(LONG);
    expect(first.firstLine).toBeCloseTo(35, 0);
    expect(textOf(second)).toBe(LONG);
    expect(second.before).toBeCloseTo(10, 0);
    // İlk sayfa dolu değildi: ikinci sayfa yeni sayfada başlar.
    expect([textOf(next), next.pageBreakBefore]).toEqual(['İkinci sayfa ayrı başlar.', true]);
  });

  it('madde imleri asılı girintiyle, etiket–değer satırları sekmeyle aktarılır', async () => {
    const bytes = await draw((pen) => {
      pen.text('DAVACI', 72, 90, { bold: true });
      pen.text(': Ayşe Örnek', 180, 90);
      pen.text('DAVALI', 72, 108, { bold: true });
      pen.text(': Şahin Çelik A.Ş.', 180, 108);
      pen.text('1.', 72, 140);
      const y = pen.paragraph(LONG, 100, 140, 423);
      pen.text('2.', 72, y);
      pen.text('Kısa madde', 100, y);
    });
    const [davaci, davali, one, two] = paragraphs((await flowOf(bytes)).sections[0]);
    expect(textOf(davaci)).toBe('DAVACI\t: Ayşe Örnek');
    expect(davaci.tabs).toHaveLength(1);
    expect(davaci.tabs[0].position).toBeCloseTo(108, 0);
    expect(textOf(davali)).toBe('DAVALI\t: Şahin Çelik A.Ş.');
    expect(textOf(one)).toBe(`1.\t${LONG}`);
    expect([one.left, one.firstLine].map(Math.round)).toEqual([28, -28]);
    expect(textOf(two)).toBe('2.\tKısa madde');
  });

  it('üst/alt bilgi ayrılır, sayfa numarası alan olur; sayfa sonunda bölünen paragraf birleşir', async () => {
    const page = (number: number, body: (pen: Pen) => void) => (pen: Pen) => {
      pen.text('Örnek Hukuk Bürosu', 72, 40, { size: 9 });
      pen.text(`Sayfa ${number} / 3`, 270, 810, { size: 9 });
      body(pen);
    };
    const full = Array.from({ length: 14 }, () => LONG).join(' ');
    const lines: string[] = [];
    await draw((pen) => {
      let line = '';
      for (const word of full.split(' ')) {
        if (pen.font.widthOfTextAtSize(`${line} ${word}`, 12) > 451) {
          lines.push(line);
          line = word;
        } else line = line ? `${line} ${word}` : word;
      }
      lines.push(line);
    });
    expect(lines.length).toBeGreaterThan(38);
    const bytes = await draw(
      page(1, (pen) => lines.slice(0, 38).forEach((line, index) => pen.text(line, 72, 90 + index * 18))),
      page(2, (pen) => lines.slice(38).forEach((line, index) => pen.text(line, 72, 90 + index * 18))),
      page(3, (pen) => pen.text('Saygılarımla', 72, 90)),
    );
    const { sections } = await flowOf(bytes);
    const [section] = sections;
    expect(section.header.map(textOf)).toEqual(['Örnek Hukuk Bürosu']);
    const footer = section.footer[0] as Paragraph;
    expect(footer.inlines.flatMap((inline) => (inline.kind === 'text' && inline.field ? [inline.field] : []))).toEqual(['page', 'pages']);
    expect(textOf(section.blocks[0])).toBe(full);
    expect(section.blocks).toHaveLength(2);
  });

  it('her sayfası aynı olan belgede metin üst bilgi sanılmaz', async () => {
    const page = (number: number) => (pen: Pen) => {
      pen.text(`Tutanak, sayfa ${number}`, 72, 90);
      pen.text('Davacı vekili beyanını tekrar etti.', 72, 110);
      pen.text('İtirazlar süresinde sunuldu.', 72, 130);
    };
    const { sections } = await flowOf(await draw(page(1), page(2)));
    expect(sections[0].header).toEqual([]);
    expect(sections[0].blocks.map(textOf).join('\n')).toContain('Tutanak, sayfa 2');
  });

  it('çizgili tablo tablo olur; sayfa sonunda bölünmüş tablo birleşir, başlığı bir kez yazılır', async () => {
    const head = ['Kalem', 'Tutar'];
    const rows = Array.from({ length: 40 }, (_, index) => [`Kalem ${index + 1}`, `${index + 1}.250,00`]);
    const bytes = await draw(
      (pen) => void table(pen, [72, 300, 523], 90, [head, ...rows.slice(0, 33)], [1]),
      (pen) => void table(pen, [72, 300, 523], 90, [head, ...rows.slice(33)], [1]),
    );
    const { sections } = await flowOf(bytes);
    const tables = sections[0].blocks.filter((block) => block.kind === 'table');
    expect(tables).toHaveLength(1);
    const [only] = tables;
    if (only.kind !== 'table') throw new Error();
    expect(only.rows).toHaveLength(41);
    expect(only.rows[0].header).toBe(true);
    expect(textOf(only).split('\n')[34]).toBe('Kalem 34 | 34.250,00');
    expect((only.rows[1].cells[1].blocks[0] as Paragraph).align).toBe('right');
    expect(only.widths.map(Math.round)).toEqual([228, 223]);
  });

  it('eşit aralıklı sütunlar birleşmez: tutar kendi hücresinde kalır', async () => {
    const rows = [['Başlangıç', 'Bitiş', 'Tutar'], ['01.01.2024', '05.10.2026', '1.142.780,10'], ['01.01.2025', '05.10.2025', '2.250.300,20']];
    const place = (pen: Pen, top: number) =>
      rows.forEach((row, index) => {
        let x = 80;
        // Sözcükler arası boşluk her yerde aynı: yaslanmış satıra benzer.
        for (const value of row) {
          pen.text(value, x, top + index * 20 + 14);
          x += pen.font.widthOfTextAtSize(index === 0 ? rows[1][row.indexOf(value)] : value, 12) + 30;
        }
      });
    const bytes = await draw((pen) => {
      place(pen, 100);
      const [a, b, c] = rows[1].map((value) => pen.font.widthOfTextAtSize(value, 12));
      const xs = [70, 80 + a + 15, 80 + a + 30 + b + 15, 80 + a + b + 60 + c + 10];
      for (let row = 0; row <= 3; row++) pen.line(xs[0], 100 + row * 20, xs[3], 100 + row * 20);
      for (const x of xs) pen.line(x, 100, x, 160);
      place(pen, 300);
    });
    const { sections } = await flowOf(bytes);
    expect(textOf(sections[0].blocks[0])).toBe(rows.map((row) => row.join(' | ')).join('\n'));
    const output = await pdfToXlsx(bytes, { content: 'tablolar' }, ctx());
    expect(output.tables).toBe(2);
    for (const sheet of ['sheet1', 'sheet2']) expect(await entry(output.bytes, `xl/worksheets/${sheet}.xml`)).toMatch(/<c r="C2" s="\d+"><v>1142780\.1<\/v>/);
  });

  it('Word çıktısı geçerli bir docx’tir ve aynı metinle geri okunur', async () => {
    const logo = png(60, 40, (c) => {
      c.fillStyle = '#204080';
      c.fillRect(0, 0, 60, 40);
    });
    const bytes = await draw(async (pen) => {
      pen.page.drawImage(await pen.page.doc.embedPng(logo), { x: 72, y: 720, width: 90, height: 60 });
      pen.paragraph(LONG, 72, 180, 451, 35);
      table(pen, [72, 300, 523], 260, [['Kalem', 'Tutar'], ['İhbar <&> tazminatı', '85.400,00']], [1]);
      pen.page.drawRectangle({ x: 70, y: 841.89 - 344, width: 70, height: 14, color: rgb(1, 1, 0) });
      pen.text('İşaretli yazı', 72, 340);
    });
    const output = await pdfToDocx(bytes, {}, ctx());
    expect(output).toMatchObject({ pageCount: 1, ocrPages: [], emptyPages: [] });
    expect(await names(output.bytes)).toEqual(expect.arrayContaining(['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/settings.xml', 'word/_rels/document.xml.rels', 'word/media/gorsel1.png']));
    for (const name of (await names(output.bytes)).filter((item) => /\.(xml|rels)$/.test(item))) expect(parseXml(await entry(output.bytes, name)), name).toBeTruthy();
    const back = await docxToPdf(output.bytes, {}, ctx());
    const text = (await pageTexts(back.bytes)).join(' ').replace(/\s+/g, ' ');
    expect(text).toContain(LONG);
    expect(text).toContain('İhbar <&> tazminatı');
    const xml = await entry(output.bytes, 'word/document.xml');
    expect(xml).toContain('w:fill="FFFF00"');
    expect(xml).toMatch(/<wp:extent cx="114\d{4}" cy="76\d{4}"/);
    // Aynı sayfa boyutu ve tek sayfa.
    expect((await pageInfo(back.bytes)).length).toBe(1);
  });

  it('UDF çıktısı UYAP yapısındadır: konumlar metinle birebir örtüşür', async () => {
    const page = (number: number) => (pen: Pen) => {
      pen.text('Örnek Hukuk Bürosu', 72, 40, { size: 9 });
      pen.text(`Sayfa ${number} / 2`, 270, 810, { size: 9 });
      pen.paragraph(LONG, 72, 120, 451, 35);
      table(pen, [72, 300, 523], 300, [['Kalem', 'Tutar'], ['Kıdem ]]> tazminatı', '85.400,00']], [1]);
    };
    const output = await pdfToUdf(await draw(page(1), page(2)), {}, ctx());
    expect(await names(output.bytes)).toEqual(['content.xml']);
    const xml = await entry(output.bytes, 'content.xml');
    const text = [...xml.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)].map((match) => match[1]).join('');
    const parts = [...xml.matchAll(/startOffset="(\d+)" length="(\d+)"/g)].map((match) => [Number(match[1]), Number(match[2])]);
    let cursor = 0;
    for (const [start, length] of parts) {
      expect(start).toBe(cursor);
      cursor += length;
    }
    expect(text.length).toBe(cursor + 1);
    // Her paragraf satır sonuyla biter.
    for (const match of xml.matchAll(/<paragraph[^>]*>([\s\S]*?)<\/paragraph>/g)) {
      const last = [...match[1].matchAll(/startOffset="(\d+)" length="(\d+)"/g)].pop()!;
      expect(text[Number(last[1]) + Number(last[2]) - 1]).toBe('\n');
    }
    expect(xml).toContain('pageNumber-spec="BSP32_40"');
    expect(xml).toMatch(/pageNumber-foreStr="Sayfa " .*pageNumber-seperator=" \/ "/);
    await inspectUdf(output.bytes);
    const back = await udfToPdf(output.bytes, {}, ctx());
    const read = (await pageTexts(back.bytes)).join(' ').replace(/\s+/g, ' ');
    expect(read).toContain(LONG);
    expect(read).toContain('Kıdem ]]> tazminatı');
    expect(back.notes).not.toContain('udfText');
  });

  it('UDF’te madde numarasından sonraki sekme metnin başladığı yere gider', async () => {
    const bytes = await draw((pen) => {
      pen.text('1.', 90, 140);
      pen.paragraph(LONG, 108, 140, 415);
      pen.paragraph(LONG, 72, 240, 451);
    });
    const xml = await entry((await pdfToUdf(bytes, {}, ctx())).bytes, 'content.xml');
    expect(xml).toMatch(/LeftIndent="18" Hanging="18" TabSet="18:0:0"/);
  });

  it('seçilen sayfalar alınır; taranmış, parolalı ve bozuk dosya açık hata verir', async () => {
    const bytes = await draw(...[1, 2, 3].map((number) => (pen: Pen) => pen.text(`Sayfa metni ${number}`, 72, 200)));
    const output = await pdfToDocx(bytes, { pages: [2] }, ctx());
    const text = (await pageTexts((await docxToPdf(output.bytes, {}, ctx())).bytes)).join(' ');
    expect(text).toContain('metni 2');
    expect(text).not.toMatch(/metni [13]/);
    const scanned = await makeScanned();
    for (const run of [() => pdfToDocx(scanned, {}, ctx()), () => pdfToUdf(scanned, {}, ctx()), () => pdfToXlsx(scanned, { content: 'hepsi' }, ctx())]) await expect(run()).rejects.toMatchObject({ code: 'NO_TEXT_LAYER' });
    await expect(pdfToDocx(await makeEncrypted(), {}, ctx())).rejects.toMatchObject({ code: 'ENCRYPTED' });
    await expect(pdfToDocx(randomBytes(), {}, ctx())).rejects.toMatchObject({ code: 'NOT_A_PDF' });
    await expect(pdfToDocx(bytes, { pages: [9] }, ctx())).rejects.toMatchObject({ code: 'INVALID_RANGE' });
    const cancelled = ctx();
    cancelled.controller.abort();
    await expect(pdfToUdf(bytes, {}, cancelled)).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it('OCR istenirse taranmış sayfanın yazısı yerleriyle alınır', async () => {
    let closed = 0;
    const word = (text: string, left: number, top: number): OcrWord => ({ text, left, top, right: left + text.length * 22, bottom: top + 40 });
    provideOcr(async () => ({
      recognize: async () => ({ text: '', confidence: 55, lines: [[word('Taranmış', 300, 300), word('tutanak', 500, 300)], [word('İkinci', 300, 600), word('satır', 460, 600)]] }),
      close: async () => {
        closed++;
      },
    }));
    const output = await pdfToDocx(await makeScanned(), { ocr: true }, ctx());
    expect(output).toMatchObject({ ocrPages: [1], unsurePages: [1] });
    const xml = await entry(output.bytes, 'word/document.xml');
    expect(xml).toContain('Taranmış tutanak');
    // Taranmış sayfanın resmi yazıyla birlikte ikinci kez konmaz.
    expect(xml).not.toContain('<w:drawing>');
    expect(closed).toBe(1);
  });
});

describe('PDF → Excel', () => {
  it('hücre değerleri: tutar ve tarih sayıya çevrilir, numara ve kimlik metin kalır', () => {
    const number = (text: string) => {
      const value = parseCellValue(text);
      return value.kind === 'number' ? [value.value, value.format] : 'metin';
    };
    expect(number('1.250,75')).toEqual([1250.75, '#,##0.00']);
    expect(number('-2.500,00')).toEqual([-2500, '#,##0.00']);
    expect(number('45.750,50 TL')).toEqual([45750.5, '#,##0.00" TL"']);
    expect(number('₺100')).toEqual([100, '"₺"0']);
    expect(number('%18')).toEqual([0.18, '0%']);
    expect(number('12,5%')).toEqual([0.125, '0.0%']);
    expect(number('01.09.2026')).toEqual([46266, 'dd\\.mm\\.yyyy']);
    expect(number('1,234.56')).toEqual([1234.56, '#,##0.00']);
    for (const text of ['11111111110', '0532', '2026/145', '31.02.2026', '1.2.3', '01.01.2026 – 31.01.2026', '12.34', 'Kalem 1', '', '-']) expect(number(text), text).toBe('metin');
  });

  it('çizgili ve çizgisiz tablolar ayrı sayfalara, birleşik hücreyle aktarılır', async () => {
    const bytes = await draw((pen) => {
      pen.paragraph(LONG, 72, 80, 451);
      const top = 180;
      pen.text('Hesap özeti', 77, top + 14, { bold: true });
      for (const y of [top, top + 20, top + 40, top + 60]) pen.line(72, y, 523, y);
      for (const x of [72, 523]) pen.line(x, top, x, top + 60);
      pen.line(300, top + 20, 300, top + 60);
      pen.text('Kıdem', 77, top + 34);
      pen.text('252.310,75', 518, top + 34, { right: true });
      pen.text('Dosya no', 77, top + 54);
      pen.text('2026/145', 305, top + 54);
      [['Tarih', 'Açıklama', 'Tutar'], ['01.09.2026', 'Maaş', '31.250,00'], ['03.09.2026', 'Avans', '-2.500,00'], ['15.09.2026', 'Prim', '4.120,75']].forEach(([a, b, c], row) => {
        pen.text(a, 72, 340 + row * 18);
        pen.text(b, 200, 340 + row * 18);
        pen.text(c, 500, 340 + row * 18, { right: true });
      });
    });
    const output = await pdfToXlsx(bytes, { content: 'tablolar' }, ctx());
    expect(output.tables).toBe(2);
    const first = await entry(output.bytes, 'xl/worksheets/sheet1.xml');
    expect(first).toContain('<mergeCell ref="A1:B1"/>');
    expect(first).toMatch(/<c r="B2" s="\d+"><v>252310\.75<\/v>/);
    expect(first).toContain('2026/145</t>');
    const second = await entry(output.bytes, 'xl/worksheets/sheet2.xml');
    expect(second).toMatch(/<c r="A2" s="\d+"><v>46266<\/v>/);
    expect(second).toMatch(/<c r="C3" s="\d+"><v>-2500<\/v>/);
    expect(first + second).not.toContain('Müvekkilimiz');
    await inspectExcel(output.bytes);
    const text = (await pageTexts((await xlsxToPdf(output.bytes, EXCEL, ctx())).bytes)).join(' ');
    expect(text).toContain('252.310,75');
    expect(text).toContain('01.09.2026');
  });

  it('tablo yoksa açık hata; “bütün yazılar” seçilince paragraflar satır satır gelir', async () => {
    const bytes = await draw((pen) => void pen.paragraph(LONG, 72, 80, 451));
    await expect(pdfToXlsx(bytes, { content: 'tablolar' }, ctx())).rejects.toMatchObject({ code: 'NO_TABLES' });
    expect(describeError({ code: 'NO_TABLES' })).toContain('Bütün yazılar');
    const output = await pdfToXlsx(bytes, { content: 'hepsi' }, ctx());
    expect(await entry(output.bytes, 'xl/worksheets/sheet1.xml')).toContain(LONG);
  });
});

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006/relationships';
const SHEET = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

async function workbook(sheets: { name: string; xml: string; hidden?: boolean }[], styles = '<cellXfs><xf/></cellXfs>') {
  const zip = new JSZip();
  zip.file('_rels/.rels', `<Relationships xmlns="${PACKAGE}"><Relationship Id="r1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file('xl/workbook.xml', `<workbook xmlns="${SHEET}" xmlns:r="${REL}"><sheets>${sheets.map((sheet, index) => `<sheet name="${sheet.name}" sheetId="${index + 1}"${sheet.hidden ? ' state="hidden"' : ''} r:id="s${index + 1}"/>`).join('')}</sheets></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `<Relationships xmlns="${PACKAGE}">${sheets.map((_, index) => `<Relationship Id="s${index + 1}" Type="${REL}/worksheet" Target="worksheets/s${index + 1}.xml"/>`).join('')}<Relationship Id="st" Type="${REL}/styles" Target="styles.xml"/></Relationships>`);
  zip.file('xl/styles.xml', `<styleSheet xmlns="${SHEET}">${styles}</styleSheet>`);
  sheets.forEach((sheet, index) => zip.file(`xl/worksheets/s${index + 1}.xml`, `<worksheet xmlns="${SHEET}">${sheet.xml}</worksheet>`));
  return zip.generateAsync({ type: 'uint8array' });
}
const cell = (ref: string, value: string | number, style = 0) => (typeof value === 'number' ? `<c r="${ref}" s="${style}"><v>${value}</v></c>` : `<c r="${ref}" s="${style}" t="inlineStr"><is><t>${value}</t></is></c>`);

describe('Excel → PDF', () => {
  it('Türkçe sayı, para ve tarih biçimleri', () => {
    expect(formatNumber(1234.5, '#,##0.00', false).text).toBe('1.234,50');
    expect(formatNumber(-1250, '#,##0.00\\ "₺";[Red]-#,##0.00\\ "₺"', false)).toEqual({ text: '-1.250,00 ₺', color: expect.stringMatching(/^#ff0000$/i) });
    expect(formatNumber(0.185, '0.0%', false).text).toBe('18,5%');
    expect(formatNumber(46266, 'dd.mm.yyyy', false).text).toBe('01.09.2026');
  });

  it('görünen sayfalar değerleriyle alınır; gizli sayfa ve hesaplanmamış formül bildirilir', async () => {
    const bytes = await workbook(
      [
        { name: 'Masraf', xml: `<sheetData><row r="1">${cell('A1', 'Harç gideri')}${cell('B1', 1250.75, 1)}</row><row r="2">${cell('A2', 'Tebligat')}<c r="B2"><f>B1*2</f></c></row></sheetData>` },
        { name: 'Gizli', hidden: true, xml: `<sheetData><row r="1">${cell('A1', 'GİZLİ BİLGİ')}</row></sheetData>` },
      ],
      '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts><cellXfs><xf/><xf numFmtId="164"/></cellXfs>',
    );
    await inspectExcel(bytes);
    const output = await xlsxToPdf(bytes, EXCEL, ctx());
    const text = (await pageTexts(output.bytes)).join(' ');
    expect(text).toContain('Harç gideri');
    expect(text).toContain('1.250,75');
    expect(text).not.toContain('GİZLİ');
    expect([...output.notes].sort()).toEqual(['excelFormulas', 'excelHidden']);
  });

  it('sonucu boş yazılmış formül 0 sayılmaz; son sütundaki tarih bölünmez', async () => {
    const xml = `<cols><col min="1" max="2" width="8.43"/></cols><sheetData><row r="1">${cell('A1', 'Toplam')}<c r="B1"><f>SUM(B2:B3)</f><v></v></c></row><row r="2">${cell('A2', 'Vade')}${cell('B2', '01.12.2026 (son gün)')}</row></sheetData>`;
    const output = await xlsxToPdf(await workbook([{ name: 'Boş sonuç', xml }]), EXCEL, ctx());
    expect([...output.notes]).toEqual(['excelFormulas']);
    const text = (await pageTexts(output.bytes)).join(' ');
    expect(text).toContain('01.12.2026 (son gün)');
    expect(text.replace('01.12.2026', '')).not.toContain('0');
  });

  it('geniş tablo yatay sayfaya geçer; hiçbir hücre kaybolmaz', async () => {
    const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
    const bytes = await workbook([{ name: 'Geniş', xml: `<sheetData>${[1, 2, 3].map((row) => `<row r="${row}">${letters.map((letter) => cell(`${letter}${row}`, `H${letter}${row}`)).join('')}</row>`).join('')}</sheetData>` }]);
    const output = await xlsxToPdf(bytes, EXCEL, ctx());
    const info = await pageInfo(output.bytes);
    expect(info[0].width).toBeGreaterThan(info[0].height);
    const text = (await pageTexts(output.bytes)).join(' ');
    for (const letter of letters) for (const row of [1, 2, 3]) expect(text).toContain(`H${letter}${row}`);
    const upright = await xlsxToPdf(bytes, { ...EXCEL, orientation: 'dikey' }, ctx());
    const [page] = await pageInfo(upright.bytes);
    expect(page.width).toBeLessThan(page.height);
  });

  it('uzakta kalmış hücre belleği doldurmaz; bozuk satır numarası sağlam satırları düşürmez', async () => {
    const far = await workbook([{ name: 'Uzak', xml: `<sheetData><row r="1">${cell('A1', 'a')}</row><row r="1048576">${cell('XFD1048576', 'z')}</row></sheetData><mergeCells><mergeCell ref="A1:XFD1048576"/></mergeCells>` }]);
    const error = await xlsxToPdf(far, EXCEL, ctx()).catch((reason: unknown) => reason);
    expect(error).toMatchObject({ code: 'TOO_LARGE', details: { limit: 'sheetSize' } });
    expect(describeError(error)).toContain('Yazdırma alanı');
    const broken = await workbook([{ name: 'Bozuk', xml: `<sheetData><row r="abc">${cell('??', 'ilk satır')}</row><row r="2">${cell('A2', 'ikinci satır')}<c r="B2" t="e"><v>#REF!</v></c></row></sheetData>` }]);
    const text = (await pageTexts((await xlsxToPdf(broken, EXCEL, ctx())).bytes)).join(' ');
    for (const part of ['ilk satır', 'ikinci satır', '#REF!']) expect(text).toContain(part);
  });

  it('yarım kalmış ya da eksik sayfa sessizce atlanmaz, dosya bozuk denir', async () => {
    const whole = { name: 'Tam', xml: `<sheetData><row r="1">${cell('A1', 'Harç')}</row></sheetData>` };
    const cut = await JSZip.loadAsync(await workbook([whole, whole]));
    cut.file('xl/worksheets/s2.xml', `<worksheet xmlns="${SHEET}"><sheetData><row r="1">${cell('A1', 'Kesik')}`);
    const missing = await JSZip.loadAsync(await workbook([whole, whole]));
    missing.remove('xl/worksheets/s2.xml');
    for (const zip of [cut, missing]) await expect(xlsxToPdf(await zip.generateAsync({ type: 'uint8array' }), EXCEL, ctx())).rejects.toMatchObject({ code: 'UNSUPPORTED_DOCUMENT', details: { reason: 'broken' } });
  });

  it('eski .xls, Word ve bozuk dosya için ne yapılacağını söyler', async () => {
    const wrongZip = await new JSZip().file('word/document.xml', '<x/>').generateAsync({ type: 'uint8array' });
    await expect(inspectExcel(wrongZip)).rejects.toMatchObject({ code: 'UNSUPPORTED_DOCUMENT', details: { reason: 'notExcel' } });
    const ole = new Uint8Array(1024);
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await expect(inspectExcel(ole)).rejects.toMatchObject({ code: 'UNSUPPORTED_DOCUMENT', details: { reason: 'xls' } });
    await expect(xlsxToPdf(await workbook([{ name: 'Boş', xml: '<sheetData/>' }]), EXCEL, ctx())).rejects.toMatchObject({ details: { reason: 'empty' } });
  });
});

/** Metin parçalarını sırayla ortak alana yazan küçük UDF üretici. */
async function udf(build: (run: (value: string, attrs?: string) => string) => string, extra: Record<string, string> = {}) {
  let text = '';
  const run = (value: string, attrs = '') => {
    const start = text.length;
    text += value;
    return `<content ${attrs} startOffset="${start}" length="${value.length}" />`;
  };
  const elements = build(run);
  const zip = new JSZip();
  zip.file('content.xml', `<?xml version="1.0" encoding="UTF-8" ?>\n<template format_id="1.8" >\n<content><![CDATA[${text}]]></content><properties><pageFormat mediaSizeName="1" leftMargin="70.0" rightMargin="70.0" topMargin="70.0" bottomMargin="70.0" paperOrientation="1" /></properties>\n<elements resolver="hvl-default" >${elements}</elements><styles><style name="default" family="Dialog" size="12" /><style name="hvl-default" family="Times New Roman" size="12" /></styles>\n</template>`);
  for (const [name, content] of Object.entries(extra)) zip.file(name, content);
  return zip.generateAsync({ type: 'uint8array' });
}

describe('UDF → PDF', () => {
  it('antet, gövde, tablo ve alt bilgi okunur; e-imza bildirilir', async () => {
    const bytes = await udf(
      (run) =>
        [
          `<header startPage="1"><paragraph Alignment="1">${run('ÖRNEK HUKUK BÜROSU\n', 'size="16" bold="true"')}</paragraph></header>`,
          `<paragraph Alignment="1">${run('SAYIN MAHKEMEYE\n', 'bold="true"')}</paragraph>`,
          `<paragraph Alignment="3">${run('Şüphelinin ')}${run('ğ, ı, İ', 'italic="true"')}${run(' harfleri korunur.\n')}</paragraph>`,
          `<table tableName="Sabit" columnCount="2" columnSpans="225,225" border="borderCell"><row rowName="row1" rowType="dataRow"><cell><paragraph>${run('Kalem\n')}</paragraph></cell><cell><paragraph>${run('Tutar\n')}</paragraph></cell></row></table>`,
          `<page-break><paragraph>${run('\n')}</paragraph></page-break>`,
          `<paragraph>${run('İkinci sayfa\n')}</paragraph>`,
        ].join(''),
      { 'sign.sgn': 'x' },
    );
    await inspectUdf(bytes);
    const output = await udfToPdf(bytes, {}, ctx());
    const texts = (await pageTexts(output.bytes)).map((text) => text.replace(/\s+/g, ' '));
    expect(texts).toHaveLength(2);
    expect(texts[0]).toContain('Şüphelinin ğ, ı, İ harfleri korunur.');
    expect(texts[0]).toMatch(/Kalem\s+Tutar/);
    expect(texts[1]).toContain('İkinci sayfa');
    for (const text of texts) expect(text).toContain('ÖRNEK HUKUK BÜROSU');
    expect(output.notes).toEqual(['udfSigned']);
  });

  it('yarım kalmış UDF bozuk denerek reddedilir', async () => {
    const zip = await JSZip.loadAsync(await udf((run) => `<paragraph>${run('Birinci\n')}</paragraph><paragraph>${run('İkinci\n')}</paragraph>`));
    const xml = await zip.file('content.xml')!.async('string');
    zip.file('content.xml', xml.slice(0, xml.lastIndexOf('<paragraph>') + 14));
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    await expect(inspectUdf(bytes)).rejects.toMatchObject({ details: { reason: 'broken' } });
  });

  it('UDF olmayan ve boş dosya reddedilir', async () => {
    const other = await new JSZip().file('a.txt', 'x').generateAsync({ type: 'uint8array' });
    await expect(inspectUdf(other)).rejects.toMatchObject({ code: 'UNSUPPORTED_DOCUMENT', details: { reason: 'notUdf' } });
    const wrong = await new JSZip().file('content.xml', '<baska/>').generateAsync({ type: 'uint8array' });
    await expect(inspectUdf(wrong)).rejects.toMatchObject({ code: 'UNSUPPORTED_DOCUMENT', details: { reason: 'notUdf' } });
    await expect(udfToPdf(await udf((run) => `<paragraph>${run('\n')}</paragraph>`), {}, ctx())).rejects.toMatchObject({ details: { reason: 'empty' } });
  });
});

describe('bildirimler', () => {
  it('motorun ürettiği her not kodunun Türkçe metni, her ret nedeninin mesajı var', async () => {
    const { readdir, readFile } = await import('node:fs/promises');
    const path = await import('node:path');
    const folder = path.resolve(__dirname, '../../lib/arac-sihirbazi/engine');
    const source = (await Promise.all((await readdir(folder)).map((name) => readFile(path.join(folder, name), 'utf8')))).join('\n');
    const codes = [...source.matchAll(/notes\.add\('(\w+)'\)/g)].map((match) => match[1]);
    expect(codes.length).toBeGreaterThan(15);
    for (const code of codes) expect(describeNotes([code]), code).toHaveLength(1);
    for (const reason of ['notUdf', 'notExcel', 'xls', 'lockedExcel']) expect(describeError({ code: 'UNSUPPORTED_DOCUMENT', details: { reason } })).not.toBe(messages.errors.UNSUPPORTED_DOCUMENT.broken);
  });
});
