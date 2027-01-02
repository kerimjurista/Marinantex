import { blocked } from './context';
import { publicBank } from './generic';
import { fold } from './names';
import { maskRest, maskSuspects, maskText, type Masked, type Vault } from './pseudonyms';
import { tagsIn } from './tags';
import { lower } from './vault';

export type Hidden = { tag: string; value: string; /** Ad olduğu kesin değil; kullanıcı "ad değil" diyebilir. */ doubt: boolean };
/** Yalnız soruda: bilinen bankanın etiketi yerine adı yazılır. */
function openBanks({ text, vault }: Masked, before: Vault): Masked {
  for (const entity of vault.entities) {
    if (entity.kind !== 'ŞİRKET' || before.entities.some(({ tag }) => tag === entity.tag) || lower(entity.value).trim().replace(publicBank, '')) continue;
    const open = text.replaceAll(entity.tag, entity.value);
    if (blocked(open)) continue;
    text = open;
    vault = { ...vault, entities: vault.entities.filter((item) => item !== entity) };
  }
  return { text, vault };
}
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
  result = openBanks(result, vault);
  const unsure = new Set(doubts.map(fold));
  const before = tagsIn(raw);
  const hidden = result.vault.entities
    .filter(({ tag }) => !before.has(tag) && result.text.includes(tag))
    .map(({ tag, value }) => ({ tag, value, doubt: unsure.has(fold(value)) }))
    .sort((a, b) => raw.indexOf(a.value) - raw.indexOf(b.value));
  return { text: result.text, vault: result.vault, hidden };
}
