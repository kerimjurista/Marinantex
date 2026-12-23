import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { FONT_FAMILIES } from '@/lib/arac-sihirbazi/engine/font-families';
import { embedFace, embedStampFont } from '@/lib/arac-sihirbazi/engine/fonts';
import { renderEach } from '@/lib/arac-sihirbazi/engine/render';
import { ctx } from './fixtures';
import { pixelReader, useNodeEngine } from './node-raster';

// Metin katmanı doğru olsa da harf çizilmeyebilir: Carlito'nun harflerinin yarısı böyle kaybolmuştu.
// Bu yüzden her yazı tipinin her harfine tek tek bakılır.

beforeAll(useNodeEngine);

const LETTERS = [...'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZWXQabcçdefgğhıijklmnoöprsştuüvyzwxqâîû0123456789.,;:()/-–’%&'];
const CELL = 24;
const COLUMNS = 16;

async function missing(embed: (doc: PDFDocument) => ReturnType<typeof embedFace>) {
  const doc = await PDFDocument.create();
  const font = await embed(doc);
  const rows = Math.ceil(LETTERS.length / COLUMNS);
  const page = doc.addPage([COLUMNS * CELL, rows * CELL]);
  LETTERS.forEach((letter, index) => page.drawText(letter, { font, size: 16, x: (index % COLUMNS) * CELL + 4, y: page.getHeight() - Math.floor(index / COLUMNS) * CELL - 17 }));
  let picture = new Uint8Array();
  await renderEach(await doc.save(), { dpi: 72, format: 'png' }, ctx(), (item) => {
    picture = new Uint8Array(item.bytes);
  });
  const pixels = await pixelReader(picture);
  return LETTERS.filter((_, index) => {
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) if (pixels.at((index % COLUMNS) * CELL + x, Math.floor(index / COLUMNS) * CELL + y)[0] < 200) return false;
    return true;
  });
}

describe('gömülü yazı tipleri', () => {
  it.each(FONT_FAMILIES.flatMap((family) => [[false, false], [true, false], [false, true], [true, true]].map(([bold, italic]) => ({ family, bold, italic }))))('$family kalın:$bold italik:$italic her harfi çizer', async (face) => {
    expect(await missing((doc) => embedFace(doc, face))).toEqual([]);
  });
  it.each([false, true])('damga yazı tipi (kalın: %s) her harfi çizer', async (bold) => {
    expect(await missing((doc) => embedStampFont(doc, bold))).toEqual([]);
  });
});
