import { maskProtected, sameCase, withoutOverlaps } from './punctuation';
import { SPOKEN } from './speech';
import type { Issue } from './types';

const VOWELS = 'aeıioöuü';
const FRONT = 'eiöü';
const lower = (text: string) => text.toLocaleLowerCase('tr-TR');
const lastVowel = (text: string) => [...text].reverse().find((letter) => VOWELS.includes(letter)) ?? 'a';

/** Eki, önündeki sözün ünlülerine uydurur: "yap" + "tıgından", "ver" + "digınden". */
function harmonize(stem: string, ending: string): string {
  let last = lastVowel(stem);
  return [...ending]
    .map((letter) => {
      if (!VOWELS.includes(letter)) return letter;
      const front = FRONT.includes(last);
      if ('ae'.includes(letter)) last = front ? 'e' : 'a';
      else last = 'oöuü'.includes(last) ? (front ? 'ü' : 'u') : front ? 'i' : 'ı';
      return last;
    })
    .join('');
}

/** "yapmış olduğundan" → "yaptığından" */
function shortPast(stem: string, ending: string): string {
  return stem + harmonize(stem, (/[fstkçşhp]$/.test(stem) ? 't' : 'd') + ending);
}

/** "et" ile biten bu fiiller ünlüden önce "ed" olur; "öğret" ve "yönet" olmaz. */
const SOFT = /^(?:|aff|redd|kayd|hiss|hükm|seyr|sabr|zann|nakl|haps|cebr|keşf|farz|bahs|emr|zikr|defn|fesh|lağv|terk|fark|sarf|az|def|mahv|şükr|hall|cezb|add)et$/;
/** "ödemek suretiyle" → "ödeyerek" */
function byDoing(stem: string): string {
  if (stem === 'de' || stem === 'ye') return `${stem[0]}iyerek`;
  const soft = SOFT.test(stem) || stem === 'git' || stem === 'güt' || stem === 'tat' ? `${stem.slice(0, -1)}d` : stem;
  return soft + (VOWELS.includes(stem.at(-1)!) ? 'y' : '') + harmonize(stem, 'arak');
}

/** "çıkartılabilir" → "çıkarılabilir"; ad olan "çıkartma" ve ettirgen "çıkarttırmak" kalır. */
function takeOut(ending: string): string | null {
  if (/^t(?!t?[ıi]r)/.test(ending)) return `çıkard${ending.slice(1)}`;
  if (/^(?:t|ma(?:$|s[ıi]|y|n[ıi]n|lar)|$)/.test(ending)) return null;
  return `çıkar${ending}`;
}

const back = (text: string) => text.replace(/[ei]/g, (letter) => (letter === 'e' ? 'a' : 'ı'));
/** "gerçekleştirilmiştir" → "yapılmıştır", "gerçekleştirdi" → "yaptı" */
function plainDo(ending: string): string | null {
  if (/^il/.test(ending)) return `yap${back(ending)}`;
  if (/^(?:$|ir|t|iyor)/.test(ending)) return null;
  return `yap${back(ending).replace(/^d/, 't')}`;
}

type Rule = { pattern: RegExp; kind?: Issue['kind']; message: string; fix: (match: RegExpExecArray) => string | null };
const START = "(?<![\\p{L}\\p{N}'’-])";
const END = "(?![\\p{L}'’-])";
const GAP = '[ \\u00a0]+';
const words = (text: string) => text.replace(/ /g, GAP);

/** Söz olduğu gibi değişir. Sonu "*" olan, ek alarak sürer. */
const swap = (from: string, to: string, message: string, kind?: Issue['kind']): Rule => {
  const open = from.endsWith('*');
  return { pattern: new RegExp(`${START}(?:${words(from.replace('*', ''))})${open ? '(\\p{L}*)' : ''}${END}`, 'gu'), kind, message, fix: (match) => to + (open ? (match.at(-1) ?? '') : '') };
};
/** İlk söz gereksizdir, ikincisi ekiyle birlikte kalır. */
const drop = (extra: string, keep: string): Rule => ({
  pattern: new RegExp(`${START}(?:${words(extra)})${GAP}((?:${words(keep)})\\p{L}*)`, 'gu'),
  message: 'Aynı anlam iki kez söylenmiş, biri yeterlidir.',
  fix: (match) => match[1]!,
});
const FORMAL = 'Resmî yazıda bu söz daha uygundur.';
const TWICE = 'Aynı anlam iki kez söylenmiş, biri yeterlidir.';
const TASKS = 'ödeme|satış|görüşme|başvuru|toplantı|inceleme|itiraz|bildirim|tebligat|denetim|araştırma|işlem|keşif|kontrol|harcama|değerlendirme|açıklama|çalışma|savunma';

