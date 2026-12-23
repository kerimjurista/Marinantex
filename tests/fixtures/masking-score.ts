import type { Vault } from '@/lib/hukuk-ai/pseudonyms';
import type { Sample } from './masking-set';

type Result = { text: string; vault: Vault; suspects?: string[] };
export type Score = {
  name: string;
  truths: number;
  /** Maskelenmeyen işaretli bilgi; onay ekranında gösterilenler flagged içindedir. */
  missed: string[];
  flagged: string[];
  /** Kimlik, IBAN veya telefon. */
  critical: string[];
  wrong: string[];
  /** Aynı etiketi alan iki ayrı kişi. */
  mixed: string[];
  /** Tek kişiye verilen ikinci etiket; asked olanlar onay ekranında sorulur. */
  split: string[];
  asked: string[];
};
const kindOf: Record<string, string[]> = { k: ['KİŞİ'], s: ['ŞİRKET'], t: ['TCKN', 'BİLGİ'], i: ['IBAN'], f: ['TELEFON', 'BİLGİ'], e: ['E-POSTA'], a: ['ADRES'], d: ['DOSYA NO'], b: ['BİLGİ'] };
const fold = (text: string) => text.toLocaleLowerCase('tr-TR').replace(/[^\p{L}\d]/gu, '');
type Token = { text: string; truth?: number };
const words = (text: string) => text.match(/\[[^\]\n]{2,20}-\d+\]|[\p{L}\d]+/gu) ?? [];

/** Ham metinle maskeli metni sözcük sözcük hizalar; her işaretli bilginin hangi etikete dönüştüğünü bulur. */
export function score(sample: Sample, mask: (raw: string) => Result): Score {
  const truths: { id: string; value: string }[] = [];
  const raw: Token[] = [];
  let plain = '';
  for (const part of sample.text.split(/(\{\w+\|[^}]*\})/)) {
    const match = /^\{(\w+)\|([^}]*)\}$/.exec(part);
    const value = match ? match[2] : part;
    const truth = match ? truths.push({ id: match[1], value }) - 1 : undefined;
    for (const word of words(value)) raw.push({ text: fold(word), truth });
    plain += value;
  }
  const { text, vault, suspects = [] } = mask(plain);
  const out = words(text).map((word) => (word.startsWith('[') ? word : fold(word)));
  const n = raw.length, m = out.length;
  const best = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i][j] = raw[i].text === out[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  const kept = new Set<number>();
  const tagsAt: { from: number; to: number; tags: string[] }[] = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    const from = i;
    const tags: string[] = [];
    while (i < n || j < m) {
      if (i < n && j < m && raw[i].text === out[j]) break;
      if (j < m && (i >= n || best[i][j + 1] >= best[i + 1][j])) { if (out[j].startsWith('[')) tags.push(out[j]); j++; } else i++;
    }
    if (i > from || tags.length) tagsAt.push({ from, to: i, tags });
    if (i < n && j < m) { kept.add(i); i++; j++; }
  }
  const result: Score = { name: sample.name, truths: truths.length, missed: [], flagged: [], critical: [], wrong: [], mixed: [], split: [], asked: [] };
  const assigned = new Map<number, string>();
  for (const { from, to, tags } of tagsAt) {
    const inside = [...new Set(raw.slice(from, to).map((token) => token.truth).filter((truth) => truth !== undefined))] as number[];
    const left = [...inside];
    for (const tag of tags) {
      const kind = tag.slice(1, tag.lastIndexOf('-'));
      const at = left.findIndex((truth) => kindOf[truths[truth].id[0]].includes(kind));
      if (at < 0) result.wrong.push(tag + '=' + vault.entities.find((entity) => entity.tag === tag)?.value);
      else assigned.set(left.splice(at, 1)[0], tag);
    }
  }
  // Etiketin gerçek değeri işaretli bilgiden fazlasını yuttuysa bu da yanlış maskelemedir.
  for (const [truth, tag] of assigned) {
    const entity = vault.entities.find((item) => item.tag === tag)!;
    const all = truths.filter((item) => item.id === truths[truth].id).flatMap((item) => words(item.value).map(fold));
    const extra = words(entity.value).map(fold).filter((word) => !all.includes(word) && plain.includes(entity.value));
    if (extra.length && !result.wrong.some((item) => item.startsWith(tag))) result.wrong.push(tag + '=' + entity.value + ' (fazla: ' + extra.join(' ') + ')');
  }
  const seen = new Set(suspects.map((word) => fold(word)));
  truths.forEach((truth, index) => {
    const tokens = raw.map((token, at) => ({ ...token, at })).filter((token) => token.truth === index);
    const open = tokens.filter((token) => kept.has(token.at) && (token.text.length > 1 || tokens.length === 1));
    if (assigned.has(index) && !open.length) return;
    // İl veya ilçe adının adres dışında kalması kişiyi göstermez.
    if (truth.id[0] === 'a' && assigned.has(index)) return;
    if ('tif'.includes(truth.id[0])) result.critical.push(truth.value);
    if (open.length && open.every((token) => seen.has(token.text))) result.flagged.push(truth.value);
    else result.missed.push(truth.value);
  });
  const owners = new Map<string, Set<string>>(), tagsOf = new Map<string, Set<string>>();
  for (const [index, tag] of assigned) {
    const { id } = truths[index];
    owners.set(tag, (owners.get(tag) ?? new Set()).add(id));
    tagsOf.set(id, (tagsOf.get(id) ?? new Set()).add(tag));
  }
  for (const [tag, ids] of owners) if (ids.size > 1) result.mixed.push(tag + '=' + [...ids].join('+'));
  for (const [id, tags] of tagsOf) {
    const linked = [...tags].filter((tag) => !vault.entities.find((entity) => entity.tag === tag)?.candidates?.length);
    if (linked.length > 1) result.split.push(id + '=' + linked.join('+'));
    else if (tags.size > 1) result.asked.push(id + '=' + [...tags].join('+'));
  }
  return result;
}
export function table(scores: Score[]) {
  const rows = scores.map((s) => [s.name, s.truths, s.missed.length, s.flagged.length, s.critical.length, s.wrong.length, s.mixed.length, s.split.length, s.asked.length]);
  const total = rows.reduce<(string | number)[]>((sum, row) => row.map((value, i) => (i ? Number(sum[i] || 0) + Number(value) : 'TOPLAM')), []);
  return ['| Belge | Bilgi | Kaçan | İşaretlenen | Kaçan kimlik/IBAN/tel | Yanlış | Karışan taraf | Bölünen | Sorulan |', '|---|---|---|---|---|---|---|---|---|', ...[...rows, total].map((row) => '| ' + row.join(' | ') + ' |')].join('\n');
}
