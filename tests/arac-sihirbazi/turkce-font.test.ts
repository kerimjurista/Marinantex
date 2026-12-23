import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

// K7 kabul metni: pdf-lib + fontkit + gömülü TTF zinciri bu metni bozmadan yazmalı.
const SAMPLE = "İstanbul'da şuğlı öğe ÇARPİŞTI — IıİiĞŞçöü";
const FONT_PATH = path.resolve(__dirname, '../../public/fonts/LiberationSans-Regular.ttf');

async function buildSamplePdf() {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await readFile(FONT_PATH), { subset: true });
  for (let i = 0; i < 2; i++) {
    const page = doc.addPage([595.28, 841.89]);
    page.drawText(SAMPLE, { x: 48, y: 760, size: 18, font });
  }
  return doc.save({ useObjectStreams: true });
}

async function readText(bytes: Uint8Array) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  // pdf.js verilen buffer'ın sahipliğini alır; her zaman kopya verilir.
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(''));
  }
  await doc.destroy();
  return pages;
}

describe('Araç Sihirbazı Türkçe font zinciri', () => {
  it('StandardFonts Türkçe karakterleri kodlayamıyor (K7 gerekçesi)', async () => {
    const doc = await PDFDocument.create();
    const helvetica = await doc.embedFont(StandardFonts.Helvetica);
    expect(() => helvetica.encodeText(SAMPLE)).toThrow(/WinAnsi cannot encode/);
  });

  it('gömülü TTF ile yazılan metin pdf.js ile aynen geri okunuyor', async () => {
    const bytes = await buildSamplePdf();
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const pages = await readText(bytes);
    expect(pages).toHaveLength(2);
    for (const text of pages) expect(text).toBe(SAMPLE);
  });
});
