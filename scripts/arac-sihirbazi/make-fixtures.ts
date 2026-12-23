// QA belgelerini üretir (docs/arac-sihirbazi/QA.md). Dışarıdan örnek belge kullanılmaz, gerçek kişi verisi yoktur.
// Kullanım: npx tsx scripts/arac-sihirbazi/make-fixtures.ts <klasör>
// HEIC için macOS'taki sips, imzalı örnek için openssl gerekir; yoksa o dosya atlanır.
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument, PDFHexString, PDFName, PDFNumber, PDFString } from 'pdf-lib';
import sharp from 'sharp';
import { embedUnicodeFont } from '@/lib/arac-sihirbazi/engine/fonts';
import { encryptPdf } from '../../tests/arac-sihirbazi/encrypt-fixture';
import { A4, A4_LANDSCAPE, FONT_PATH, LETTER, makePdf, truncate, TURKISH } from '../../tests/arac-sihirbazi/fixtures';

const A0: [number, number] = [2383.94, 3370.39];
/** Yalnızca bu betiğin ürettiği sahte belgeyi açar. */
const TEST_PASSWORD = 'ornek-parola';
const PARAGRAPH = ['Davacı vekili, duruşmada önceki beyanlarını tekrar etti.', 'Bilirkişi raporuna karşı itirazlar süresinde sunuldu.', TURKISH];

async function mixedSizes() {
  const doc = await PDFDocument.create();
  const font = await embedUnicodeFont(doc, await readFile(FONT_PATH));
  const sizes: [number, number][] = [A4, A4_LANDSCAPE, LETTER, [419.53, 595.28], [841.89, 1190.55]];
  sizes.forEach((size, i) => doc.addPage(size).drawText(`Sayfa ${i + 1}: ${Math.round(size[0])} x ${Math.round(size[1])}`, { x: 40, y: size[1] - 80, size: 18, font }));
  return doc.save();
}

/** Yazı resme çizilir; belgede metin katmanı yoktur. */
async function scanned() {
  const doc = await PDFDocument.create();
  for (let page = 1; page <= 2; page++) {
    const lines = [`TARANMIŞ SAYFA ${page}`, ...PARAGRAPH].map((line, i) => `<text x="120" y="${260 + i * 70}" font-family="Helvetica" font-size="38">${line}</text>`);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1654" height="2339"><rect width="100%" height="100%" fill="#f7f5ef"/>${lines.join('')}</svg>`;
    const image = await doc.embedJpg(await sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer());
    doc.addPage(A4).drawImage(image, { x: 0, y: 0, width: A4[0], height: A4[1] });
  }
  return doc.save();
}

async function form() {
  const doc = await PDFDocument.create();
  const page = doc.addPage(A4);
  const fields = doc.getForm();
  const name = fields.createTextField('ad');
  name.setText('Ornek Kisi');
  name.addToPage(page, { x: 60, y: 700, width: 240, height: 28 });
  const box = fields.createCheckBox('onay');
  box.addToPage(page, { x: 60, y: 650, width: 18, height: 18 });
  box.check();
  doc.addPage(A4);
  return doc.save();
}

