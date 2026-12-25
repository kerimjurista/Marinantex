import { hideQuotes } from '../proofing/style';
import { maskProtected } from '../proofing/punctuation';
import { isProse, lower, readSentences, wordsOf, type Sentence } from './sentences';

/** Metnin kime yazıldığı; uzun cümle sınırını ve açıklanacak hukuk terimlerini değiştirir. */
export type Reader = 'court' | 'client';
export type HintKind = 'long' | 'harsh' | 'unsure' | 'chatty' | 'repeat' | 'jargon';
export type Hint = { kind: HintKind; paragraph: number; from: number; to: number; advice?: string };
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
  harsh: { title: 'Sert söz', why: 'Karşı tarafı küçük düşürebilir ve dikkati delilden uzaklaştırır. Ölçülü bir söz seçin.' },
  unsure: { title: 'Kararsız söz', why: 'Eminseniz çıkarın. Emin değilseniz dayanağını yazın.' },
  chatty: { title: 'Konuşma dili', why: 'Resmî yazıya uymaz.' },
  long: { title: 'Uzun cümle', why: 'Bölünürse daha kolay okunur.' },
  repeat: { title: 'Yinelenen başlangıç', why: 'Art arda gelen üç veya daha çok cümle aynı sözle başlıyor.' },
  jargon: { title: 'Müvekkilin bilmeyebileceği terim', why: 'Yanına kısa açıklamasını yazabilirsiniz.' },
};

type Word = [pattern: string, advice?: string];
const START = '(?<![\\p{L}\\p{N}])';
const END = '(?!\\p{L})';
const words = (kind: HintKind, list: Word[]) => list.map(([pattern, advice]) => ({ kind, advice, pattern: new RegExp(`${START}(?:${pattern.replaceAll(' ', '[ \\u00a0]+')})${END}`, 'gu') }));

/** Suç ve kurum adları ("dolandırıcılık", "iftira suçu", "yalan tanıklık") burada yoktur; dava konusunu anlatırlar. */
const COMMON = [
  ...words('harsh', [
    ['yalancı(?! (?:tanı|şahi))(?:dır|lar|nın)?', 'gerçeğe aykırı beyanda bulunan'],
    ['yalan söyle\\p{L}*', 'gerçeğe aykırı beyanda bulunmak'],
    ['yalandan ibaret\\p{L}*|baştan sona yalan\\p{L}*|tamamen yalan\\p{L}*', 'gerçeği yansıtmamaktadır'],
    ['saçma(?:dır|lık\\p{L}*)?|saçma sapan', 'dayanaksız'],
    ['zırva\\p{L}*|safsata\\p{L}*|hezeyan\\p{L}*', 'dayanaksız iddia'],
    ['gülünç(?:tür)?|komik(?:tir)?', 'çok düşük veya inandırıcı olmayan'],
    ['utanmaz\\p{L}*|arsız\\p{L}*|yüzsüz\\p{L}*|pişkin\\p{L}*|küstah\\p{L}*|terbiyesiz\\p{L}*'],
    ['ahlaksız\\p{L}*|namussuz\\p{L}*|şerefsiz\\p{L}*|haysiyetsiz\\p{L}*|alçak(?:ça|lar)|rezil\\p{L}*|kepaze\\p{L}*'],
    ['sahtekâr\\p{L}*|sahtekar\\p{L}*|düzenbaz\\p{L}*|üçkâğıtçı\\p{L}*|üçkağıtçı\\p{L}*', 'kötüniyetli'],
    ['aptal\\p{L}*|cahil(?:ce|dir)|akılsız\\p{L}*|budala\\p{L}*'],
    ['akıl almaz|akla ziyan', 'olağan dışı'],
  ]),
  ...words('unsure', [['sanırım|sanırız|sanıyorum|sanıyoruz|galiba|zannedersem|zannediyorum|zannediyoruz|zannımca|bence|muhtemelen|büyük ihtimalle|herhâlde|herhalde']]),
  ...words('chatty', [['falan|filan|hani|bir sürü|baya|bayağı|acayip|şöyle böyle|laf\\p{L}{0,4}|kafasına göre|göz göre göre|bir de bakmış\\p{L}*']]),
];

const JARGON = words('jargon', [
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

function readHints(paragraphs: readonly string[], sentences: readonly Sentence[], prose: readonly Sentence[], reader: Reader): Hint[] {
  const seen = new Set<string>();
  const found = paragraphs.flatMap((source, paragraph): Hint[] => {
    const text = lower(hideQuotes(maskProtected(source)));
    return (reader === 'client' ? [...COMMON, ...JARGON] : COMMON).flatMap(({ kind, advice, pattern }) =>
      [...text.matchAll(pattern)].flatMap(({ index, 0: part }): Hint[] => {
        // Terim belgede bir kez açıklansa yeter.
        if (kind === 'jargon' && (seen.has(advice!) || !seen.add(advice!))) return [];
        return [{ kind, paragraph, from: index, to: index + part.length, advice }];
      }),
    );
  });
  const exclaimed = sentences.filter(({ paragraph, from, to }) => hideQuotes(paragraphs[paragraph]!)[to - 1] === '!' && /\p{Ll}/u.test(paragraphs[paragraph]!.slice(from, to)));
  return [
    ...found,
    ...exclaimed.map(({ paragraph, to }): Hint => ({ kind: 'chatty', paragraph, from: to - 1, to, advice: 'nokta' })),
    ...prose.filter(({ words: count }) => count > LONG[reader]).map(({ paragraph, from, to, words: count }): Hint => ({ kind: 'long', paragraph, from, to, advice: `${count} sözcük` })),
    ...readRepeats(paragraphs, prose),
  ];
}

/** Ateşman (1997): 198,825 - 40,175 × sözcük başına hece - 2,610 × cümle başına sözcük. */
export function readability(syllables: number, wordsPerSentence: number): Ease {
  const points = 198.825 - 40.175 * syllables - 2.61 * wordsPerSentence;
  return points >= 90 ? 'veryEasy' : points >= 70 ? 'easy' : points >= 50 ? 'medium' : points >= 30 ? 'hard' : 'veryHard';
}

/** Yazının ölçüleri ve gözden geçirilecek yerleri. Yapay zekâ kullanmaz, puan veya hüküm vermez. */
export function readWriting(paragraphs: readonly string[], reader: Reader): { stats: WritingStats; hints: Hint[] } {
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
    hints: readHints(paragraphs, sentences, prose, reader),
  };
}