const RULES: Rule[] = [
  // Yazılışı doğru, yeri yanlış sözler; sözlük bunları yakalayamaz.
  swap('taktir*', 'takdir', '“Taktir” damıtma demektir. Değer verme ve karar yetkisi “takdir”dir.', 'spelling'),
  swap('mütevazi', 'mütevazı', '“Mütevazi” paralel demektir. Alçak gönüllü anlamındaki söz “mütevazı”dır.', 'spelling'),
  { pattern: new RegExp(`${START}mahsur(?=\\p{L}*${GAP}(?:yok|bulunma|görülme|görme))`, 'gu'), kind: 'spelling', message: '“Mahsur” kuşatılmış demektir. Sakınca anlamındaki söz “mahzur”dur.', fix: () => 'mahzur' },
  swap('itibariyle|itibari ile', 'itibarıyla', 'TDK sözlüğündeki yazılışı “itibarıyla”dır.'),
  swap('dolayısı ile', 'dolayısıyla', 'Bu söz bitişik yazılır.', 'spelling'),

  swap('ama fakat|ama ancak|fakat ancak|ancak fakat', 'ancak', TWICE),
  swap('ama', 'ancak', FORMAL),
  swap('mesela', 'örneğin', FORMAL),
  swap('tabii ki|tabi ki', 'elbette', FORMAL),
  swap('o yüzden', 'bu nedenle', FORMAL),
  swap('bu sebepten dolayı|bu sebeple dolayı', 'bu sebeple', TWICE),
  swap('bu nedenden dolayı|bu nedenle dolayı', 'bu nedenle', TWICE),
  swap('nedeniyle dolayı', 'nedeniyle', TWICE),
  swap('sebebiyle dolayı', 'sebebiyle', TWICE),
  swap('tekrar yeniden|yeniden tekrar', 'yeniden', TWICE),
  swap('ilk önce', 'önce', TWICE),
  swap('öncelikle ilk olarak|ilk olarak öncelikle', 'öncelikle', TWICE),
  swap('henüz daha|daha henüz', 'henüz', TWICE),
  swap('şayet eğer|eğer şayet', 'eğer', TWICE),
  swap('kişiden kişiye göre', 'kişiden kişiye', TWICE),
  drop('geri', 'iade'),
  drop('en', 'asgari|azami|minimum|maksimum|optimum'),
  drop('geçmiş', 'tecrübe'),
  drop('kısa', 'özet'),
  drop('önceden', 'öngör'),
  drop('karşılıklı|ortak', 'mutabakat'),
  drop('yurt dışından', 'ithal'),
  drop('yurt dışına', 'ihraç|ihrac'),
  { pattern: new RegExp(`${START}yaklaşık${GAP}((?:olarak${GAP})?)((?:[^\\s.;!?]+(?:\\.\\p{N}+)*${GAP}){1,4}(?:civarında|dolayında))${END}`, 'gu'), message: TWICE, fix: (match) => match[2]! },
  { pattern: new RegExp(`${START}çıkart(\\p{L}*)${END}`, 'gu'), message: 'Başkasına yaptırma anlamı yoksa “çıkarmak” kullanılır.', fix: (match) => takeOut(match[1]!) },
  {
    pattern: new RegExp(`${START}(\\p{L}{2,}?)m[ıiuü]ş${GAP}oldu(ğu\\p{L}*|kları\\p{L}*)${END}`, 'gu'),
    message: 'Tek sözle daha kısa söylenir.',
    // "Altmış", "gümüş" ve "geçmiş" burada fiil değildir.
    fix: ([, stem, ending]) => (/^(?:alt|yet|gü|geç|dol|ye)$/.test(stem!) ? null : shortPast(stem!, `u${ending}`)),
  },
  { pattern: new RegExp(`${START}(\\p{L}{2,}?)m[ae]k${GAP}suretiyle${END}`, 'gu'), message: 'Tek sözle daha kısa söylenir.', fix: ([, stem]) => byDoing(stem!) },
  { pattern: new RegExp(`(?<=${START}(?:${TASKS})\\p{L}{0,6}${GAP})gerçekleştir(\\p{L}*)${END}`, 'gu'), message: 'Bu işler için “yapmak” yeterlidir.', fix: (match) => plainDo(match[1]!) },
];

const SPOKEN_WORD = new RegExp(`${START}(?:${Object.keys(SPOKEN).filter((word) => !word.endsWith('*')).join('|')})${END}`, 'gu');
/** "bi", "burdan", "nası": çoğu sözlükte de vardır, resmî yazıda tam biçimi yazılır. */
RULES.push({ pattern: SPOKEN_WORD, message: 'Konuşma dilindeki kısaltılmış biçim, resmî yazıda tam yazılır.', fix: ([word]) => SPOKEN[word!] ?? null });

/** Tırnak içi başkasının sözüdür, üslubu değiştirilmez. */
export const hideQuotes = (text: string) => text.replace(/“[^”]*”|"[^"\n]*"|«[^»]*»/g, (part) => '\uE000'.repeat(part.length));

/** Yazılışı doğru olsa da yerine daha iyisi konabilecek sözler. Yapay zekâ kullanmaz, kurallar yukarıdadır. */
export function checkStyle(source: string): Issue[] {
  const text = lower(hideQuotes(maskProtected(source)));
  const issues: Issue[] = [];
  for (const { pattern, kind = 'style', message, fix } of RULES) {
    for (const match of text.matchAll(pattern)) {
      const next = fix(match as RegExpExecArray);
      const from = match.index;
      const to = from + match[0].length;
      const found = source.slice(from, to);
      if (!next || next === match[0]) continue;
      // Yalnız baştaki söz atılıyorsa kalanın büyük harfleri ("TL") korunur.
      const kept = match[0].endsWith(next) ? source.slice(to - next.length, to) : next;
      issues.push({ from, to, kind, message, suggestions: [sameCase(found, kept)] });
    }
  }
  return withoutOverlaps(issues);
}
