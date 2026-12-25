import { todayKey } from '@/lib/date';
import { dayFromName, documentKind, OTHER_KIND, validDay, type DocumentKind } from './case-document-list';

/** Belgenin kendisinden okunan tarih ve tür. Bulunamayan alan null kalır, tahmin yazılmaz. */
export type DocumentFacts = { date: string | null; kind: DocumentKind | null };

const NOTHING: DocumentFacts = { date: null, kind: null };
const TIME_LIMIT = 45_000;
const lower = (text: string) => text.normalize('NFC').toLocaleLowerCase('tr').replace(/\s+/g, ' ');
const DATE = String.raw`(\d{1,2})\s?[./-]\s?(\d{1,2})\s?[./-]\s?(\d{4})`;

const past = (day: string | null) => (day && day <= todayKey() ? day : null);
const toDay = (match: RegExpExecArray | null) =>
  match ? past(validDay(`${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`)) : null;

/** Önce "Karar tarihi:" gibi adı konmuş tarih, yoksa belgenin sonunda tek başına duran tarih satırı. */
export function dayFromText(text: string): string | null {
  const flat = lower(text);
  for (const label of ['karar', 'duru[şs]ma', 'celse', 'rapor', 'tutanak', 'tensip', 'evrak', 'belge', 'd[üu]zenle(?:n)?me', 'tebli[ğg]', 's[öo]zle[şs]me']) {
    const day = toDay(new RegExp(`(?<![\\p{L}])${label} tarihi ?:? ?${DATE}(?!\\d)`, 'u').exec(flat));
    if (day) return day;
  }
  const lines = text.split(/\n/).map((line) => line.trim()).filter(Boolean).slice(-15).reverse();
  for (const line of lines) {
    // "İstanbul, 05.03.2026" veya yalnız "05/03/2026".
    const day = toDay(new RegExp(`^(?:tarih ?: ?|[\\p{L}]{2,20},? )?${DATE}\\.?$`, 'iu').exec(line));
    if (day) return day;
  }
  return null;
}

