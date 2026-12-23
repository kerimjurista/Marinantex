import { commonWord, firstNames, fold, lowerSame, placeNames, verbLike } from './names';
import { roleWords } from './roles';

// Adres bir yol veya mahalle sözcüğüyle başlar; numara, daire ve ilçe/il adıyla sürer. Cümle veya satır sonunda biter.
const road = '(?:mahallesi|mahalle|mah|mh|caddesi|cadde|cad|cd|soka[gk]i|sokak|sok|sk|bulvari|blv|bulv|sitesi|koyu|mevkii)';
const short = /^(?:mah|mh|cad|cd|sok|sk|blv|bulv|no|apt|ap|k|d|kat)$/;
const unit = /^(?:no|numara|numarasi|kat|k|daire|d|blok|apt|ap|apartmani|sitesi|sit|ic|kapi|bina|merkez|ilcesi|ili|koyu|plaza|is|merkezi|hani)$/;
const famous = /(?:gazi mustafa kemal|mustafa kemal ataturk|fatih sultan mehmet|maresal fevzi cakmak|yavuz sultan selim|kanuni sultan suleyman|haci bektas veli|kazim karabekir pasa)$/;
const date = /^\d{1,2}[./]\d{1,2}[./]\d{2,4}/;
const amount = /^\d[\d.]*(?:,\d{1,2})?[ \t]?(?:tl|₺|try|lira|usd|eur|dolar|euro)(?!\p{L})/u;
const role = new RegExp('^(?:' + roleWords + ')(?:$|[\\p{L}]{0,6}$)', 'u');
const labels = /^(?:telefon|tel|gsm|cep|faks|tc|tckn|kimlik|eposta|posta|email|mail|iban|vergi|takip|dava|tutar|bedel|alacak|borc|dosya|konu|pasaport|adres)\p{L}*$/u;

type Word = { text: string; at: number; end: number };
const wordAt = (view: string, at: number): Word | null => {
  const match = /^[\p{L}\d]+/u.exec(view.slice(at, at + 60));
  return match ? { text: match[0], at, end: at + match[0].length } : null;
};
// "Moda Caddesi", "7. Cad.", "Kıbrıs Şehitleri Caddesi": sonraki yol bölümü.
const nextRoad = new RegExp('^(?:[\\p{L}\\d]+\\.?[ \\t]+){1,4}?' + road + '(?![\\p{L}\\d])', 'u');

