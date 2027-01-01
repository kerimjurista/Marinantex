import { cites } from '@/lib/mevzuat/cite';
import type { Turn } from './context';
import { writingTask } from './context';

/** "Müvekkile anlat" düğmesinin gönderdiği sabit soru; geçmişte de bu metinden tanınır. "müvekkil" sözcüğünü maskeleme ve sunucu denetimi reddettiği için geçmez. */
export const plainQuestion = 'Bu yanıtı hukuk terimi kullanmadan, kısa ve sade dille anlat.';
export const plainLabel = 'Müvekkile anlat';
export const plainCost = 'Müvekkile anlat · 1 soru hakkı kullanır';
export const isPlain = (question: string) => question.trim() === plainQuestion;

const petitions = ['petition', 'objection', 'response'];
const petitionHeading = /^[\s#>*_]*(?:AÇIKLAMALAR|SONUÇ VE (?:TALEP|İSTEM)|HUKUKİ SEBEPLER)/mu;
/** Dilekçe taslağında ve zaten sadeleştirilmiş yanıtta düğme görünmez. */
export function canExplain(turn: Pick<Turn, 'question' | 'answer' | 'mode' | 'state'>) {
  if (turn.state !== 'done' || !turn.answer.trim() || isPlain(turn.question)) return false;
  return !petitions.includes(writingTask(turn.question, turn.mode, true)) && !petitionHeading.test(turn.answer);
}

const small: Record<string, number> = { bir: 1, iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10, yirmi: 20, otuz: 30, kırk: 40, elli: 50, altmış: 60, yetmiş: 70, seksen: 80, doksan: 90, yüz: 100 };
const tens = 'on|yirmi|otuz|kırk|elli|altmış|yetmiş|seksen|doksan';
const ones = 'bir|iki|üç|dört|beş|altı|yedi|sekiz|dokuz';
const words = '(?:(?:yüz\\s?)?(?:(?:' + tens + ')\\s?(?:' + ones + ')|' + tens + '|' + ones + ')|yüz)';
const amount = '(?:\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:,\\d+)?|' + words + ')';
// "7 (yedi) gün" yazımında ayraç içi aynı sayının tekrarıdır.
const again = '\\s*(?:\\([^()\\d]{2,24}\\)\\s*)?';
const month = 'ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık';
const ending = '(?:y?[ıiuüae]|n?[ıiuü]n|[dt][ae]n?|[dt][ıiuü]r|l[ıiuü]k(?:t[ıiuü]r)?|s[ıi]|(?:s?[ıiuü])n(?:[ae]|d[ae]n?)|l[ae]r)?';
const figure = () =>
  new RegExp(
    '(?<![\\p{L}\\d.,/])(?:' +
      '(?<date>\\d{1,2}[./]\\d{1,2}[./]\\d{4}|\\d{1,2}\\s+(?:' + month + ')(?:\\s+\\d{4})?)' +
      '|(?:%|yüzde)\\s?(?<rate>\\d+(?:[.,]\\d+)?|' + words + ')' +
      '|(?<money>' + amount + ')' + again + '(?<scale>bin|milyon|milyar)?\\s?(?:tl|₺|türk lirası|lira|euro|avro|dolar|usd|eur)' +
      '|(?:(?<from>\\d+|' + words + ')\\s?(?:-|–|ila|ile|veya)\\s?)?(?<count>\\d+|' + words + ')' + again + '(?<unit>iş günü|gün|hafta|ay|yıl|saat)' + ending + '(?!\\p{L}))',
    'gu',
  );
const scales: Record<string, number> = { bin: 1e3, milyon: 1e6, milyar: 1e9 };
function value(text: string) {
  const parts = text.trim().split(/\s+/).flatMap((part) => (small[part] ? [part] : (new RegExp('^(' + tens + ')(' + ones + ')$', 'u').exec(part)?.slice(1) ?? [part])));
  return parts.every((part) => small[part]) ? parts.reduce((sum, part) => sum + small[part], 0) : Number(text.replace(/\.(?=\d{3})/g, '').replace(',', '.'));
}
type Figure = { key: string; shown: string };
/** Süre, tarih, tutar ve oranlar; "yedi gün" ile "7 gün", "40 bin TL" ile "40.000 TL" aynı sayılır. */
export function figures(text: string): Figure[] {
  const found = new Map<string, string>();
  const add = (key: string, shown: string) => found.has(key) || found.set(key, shown.trim());
  for (const match of text.replace(/[*_]/g, '').toLocaleLowerCase('tr-TR').matchAll(figure())) {
    const { date, rate, money, scale, from, count, unit } = match.groups!;
    if (date) add('tarih:' + date.replace(/\//g, '.').replace(/\s+/g, ' ').replace(/(?<!\d)0(?=\d)/g, ''), match[0]);
    else if (rate) add('oran:' + value(rate), match[0]);
    else if (money) add('tutar:' + value(money) * (scales[scale] ?? 1), match[0]);
    else {
      if (from) add(unit + ':' + value(from), from + ' ' + unit);
      add(unit + ':' + value(count), count + ' ' + unit);
    }
  }
  return [...found].map(([key, shown]) => ({ key, shown }));
}
// Sonuç garantisi veren ifadeler; "kesin süre", "kesin hüküm" gibi terimler bunun dışındadır.
const promise =
  /(?:kesinlikle|mutlaka|garanti|şüphesiz|muhakkak|yüzde yüz)\P{L}(?:[^.!?\n]{0,60})(?:kazan|kabul edil|sonuçlan|al(?:ır|acak)s|haklı çık|lehinize|beraat|öden(?:ir|ecek))|(?:davayı|davanızı) kazan(?:ır|acak)s[ıi]n[ıi]z|sonuç garanti|garanti ed(?:er|iyor)/u;
const sentences = (line: string) => line.split(/(?<=[.!?])\s+(?=[\p{Lu}[“"])/u);

/**
 * Sadeleştirilmiş yanıtı asıl yanıtla karşılaştırır: asılda olmayan süre, tutar, tarih, oran veya madde
 * taşıyan cümle ile sonuç vaadi çıkarılır; atlanan süre ve tutarlar sonda ayrıca yazılır.
 * Geriye anlatım kalmazsa boş metin döner.
 */
export function keepFacts(source: string, answer: string): string {
  const known = new Set(figures(source).map((item) => item.key));
  const laws = new Set(cites(source).map((item) => item.no + ':' + item.article));
  const kept = answer
    .split('\n')
    .map((line) => {
      const own = sentences(line).filter(
        (part) =>
          figures(part).every((item) => known.has(item.key)) &&
          cites(part).every((item) => laws.has(item.no + ':' + item.article)) &&
          !promise.test(part.toLocaleLowerCase('tr-TR')),
      );
      const text = own.join(' ').trim();
      return /^\s*(?:[-*•]|\d+[.)])?\s*$/.test(text) ? '' : text;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!kept) return '';
  const shown = new Set(figures(kept).map((item) => item.key));
  const missing = figures(source).filter((item) => !shown.has(item.key));
  return missing.length ? kept + '\n\nAsıl yanıtta geçen diğer süre, tarih ve tutarlar: ' + missing.map((item) => item.shown).join(', ') + '. Ayrıntısı için asıl yanıta bakın.' : kept;
}
