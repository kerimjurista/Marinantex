import { fold } from './names';

// Taraf sıfatlarının etiketlerle ilişkisi. Hem cihazdaki onay ekranı hem sunucudaki yanıt denetimi kullanır.
const spelled: Record<string, string> = {
  davacı: 'davacı', davalı: 'davalı', alacaklı: 'alacaklı', borçlu: 'borçlu', 'kiraya veren': 'kiraya veren', kiralayan: 'kiraya veren', kiracı: 'kiracı', işveren: 'işveren', işçi: 'işçi',
  alıcı: 'alıcı', satıcı: 'satıcı', sanık: 'sanık', şüpheli: 'sanık', müşteki: 'müşteki', mağdur: 'müşteki', katılan: 'müşteki', kefil: 'kefil', tanık: 'tanık', tanığı: 'tanık', bilirkişi: 'bilirkişi', keşideci: 'keşideci', 'ihtar eden': 'keşideci', muhatap: 'muhatap',
  vekili: 'vekil', vekil: 'vekil', avukatı: 'vekil', avukat: 'vekil', av: 'vekil',
};
const canonical = new Map(Object.entries(spelled).map(([word, role]) => [fold(word), role]));
export const roleWords = [...canonical.keys()].sort((a, b) => b.length - a.length).join('|');
const opposite: [string, string][] = [['davacı', 'davalı'], ['alacaklı', 'borçlu'], ['kiraya veren', 'kiracı'], ['işveren', 'işçi'], ['satıcı', 'alıcı'], ['müşteki', 'sanık'], ['keşideci', 'muhatap']];
export const opposes = (a: string, b: string) => opposite.some(([left, right]) => (a === left && b === right) || (a === right && b === left));

// "Davacı: X", "DAVACI/ALACAKLI: X", "İtiraz eden (borçlu): X", "davalı olan Sayın X". Ekli sıfat ("borçluya X") bitişik sayılmaz.
const one = '(?<![\\p{L}\\[])(?<!karsi[ \\t])(?:' + roleWords + ')(?:lar|ler)?(?!\\p{L})';
const gap = '[ \\t*_]*\\.?[ \\t*_]*(?:\\([^)\\n]{0,24}\\)|\\))?[ \\t*_]*[:=–-]?[ \\t*_]*(?:(?:olan|sayin|adli|isimli|av|dr|prof|doc|uzm)(?:\\.|(?=[ \\t]))[ \\t*_]*)*(?:\\d{1,2}[ \\t]*[-.)][ \\t]*)?';
export const roleBefore = new RegExp('(' + one + '(?:(?:[ \\t*_]*[/(-][ \\t*_]*|[ \\t]+)' + one + ')*)' + gap + '$', 'u');
const within = new RegExp(one, 'gu');
/** Bir adın veya etiketin hemen önündeki sıfatlar. "alacaklı vekili Av. X" yalnız vekildir. */
export function rolesBefore(folded: string): { roles: string[]; many: boolean; colon: boolean } {
  // Paragrafın başına kadar bakmak gerekmez; sıfat en çok bir satır geridedir.
  const near = folded.slice(folded.lastIndexOf('\n') + 1).slice(-90);
  const match = roleBefore.exec(near);
  if (!match) return { roles: [], many: false, colon: false };
  const words = Array.from(match[1].matchAll(within), (item) => item[0]);
  // "Davalı borçlu X" iki sıfattır; "davalı vekili X" ve "davacı tanığı X" yalnız sonuncusudur.
  if (/^(?:vekili|avukati|tanigi)$/.test(words.at(-1)!)) words.splice(0, words.length - 1);
  const roles = [...new Set(words.map((word) => canonical.get(word) ?? canonical.get(word.replace(/l[ae]r$/, ''))!))];
  const title = /(?:^|[^\p{L}])av\.?[ \t]*$/u.test(near);
  return { roles: title ? ['vekil'] : roles, many: words.some((word) => !canonical.has(word)), colon: /[:=]/.test(match[0].slice(match[1].length)) };
}
const roleAfter = new RegExp('^[ \\t*_]*\\([ \\t]*(' + roleWords + ')[ \\t]*\\)', 'u');
export const rolesAfter = (folded: string) => {
  const match = roleAfter.exec(folded.slice(0, 40));
  return match ? [canonical.get(match[1])!] : [];
};

