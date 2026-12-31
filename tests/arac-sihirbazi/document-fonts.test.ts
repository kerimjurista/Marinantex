import { existsSync } from 'node:fs';
import path from 'node:path';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { docxToUdf } from '@/lib/arac-sihirbazi/engine/convert';
import { docxToPdf } from '@/lib/arac-sihirbazi/engine/docx';
import { readPageLines } from '@/lib/arac-sihirbazi/engine/editor';
import { FlowFonts, type TextStyle } from '@/lib/arac-sihirbazi/engine/flow';
import { faceFit, FAMILY_NAMES, fontPath, matchDocumentFont, type FaceFamily } from '@/lib/arac-sihirbazi/engine/document-fonts';
import { LETTERS, ORIGINAL_WIDTHS } from '@/lib/arac-sihirbazi/engine/font-widths';
import { embedFace } from '@/lib/arac-sihirbazi/engine/fonts';
import { describeNotes } from '@/lib/arac-sihirbazi/tools/document-notes';
import { ctx } from './fixtures';
import { useNodeEngine } from './node-raster';

beforeAll(useNodeEngine);

const STYLES = [[false, false], [true, false], [false, true], [true, true]] as const;
const DOCUMENT_FAMILIES = (Object.keys(FAMILY_NAMES) as FaceFamily[]).filter((family) => family !== 'symbol');
const SENTENCE = 'Davacı vekili, İŞ MAHKEMESİ’ne sunduğu dilekçede ğüşıöç harfli “alacak” istemini 25.000,00 TL olarak bildirmiştir.';
const styleOf = (family: FaceFamily, bold = false, italic = false): TextStyle => ({ family, bold, italic, size: 12, color: '#000000', underline: false, strike: false, highlight: null, raise: null });

async function word(font: string, text = SENTENCE) {
  return new Uint8Array(await Packer.toBuffer(new Document({ styles: { default: { document: { run: { font: 'Times New Roman', size: 24 } } } }, sections: [{ children: [new Paragraph({ children: [new TextRun({ text, font })] })] }] })));
}

describe('belgedeki yazı tipini tanıma', () => {
  it.each([
    ['Times New Roman', 'serif'], ['Arial', 'sans'], ['Courier New', 'mono'], ['Calibri', 'calibri'], ['Dialog', 'serif'],
    ['Georgia', 'georgia'], ['Verdana', 'verdana'], ['Tahoma', 'tahoma'], ['Trebuchet MS', 'trebuchet'], ['Comic Sans MS', 'comic'],
    ['Arial Narrow', 'arialnarrow'], ['Arial Black', 'arialblack'], ['Open Sans', 'opensans'], ['Roboto', 'roboto'], ['Roboto Mono', 'robotomono'],
    ['Source Serif 4', 'sourceserif'], ["'Open Sans', sans-serif", 'opensans'], ['', 'serif'],
  ])('%s → %s, uyarı yok', (name, family) => {
    expect(matchDocumentFont(name, 'serif')).toEqual({ family });
  });

  it.each([['Segoe UI', 'opensans'], ['Garamond', 'ebgaramond'], ['Open Sans Light', 'opensans'], ['Roboto Condensed', 'roboto'], ['Aptos', 'calibri'], ['Bilinmeyen Yazı', 'serif'], ['Arial Rounded MT Bold', 'sans']])('%s elimizde yok; benzeri %s ve adı bildirilir', (name, family) => {
    expect(matchDocumentFont(name, 'serif')).toEqual({ family, missing: name });
  });
});

