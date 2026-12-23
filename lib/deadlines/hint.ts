import { isDay } from './engine';
import { findPreset } from './presets';

// Noblerai'den süre hesaplayıcıya yalnız tarih ve süre türü taşınır. Kaynak, kullanıcının sorusu ve belgesidir; yapay zekâ yanıtı değildir.
// Kesin olmayan bilgi boş bırakılır: yanlış tarih göstermek, tarih göstermemekten kötüdür.
export type DeadlineFacts = { dates: string[]; unclear: boolean; presets: string[] };

const months = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const dateText = new RegExp(`(?<!\\d)(\\d{1,2})(?:[./-](\\d{1,2})[./-]|\\s+(${months.join('|')})\\s+)(\\d{4})(?!\\d)`, 'gu');

export function deadlineFacts(source: string): DeadlineFacts {
  const text = source.toLocaleLowerCase('tr-TR').normalize('NFC');
  const dates = new Set<string>();
  let unclear = /(?<!\p{L})e-?\s?tebli[gğ]|elektronik\s+(?:tebli[gğ]|yolla)|(?:dün|bugün|geçen\s+hafta|\d+\s+gün\s+önce)[^.\n]{0,40}tebli[gğ]/u.test(text);
  const found = [...text.matchAll(dateText)];
  found.forEach((match, at) => {
    const month = match[2] ? Number(match[2]) : months.indexOf(match[3]) + 1;
    const day = `${match[4]}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}`;
    // Tebliğ sözcüğü tarihin hemen yanında ve arada başka tarih, cümle veya satır olmadan geçmeli.
    const previous = found[at - 1];
    const from = Math.max(previous ? previous.index + previous[0].length : 0, match.index - 40);
    const end = match.index + match[0].length;
    const before = text.slice(from, match.index).split(/[\n;]|\.\s/u).at(-1)!;
    const after = text.slice(end, Math.min(found[at + 1]?.index ?? text.length, end + 45)).split(/[\n;]|\.\s/u)[0];
    const label = /tebli[gğ][^\d]{0,30}$|tebellü[gğ][^\d]{0,30}$/u.test(before);
    const verb = /^(?:['’]?\p{L}{0,3})?\s*(?:tarihin?de|günü)?[^,\d]{0,30}(?:tebli[gğ]|tebellü[gğ])/u.test(after) && !/^\s*(?:tarihli|sayılı|günlü)/u.test(after);
    if (!label && !verb) return;
    if (isDay(day)) dates.add(day);
    else unclear = true;
  });
  if (/tebli[gğ][^.\n]{0,40}(?:yapılama|edileme|usulsüz|iade)|usulsüz\s+tebli[gğ]/u.test(text)) unclear = true;
  return { dates: [...dates], unclear, presets: presetsIn(text) };
}

function presetsIn(text: string) {
  const has = (pattern: RegExp) => pattern.test(text);
  const criminal = has(/ceza (?:mahkeme|dava|yargı)|sanık|beraat|mahk[uû]miyet|cmk/u);
  const civil = has(/hukuk (?:mahkeme|dava|yargı)|iş mahkemesi|aile mahkemesi|tüketici mahkemesi|ticaret mahkemesi|hmk/u);
  const list: string[] = [];
  if (has(/cevap (?:dilekçe|süre)|davaya cevap/u)) list.push(has(/basit yargılama/u) ? 'cevap-basit' : 'cevap');
  for (const [word, civilId, criminalId] of [[/istinaf/u, 'istinaf', 'ceza-istinaf'], [/temyiz/u, 'temyiz', 'ceza-temyiz']] as const)
    if (has(word)) list.push(...(criminal === civil ? [civilId, criminalId] : [criminal ? criminalId : civilId]));
  if (has(/ödeme emri/u)) list.push(...(has(/kambiyo/u) ? ['kambiyo'] : has(/ilamsız/u) ? ['odeme-emri'] : ['odeme-emri', 'kambiyo']));
  if (has(/idari para cezası/u)) list.push('para-cezasi');
  if (has(/iptal davası/u) && has(/idare mahkemesi|idari işlem/u)) list.push('iptal');
  if (has(/vergi mahkemesi/u)) list.push('vergi');
  return list;
}

/** Tarih ve tür yalnız tek ve kesinse döner. İlk kaynak sorudur; tür orada belliyse belgeye bakılmaz. */
export function deadlineHint(sources: (DeadlineFacts | undefined)[], today: string) {
  const facts = sources.filter((item): item is DeadlineFacts => !!item);
  const dates = [...new Set(facts.flatMap((item) => item.dates))];
  const date = dates.length === 1 && !facts.some((item) => item.unclear) && dates[0] <= today ? dates[0] : undefined;
  const presets = facts.find((item) => item.presets.length)?.presets ?? [];
  return { date, preset: presets.length === 1 ? presets[0] : undefined };
}
export function calculatorUrl({ date, preset }: { date?: string; preset?: string }) {
  const query = new URLSearchParams();
  if (date && isDay(date)) query.set('tarih', date);
  if (preset && findPreset(preset)) query.set('tur', preset);
  return '/tools/sure-hesaplayici' + (query.size ? '?' + query : '');
}