const party = /\[(?:KİŞİ|ŞİRKET)-\d{1,4}\]/g;
/** loose: "Borçlu: [KİŞİ-1] tarafından bildirildi." gibi, iki noktadan sonra süren cümle; sıfat etikete ait olmayabilir. */
export type RoleUse = { tag: string; start: number; end: number; roles: string[]; loose: boolean };
/** Metinde sıfatı bitişik yazılmış bütün etiketler. */
export function roleUses(text: string): RoleUse[] {
  const folded = fold(text);
  const uses: RoleUse[] = [];
  let last: { end: number; roles: string[]; list: boolean } | null = null;
  for (const match of text.matchAll(party)) {
    const start = match.index,
      end = start + match[0].length;
    const { roles, many, colon } = rolesBefore(folded.slice(Math.max(0, start - 120), start));
    let own = [...roles, ...rolesAfter(folded.slice(end, end + 40))];
    let list = many || colon;
    // "Davacılar: A, B ve C" listesinde sıfat hepsine aittir.
    if (!own.length && last?.list && /^[ \t*_]*(?:,|ve|ile|\/)[ \t*_]*(?:\d{1,2}[-.)][ \t]*)?$/u.test(folded.slice(last.end, start))) {
      own = last.roles;
      list = true;
    }
    last = own.length ? { end, roles: own, list } : null;
    if (own.length) uses.push({ tag: match[0], start, end, roles: own, loose: colon && /^[ \t*_]+(?!(?:ve|ile)[ \t])[a-z]/u.test(folded.slice(end, end + 6)) });
  }
  return uses;
}
const opening = new RegExp('(?:^|[\\n/|;])[ \\t*_]*(?:\\d{1,2}[ \\t]*[-.)][ \\t]*)?(' + one + '(?:(?:[ \\t]*[/(-][ \\t]*|[ \\t]+)' + one + ')*)[ \\t]*\\)?[ \\t*_]*[:=]', 'gu');
/** "Kiracı : Melis [KİŞİ-1]": taraf satırındaki etiketler, araya sözcük girse de o tarafa aittir. Yalnız onay ekranındaki uyarı için. */
export function lineRoles(text: string): { tag: string; roles: string[] }[] {
  const folded = fold(text);
  const found: { tag: string; roles: string[] }[] = [];
  for (const match of folded.matchAll(opening)) {
    const { roles } = rolesBefore(match[0].replace(/^[\n/|;]/, ''));
    const from = match.index + match[0].length;
    // Satır; yeni bir sıfatta, cümle sonunda veya karşı tarafı anlatan sözcükte biter.
    const stop = new RegExp('[\\n;|]|\\.[ \\t]+(?=\\S)|' + one + '|(?<!\\p{L})(?:vekil|avukat|karsi|aleyhin|tarafin|ile[ \\t]|kars[iı])', 'u').exec(folded.slice(from));
    const end = stop ? from + stop.index : folded.length;
    for (const item of text.slice(from, end).matchAll(party)) {
      if ((folded.slice(from, from + item.index).match(/\p{L}+/gu) ?? []).length <= 6) found.push({ tag: item[0], roles });
    }
  }
  return found;
}
export function rolesByTag(text: string) {
  const found = new Map<string, Set<string>>();
  for (const { tag, roles, loose } of roleUses(text)) if (!loose) for (const role of roles) found.set(tag, (found.get(tag) ?? new Set()).add(role));
  return found;
}
