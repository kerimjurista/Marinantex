import { tagPattern } from './tags';

// Girdi, markdown'dan çıkan ve kaçışı yapılmış HTML'dir; yalnız görünüm sınıfı ve kalın yazı eklenir, metin değişmez.
const numbered = new RegExp('^' + tagPattern + '$');
const blank = /\[[\p{Lu}][^[\]<>]{1,120}\]|…+(?:\s?[/.]\s?…+)+|\.{4,}/gu;
const section = /^(\s*)((?:DAVACI|DAVALI|DAVACILAR|DAVALILAR|VEKİL|VEKİLİ|TARAFLAR|KONU|DAVA KONUSU|DAVA DEĞERİ|AÇIKLAMALAR|OLAYLAR|HUKUKİ SEBEPLER|HUKUKİ NEDENLER|DELİLLER|SONUÇ VE TALEP|SONUÇ VE İSTEM|NETİCE-?İ TALEP|EKLER|EK|İTİRAZ EDEN|KARŞI TARAF|ŞİKÂYET EDEN|ŞÜPHELİ|SANIK|MÜŞTEKİ|TARİH)(?:\s?\([^)<]*\))?\s*:?)(?=\s|$)/u;
const textOf = (html: string) => html.replace(/<[^>]*>/g, '').trim();

/** Dilekçe taslağının kâğıt görünümü: ortalı mahkeme başlığı, kalın bölüm başlıkları, vurgulu boşluklar. */
export function paperHtml(html: string): string {
  let titled = false;
  return html
    .replace(/<(p|h[1-6])>([\s\S]*?)<\/\1>/g, (whole, tag: string, inner: string) => {
      const text = textOf(inner);
      if (!titled && text.length > 6 && !text.includes(':') && /\p{L}/u.test(text) && text === text.toLocaleUpperCase('tr-TR') && !section.test(text)) {
        titled = true;
        return '<' + tag + ' class="hai-court">' + inner + '</' + tag + '>';
      }
      const lines = inner.split(/(<br>\n?)/).map((line) => line.replace(section, '$1<strong>$2</strong>'));
      return '<' + tag + '>' + lines.join('') + '</' + tag + '>';
    })
    .split(/(<[^>]*>)/)
    .map((part) => part.startsWith('<') ? part : part.replace(blank, (value) => numbered.test(value) ? value : '<mark class="hai-blank">' + value + '</mark>'))
    .join('');
}