/** Kendi imzaladığı sertifikayla gerçek bir PKCS#7 imzası taşır. Nitelikli e-imza DEĞİLDİR. */
async function signed() {
  const doc = await PDFDocument.load(await makePdf({ pages: 2, lines: (n) => [`İmzalı belge, sayfa ${n}`, ...PARAGRAPH] }));
  const { context } = doc;
  const wide = PDFNumber.of(9999999999);
  const signature = context.register(
    context.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'adbe.pkcs7.detached', ByteRange: [PDFNumber.of(0), wide, wide, wide], Contents: PDFHexString.of('0'.repeat(8192)), M: PDFString.of('D:20261222120000') }),
  );
  const page = doc.getPage(0);
  const widget = context.register(context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('Imza1'), V: signature, Rect: [0, 0, 0, 0], F: 132, P: page.ref }));
  page.node.set(PDFName.of('Annots'), context.obj([widget]));
  doc.catalog.set(PDFName.of('AcroForm'), context.obj({ SigFlags: 3, Fields: [widget] }));
  let text = Buffer.from(await doc.save({ useObjectStreams: false })).toString('latin1');
  const start = text.indexOf('<' + '0'.repeat(8192) + '>');
  const end = start + 8194;
  const placeholder = /\[ 0 9999999999 9999999999 9999999999 \]/.exec(text)![0];
  text = text.replace(placeholder, `[ 0 ${start} ${end} ${text.length - end} ]`.padEnd(placeholder.length));
  const dir = await mkdtemp(path.join(os.tmpdir(), 'arac-imza-'));
  try {
    const at = (name: string) => path.join(dir, name);
    await writeFile(at('veri'), Buffer.from(text.slice(0, start) + text.slice(end), 'latin1'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '30', '-subj', '/CN=QA Test', '-keyout', at('k'), '-out', at('c')], { stdio: 'ignore' });
    execFileSync('openssl', ['smime', '-sign', '-binary', '-in', at('veri'), '-signer', at('c'), '-inkey', at('k'), '-outform', 'DER', '-out', at('imza')], { stdio: 'ignore' });
    const hex = (await readFile(at('imza'))).toString('hex').padEnd(8192, '0');
    return Buffer.from(text.slice(0, start + 1) + hex + text.slice(end - 1), 'latin1');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function photo(width: number, height: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="750"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#1d4e89"/><stop offset="1" stop-color="#f4a259"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="300" cy="300" r="180" fill="#fff"/><text x="520" y="620" font-family="Helvetica" font-size="90">ÖRNEK</text></svg>`;
  return sharp(Buffer.from(svg)).resize(width, height, { fit: 'fill' });
}

async function main() {
  const out = process.argv[2];
  if (!out) throw new Error('Kullanım: make-fixtures.ts <klasör>');
  await mkdir(out, { recursive: true });
  const save = async (name: string, make: () => Promise<Uint8Array>) => {
    try {
      const bytes = await make();
      await writeFile(path.join(out, name), bytes);
      console.log(`${name}\t${bytes.length}`);
    } catch (error) {
      console.log(`${name}\tATLANDI: ${error instanceof Error ? error.message : error}`);
    }
  };
  const plain = await makePdf({ pages: 3, lines: (n) => [`Sayfa ${n}`, ...PARAGRAPH] });

  await save('01-a4-3-sayfa.pdf', async () => plain);
  await save('02-300-sayfa.pdf', () => makePdf({ pages: 300, lines: (n) => [`Sayfa ${n}`, ...Array.from({ length: 25 }, (_, i) => PARAGRAPH[i % 3])] }));
  await save('03-karisik-boyut.pdf', mixedSizes);
  await save('04-turkce.pdf', () => makePdf({ pages: 1, lines: () => Array.from({ length: 28 }, (_, i) => `${i + 1}. ${TURKISH}`) }));
  await save('05-taranmis.pdf', scanned);
  await save('06-form.pdf', form);
  await save('07-bozuk.pdf', async () => truncate(plain));
  await save('08-sahte.pdf', async () => Buffer.from('Bu bir PDF değil, yalnızca adı .pdf olan düz metindir.'));
  await save('09-bos.pdf', async () => new Uint8Array());
  await save('10-a0.pdf', () => makePdf({ pages: 1, size: A0, lines: () => PARAGRAPH }));
  await save('11-cmyk.jpg', () => photo(1200, 900).toColourspace('cmyk').jpeg().toBuffer());
  await save('11-progressive.jpg', () => photo(1200, 900).jpeg({ progressive: true }).toBuffer());
  await save('11-seffaf.png', () => sharp({ create: { width: 400, height: 300, channels: 4, background: { r: 200, g: 30, b: 30, alpha: 0.4 } } }).png().toBuffer());
  await save('11-foto.webp', () => photo(1200, 900).webp().toBuffer());
  await save('11-50mp.jpg', () => photo(8660, 5774).jpeg({ quality: 90 }).toBuffer());
  await save('11-foto.heic', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'arac-heic-'));
    try {
      await writeFile(path.join(dir, 'a.jpg'), await photo(800, 600).jpeg().toBuffer());
      execFileSync('sips', ['-s', 'format', 'heic', path.join(dir, 'a.jpg'), '--out', path.join(dir, 'a.heic')], { stdio: 'ignore' });
      return await readFile(path.join(dir, 'a.heic'));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  await save('Müvekkil Şikayet Dilekçesi (son) #2.pdf', async () => plain);
  await save('13-parolali.pdf', () => encryptPdf(plain, { scheme: 'aes-256', user: TEST_PASSWORD, owner: `${TEST_PASSWORD}-sahip` }));
  await save('14-imzali.pdf', signed);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
