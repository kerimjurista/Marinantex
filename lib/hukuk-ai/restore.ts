import type { Block } from './draft';
import type { Vault } from './pseudonyms';
import { fitSuffix, isSuffix, suffixLetters } from './suffix';
import { tagPattern } from './tags';

export type Piece = { text: string; tag: string; value: string; suffix: string; sure: boolean };
export const checkMark = ' [eki kontrol edin]';
const join = '\uE000';
const pattern = (quote: string) => new RegExp('(' + tagPattern + ')(?:(' + join + '?)(' + quote + ')?(' + suffixLetters + ')(?!\\p{L}))?', 'gu');

/** Yalnız eşlemede bulunan etiketler değişir; eşleşme birebir etiket üzerindendir. */
function replaceTags(text: string, vault: Vault, write: (piece: Piece) => string, quote = "['’]") {
  const values = new Map(vault.entities.map((entity) => [entity.tag, entity.value]));
  return text.replace(pattern(quote), (all: string, tag: string, gap = '', mark = '', letters = '') => {
    const value = values.get(tag);
    if (value === undefined) return all;
    // Kesme işareti yoksa yalnız tanınan ek birleştirilir; "[KİŞİ-1]ile" gibi yazım olduğu gibi kalır.
    if (!letters || (!mark && !isSuffix(letters))) return write({ text: value, tag, value, suffix: '', sure: true }) + gap + mark + letters;
    const { text: suffix, sure } = fitSuffix(value, letters);
    return write({ text: value + gap + suffix, tag, value, suffix, sure });
  });
}
export const restoreText = (text: string, vault: Vault) => replaceTags(text, vault, (piece) => piece.text + (piece.sure ? '' : checkMark));

/** Kalın yazılmış etiketin eki sonraki parçada olabilir; bu yüzden satır bütün olarak ele alınır. */
export function restoreBlocks(blocks: Block[], vault: Vault): Block[] {
  const restore = (runs: Block['runs']) => {
    const parts = restoreText(runs.map((run) => run.text).join(join), vault).split(join);
    return runs.map((run, i) => ({ ...run, text: parts[i] ?? '' }));
  };
  return blocks.map((block) => ({ ...block, runs: restore(block.runs), ...(block.rows && { rows: block.rows.map((row) => row.map(restore)) }) }));
}
const escape = (text: string) => text.replace(/[&<>"]/g, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[letter]!);
/** Hazır HTML'deki etiketleri değiştirir. Değer kaçışlanır; etiketler yalnız metinde bulunur. */
export function restoreHtml(html: string, vault: Vault) {
  return (
    html
      // Kalın etiketin dışında kalan ek, etiketle birlikte değerlendirilsin diye içeri alınır.
      .replace(new RegExp('(' + tagPattern + ')((?:</(?:strong|em)>)+)((?:[\'’]|&#39;)' + suffixLetters + ')', 'gu'), '$1$3$2')
      // Yalnız metin değişir; HTML etiketlerinin ve özniteliklerin içine değer yazılmaz.
      .split(/(<[^>]*>)/)
      .map((part, i) => (i % 2 ? part : replaceTags(part, vault, realHtml, "['’]|&#39;")))
      .join('')
  );
}
const realHtml = (piece: Piece) =>
  '<span class="hai-real"' + (piece.sure ? '' : ' data-unsure="" title="Ek kontrol edilmeli"') + '>' + escape(piece.text) + (piece.sure ? '' : '<span class="sr-only"> (eki kontrol edin)</span> ⚑') + '</span>';

/** Yerleştirmeden önce kullanıcıya söylenecekler. */
export function restoreReport(text: string, vault: Vault) {
  const known = new Set(vault.entities.map((entity) => entity.tag));
  const unknown = new Set<string>();
  let unsure = 0;
  for (const match of text.matchAll(/\[(?:KİŞİ|TCKN-MASKELI|IBAN-MASKELI|TELEFON-MASKELI|EPOSTA-MASKELI|ADRES-MASKELİ|DOSYA|PASAPORT|MASKELENDİ)\]/g)) unknown.add(match[0]);
  for (const match of text.matchAll(new RegExp(tagPattern, 'g'))) if (!known.has(match[0])) unknown.add(match[0]);
  replaceTags(text, vault, (piece) => {
    if (!piece.sure) unsure++;
    return '';
  });
  return { unknown: [...unknown], unsure, restorable: new RegExp(tagPattern).test(text) && Array.from(text.matchAll(new RegExp(tagPattern, 'g'))).some((m) => known.has(m[0])) };
}
