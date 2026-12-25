import { hideQuotes } from '../proofing/style';
import { lower, wordsOf, type Sentence } from './sentences';

export type Echo = { sentence: Sentence; earlier: Sentence };
export type Crowd = { paragraph: number; from: number; to: number; count: number };

const EMPTY = new Set(
  've veya ile de da ki bu şu o bir her hiç çok daha en ise için gibi kadar göre ancak fakat ama çünkü ayrıca olan olarak olduğu olduğunu olmak oldu olmuş olmuştur değil değildir var yok ne nasıl hem ya diye sonra önce üzere üzerine üzerinde tarafından tarafınca hakkında ilişkin ait aynı bütün tüm ilgili dair karşı bunu buna bunun bundan onun ona onu kendi kendisi kendisine etmek etmiştir eden edilen edilmiştir etmesi edilmesi edilmesine yapılan yapmak yapılmıştır bulunan bulunmaktadır gerekir gerekmektedir söz konusu bulunduğu yer itibaren kaldı sayılı uyarınca gereğince maddesi madde kanun kanunu kanunun'.split(' '),
);

/**
 * Türkçede sözün kökü baştadır; ilk beş harf ekli biçimleri bir araya getirmeye yeter ("bordroya", "bordrolara").
 * Son ünsüz yumuşaması geri alınır ("kitab", "kitap").
 */
export function stemOf(word: string): string {
  const root = lower(word).split(/['’]/)[0]!.replace(/[âîû]/g, (letter) => ({ â: 'a', î: 'i', û: 'u' })[letter]!).slice(0, 5);
  return root.replace(/[bcdğg]$/, (letter) => ({ b: 'p', c: 'ç', d: 't', ğ: 'k', g: 'k' })[letter]!);
}
const contentWords = (text: string) => wordsOf(text).filter((word) => word.length > 2 && !EMPTY.has(lower(word)) && !/^\p{N}/u.test(word));

/** Aynı düşünceyi başka sözlerle yineleyen cümle: içerik köklerinin çoğu önceki bir cümlede geçer. */
export function findEchoes(paragraphs: readonly string[], prose: readonly Sentence[]): Echo[] {
  const read = prose.map((sentence) => {
    const text = hideQuotes(paragraphs[sentence.paragraph]!).slice(sentence.from, sentence.to);
    return { sentence, stems: new Set(contentWords(text).map(stemOf)), numbers: wordsOf(text).filter((word) => /^\p{N}/u.test(word)).join() };
  });
  // Belgenin her yerinde geçen köklerin ("müvekkil", "davalı") ortak olması bir şey göstermez.
  const spread = new Map<string, number>();
  read.forEach(({ stems }) => stems.forEach((stem) => spread.set(stem, (spread.get(stem) ?? 0) + 1)));
  const weight = (stem: string) => Math.log(1 + prose.length / spread.get(stem)!);
  const sum = (stems: Iterable<string>) => [...stems].reduce((total, stem) => total + weight(stem), 0);
  return read.flatMap(({ sentence, stems, numbers }, at) => {
    if (stems.size < 4) return [];
    for (const earlier of read.slice(0, at)) {
      if (earlier.stems.size < 4 || earlier.numbers !== numbers) continue;
      const shared = [...stems].filter((stem) => earlier.stems.has(stem));
      const smaller = Math.min(sum(stems), sum(earlier.stems));
      const larger = Math.max(sum(stems), sum(earlier.stems));
      if (shared.length >= 4 && sum(shared) / smaller >= 0.72 && sum(shared) / larger >= 0.42) return [{ sentence, earlier: earlier.sentence }];
    }
    return [];
  });
}

const WINDOW = 28;
const CROWD = 5;

/** Birkaç satır içinde beş kez geçen söz. Hukuk terimi bilerek yinelenebilir; karar kullanıcınındır. */
export function findCrowds(paragraphs: readonly string[]): Crowd[] {
  return paragraphs.flatMap((source, paragraph) => {
    const text = hideQuotes(source);
    const places = new Map<string, Array<{ from: number; to: number; order: number }>>();
    [...text.matchAll(/\p{L}[\p{L}'’]*/gu)].forEach(({ index, 0: word }, order) => {
      if (word.length < 4 || EMPTY.has(lower(word)) || word === word.toLocaleUpperCase('tr-TR')) return;
      const stem = stemOf(word);
      places.set(stem, [...(places.get(stem) ?? []), { from: index, to: index + word.length, order }]);
    });
    return [...places.values()].flatMap((list): Crowd[] => {
      const start = list.findIndex((item, at) => (list[at + CROWD - 1]?.order ?? Infinity) - item.order <= WINDOW);
      // Tutar ve tarih sayılan yerde ("25.000 TL manevi tazminat, ...") yineleme kaçınılmazdır.
      if (start >= 0 && (text.slice(list[start]!.from, list[start + CROWD - 1]!.to).match(/\p{N}+(?:[.,/]\p{N}+)*/gu)?.length ?? 0) >= 3) return [];
      return start < 0 ? [] : [{ paragraph, from: list[start]!.from, to: list[start]!.to, count: list.filter(({ order }) => order >= list[start]!.order && order <= list[start]!.order + WINDOW).length }];
    });
  });
}