describe('yazı tipi dosyaları ve genişlikler', () => {
  it('her ailenin dört biçiminin dosyası var', () => {
    for (const family of DOCUMENT_FAMILIES) for (const [bold, italic] of STYLES) expect(existsSync(path.join('public', fontPath({ family, bold, italic }))), `${family} ${bold} ${italic}`).toBe(true);
  });

  it('genişlik tabloları tüm harfleri kapsar', () => {
    for (const faces of Object.values(ORIGINAL_WIDTHS)) for (const { widths } of faces) {
      expect(widths.split(' ')).toHaveLength(LETTERS.length);
      expect(widths.split(' ').every((value) => Number.parseInt(value, 36) > 0)).toBe(true);
    }
    expect(faceFit(styleOf('verdana'))?.widthOf('A')).toBeCloseTo(1400 / 2048, 4);
    expect(faceFit(styleOf('georgia'))).toBeNull();
  });

  it('Arial Narrow, Arial’in yüzde 82’si genişliktedir', async () => {
    const fonts = new FlowFonts(await PDFDocument.create());
    for (const family of ['arialnarrow', 'sans'] as const) await fonts.prepareText(SENTENCE, styleOf(family));
    expect(fonts.measure(SENTENCE, styleOf('arialnarrow')) / fonts.measure(SENTENCE, styleOf('sans'))).toBeCloseTo(0.82, 3);
  });

  it.each(DOCUMENT_FAMILIES)('%s Türkçe harfleri kendi dosyasından çizer', async (family) => {
    const font = await embedFace(await PDFDocument.create(), styleOf(family));
    const has = new Set(font.getCharacterSet());
    expect([...SENTENCE].filter((char) => !has.has(char.codePointAt(0) ?? 0))).toEqual([]);
  });
});

describe('belge → PDF', () => {
  it.each(['Verdana', 'Tahoma', 'Trebuchet MS', 'Comic Sans MS', 'Arial Narrow', 'Arial Black', 'Georgia', 'Montserrat', 'Inter'])('%s: uyarı çıkmaz, metin aynen seçilir, genişlik asıl yazı tipindeki kadardır', async (name) => {
    const text = 'Davacı 12.03.2018 feshedildiğini, faiziyle ğüşıöç İŞ';
    const output = await docxToPdf(await word(name, text), {}, ctx());
    expect(output.notes).toEqual([]);
    const [line] = (await readPageLines(output.bytes, { page: 1 }, ctx())).lines;
    expect(line.text).toBe(text);
    const { family } = matchDocumentFont(name, 'serif');
    const fonts = new FlowFonts(await PDFDocument.create());
    await fonts.prepareText(text, styleOf(family));
    // İlk ve son harfin yanındaki pay (en çok 0,06 em) satır genişliğine girmez.
    expect(Math.abs(line.width - fonts.measure(text, styleOf(family)))).toBeLessThan(0.06 * 12 + 0.05);
  });

  it('eksik yazı tipi yalnızca yazıda kullanıldıysa ve adıyla bildirilir', async () => {
    const used = await docxToPdf(await word('Segoe UI'), {}, ctx());
    expect(used.notes).toEqual(['fonts:Segoe UI']);
    expect(describeNotes(used.notes)).toEqual(['Elimizde olmayan yazı tipi: Segoe UI. En yakın benzeri kullanıldı; satır ve sayfa sonları değişebilir.']);
    const doc = new Document({ sections: [{ children: [new Paragraph({ children: [new TextRun({ text: SENTENCE, font: 'Arial' }), new TextRun({ text: ' ', font: 'Segoe UI' })] })] }] });
    expect((await docxToPdf(new Uint8Array(await Packer.toBuffer(doc)), {}, ctx())).notes).toEqual([]);
  });
});

describe('Word → UDF', () => {
  it.each(['Verdana', 'Georgia', 'Segoe UI', 'Garamond', 'Times New Roman'])('%s adı korunur, uyarı çıkmaz', async (name) => {
    const output = await docxToUdf(await word(name), {}, ctx());
    expect(output.notes).toEqual([]);
    const zip = await JSZip.loadAsync(output.bytes);
    expect(await zip.file('content.xml')?.async('string')).toContain(`family="${name}"`);
  });
});
