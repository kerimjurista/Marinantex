import { hideQuotes } from '../proofing/style';
import { maskProtected } from '../proofing/punctuation';
import { findIdioms, type Idioms } from './idioms';
import { HEARSAY, matchPatterns, type PatternKind } from './patterns';
import { findCrowds, findEchoes } from './repeats';
import { isProse, lower, readSentences, wordsOf, type Sentence } from './sentences';

/** Metnin kime yazıldığı; uzun cümle sınırını ve açıklanacak hukuk terimlerini değiştirir. */
export type Reader = 'court' | 'client';
export type HintKind = PatternKind | 'idiom' | 'long' | 'echo' | 'person' | 'crowd' | 'repeat' | 'block' | 'jargon';
/** `other` yinelenen düşüncenin ilk geçtiği yerdir. */
export type Hint = { kind: HintKind; paragraph: number; from: number; to: number; advice?: string; fix?: string; other?: { paragraph: number; from: number; to: number } };
export type Ease = 'veryEasy' | 'easy' | 'medium' | 'hard' | 'veryHard';
export type WritingStats = {
  words: number;
  sentences: number;
  /** Düz cümlelerin ortalama sözcük sayısı; düz cümle yoksa `null`. */
  average: number | null;
  longest: number;
  readMinutes: number;
  speakMinutes: number;
  /** Ateşman okunabilirliği; kısa metinde `null`. */
  ease: Ease | null;
};

/** Mahkeme yazısında cümle doğal olarak uzundur; müvekkil yazısında erken uyarılır. */
export const LONG: Record<Reader, number> = { court: 50, client: 25 };
const MIN_WORDS = 60;
const READ_SPEED = 200;
const SPEAK_SPEED = 130;

export const HINTS: Record<HintKind, { title: string; why: string }> = {
  harsh: { title: 'Sert veya alaycı söz', why: 'Karşı tarafı küçük düşürebilir ve dikkati delilden uzaklaştırır. Ölçülü bir söz seçin.' },
  unsure: { title: 'Kararsız söz', why: 'Eminseniz çıkarın. Emin değilseniz dayanağını yazın.' },
  chatty: { title: 'Konuşma dili', why: 'Resmî yazıya uymaz.' },
  vague: { title: 'Belirsiz bilgi', why: 'Okuyan “ne zaman, ne kadar, kim?” diye sorar. Cümlede tarih, tutar veya ad yok.' },
  idiom: { title: 'Mecazlı söz, deyim', why: 'Mahkeme yazısında düz anlatım daha açıktır. Ne olduğunu doğrudan yazın.' },
  echo: { title: 'Aynı düşünce iki kez', why: 'Bu cümle daha önce söyleneni başka sözlerle yineliyor olabilir.' },
  person: { title: 'Kişi uyumsuzluğu', why: 'Metnin çoğu başka bir kişiyle veya hitapla yazılmış.' },
  crowd: { title: 'Sık yinelenen söz', why: 'Birkaç satır içinde çok kez geçiyor. Terimse bırakın, değilse yerine “bu” veya eş anlamlısını yazın.' },
  block: { title: 'Uzun paragraf', why: 'Konu değişen yerden bölünürse aranan bilgi daha kolay bulunur.' },
  long: { title: 'Uzun cümle', why: 'Bölünürse daha kolay okunur.' },
  repeat: { title: 'Yinelenen başlangıç', why: 'Art arda gelen üç veya daha çok cümle aynı sözle başlıyor.' },
  jargon: { title: 'Müvekkilin bilmeyebileceği terim', why: 'Yanına kısa açıklamasını yazabilirsiniz.' },
};

type Word = [pattern: string, advice: string];
const START = '(?<![\\p{L}\\p{N}])';
const END = '(?!\\p{L})';
const terms = (list: Word[]) => list.map(([pattern, advice]) => ({ advice, pattern: new RegExp(`${START}(?:${pattern.replaceAll(' ', '[ \\u00a0]+')})${END}`, 'gu') }));