const TITLES: Array<[DocumentKind, RegExp, number]> = [
  ['Tebligat ve yazışma', /tebli[ğg] mazbatas|tebligat par[çc]as|ihtarname/, 500],
  ['Rapor', /(bilirki[şs]i|ke[şs]if|ekspertiz|uzman)( ek| heyeti| k[öo]k)? raporu(?!na|nun|nda)/, 500],
  ['Karar', /gerek[çc]eli karar|t[üu]rk milleti ad[ıi]na|tensip (zapt|tutana|karar)|ara karar[ıi]? ?:/, 1500],
  ['Tutanak', /tutana[ğg][ıi](?!na|n[ıi]n)/, 600],
  ['Dilekçe', /(mahkemesi|ba[şs]kanl[ıi][ğg][ıi]|savc[ıi]l[ıi][ğg][ıi]|m[üu]d[üu]rl[üu][ğg][üu]|hakimli[ğg]i|hâkimli[ğg]i) ?['’]?n[ea](?!\p{L})/u, 700],
  ['Sözleşme', /s[öo]zle[şs]mesi|protokol[üu]?/, 300],
  ['Tebligat ve yazışma', /m[üu]zekkere|ilgi ?: /, 900],
  ['Delil ve ek', /fatura (no|tarihi)|e-fatura|e-ar[şs]iv|makbuz|dekont|vek[aâ]letname/, 900],
];
export function kindFromText(text: string): DocumentKind | null {
  const flat = lower(text);
  return TITLES.find(([, pattern, reach]) => pattern.test(flat.slice(0, reach)))?.[0] ?? null;
}

/** İmzalı PDF'deki imza zamanı; birden çok imzada en geç olanı. PDF'nin oluşturulma günü belge tarihi sayılmaz. */
export function dayFromPdfSignature(bytes: Uint8Array): string | null {
  const raw = new TextDecoder('latin1').decode(bytes);
  if (!raw.includes('/ByteRange')) return null;
  const days: string[] = [];
  for (const match of raw.matchAll(/\/M\s*\(D:(\d{14})(?:([+\-Z])(\d\d)?'?(\d\d)?)?/g)) {
    // Not ve form alanlarında da /M bulunur; yalnız imza sözlüğündeki alınır.
    const start = raw.lastIndexOf('obj', match.index);
    const end = raw.indexOf('endobj', match.index);
    if (start < 0 || end < 0 || !raw.slice(start, end).includes('/ByteRange')) continue;
    const [, stamp, sign, hours = '00', minutes = '00'] = match;
    const zone = sign === '+' || sign === '-' ? `${sign}${hours}:${minutes}` : sign === 'Z' ? 'Z' : '+03:00';
    const day = past(todayKey(new Date(stamp.replace(/^(....)(..)(..)(..)(..)(..)$/, '$1-$2-$3T$4:$5:$6') + zone)) || null);
    if (day) days.push(day);
  }
  return days.sort().at(-1) ?? null;
}

/** Fotoğraf makinesinin yazdığı çekim günü. */
export function dayFromPhoto(bytes: Uint8Array): string | null {
  const raw = new TextDecoder('latin1').decode(bytes.subarray(0, 128 * 1024));
  if (!raw.includes('Exif')) return null;
  const match = /(\d{4}):(\d\d):(\d\d) \d\d:\d\d:\d\d/.exec(raw);
  return match ? past(validDay(`${match[1]}-${match[2]}-${match[3]}`)) : null;
}

/** İlk ve son sayfanın metni; ilk sayfa taranmışsa yazısı bu cihazda tanınır. */
async function pdfText(file: File): Promise<string> {
  const { openPdfPreview } = await import('@/lib/arac-sihirbazi/pdfjs-loader');
  const preview = openPdfPreview(file);
  try {
    const doc = await preview.promise;
    const read = async (number: number) => {
      const { items } = await (await doc.getPage(number)).getTextContent();
      return items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join('');
    };
    const first = await read(1);
    if (first.trim()) return doc.numPages > 1 ? `${first}\n${await read(doc.numPages)}` : first;
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 1.6 });
    if (viewport.width * viewport.height > 10_000_000) return '';
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, viewport }).promise;
    const { createTurkishOcr } = await import('@/lib/hukuk-ai/files');
    const worker = await createTurkishOcr();
    try {
      const { data } = await worker.recognize(canvas);
      return data.confidence < 45 ? '' : data.text;
    } finally {
      await worker.terminate();
    }
  } finally {
    preview.close();
  }
}

async function inspect(file: File, needDate: boolean, needKind: boolean): Promise<DocumentFacts> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let date: string | null = null;
  if (/\.udf$/i.test(file.name)) {
    const { readUdfSignatures } = await import('@/apps/web/lib/editor/udf/readSignatures');
    const days = (await readUdfSignatures(bytes)).flatMap(({ signedAt }) => past(signedAt && todayKey(signedAt)) ?? []);
    date = days.sort().at(-1) ?? null;
  } else if (/\.pdf$/i.test(file.name)) date = dayFromPdfSignature(bytes);
  else if (/\.jpe?g$/i.test(file.name)) date = dayFromPhoto(bytes);
  if ((date || !needDate) && !needKind) return { date, kind: null };
  let text = '';
  try {
    text = /\.pdf$/i.test(file.name) ? await pdfText(file) : await (await import('@/lib/hukuk-ai/files')).extractRaw(file);
  } catch {
    // Metni okunamayan belgede imzadan gelen tarih yine kullanılır.
  }
  return { date: date ?? dayFromText(text), kind: kindFromText(text) };
}

/** Belgeyi bu cihazda okur, hiçbir yere göndermez. Adından anlaşılan belge açılmaz; okuma uzarsa boş döner. */
export async function readDocumentFacts(file: File): Promise<DocumentFacts> {
  const needDate = !dayFromName(file.name);
  const needKind = documentKind(file.name) === OTHER_KIND;
  if ((!needDate && !needKind) || /\.xlsx$/i.test(file.name)) return NOTHING;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      inspect(file, needDate, needKind),
      new Promise<DocumentFacts>((resolve) => {
        timer = setTimeout(() => resolve(NOTHING), TIME_LIMIT);
      }),
    ]);
  } catch {
    return NOTHING;
  } finally {
    clearTimeout(timer);
  }
}