/** Yol sözcüğünden sonra adresin bittiği yer. */
function addressEnd(text: string, view: string, from: number) {
  let end = from;
  let at = from;
  // Yol veya birim sözcüğünden sonra rakam, yer adından sonra yalnız yer adı beklenir.
  let numbers = true;
  let last = /[\p{L}\d]+$/u.exec(view.slice(Math.max(0, from - 20), from))?.[0] ?? '';
  let extra = 0;
  for (;;) {
    const gap = /^(?:[ \t]*[,/:–-][ \t]*|\.?[ \t]*[/:-]?[ \t]*)/.exec(view.slice(at, at + 12))![0];
    if (gap.includes('.') && !short.test(last) && !/^\d+$/.test(last)) break;
    const word = wordAt(view, at + gap.length);
    if (!word || (!gap && !/\d$/.test(last))) break;
    const rest = view.slice(word.at, word.at + 90);
    if (date.test(rest) || amount.test(rest) || /^(?:19|20)\d{2}[ \t]*\//.test(rest)) break;
    const sentence = gap.includes('.') && gap.trim() === '.';
    const open = nextRoad.exec(rest);
    if (open && !/[.,;][ \t]/.test(open[0].replace(/\d+\.[ \t]/g, '').replace(/^(?:[\p{L}]+\.[ \t]+)$/u, '')) && !open[0].split(/[ \t]+/).slice(0, -1).some((part) => role.test(part) || labels.test(part)) && !(open[0].split(/[ \t]+/).length > 3 && open[0].split(/[ \t]+/).slice(0, -1).some((part) => commonWord(part) || verbLike(part)))) {
      at = end = word.at + open[0].length;
      last = /[\p{L}\d]+$/u.exec(open[0])![0];
      numbers = true;
      continue;
    }
    // "Umut Apt.", "Mavi Kent Sitesi": bina adı.
    const building = /^(?:\p{L}+[ \t]+){1,2}(?:apt|ap|apartmani|sitesi|sit|plaza|konutlari|evleri|is merkezi|hani)(?!\p{L})/u.exec(rest);
    if (building && !role.test(word.text) && !labels.test(word.text)) {
      at = end = word.at + building[0].length;
      last = /\p{L}+$/u.exec(building[0])![0].replace(/^sitesi$/, 'apt');
      numbers = true;
      continue;
    }
    if (/^\d/.test(word.text)) {
      if (!numbers || (sentence && !short.test(last))) break;
      // "5/3", "12-A", "112/7"
      const number = /^\d{1,5}\p{L}?(?![\p{L}])(?:[ \t]?[/-][ \t]?(?:\d{1,4}\p{L}?|\p{L})(?![\p{L}\d]))*/u.exec(rest);
      if (!number) break;
      at = end = word.at + number[0].length;
      last = number[0];
      numbers = false;
      continue;
    }
    if (unit.test(word.text) && !(word.text === 'is' && !/^is (?:merkezi|hani)/.test(rest)) && !(word.text === 'd' && /^d\./.test(rest) && !/^d\.[ \t]*\d/.test(rest))) {
      at = end = word.end;
      last = word.text;
      numbers = true;
      continue;
    }
    // Tek harfli blok veya kapı: "A Blok", "No: B".
    if (word.text.length === 1 && (/^\p{L}[ \t]+blok/u.test(rest) || short.test(last))) {
      at = end = word.end;
      last = word.text;
      continue;
    }
    if (sentence && !short.test(last)) break;
    if (placeNames.has(word.text)) {
      at = end = word.end;
      last = word.text;
      numbers = false;
      continue;
    }
    // Listede olmayan ilçe veya belde: yalnız bir il adından veya satır sonundan hemen önceyse.
    const capital = /^\p{Lu}/u.test(text.slice(word.at));
    const tail = view.slice(word.end, word.end + 30);
    if (capital && extra < 1 && !role.test(word.text) && !labels.test(word.text) && !commonWord(word.text) && !firstNames.has(word.text)) {
      const next = /^[ \t]*[/,-]?[ \t]*([\p{L}]+)/u.exec(tail);
      if ((next && placeNames.has(next[1])) || /^[ \t]*(?:$|\n|[.;)])/.test(tail)) {
        at = end = word.end;
        last = word.text;
        numbers = false;
        extra++;
        continue;
      }
    }
    break;
  }
  return end;
}