const JARGON = terms([
  ['temerrü(?:t|d)\\p{L}*', 'ödemede gecikme'],
  ['mütemerrit\\p{L}*|mütemerrid\\p{L}*', 'borcunu zamanında ödemeyen'],
  ['muacce(?:l|liyet)\\p{L}*', 'ödeme günü gelmiş'],
  ['müteselsil\\p{L}*', 'her biri borcun tamamından sorumlu'],
  ['derdest\\p{L}*', 'görülmekte olan'],
  ['müddeabih\\p{L}*', 'dava değeri'],
  ['ihtiyati hac[iz]\\p{L}*', 'alacak için mala geçici olarak el konması'],
  ['ihtiyati tedbir\\p{L}*', 'dava bitene kadar geçici koruma'],
  ['feragat\\p{L}*', 'talepten vazgeçme'],
  ['ıslah(?! ev)\\p{L}*', 'dilekçede değişiklik yapma'],
  ['istinaf\\p{L}*', 'kararın bölge mahkemesinde yeniden incelenmesi'],
  ['temyiz\\p{L}*', 'kararın bir üst mahkemede hukuka uygunluk yönünden incelenmesi'],
  ['izale-?i ?şuyu\\p{L}*', 'ortaklığın giderilmesi'],
  ['mecur\\p{L}*', 'kiralanan yer'],
  ['muvazaa\\p{L}*', 'danışıklı işlem'],
  ['tenkis\\p{L}*', 'saklı payı aşan kazandırmanın indirilmesi'],
  ['zilyet\\p{L}*|zilyed\\p{L}*', 'malı fiilen elinde bulunduran'],
  ['mütalaa\\p{L}*', 'görüş'],
  ["re['’]?sen", 'kendiliğinden'],
  ['rücu\\p{L}*', 'ödenen paranın asıl sorumludan istenmesi'],
  ['zamanaşım\\p{L}*', 'talep için kanundaki sürenin geçmesi'],
  ['hak düşürücü süre\\p{L}*', 'geçince hakkın sona erdiği süre'],
  ['karşı vek[aâ]let\\p{L}*', 'karşı tarafın avukatı için ödenen ücret'],
]);

/** Yinelenmesi göze batmayan başlangıçlar. */
const PLAIN_STARTS = new Set(['bu', 'bir', 'her', 'o', 'icra', 'türk', 'yargıtay', 'madde']);
const firstWord = (text: string) => lower(/^[^\p{L}]*(\p{L}+)/u.exec(text)?.[1] ?? '');

function readRepeats(paragraphs: readonly string[], sentences: readonly Sentence[]): Hint[] {
  const found: Hint[] = [];
  let run: Sentence[] = [];
  let word = '';
  const close = () => {
    if (run.length >= 3 && !PLAIN_STARTS.has(word)) for (const { paragraph, from, to } of run) {
      const start = from + lower(paragraphs[paragraph]!.slice(from, to)).indexOf(word);
      found.push({ kind: 'repeat', paragraph, from: start, to: start + word.length });
    }
  };
  for (const sentence of sentences) {
    const next = firstWord(paragraphs[sentence.paragraph]!.slice(sentence.from, sentence.to));
    if (next !== word || !next) {
      close();
      run = [];
      word = next;
    }
    run.push(sentence);
  }
  close();
  return found;
}

const LONG_BLOCK = 170;

/** Talebin ve hitabın kişisi; azınlıkta kalan yerler gösterilir. */
const PERSONS: Array<Array<{ name: string; pattern: RegExp }>> = [
  [
    { name: '“ederim” yerine “ederiz”', pattern: /(?<!\p{L})(?:talep|arz|beyan|iddia|kabul|rica|itiraz)\p{L}*[ \u00a0]+(?:ve[ \u00a0]+\p{L}+[ \u00a0]+)?ed(?:erim|iyorum)(?!\p{L})|(?<!\p{L})(?:istiyorum|dilerim|isterim|sunarım)(?!\p{L})/gu },
    { name: '“ederiz” yerine “ederim”', pattern: /(?<!\p{L})(?:talep|arz|beyan|iddia|kabul|rica|itiraz)\p{L}*[ \u00a0]+(?:ve[ \u00a0]+\p{L}+[ \u00a0]+)?ed(?:eriz|iyoruz)(?!\p{L})|(?<!\p{L})(?:istiyoruz|dileriz|isteriz|sunarız)(?!\p{L})/gu },
  ],
  [
    { name: 'metnin çoğunda “siz” deniyor', pattern: /(?<!\p{L})(?:sen|senin|sana|seni|senden|seninle)(?!\p{L})|(?<!\p{L})\p{L}{2,}(?:[ıiuü]yorsun|[ae]c[ae]ksın|m[ae]l[ıi]sın|s[ae]yd[ıi]n|[ıiuüae]rs[ae]n|m[ae]zs[ae]n|m[ıiuü]şs[ıiuü]n)(?!\p{L})/gu },
    { name: 'metnin çoğunda “sen” deniyor', pattern: /(?<!\p{L})(?:siz|sizin|size|sizi|sizden|sizinle|tarafınıza|tarafınızca|tarafınızdan)(?!\p{L})|(?<!\p{L})\p{L}{2,}(?:s[ıiuü]n[ıiuü]z|d[ıiuü]ğ[ıiuü]n[ıiuü]z|[ıi]n[ıi]z|m[ae]zs[ae]n[ıi]z)(?!\p{L})/gu },
  ],
];

function readPersons(texts: readonly string[]): Hint[] {
  return PERSONS.flatMap((sides) => {
    const found = sides.map(({ name, pattern }) => texts.flatMap((text, paragraph) => [...text.matchAll(pattern)].map(({ index, 0: part }): Hint => ({ kind: 'person', paragraph, from: index, to: index + part.length, advice: name }))));
    const [first, second] = found as [Hint[], Hint[]];
    if (!first.length || !second.length) return [];
    if (first.length !== second.length) return first.length < second.length ? first : second;
    // Eşitse sonradan değişen yer uyumsuz sayılır.
    const place = ([{ paragraph, from }]: Hint[]) => paragraph * 1e6 + from;
    return place(first) > place(second) ? first : second;
  });
}

