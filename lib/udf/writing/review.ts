import { lower } from './sentences';

/** Yapay zekânın gösterdiği yer. `quote` metinde aynen geçer; `replacement` boşsa söz çıkarılır, `null` ise öneri yoktur. */
export type Finding = { title: string; quote: string; why: string; replacement: string | null };
export type Review = { summary: string | null; findings: Finding[]; /** Alıntısı metinde bulunamadığı için gösterilmeyenler. */ dropped: number };

/** Bir istekte gönderilen en uzun bölüm. 2.200 harf 40 saniyeye yakın sürdü, 3.700 harf 45 saniyede bitmedi; sunucu 60 saniyede keser. */
export const MAX_REVIEW = 2500;

const TITLES: Array<[prefix: string, title: string]> = [
  ['sert', 'Sert veya alaycı söz'],
  ['belirsiz', 'Belirsiz veya dayanaksız'],
  ['konuş', 'Konuşma dili'],
  ['konus', 'Konuşma dili'],
  ['tekrar', 'Aynı düşünce iki kez'],
  ['uyum', 'Kişi uyumsuzluğu'],
  ['anlat', 'Anlatım bozukluğu'],
];

const quoteMarks = (text: string) => text.replace(/[“”„"«»]/g, '"').replace(/[’‘`]/g, "'").replace(/[\u00a0\s]/g, ' ');
/** Tırnak biçimi ve boşluk türü değişmiş olsa da alıntıyı metinde bulur; uzunluk değişmediği için yer aynıdır. */
export function findQuote(text: string, quote: string): number {
  const [source, wanted] = [quoteMarks(text), quoteMarks(quote)];
  const exact = source.indexOf(wanted);
  if (exact >= 0) return exact;
  // Türkçe küçük harfe çevirme uzunluğu değiştirmez.
  return lower(source).indexOf(lower(wanted));
}
const strip = (text: string) => text.trim().replace(/^["“”'‘’«]+(.*?)["“”'‘’»]+$/u, '$1').replace(/^(?:\.{3}|…)\s*|\s*(?:\.{3}|…)$/gu, '').trim();
const numbers = (text: string) => text.match(/\p{N}+/gu) ?? [];

/** Modelin satırlarını okur. Metinde aynen geçmeyen alıntı, yinelenen yer ve sayı uyduran veya düşüren öneri gösterilmez. */
export function parseReview(answer: string, text: string): Review {
  let summary: string | null = null;
  let dropped = 0;
  const findings: Finding[] = [];
  const taken: Array<{ from: number; to: number }> = [];
  for (const line of answer.split('\n')) {
    const cells = line.replace(/^[\s|*-]+|[\s|]+$/g, '').split(/\s*\|\s*/);
    const kind = lower(cells[0] ?? '').replace(/[^\p{L}]/gu, '');
    if (kind.startsWith('özet')) {
      summary = cells.slice(1).join(' ').trim() || null;
      continue;
    }
    // Özet satırının başındaki sözü bazen yazmaz.
    if (summary === null && !findings.length && cells.length === 1 && cells[0]!.length > 40) {
      summary = cells[0]!;
      continue;
    }
    const title = TITLES.find(([prefix]) => kind.startsWith(prefix))?.[1];
    if (!title || cells.length < 2) continue;
    const quote = strip(cells[1]!);
    const from = quote.length < 2 ? -1 : findQuote(text, quote);
    if (from < 0 || text.slice(from, from + quote.length).includes('\n')) {
      dropped += 1;
      continue;
    }
    // Tarihi veya tutarı yazılı söz belirsiz değildir; model geçmiş bir tarihi "gelecekte" sanabiliyor.
    if (kind.startsWith('belirsiz') && /\p{N}/u.test(quote)) continue;
    const place = { from, to: from + quote.length };
    if (taken.some((other) => place.from < other.to && other.from < place.to)) continue;
    taken.push(place);
    const plain = strip(cells[3] ?? '');
    const advice = text.includes('“') ? plain.replace(/"([^"]*)"/g, '“$1”') : plain;
    const changesNumbers = numbers(advice).some((number) => !text.includes(number)) || numbers(quote).some((number) => !advice.includes(number));
    const remove = /^(?:sil|çıkar|çıkarın)\.?$/u.test(lower(advice));
    findings.push({
      title,
      quote: text.slice(place.from, place.to),
      why: strip(cells[2] ?? ''),
      replacement: remove ? '' : !advice || advice === '-' || changesNumbers || quoteMarks(advice) === quoteMarks(quote) ? null : advice,
    });
  }
  return { summary, findings, dropped };
}

/** Silinen sözün bıraktığı çift boşluk da gider. */
export function removal(text: string, from: number, to: number): { from: number; to: number } {
  if (/\s/.test(text[to] ?? ' ') && (from === 0 || /\s/.test(text[from - 1]!))) return text[to] ? { from, to: to + 1 } : { from: Math.max(0, from - 1), to };
  return { from, to };
}

/** Belgeyi, her biri bir istekte gönderilebilecek bölümlere ayırır; paragraflar bütün kalır. */
export function reviewParts(paragraphs: readonly string[]): string[] {
  const parts: string[] = [];
  for (const paragraph of paragraphs) {
    const text = paragraph.trim();
    if (!text) continue;
    const last = parts.at(-1);
    if (last !== undefined && last.length + text.length + 1 <= MAX_REVIEW) parts[parts.length - 1] = `${last}\n${text}`;
    // Tek başına sınırı aşan paragraf cümle sonundan bölünür.
    else if (text.length <= MAX_REVIEW) parts.push(text);
    else {
      let rest = text;
      while (rest.length > MAX_REVIEW) {
        const cut = Math.max(rest.lastIndexOf('. ', MAX_REVIEW - 1) + 1, 0) || MAX_REVIEW;
        parts.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
      }
      if (rest) parts.push(rest);
    }
  }
  return parts;
}
