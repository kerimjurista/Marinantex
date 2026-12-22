// Noktayla biten ama cümle bitirmeyen kısaltmalar (küçük harfe çevrilmiş, sondaki nokta olmadan).
const ABBREVIATIONS = new Set(
  ('av stj dr prof doç yrd öğr gör arş uzm op sn hz no nu m md mad f fık b bkz krş örn yön rg sy sf ' +
    'ltd şti a.ş tic san inş paz mah cad sok sk blv bul apt tel faks alb gen yzb müh mim t.c ' +
    'hd cd').split(' '),
);
const endsWithAbbreviation = (text: string) => {
  const word = /[\p{L}\p{N}.]+\.$/u.exec(text)?.[0].slice(0, -1) ?? '';
  // "13. Ağır Ceza", "36. madde", "B. No", "A. Yılmaz": sıra sayısı veya baş harf.
  return /^\d{1,3}$/.test(word) || /^\p{L}$/u.test(word) || ABBREVIATIONS.has(word.toLocaleLowerCase('tr-TR'));
};
// Metni cümlelere ayırır; "Av.", "No.", "m." gibi kısaltmalarda ve küçük harfle süren yerde bölmez.
export function splitSentences(text: string) {
  const sentences: string[] = [];
  for (const part of text.split(/(?<=[.!?…])\s+/u)) {
    const last = sentences.length - 1;
    if (last >= 0 && (/^[("“'‘]?\p{Ll}/u.test(part) || endsWithAbbreviation(sentences[last]))) sentences[last] += ' ' + part;
    else if (part.trim()) sentences.push(part);
  }
  return sentences;
}
// Uzun özet önce tam cümlede, tek cümleyse sözcük sonunda biter.
export function shorten(text: string, max = 280) {
  if (text.length <= max) return text;
  let kept = '';
  for (const sentence of splitSentences(text)) {
    const next = kept ? kept + ' ' + sentence : sentence;
    if (next.length > max) break;
    kept = next;
  }
  return kept.length >= 60 ? kept : text.slice(0, max - 1).replace(/\s+\S*$/u, '').replace(/[,;:(\s]+$/u, '') + '…';
}
