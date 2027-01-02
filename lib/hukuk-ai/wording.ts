import { noLaw } from '@/lib/mevzuat/cite';

// Modele gönderilen veriyi anlatan sözler kullanıcıya bir şey söylemez; yanıttan çıkarılır.
const given = '(?:(?:bana|size|tarafıma)\\s+)?(?:verilen|sağlanan|sunulan|iletilen|paylaşılan)\\s+(?:(?:resmî|resmi|kanun|madde|mevzuat|hukuki)\\s+)*';
const thing = '(?:kesit|metin|metn|kaynak|kaynağ|bağlam|veri)\\p{L}*';
const inner = new RegExp('(?<!\\p{L})(?:' + given + thing + '|kesit(?:ler)?(?:te|de|e|in|i|ten|den)?(?!\\p{L}))', 'iu');
const absent = /(?:yer al(?:ma|mı)|bulun(?:ma|mu)|geçm(?:e|i)|belirtilme|düzenlenme|kapsam(?:ı|a)|içerm|yoktur|(?<!\p{L})yok(?!\p{L})|verilme|ulaşıl(?:ama|amı)|mevcut değil)/iu;
const lead = new RegExp('^((?:[-*•]|\\d+[.)])\\s+|\\*\\*)?' + given + thing + '(?:\\s+(?:göre|bakıldığında|dayanarak|çerçevesinde|kapsamında|uyarınca|itibarıyla))?\\s*,?\\s*', 'iu');
const keys = /(?:usulNotlar[ıi]|maddeKural[ıi]|belgeKesitleri|belgeTespiti|eskiNotlar|kaynakYanıt)\p{L}*/gu;
const upper = (text: string) => text.replace(/^\p{Ll}/u, (letter) => letter.toLocaleUpperCase('tr-TR'));
/** "kesitlerde" → "madde metninde"; ek korunur. */
const suffixed: Record<string, [law: string, doc: string]> = { te: ['madde metninde', 'belgede'], de: ['madde metninde', 'belgede'], e: ['madde metnine', 'belgeye'], in: ['madde metninin', 'belgenin'], i: ['madde metnini', 'belgeyi'], ten: ['madde metninden', 'belgeden'], den: ['madde metninden', 'belgeden'], '': ['madde metni', 'belge'] };
const ending = (word: string) => /(?:te|de|ten|den|in|e|i)$/u.exec(word.toLocaleLowerCase('tr-TR').replace(/^(?:kesit|metin|metn|kaynak|kaynağ|bağlam|veri)(?:ler|lar)?(?:n|y)?/u, '').replace('a', 'e').replace('ı', 'i'))?.[0] ?? '';

/** İhtar, arabuluculuk gibi bir dava şartı değildir; eksikliğinde davanın "usulden" reddedileceği yazılmaz, yalnız reddedileceği kalır. */
export const noticeRejection = (answer: string) =>
  answer.replace(/[^.!?\n]+/gu, (sentence) =>
    /[iıİI]htar/u.test(sentence) && !/arabulu/iu.test(sentence)
      ? sentence.replace(/dava şartı yokluğu(?:ndan| nedeniyle| sebebiyle)(?: dolayı)?,?\s+/giu, '').replace(/usulden (?=red)/giu, '')
      : sentence);

/**
 * Kullanıcıya görünmemesi gereken iç sözleri temizler. Metnin eksik olduğunu söyleyen cümle,
 * resmî kaynak bağlantısı taşıyan tek cümleye çevrilir; bu cümle yanıtta bir kez geçer.
 */
export function plainWording(answer: string, question: string, doc: string): string {
  const own = /kesit|bağlam|(?:verilen|sunulan|sağlanan)\s+(?:metin|kaynak)/iu.test(question);
  let told = false;
  return answer
    .split('\n')
    .map((line) => {
      let text = line.replace(keys, 'madde metni');
      if (!own && inner.test(text)) {
        text = text
          .split(/(?<=[.!?])\s+(?=[\p{Lu}“"*])/u)
          .map((sentence) => {
            if (!inner.test(sentence)) return sentence;
            const mark = /^(?:[-*•]|\d+[.)])\s+/u.exec(sentence)?.[0] ?? '';
            if (!doc && absent.test(sentence)) return mark + noLaw;
            const rest = lead.test(sentence) && /^(?:.*?(?:göre|bakıldığında|dayanarak|çerçevesinde|kapsamında|uyarınca|itibarıyla))/iu.test(lead.exec(sentence)![0]) ? sentence.replace(lead, (_all, start = '') => start) : sentence;
            const clean = rest.replace(new RegExp(inner.source, 'giu'), (word) => suffixed[ending(word.trim().split(/\s+/).at(-1)!)][doc ? 1 : 0]);
            return mark && clean.startsWith(mark) ? mark + upper(clean.slice(mark.length)) : upper(clean);
          })
          .join(' ');
      }
      if (!text.includes(noLaw)) return text;
      const parts = text.split(noLaw);
      const kept = told ? parts.join('') : parts[0] + noLaw + parts.slice(1).join('');
      told = true;
      return /^\s*(?:[-*•]|\d+[.)])?\s*$/u.test(kept) ? null : kept.replace(/ {2,}/g, ' ').trimEnd();
    })
    .filter((line): line is string => line !== null)
    .join('\n');
}
