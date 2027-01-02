import { commonWord, firstNames, fold, homographs, lowerSame, placeNames, softNames, surnames, termNames } from './names';
import { known, placeBeforeCourt } from './phrases';
import { roleWords } from './roles';

/**
 * "ANKARA KAYMAKAMLIĞI" ve "Bilirkişi Raporuna İtiraz" gibi art arda büyük harfli genel ifadeler.
 * Bütün sözcükler bilinen kurum, yer, terim veya gündelik sözcük olmalıdır. Ad ya da soyadı olabilen
 * veya tanınmayan tek sözcük bile varsa ifade genel sayılmaz; sunucu onu eskisi gibi ad kabul eder.
 */
const institution =
  /^(?:subesi|mahkemesi|mudurlugu|dairesi|noterligi|belediyesi|universitesi|hastanesi|lisesi|ilkokulu|ortaokulu|kaymakamligi|valiligi|barosu|adliyesi|havalimani|limani|bankasi|bassavciligi|savciligi|baskanligi|bakanligi|kurumu|kurulu|odasi)(?:n[iae]n?|nd[ae]n?|yl[ae])?$/;
/** Herkesin bildiği bankalar kişisel bilgi değildir; gizlenirse yapay zekâ karşı tarafın banka olduğunu da bilemez. */
export const publicBank =
  /(?<!\p{L})(?:t\.?c\.? ?|türkiye |t\. ?)?(?:ziraat|iş|halk|garanti(?: bbva)?|yapı(?: ve)? kredi|şeker|merkez|(?:kuveyt türk|ziraat|vakıf|emlak) katılım) bankası(?!\p{L})|(?<!\p{L})(?:ak|vakıf|deniz)bank(?!\p{L})/gu;
const role = new RegExp('^(?:av|avukat|sayin|bay|bayan|' + roleWords.replace(/ /g, '|') + ')(?:l[ae]r)?(?:n?[iu]n|y?[iuae]|n?[iu])?$');
const place = (word: string) => placeNames.has(word) || placeNames.has(word.replace(/(?:n?[dt][ae]n?|n?in|y?[ae]|li|lu)$/, ''));
const listed = (word: string) => firstNames.has(word) || softNames.has(word) || surnames.has(word) || termNames.has(word) || homographs.has(word);
const suffix = /(?:l[ae]r)?(?:[iu]m|[iu]n|s[iu])?(?:n?[iu]n|n?d[ae]n?|n?t[ae]n?|y?[iuae]|n[iuae]|l[ae]|yl[ae])?$/;
/** Ekli yazımıyla da ad olabilen sözcük: "yılmaza", "adaletin". */
const nameLike = (word: string) => {
  if (listed(word)) return true;
  for (let cut = word.length - 1; cut > 2 && word.length - cut < 6; cut--) if ((firstNames.has(word.slice(0, cut)) || surnames.has(word.slice(0, cut))) && suffix.exec(word.slice(cut))?.index === 0) return true;
  return false;
};
// Kişi adı olarak pek görülmeyen hukuk terimleri. Yanında ad olamayacak başka bir sözcük varsa ("Karar Tarihi") geneldir.
const plainTerms = new Set('dava karar esas talep takip konu taraf ek madde teslim senet kayit hukum hukmu usul olay tarih sonuc tanik kefil kiraci satici alici isci delil ihtar kira'.split(' '));
export type Word = { start: number; end: number; safe: boolean };
/** İfadedeki sözcükler; safe: kişi adı olamayacağı bilinen sözcük. */
export function genericWords(run: string): Word[] {
  const view = lowerSame(run);
  // Birden çok sözcüklü bilinen terim ("aile mahkemesi") içindeki sözcükler birlikte değerlendirilir.
  const terms: [number, number, boolean][] = [];
  for (const match of view.matchAll(known)) terms.push([match.index, match.index + match[0].length, false]);
  for (const match of view.matchAll(placeBeforeCourt)) terms.push([match.index, match.index + match[0].length, true]);
  for (const match of view.matchAll(publicBank)) terms.push([match.index, match.index + match[0].length, true]);
  const words = Array.from(run.matchAll(/[\p{L}\d]+/gu), (match) => ({ start: match.index, end: match.index + match[0].length, f: fold(match[0]), raw: match[0] }));
  const judged = words.map(({ start, end, f, raw }, i) => {
    const next = words[i + 1];
    const inside = (kind: boolean) => terms.some(([from, to, court]) => court === kind && from <= start && end <= to && (kind || from < start || end < to));
    const single = terms.some(([from, to, court]) => !court && from === start && to === end);
    const term = inside(false) && !(place(f) && nameLike(f));
    const safe =
      /^\d+$/.test(raw) || inside(true) || term ||
      (place(f) && !!next && institution.test(next.f)) ||
      (!nameLike(f) && (single || institution.test(f) || place(f) || commonWord(f) || /^(?:tl|try|tc|tbk|tmk|ttk|tck|hmk|cmk|iik|iyuk|kdv|sgk|ve|veya|ile|no|say[iı]l[iı]|[ivx]{1,4})$/.test(f)));
    return { start, end, safe, f };
  });
  // Yalnız taraf sıfatı ("Davacı Talep") yeterli dayanak sayılmaz.
  const backed = judged.some((word) => word.safe && !plainTerms.has(word.f) && !role.test(word.f)) && judged.every((word) => word.safe || plainTerms.has(word.f));
  return judged.map(({ start, end, safe, f }) => ({ start, end, safe: safe || (backed && plainTerms.has(f)) }));
}
export const generic = (run: string) => {
  const words = genericWords(run);
  return words.length > 0 && words.every((word) => word.safe);
};
