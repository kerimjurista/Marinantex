import { blocked } from './context';
import { fold } from './names';
import { maskRest, maskSuspects, maskText, type Masked, type Vault } from './pseudonyms';
import { tagsIn } from './tags';

export type Hidden = { tag: string; value: string; /** Ad olduğu kesin değil; kullanıcı "ad değil" diyebilir. */ doubt: boolean };
/**
 * Soru, pencere açılmadan maskelenir: kesin bulunanlar ve ad olabilecek sözcükler etiket alır.
 * kept: kullanıcının "ad değil" dediği sözcükler; yalnız kuşkulu olanlar açık bırakılabilir.
 */
export function quietMask(raw: string, vault: Vault, kept: readonly string[] = []): Masked & { hidden: Hidden[] } {
  const first = maskText(raw, vault);
  const doubts = (first.suspects ?? []).filter((word) => !kept.includes(fold(word)));
  let result = doubts.length ? maskSuspects(first.text, first.vault, doubts) : first;
  // Sunucunun reddedeceği bölüm kaldıysa o da etiketlenir.
  if (blocked(result.text)) result = maskRest(result.text, result.vault);
  const unsure = new Set(doubts.map(fold));
  const before = tagsIn(raw);
  const hidden = result.vault.entities
    .filter(({ tag }) => !before.has(tag) && result.text.includes(tag))
    .map(({ tag, value }) => ({ tag, value, doubt: unsure.has(fold(value)) }))
    .sort((a, b) => raw.indexOf(a.value) - raw.indexOf(b.value));
  return { text: result.text, vault: result.vault, hidden };
}