function readHints(paragraphs: readonly string[], prose: readonly Sentence[], reader: Reader, idioms: Idioms | null): Hint[] {
  const texts = paragraphs.map((source) => lower(hideQuotes(maskProtected(source))));
  const seen = new Set<string>();
  const jargon = reader === 'court' ? [] : texts.flatMap((text, paragraph) =>
    JARGON.flatMap(({ advice, pattern }): Hint[] => {
      const match = [...text.matchAll(pattern)][0];
      // Terim belgede bir kez açıklansa yeter.
      if (!match || seen.has(advice)) return [];
      seen.add(advice);
      return [{ kind: 'jargon', paragraph, from: match.index, to: match.index + match[0].length, advice }];
    }),
  );
  return [
    ...paragraphs.flatMap((source, paragraph): Hint[] => {
      const matches = matchPatterns(source);
      const free = idioms ? findIdioms(texts[paragraph]!, idioms) : [];
      const clash = (a: { from: number; to: number }, b: { from: number; to: number }) => a.from < b.to && b.from < a.to;
      // "eline yüzüne bulaştırmış" hem deyimdir hem "-mış" ile biter; deyim gösterilir. Öteki çakışmada kuralın uyarısı daha bilgilidir.
      const kept = matches.filter((match) => match.advice !== HEARSAY || !free.some((place) => clash(match, place)));
      return [...kept.map((match) => ({ ...match, paragraph })), ...free.filter((place) => !kept.some((match) => clash(match, place))).map((place) => ({ kind: 'idiom' as const, paragraph, ...place }))];
    }),
    ...findEchoes(paragraphs, prose).map(({ sentence: { paragraph, from, to }, earlier }): Hint => ({ kind: 'echo', paragraph, from, to, other: { paragraph: earlier.paragraph, from: earlier.from, to: earlier.to } })),
    ...readPersons(texts),
    ...prose.filter(({ words: count }) => count > LONG[reader]).map(({ paragraph, from, to, words: count }): Hint => ({ kind: 'long', paragraph, from, to, advice: `${count} sözcük` })),
    ...paragraphs.flatMap((text, paragraph): Hint[] => {
      const count = wordsOf(text).length;
      return count > LONG_BLOCK && prose.filter((sentence) => sentence.paragraph === paragraph).length > 2 ? [{ kind: 'block', paragraph, from: 0, to: text.length, advice: `${count} sözcük` }] : [];
    }),
    ...findCrowds(paragraphs).map(({ count, ...place }): Hint => ({ kind: 'crowd', ...place, advice: `${count} kez` })),
    ...readRepeats(paragraphs, prose),
    ...jargon,
  ];
}

/** Ateşman (1997): 198,825 - 40,175 × sözcük başına hece - 2,610 × cümle başına sözcük. */
export function readability(syllables: number, wordsPerSentence: number): Ease {
  const points = 198.825 - 40.175 * syllables - 2.61 * wordsPerSentence;
  return points >= 90 ? 'veryEasy' : points >= 70 ? 'easy' : points >= 50 ? 'medium' : points >= 30 ? 'hard' : 'veryHard';
}

/** Yazının ölçüleri ve gözden geçirilecek yerleri. Yapay zekâ kullanmaz, puan veya hüküm vermez. */
export function readWriting(paragraphs: readonly string[], reader: Reader, idioms: Idioms | null = null): { stats: WritingStats; hints: Hint[] } {
  const sentences = readSentences(paragraphs);
  const prose = sentences.filter((sentence) => isProse(paragraphs, sentence));
  const total = sentences.reduce((sum, sentence) => sum + sentence.words, 0);
  const inProse = prose.reduce((sum, sentence) => sum + sentence.words, 0);
  const average = prose.length ? inProse / prose.length : null;
  const spoken = prose.flatMap(({ paragraph, from, to }) => wordsOf(paragraphs[paragraph]!.slice(from, to))).filter((word) => /[aeıioöuüâîû]/i.test(lower(word)));
  const syllables = spoken.reduce((sum, word) => sum + lower(word).match(/[aeıioöuüâîû]/g)!.length, 0) / (spoken.length || 1);
  return {
    stats: {
      words: total,
      sentences: prose.length,
      average,
      longest: Math.max(0, ...prose.map((sentence) => sentence.words)),
      readMinutes: total / READ_SPEED,
      speakMinutes: total / SPEAK_SPEED,
      ease: average !== null && inProse >= MIN_WORDS ? readability(syllables, average) : null,
    },
    hints: readHints(paragraphs, prose, reader, idioms),
  };
}