/** Etiketli ve etiketsiz adresler. Etiket sözcüğü ("Adres:") sunucuda reddedildiği için adresle birlikte gider. */
export function maskAddresses(text: string, tag: (value: string) => string) {
  let view = fold(text);
  let result = '';
  let at = 0;
  // 1. "Adres: …"
  for (const match of view.matchAll(/(?<!\p{L})(?:(?:acik|tebligat|ikametgah|is|ev) )?adres(?:i|im|leri)?[^\S\n]*[:=][^\S\n]*(?=[\p{L}\d])/gu)) {
    let from = match.index + match[0].length;
    if (match.index < at) continue;
    // Ödeme emrindeki "adı soyadı ve adresi: Ad Soyad, adres": virgülden önceki bölüm addır.
    const both = /soyad\p{L}*[ \t]*(?:,|\/|ve)[ \t]*$/u.test(view.slice(Math.max(0, match.index - 24), match.index));
    const comma = both ? /^[^\n,;[]{3,60},[ \t]*/u.exec(view.slice(from, from + 64)) : null;
    if (both && (!comma || nextRoad.test(comma[0]))) continue;
    if (comma) from += comma[0].length;
    const line = /^[^\n;[]*/.exec(view.slice(from, from + 300))![0];
    let stop = line.length;
    for (const word of line.matchAll(/[\p{L}\d]+/gu)) {
      const rest = line.slice(word.index);
      const before = line.slice(0, word.index);
      const dot = /([\p{L}\d]+)[ \t]*\.[ \t]+$/u.exec(before);
      const ends = dot && !short.test(dot[1]) && !/^\d+$/.test(dot[1]) && !(dot[1].length < 4 && /^\d/.test(rest));
      if (ends || date.test(rest) || amount.test(rest) || (word.index > 0 && (role.test(word[0]) || labels.test(word[0]) || /^(?:adresin\p{L}*|olan|oturan|mukim|ikamet)$/u.test(word[0])))) {
        stop = word.index;
        break;
      }
    }
    const value = line.slice(0, stop).replace(/[ \t,.:(–-]+$/u, '');
    if (value.length < 3) continue;
    result += text.slice(at, both ? from : match.index) + tag(text.slice(from, from + value.length));
    at = from + value.length;
  }
  text = result + text.slice(at);

  // 2. Etiketsiz: "Caferağa Mahallesi Moda Caddesi No 45"
  view = fold(text);
  result = '';
  at = 0;
  for (const match of view.matchAll(new RegExp('(?<![\\p{L}\\d])' + road + '(?![\\p{L}\\d])', 'gu'))) {
    if (match.index < at) continue;
    const before = view.slice(at, match.index);
    // Yol adı en çok iki sözcüktür; bilinen uzun adlar ayrıca tanınır.
    const words = Array.from(before.slice(before.lastIndexOf('\n') + 1).matchAll(/[\p{L}\d]+/gu)).slice(-3);
    const gapAfter = (i: number) => {
      const line = before.slice(before.lastIndexOf('\n') + 1);
      return line.slice(words[i].index! + words[i][0].length, words[i + 1]?.index ?? line.length);
    };
    if (!words.length || !/^\.?[ \t]+$/.test(gapAfter(words.length - 1))) continue;
    const base = at + before.lastIndexOf('\n') + 1;
    const nearest = words.length - 1;
    const near = words[nearest][0];
    // "aynı mahalle", "bu cadde": adres değildir.
    if (role.test(near) || /^(?:ayni|bu|o|su|bir|ilgili|soz|konusu|her|ara|ana|yan|hangi)$/.test(near) || /\]$/.test(before.trimEnd()) || (/^(?:cad|cd|sok|sk|mah|mh|sitesi|koyu|mevkii)$/.test(match[0]) === false && /^(?:mahalle|cadde|sokak)$/.test(match[0]) && commonWord(near) && !/^\p{Lu}/u.test(text.slice(base + words[nearest].index!)))) continue;
    let first = nearest;
    const line = before.slice(before.lastIndexOf('\n') + 1).trimEnd();
    if (famous.test(line)) first = Math.max(0, nearest - 2);
    else if (nearest > 0 && /^[ \t]+$/.test(gapAfter(nearest - 1))) {
      const word = words[nearest - 1];
      const own = text.slice(base + word.index!);
      const capital = /^\p{Lu}/u.test(own) || lowerSame(text.slice(base, base + line.length)) === text.slice(base, base + line.length);
      const third = nearest > 1 && /^[ \t]+$/.test(gapAfter(nearest - 2)) && firstNames.has(words[nearest - 2][0]);
      if (capital && !third && !/^\d+$/.test(near) && !/^\d/.test(word[0]) && !commonWord(word[0]) && !role.test(word[0]) && !verbLike(word[0]) && !placeNames.has(word[0])) first = nearest - 1;
    }
    const from = base + words[first].index!;
    const end = addressEnd(text, view, match.index + match[0].length);
    result += text.slice(at, from) + tag(text.slice(from, end));
    at = end;
  }
  return result + text.slice(at);
}
