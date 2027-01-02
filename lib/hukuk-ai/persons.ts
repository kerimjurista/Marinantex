import { nameRanges } from './context';
import { genericWords } from './generic';
import { homographs, termNames, commonWord, firstNames, fold, ordinary, placeNames, softNames, surnames, verbLike } from './names';
import { known } from './phrases';
import { notName } from './not-names';
import { opposes, roleUses, roleWords } from './roles';
import { fitSuffix, isSuffix } from './suffix';
import { tagPattern } from './tags';
import { isWord, usedAsPerson, wordsReady } from './turkish';
import { add, isUpper, lower, nameKey, type Entity, type Vault } from './vault';

type Token = {
  start: number;
  end: number;
  raw: string;
  /** Sadeleştirilmiş yazım: küçük harf, Türkçe harfsiz, kesmesiz. */
  f: string;
  capital: boolean;
  /** Satırın çoğu büyük (veya küçük) harfse harf büyüklüğü bilgi vermez. */
  plain: boolean;
  first: boolean;
  soft: boolean;
  surname: boolean;
  common: boolean;
  place: boolean;
  role: boolean;
  title: boolean;
  phrase: boolean;
  line: number;
};
type Span = {
  start: number;
  end: number;
  value: string;
  /** Kesmesiz yazılmış ek: "ahmet yılmazın". */
  suffix: string;
  shape: 'full' | 'single' | 'initials' | 'initialed';
  roles: string[];
  /** Alt satıra kaymış olabilecek soyadının üstündeki ad; aynı kişi mi diye sorulur. */
  above?: Span;
};

const title = /^(?:bey|hanim|beyefendi|hanimefendi|teyze|amca|abi|abla|hoca)(?:$|(?:n?in|n?den|n?dan|y?e|y?a|y?i|l[ae]|l[ae]r)$)/;
// "av" ek almaz; "Avni" bir addır.
const roleWord = new RegExp('^(?:av$|' + roleWords.replace(/ /g, '|').replace(/\|av(?=\||$)/, '') + ')(?:l[ae]r)?(?:$|(?:n?i|n?in|n?[ae]|y[ae]|y?i|n?[dt][ae]n?|yl[ae]|l[ae]|s[iu]|s[iu]n[iae]n?|l[iu]k|ya|ye)$)');
// Bu sözcüklerden önceki ad bir kişiye değil kuruma veya yere aittir.
const institution = /^(?:subesi|sube|mahkemesi|mudurlugu|dairesi|noterligi|belediyesi|universitesi|hastanesi|lisesi|okulu|ilkokulu|mahallesi|mah|apartmani|sitesi|koyu|ilcesi|ili|caddesi|cad|sokagi|sokak|kaymakamligi|valiligi|barosu|adliyesi|bolgesi|havalimani|kanunu|yonetmeligi|limani|sigorta|bankasi)(?:n[iae]n?|nd[ae]n?|yl[ae])?$/;
// Taraf satırında kişi değil kurum bildiren son sözcükler.
const body = /^(?:kurumu|kurulusu|kurulu|baskanligi|bakanligi|hazinesi|hazine|idaresi|yonetimi|vakfi|dernegi|sendikasi|sirketi|kooperatifi|birligi|holding|hizmetleri|malikleri|odasi|federasyonu|konfederasyonu|partisi|ajansi|ofisi|bankasi|ltd|limited|anonim|sti|as|ticaret|sanayi|subesi|genel mudurlugu)$/;
// Alt satırda tek başına duran başlıklar soyadı sayılmaz.
const heading = new Set('konu dava talep sonuc delil esas karar tarih ek olay adalet madde ihtar teslim senet kanun gorev miras bedel hizmet imza kayit usul'.split(' '));
// İki sözcüğü de ad olabilen ama birlikte terim olan ikililer.
const legalPair = /^(?:esas karar|karar tarih|teslim tarih|olay tarih|dava (?:tarih|konu|deger|esas|karar)|kanun (?:madde|yol)|hizmet bedel|emek hizmet|ek (?:madde|karar|dava|senet)|is(?:ci|veren) ucret|genel mudur|sulh hukuk|tanik delil|ozel (?:hukum|kanun)|yazar kasa|gumus alti|kira bedel|asil (?:alacak|dava|karar)|taraf (?:vekil|tanik)|uzman hekim)$/;
const roleName = new RegExp('^(?:' + roleWords + ')$');
// Ardından ad gelen etiketler. İki noktalı yazımda küçük harfli ve bilinmeyen değer de ad sayılır.
const label = new RegExp(
  '(?<!\\p{L})(?:(?:anne|baba|ana|es|cocuk|kardes)?[ \\t]*ad[iı]?(?:[ \\t]*(?:ve|/)?[ \\t]*soyad[iı]?(?:[ \\t]*(?:,|/|ve)[ \\t]*adresi)?)?|soyad[iı]?|isim|ismi|hesap sahibi|imza|yetkilisi|temsilcisi|muris|mirasci(?:lar)?|surucu(?:su)?|yarali|teslim eden|teslim alan|hazir bulunan(?:lar)?|ihtar eden|itiraz eden|duzenleyen|muhendis[iı]?|hekim|doktor|dr|av|avukat|prof|doc|sayin|esi|oglu|kizi|kardesi|annesi|babasi|cocuk|cocugu|komsusu|gorevli|calisani|sahit|lehtar|vekil eden|karsi taraf|(?:' + roleWords + ')(?:l[ae]r)?(?:[iu]m(?:[iu]z)?|[iu])?)(?:n[iu]n[ \\t]+ad[iı])?(?:[ \\t]*ve[ \\t]+adresi)?\\.?[ \\t]*(?:\\([^)\\n]{0,24}\\)[ \\t]*)?([:=–-]?)[ \\t]*$',
  'u',
);
const certainLabel = /(?:anne|baba|ana)(?:s[iı]n[iı]n)?[ \t]*ad[iı]?[ \t]*[:=–-]?[ \t]*$|(?:^|[^\p{L}])(?:ad[iı]?[ \t]*(?:ve|\/)?[ \t]*soyad[iı]?(?:[ \t]*(?:,|\/|ve)[ \t]*adresi)?|isim|ismi)[ \t]*[:=][ \t]*$/u;
// Cümle başında sıfat olarak da sık geçen soyadları; tek başlarına bağlanmaz, işaretlenir.
const misleading = new Set('dogru guzel uzun temiz temel turk can ornek guven saglam ozgur yeni kisa parlak'.split(' '));
// Ad veya soyadı da olabilen, ad listelerinde bulunmayan sözcükler.
const maybeNames = new Set('yayla cavus ogun'.split(' '));
// Ad listesinde olup cümle başında çoğunlukla sözcük olarak geçenler: "Sera ürünleri", "Nadir hastalık".
const doubleMeaning = new Set('sera nadir fikri tufan mirac mahir azat serap'.split(' '));
const notInitials = new Set('tc as ao to tao tas tbk tmk ttk tck hmk cmk iik iyuk bk hk hd cd hgk cgk ybk khk gvk kvk vuk ssk sgk ktk kdv ek ke ts vs vb sk bam aym kvkk mk'.split(' '));

const cache = new Map<string, boolean>();
const isCommon = (word: string) => {
  let value = cache.get(word);
  if (value === undefined) {
    if (cache.size > 20000) cache.clear();
    cache.set(word, (value = commonWord(word)));
  }
  return value;
};
const suffixes = new Map<string, boolean>();
const ending = (text: string) => {
  let value = suffixes.get(text);
  if (value === undefined) {
    if (suffixes.size > 5000) suffixes.clear();
    suffixes.set(text, (value = isSuffix(text)));
  }
  return value;
};
/** "necatinin" → "necati" + "nin"; yalnız ses uyumu tutan ek ayrılır. */
function split(raw: string, accepts: (base: string) => boolean): { base: string; suffix: string } | null {
  for (let cut = raw.length - 1; cut > 2 && raw.length - cut < 6; cut--) {
    const base = raw.slice(0, cut);
    const suffix = raw.slice(cut);
    if (ending(suffix) && accepts(fold(base).replace(/['’]/g, '')) && fold(fitSuffix(base, suffix).text) === "'" + fold(suffix)) return { base, suffix };
  }
  return null;
}
const strongFirst = (word: string) => firstNames.has(word) && !softNames.has(word);
const lineOf = (text: string, at: number) => text.slice(text.lastIndexOf('\n', at - 1) + 1, (text.indexOf('\n', at) + 1 || text.length + 1) - 1);

function tokenize(text: string, folded: string): Token[] {
  const phrases: [number, number][] = [];
  const small = lower(text).length === text.length ? lower(text) : folded;
  for (const match of small.matchAll(known)) phrases.push([match.index, match.index + match[0].length]);
  let phrase = 0;
  const lines = new Map<number, boolean>();
  const plainLine = (at: number) => {
    const from = text.lastIndexOf('\n', at - 1) + 1;
    let value = lines.get(from);
    if (value === undefined) {
      const words = lineOf(text, at).replace(new RegExp(tagPattern, 'g'), '').match(/\p{L}{2,}/gu) ?? [];
      const upper = words.filter(isUpper).length,
        capital = words.filter((word) => /^\p{Lu}/u.test(word)).length;
      lines.set(from, (value = words.length > 0 && (upper > words.length * 0.6 || !capital)));
    }
    return value;
  };
  const tokens: Token[] = [];
  let line = 0,
    seen = 0;
  // Etiketlerin içine bakılmaz.
  for (const match of text.matchAll(new RegExp(tagPattern + "|[\\p{L}\\d]+(?:(?:(?<=(?<![\\p{L}\\d])\\p{L})['’](?=\\p{L}{2})|(?<=\\p{L})-(?=\\p{L}{2}))[\\p{L}\\d]+)*", 'gu'))) {
    if (match[0].startsWith('[')) continue;
    let raw = match[0];
    const pieces: [number, string][] = [];
    // "Öztürk-Demir" tek addır; "satış-kira" ve "davacı-karşı" iki sözcüktür.
    if (raw.includes('-')) {
      const parts = raw.split('-');
      const names = parts.map((part) => fold(part)).every((part, i) => (i === 0 && /^(?:el|al|es|ebu|ibn)$/.test(part)) || firstNames.has(part) || surnames.has(part) || (/^\p{Lu}/u.test(parts[i]) && !isCommon(part) && !placeNames.has(part)));
      if (names) pieces.push([0, raw]);
      else {
        let at = 0;
        for (const part of parts) {
          pieces.push([at, part]);
          at += part.length + 1;
        }
      }
    } else pieces.push([0, raw]);
    for (const [offset, piece] of pieces) {
      raw = piece;
      const start = match.index + offset,
        end = start + raw.length;
      for (const letter of text.slice(seen, start)) if (letter === '\n') line++;
      seen = start;
      if ((raw.match(/\p{L}/gu)?.length ?? 0) < 2 || (/\d/.test(raw) && !/^(?=(?:\D*\d){1,2}\D*$)[\p{L}015]{4,}$/u.test(raw))) continue;
      let f = fold(raw).replace(/['’]/g, '');
      // Tarama hatası: "0sman", "Ha1il".
      if (/\d/.test(f)) f = [f.replace(/0/g, 'o').replace(/1/g, 'i').replace(/5/g, 's'), f.replace(/0/g, 'o').replace(/1/g, 'l').replace(/5/g, 's')].sort((a, b) => Number(firstNames.has(b) || surnames.has(b) || isCommon(b)) - Number(firstNames.has(a) || surnames.has(a) || isCommon(a)))[0];
      while (phrase < phrases.length && phrases[phrase][1] <= start) phrase++;
      const inside = phrase < phrases.length && phrases[phrase][0] <= start && end <= phrases[phrase][1];
      const parts = f.split('-');
      // "yetki…" veya "süre…" gibi geniş kalıplar "Yetkiner" ve "Süreyya" adlarını kapsamaz.
      const own = inside && phrases[phrase][0] === start && phrases[phrase][1] === end && /^\p{Lu}/u.test(raw) && f.length > 4 && !isCommon(f) && !roleWord.test(f);
      const strong = strongFirst(f) || !!split(raw, (base) => base.length > 3 && strongFirst(base) && !isCommon(f));
      tokens.push({
        start,
        end,
        raw,
        f,
        capital: /^\p{Lu}/u.test(raw) || /^\d\p{Lu}/u.test(raw),
        plain: plainLine(start),
        first: strong && (!inside || f.length > 4),
        soft: softNames.has(f),
        surname: surnames.has(f) || (/.{3}(?:oglu|ogullari|gil)$/.test(f) && f !== 'ogullari') || parts.length > 1,
        common: isCommon(f),
        place: placeNames.has(f) || placeNames.has(f.replace(/(?:n?[dt][ae]n?|n?in|y?[ae]|li|lu)$/, '')),
        role: roleWord.test(f),
        title: title.test(f),
        phrase: inside && !own,
        line,
      });
    }
  }
  return tokens;
}

/** Metindeki ad adayları ile emin olunamayan sözcükler. */
function findSpans(text: string, folded: string, tokens: Token[], entities: Entity[]) {
  const spans: Span[] = [];
  const doubts = new Set<string>();
  const wholes = new Map<string, number>();
  const heads = new Set<string>();
  const partNames = new Set<string>();
  const learn = (value: string) => {
    const key = nameKey(value);
    if (!key.includes(' ')) return;
    wholes.set(key, key.split(' ').length);
    heads.add(key.split(' ')[0]);
    for (const part of key.split(' ')) if (part.length > 2) partNames.add(part);
  };
  for (const entity of entities) learn(entity.key.replace(/^\?|\|.*$/g, ''));
  const adjacent = (a: Token, b: Token | undefined) => !!b && /^[ \t]+$/.test(text.slice(a.end, b.start));
  const gapBefore = (at: number) => folded.slice(Math.max(folded.lastIndexOf('\n', at - 1) + 1, at - 90), at);
  const blocked = (token: Token) => (token.role || token.title || token.phrase) && !token.first;
  // Adın içinde veya taraf satırında ad da olabilen terim: "Mehmet Vekil Ertürk", "Ahmet Sayın".
  const ends = (token: Token) => /^[ \t]*(?:$|[\n,;(/|]|\.(?:[ \t]|$)|[-–][ \t])/u.test(text.slice(token.end, token.end + 6));
  const named = (token: Token | undefined) => !!token && !token.role && !token.title && !token.phrase && (token.surname || token.first || token.soft || (!token.common && !verbLike(token.f) && token.f.length > 2));
  const within = (current: Token, item: Token, after: Token | undefined) => {
    if (!current.first && !current.soft && !termNames.has(current.f)) return false;
    if (item.capital !== current.capital || (!item.capital && !item.plain)) return false;
    const known = termNames.has(item.f) || (!item.role && !item.title && item.capital && !item.plain);
    if (!known) return false;
    // Sıfattan sonra yeni bir ad başlıyorsa ("SATICI AHMET ALICI MEHMET KAYA") iki kişi birleştirilmez.
    if (after && !item.title && !item.plain && item.capital && !after.capital && termNames.has(item.f) && verbLike(after.f)) return true;
    if (after) return named(after) && !after.first && after.capital === item.capital;
    return termNames.has(item.f) && !item.title && ends(item) && !(item.role && item.plain && item.f !== 'vekil');
  };
  const honorific = /^(?:bay|bayan|sayin|hanim|bey|hoca|abi)$/;
  // "DAVACI: Adalet Küçük", "Adı Soyadı : Emek Taşçı": etiketin değeri 2–4 büyük harfli sözcükse addır; sözcükler terim olsa da.
  const slot = (from: number) => {
    const left = gapBefore(tokens[from].start).replace(/([:=][ \t]*)(?:(?:av|avukat|dr|prof|doc|uzm)\.?[ \t]*)+$/, '$1');
    if (!/[:=][ \t]*(?:\d{1,2}[-.)][ \t]*)?$/.test(left)) return 0;
    const key = left.replace(/[ \t]*\d{1,2}[-.)][ \t]*$/, '');
    const sure = certainLabel.test(key);
    if (!sure && !label.test(key)) return 0;
    let size = 0;
    for (; size < 5; size++) {
      const item = tokens[from + size];
      if (!item?.capital || (size && !adjacent(tokens[from + size - 1], item))) break;
      const after = adjacent(item, tokens[from + size + 1]) ? tokens[from + size + 1] : undefined;
      if ((item.role || item.title) && (!termNames.has(item.f) || (size && after?.first) || (size > 1 && item.title))) break;
    }
    // "Hakim: Vefa Uygun Katip: …": ardından iki nokta gelen son sıfat, sonraki kişinin etiketidir.
    if (size > 2 && tokens[from + size - 1].role && /^[ \t]*[:=]/.test(text.slice(tokens[from + size - 1].end, tokens[from + size - 1].end + 4))) size--;
    if (size < 2 || size > 4) return 0;
    const run = tokens.slice(from, from + size);
    const last = run[size - 1];
    const next = tokens[from + size];
    if (/^[ \t]*[:=]/.test(text.slice(last.end, last.end + 4)) || (last.plain && !ends(last) && !(next?.role && adjacent(last, next)))) return 0;
    if (run.some((item) => institution.test(item.f) || body.test(item.f)) || roleName.test(run.map((item) => item.f).join(' '))) return 0;
    return sure || run.some((item) => item.first || item.soft || item.surname || termNames.has(item.f) || !everyday(item)) ? size : 0;
  };
  const termBase = (item: Token) => (termNames.has(item.f) ? item.f : fold(split(item.raw, (base) => termNames.has(fold(base)))?.base ?? ''));
  // İki sözcük birlikte bilinen tek bir terimse ("İhtiyati Tedbir") kişi adı değildir.
  const oneTerm = (a: Token, b: Token) => a.phrase && b.phrase && [...lower(text.slice(a.start, b.end)).matchAll(known)].some((match) => match[0].length > a.raw.length + 1);
  const everyday = (token: Token) => token.common || verbLike(token.f) || ordinary.has(token.f);
  // Sözlükte olmayan ve gündelik bir sözcüğe benzemeyen sözcük.
  const unknown = (token: Token) => !blocked(token) && !token.common && !verbLike(token.f) && !token.place && token.f.length > 2;

  const startsSentence = (token: Token) => /(?:^|[.!?:][ \t]*|\n[ \t]*)$/.test(text.slice(Math.max(0, token.start - 4), token.start));
  const personal = (token: Token) => usedAsPerson(folded.slice(token.end, token.end + 160));
  const nameLike = (token: Token) => token.first || token.soft || token.surname || homographs.has(token.f) || maybeNames.has(token.f);
  /**
   * Sözlükte olan sözcük, harfi büyük diye ad sayılmaz: "Kasap dükkânı", "Yayla evi", "Güneş paneli".
   * Ad da olabiliyorsa cümledeki kullanıma bakılır: "Yayla kirayı ödemedi".
   */
  const plainWord = (token: Token) => {
    if (!wordsReady() || !(isWord(token.f) || homographs.has(token.f) || doubleMeaning.has(token.f))) return false;
    if (!nameLike(token)) return true;
    return (token.plain || startsSentence(token)) && !personal(token);
  };

  function scan(collect: boolean) {
    const taken = new Set<number>();
    let listed = -1;
    for (let i = 0; i < tokens.length; i++) {
      if (taken.has(i)) continue;
      const token = tokens[i];
      const next = adjacent(token, tokens[i + 1]) ? tokens[i + 1] : undefined;

      // Belgede tam hâli bilinen ad, her türlü yazımıyla.
      let count = 0,
        suffix = '';
      const own = nameKey(token.raw);
      for (let size = heads.has(own) ? Math.min(5, tokens.length - i) : 0; size > 1 && !count; size--) {
        const group = tokens.slice(i, i + size);
        if (group.some((item, at) => at > 0 && !adjacent(group[at - 1], item))) continue;
        const head = group.slice(0, -1).map((item) => item.raw).join(' ');
        const last = group.at(-1)!;
        if (wholes.has(nameKey(head + ' ' + last.raw))) count = size;
        else {
          const cut = split(last.raw, (base) => wholes.has(nameKey(head + ' ' + base)));
          if (cut && !surnames.has(last.f)) {
            count = size;
            suffix = cut.suffix;
          }
        }
      }
      let single = false;
      if (!count) count = slot(i);
      // "Davacı: Vekil Ertürk", "Kiracı: Hayati Kaya": taraf satırının başındaki terim.
      const opening = !token.first && termNames.has(token.f) && !honorific.test(token.f) && (token.capital || token.plain) && !!next && named(next) && next.capital === token.capital && !(next.first && !ends(next)) && /[:=][ \t]*(?:\d{1,2}[-.)][ \t]*)?$/.test(gapBefore(token.start)) && label.test(gapBefore(token.start));
      if (!count && (opening || !blocked(token)) && !(next && institution.test(next.f) && !token.first)) {
        const left = gapBefore(token.start);
        const match = label.exec(left);
        const sure = certainLabel.test(left);
        const colon = sure || !!match?.[1];
        const context = !!match;
        // "Tanıklarım A ve B": etiket listedeki sonraki adlar için de geçerlidir.
        const list = !context && listed >= 0 && /^[ \t]*(?:ve|ile|,|\/)[ \t]*$/.test(folded.slice(listed, token.start));
        const lone = !next || blocked(next) || everyday(next) || next.place;
        const titled = !!next?.title && (homographs.has(token.f) || (!token.common && !verbLike(token.f) && !token.place));
        const nameable = token.first || token.soft || token.surname || (unknown(token) && (token.capital || token.plain || context));
        let start = token.first || titled || opening;
        if (!start && (context || list)) {
          if (token.soft || token.surname) start = token.capital || colon || (!!next && !lone) || !everyday(token) || (!!next && (next.surname || next.first || next.soft));
          else if (unknown(token)) start = token.capital || colon || (!!next && (next.surname || next.first || next.soft || (unknown(next) && !next.capital)));
          else start = colon && token.capital && !token.common && !token.place;
          // "borçlu kartalcık itiraz etti": tek ve bilinmeyen sözcük maskelenmez, sorulur.
          if (!start && (unknown(token) || token.soft) && !token.place && !(isWord(token.f) && !nameLike(token))) doubts.add(token.raw);
        }
        if (!start && next && nameable && !next.role && !next.title) {
          const pair = next.first || (next.surname && !ordinary.has(next.f)) || (next.surname && next.capital && !next.plain) || (unknown(next) && (next.capital || next.plain));
          if (token.capital && !token.plain) start = pair && next.capital && !next.phrase && (!token.place || token.soft || next.first);
          else if (token.capital) start = pair && !next.phrase && !next.common && (token.surname || token.soft || unknown(token)) && !(ordinary.has(token.f) && ordinary.has(next.f)) && !token.place;
          else start = (next.surname && !ordinary.has(next.f) && !next.common && !token.common) || (token.soft && next.first);
        }
        if (start) {
          count = 1;
          let current = token;
          for (let at = i + 1; at < tokens.length && count < 5; at++) {
            const item = tokens[at];
            const after = adjacent(item, tokens[at + 1]) ? tokens[at + 1] : undefined;
            const inner = count < 3 && !(current.surname && !current.first && !current.soft) && within(current, item, after);
            if (!adjacent(current, item) || ((item.title || item.role) && !inner) || taken.has(at)) break;
            if (after && institution.test(after.f)) break;
            const closed = current.surname && !current.first;
            const same = item.capital === current.capital;
            let accept = item.first || inner;
            if (!accept && (item.surname || item.soft)) {
              accept = !item.phrase || item.capital;
              // "Ali doğru söyledi": düz metinde küçük harfli gündelik sözcük ad değildir.
              if (current.capital && !item.capital && !current.plain && (ordinary.has(item.f) || item.common)) accept = false;
              if (closed && ordinary.has(item.f) && !(item.capital && !item.plain)) accept = false;
            }
            if (!accept && !item.phrase && unknown(item)) accept = same && !(closed && (item.plain || !item.capital)) && !(count > 1 && !item.capital && !item.plain);
            // "Ayşe Deneme": düz metinde addan sonra gelen büyük harfli sözcük, gündelik de olsa soyadıdır; "Ayşe Telefon:" değildir.
            if (!accept && item.common && item.capital && current.capital && !item.plain && count === 1 && !item.phrase && !(after && item.place) && !/^[ \t]*[:=]/.test(text.slice(item.end, item.end + 4)) && (!current.common || current.first)) accept = true;
            // "Ahmet Bolu": düz metinde addan hemen sonraki yer adı soyadı olabilir.
            if (!accept && item.place && item.capital && !item.plain && count === 1 && !(after && institution.test(after.f))) accept = true;
            // "teslim eden: nurettin saygılı tc …": küçük harfli satırda gündelik sıfat olan soyadı.
            const adjective = !accept && count === 1 && current.first && current.plain && item.common && !item.phrase && !item.place && !verbLike(item.f) && item.f.length > 3;
            if (adjective && (context || list || /^[ \t]+tarafindan/.test(folded.slice(item.end, item.end + 14))) && /^[ \t]*(?:$|[\n,;(.]|(?:tc|t\.c|tckn|tel|telefon|gsm|cep|kimlik|adres|iban|tarafindan|ile|ve)(?!\p{L}))/u.test(folded.slice(item.end, item.end + 16))) accept = true;
            else if (adjective && !/^(?:isimli|adli)$/.test(item.f) && /(?:l[iu]|s[iu]z|c[iu]|[^aeiou]k)$/.test(item.f)) doubts.add(item.raw);
            if (!accept) {
              // Addan sonra kalan ve soyadı olabilecek sözcük sessizce geçilmez.
              if (count === 1 && !(item.phrase && !(termNames.has(item.f) && item.capital && !after?.capital)) && ((item.capital && !item.plain) || (!item.common && !verbLike(item.f) && !item.place))) doubts.add(item.raw);
              break;
            }
            count++;
            current = item;
          }
          // "davalı: şiyar bilen": iki noktadan sonra satır yalnız addan oluşuyorsa bütün sözcükler alınır.
          if (colon && count < 3) {
            const whole = /^[\p{L}'’-]+(?:[ \t]+[\p{L}'’-]+){1,2}(?=[ \t]*(?:$|[\n,;(]))/u.exec(text.slice(token.start, token.start + 80));
            const size = whole ? tokens.slice(i, i + 3).filter((item) => item.end <= token.start + whole[0].length).length : 0;
            if (size > count && tokens.slice(i, i + size).every((item) => !item.role && !item.title && !(item.phrase && !item.capital))) count = size;
          }
          single = count === 1;
          if (context || list) listed = tokens[i + count - 1].end;
          const last = tokens[i + count - 1];
          if (single && !context && !list && !titled && (!token.first || (doubleMeaning.has(token.f) && plainWord(token)))) count = 0;
          else if (!surnames.has(last.f) && !firstNames.has(last.f)) {
            const cut = split(last.raw, (base) => (count > 1 ? surnames.has(base) || firstNames.has(base) : strongFirst(base)));
            if (cut) suffix = cut.suffix;
          }
        }
        // Tek başına ad: bilinen kişilerin ad veya soyadı.
        if (!count) {
          const cut = partNames.has(own) ? { suffix: '' } : split(token.raw, (base) => base.length > 2 && partNames.has(nameKey(base)));
          if (cut) {
            const usual = everyday(token) || ordinary.has(fold(token.raw.slice(0, token.raw.length - cut.suffix.length))) || softNames.has(token.f) || token.place;
            const informative = token.capital && !token.plain && !/(?:^|[.!?:]\s*|\n\s*)$/.test(text.slice(Math.max(0, token.start - 4), token.start) || '');
            if (!usual || informative || (token.capital && !token.plain && !misleading.has(token.f))) {
              count = 1;
              suffix = cut.suffix;
            } else if (!token.phrase) doubts.add(token.raw);
          } else if (plainWord(token)) {
            // Gündelik sözcük: kuşku yok.
          } else if (wordsReady() && !token.phrase && !token.role && !token.title && nameLike(token) && (token.plain || startsSentence(token)) && personal(token)) doubts.add(token.raw);
          else if (token.capital && !token.plain && !(ordinary.has(token.f) && /(?:^|[.!?:][ \t]*|\n[ \t]*)$/.test(text.slice(Math.max(0, token.start - 4), token.start))) && !token.phrase && !token.common && !verbLike(token.f) && (unknown(token) || token.soft || token.surname)) doubts.add(token.raw);
          // Tamamı küçük veya büyük harfli satırda harf büyüklüğü yol göstermez; tanınmayan sözcük işaretlenir.
          else if (token.plain && !token.phrase && !token.common && !verbLike(token.f) && token.f.length > 3 && (unknown(token) || token.soft)) doubts.add(token.raw);
          else if (token.plain && !token.phrase && token.soft && next?.surname && next.plain) doubts.add(token.raw).add(next.raw);
        }
        if (!count && !token.phrase && homographs.has(token.f) && !plainWord(token)) {
          const before = text.slice(0, token.start).match(/(?:^|[.!?:;\n])[ \t]*$|(\p{L}+)[ \t]+$/u);
          const opens = !!before && (!before[1] || /(?:[iu]m|[iu]m[iu]z)$/.test(fold(before[1])));
          const acts = !!next && (/^(?:ile|bana|beni|bende|benden|benimle|bize|bizi|bizden|bizimle|ona|onu)$/.test(next.f) || /(?:[dt][iu]|[dt][iu]l[ae]r|yor|yorlar|m[iu]s)$/.test(next.f));
          if (acts || (opens && !!next && /[iuae]$/.test(next.f) && !/(?:s[iu]|l[ae]r[iu]|(?:neden|sebeb)iyle|hukuku|kirici)$/.test(next.f)) || (token.capital && /^['’]\p{Ll}/u.test(text.slice(token.end, token.end + 2)))) doubts.add(token.raw);
        }
      }
      // "Davacı Adalet Kaynak ödemedi": ad da olabilen iki sözcük yan yana büyük harfliyse sessiz geçilmez.
      if (!count && next && !taken.has(i + 1) && (token.capital ? next.capital : token.plain && !next.capital && label.exec(gapBefore(token.start))?.[1])) {
        const [a, b] = [token, next].map(termBase);
        if (a && b && !legalPair.test(a + ' ' + b) && !((a !== token.f || b !== next.f) && oneTerm(token, next))) doubts.add(token.raw).add(next.raw);
      }
      if (!count) continue;
      const last = tokens[i + count - 1];
      for (let at = i; at < i + count; at++) taken.add(at);
      const end = last.end - suffix.length;
      const value = text.slice(token.start, end).replace(/\s+/g, ' ');
      if (count > 1) learn(value);
      if (collect) {
        const initial = /(?<![\p{L}\d.])(\p{Lu})\.[ \t]?$/u.exec(text.slice(Math.max(0, token.start - 4), token.start));
        const own = count === 1 && !!initial;
        spans.push({ start: own ? token.start - initial[0].length : token.start, end, value: own ? initial[0].trim() + ' ' + value : value, suffix, shape: own ? 'initialed' : count > 1 ? 'full' : 'single', roles: [] });
      }
      i += count - 1;
    }
  }
  // İlk geçişte tam adlar öğrenilir, ikincide küçük harfli ve kısa geçişleri de bulunur.
  scan(false);
  doubts.clear();
  scan(true);

  // "M. Yılmaz": yalnız bilinmeyen soyadı da olsa addır.
  for (const match of text.matchAll(/(?<![\p{L}\d.])(\p{Lu})\.[ \t]?(\p{Lu}\p{L}{2,})(?![\p{L}])/gu)) {
    const token = tokens.find((item) => item.end === match.index + match[0].length);
    if (!token || blocked(token) || token.common || token.place || spans.some((span) => span.start < token.end && token.start < span.end)) continue;
    spans.push({ start: match.index, end: token.end, value: match[1] + '. ' + match[2], suffix: '', shape: 'initialed', roles: [] });
  }
  // "A.Y.", "Y. K.", "c.t. isimli"
  for (const match of text.matchAll(/(?<![\p{L}\d.])(?:\p{L}\.[ \t]?){1,2}\p{L}\.(?![\p{L}\d])/gu)) {
    const letters = fold(match[0]).replace(/[^\p{L}]/gu, '');
    const after = folded.slice(match.index + match[0].length, match.index + match[0].length + 14);
    const context = label.test(gapBefore(match.index)) || /^[ \t]*(?:isimli|adli|bey|hanim)/.test(after);
    if (/^[ \t]*(?:m\.|md|madde|sayili|\d)/.test(after) || (notInitials.has(letters) && !(letters === 'mk' && context)) || /\d[ \t]*$/.test(gapBefore(match.index))) continue;
    if (!/^\p{Lu}/u.test(match[0]) && !context) continue;
    if (spans.some((span) => span.start < match.index + match[0].length && match.index < span.end)) continue;
    spans.push({ start: match.index, end: match.index + match[0].length, value: match[0].trim(), suffix: '', shape: 'initials', roles: [] });
  }
  // Alt alta tek tek yazılmış ad ve soyad aynı kişidir.
  for (let i = 0; i + 1 < tokens.length; i++) {
    const [a, b] = [tokens[i], tokens[i + 1]];
    if (b.line !== a.line + 1 || !a.capital || !b.capital || [a, b].some((item) => blocked(item) || (item.common && !item.surname) || item.place || lineOf(text, item.start).trim() !== item.raw)) continue;
    if (!a.first && !a.soft && !unknown(a)) continue;
    const inside = spans.filter((span) => span.start < b.end && a.start < span.end);
    for (const span of inside) spans.splice(spans.indexOf(span), 1);
    spans.push({ start: a.start, end: b.end, value: a.raw + ' ' + b.raw, suffix: '', shape: 'full', roles: [] });
    i++;
  }
  // "Kiraya veren : Hüseyin Avni⏎ERTÜRK": tek başına satırda duran soyadı üstteki ada aittir; ad zaten tamsa sorulur.
  for (const token of tokens) {
    if (!token.capital || lineOf(text, token.start).trim() !== token.raw || token.role || token.title || token.phrase || token.place) continue;
    const upper = spans.find((span) => span.end <= token.start && /^[ \t]*\r?\n(?:[ \t]*\r?\n)?[ \t]*$/.test(text.slice(span.end, token.start)) && lineOf(text, span.start).trim() !== text.slice(span.start, span.end));
    if (!upper || upper.suffix || !['full', 'single'].includes(upper.shape) || (token.common && !token.surname && !termNames.has(token.f)) || heading.has(token.f)) continue;
    const own = spans.findIndex((span) => span.start < token.end && token.start < span.end);
    if (own >= 0) spans.splice(own, 1);
    const parts = nameKey(upper.value).split(' ');
    const complete = parts.length > 1 && surnames.has(parts.at(-1)!);
    const next = (text.slice(upper.end, token.start).match(/\n/g) ?? []).length === 1;
    if (!complete && next && !token.first && (token.surname || !everyday(token))) {
      upper.value += ' ' + token.raw;
      upper.end = token.end;
      upper.shape = 'full';
    } else spans.push({ start: token.start, end: token.end, value: token.raw, suffix: '', shape: 'single', roles: [], above: upper });
  }
  return { spans: spans.sort((a, b) => a.start - b.start), doubts };
}

const shares = (a: string[], b: string[]) => a.some((role) => b.includes(role));
/** Sıfatlardan biri bilinmiyorsa veya ortaksa aynı kişi olabilir. */
const compatible = (a: string[], b: string[]) => !a.length || !b.length || shares(a, b);

/** Kişileri etiketler. source: yazımı korunan asıl metin; text ile aynı uzunluktadır. suspects: maskelenmeyen ama ad olabilecek sözcükler. */
export function maskPersons(text: string, start: Vault, source = text): { text: string; vault: Vault; suspects: string[] } {
  let vault = start;
  const folded = fold(text);
  const tokens = tokenize(text, folded);
  const { spans, doubts } = findSpans(text, folded, tokens, vault.entities.filter((entity) => entity.kind === 'KİŞİ'));

  // Sıfatlar, adların yerine geçici etiket konmuş metinden okunur; "Davacılar: A ve B" listesi de böyle tanınır.
  let draft = '',
    at = 0;
  const places = new Map<number, Span>();
  for (const span of spans) {
    draft += text.slice(at, span.start);
    places.set(draft.length, span);
    draft += '[KİŞİ-1]';
    at = span.end;
  }
  draft += text.slice(at);
  const merge = (tag: string, roles: string[]) => {
    const entity = vault.entities.find((item) => item.tag === tag);
    if (!entity || roles.every((role) => entity.roles?.includes(role))) return;
    vault = { ...vault, entities: vault.entities.map((item) => (item === entity ? { ...item, roles: [...new Set([...(item.roles ?? []), ...roles])] } : item)) };
  };
  for (const use of roleUses(draft)) {
    const span = places.get(use.start);
    if (span) span.roles = use.roles;
    else merge(use.tag, use.roles);
  }

  const tags = new Map<Span, string>();
  const put = (value: string, candidates?: string[], mark = '') => {
    const next = add(vault, 'KİŞİ', value, candidates, mark);
    vault = next.vault;
    return next.tag;
  };
  const named = () => vault.entities.filter((entity) => entity.kind === 'KİŞİ' && !entity.candidates);
  const plainKey = (entity: Entity) => nameKey(entity.key.replace(/^\?|\|.*$/g, ''));

  // "Mehmet Ali", belgede "Mehmet Ali Taşbaş" varken onun kısa hâli olabilir; "Ali Taşbaş" ise başka biri olabilir.
  const wholeKeys = new Set([...named().map(plainKey), ...spans.filter((span) => span.shape === 'full').map((span) => nameKey(span.value))]);
  const longer = (key: string) => [...wholeKeys].filter((whole) => whole.length > key.length && (' ' + whole + ' ').includes(' ' + key + ' '));
  const partial = new Set<Span>();
  for (const span of spans) {
    if (span.shape !== 'full') continue;
    const kin = longer(nameKey(span.value));
    // Zıt sıfatla geçen "Ali Taşbaş" ayrı kişidir, sorulmaz.
    if (kin.length && !kin.every((whole) => spans.some((other) => nameKey(other.value) === whole && other.roles.some((role) => span.roles.some((own) => opposes(own, role)))))) partial.add(span);
  }

  // 1. Tam adlar metindeki sırayla numaralanır; tek adlar sonra onlara bağlanabilir.
  for (const span of spans) {
    if (span.shape !== 'full' || partial.has(span)) continue;
    const key = nameKey(span.value);
    const twins = named().filter((entity) => plainKey(entity) === key);
    // Kullanıcının ayırdığı aynı adlı iki taraf yalnız sıfatla seçilir.
    if (twins.length > 1) {
      const own = twins.filter((entity) => shares(entity.roles ?? [], span.roles));
      tags.set(span, own.length === 1 ? own[0].tag : put(span.value, twins.map((entity) => entity.tag)));
    } else tags.set(span, put(span.value));
    merge(tags.get(span)!, span.roles);
  }

  // 2. Tek ad, soyadı ve baş harfler.
  type Group = { key: string; value: string; roles: string[]; spans: Span[]; candidates: string[] };
  const groups: Group[] = [];
  for (const span of spans) {
    if (tags.has(span)) continue;
    const key = nameKey(span.value);
    const letters = key.replace(/[^\p{L}]/gu, '');
    if (span.above) {
      const kin = named().filter((entity) => plainKey(entity).split(' ').includes(key)).map((entity) => entity.tag);
      groups.push({ key: key + '|' + span.start, value: span.value, roles: [], spans: [span], candidates: [...new Set([tags.get(span.above), ...kin])].filter((tag): tag is string => !!tag) });
      continue;
    }
    let found: Entity[];
    // Soyadı da yazılmış kısa ad kendiliğinden bağlanmaz.
    let sure = true;
    if (partial.has(span)) {
      found = named().filter((entity) => plainKey(entity) === key);
      if (!found.length) {
        found = named().filter((entity) => longer(key).includes(plainKey(entity)));
        sure = found.every((entity) => plainKey(entity).startsWith(key + ' ')) && !surnames.has(key.split(' ').at(-1)!);
      }
    } else if (span.shape === 'initials') found = named().filter((entity) => plainKey(entity).replace(/[. ]/g, '') === letters);
    else if (span.shape === 'initialed') {
      const [letter, word] = [key[0], key.replace(/^.\.\s*/, '')];
      const kin = named().filter((entity) => plainKey(entity).split(' ').slice(1).includes(word));
      const own = kin.filter((entity) => plainKey(entity).startsWith(letter));
      found = own.length ? own : [];
      if (!own.length && kin.length) {
        groups.push({ key, value: span.value, roles: span.roles, spans: [span], candidates: kin.map((entity) => entity.tag) });
        continue;
      }
    } else found = named().filter((entity) => plainKey(entity).split(' ').includes(key));
    const match = found.filter((entity) => compatible(entity.roles ?? [], span.roles));
    const same = found.filter((entity) => shares(entity.roles ?? [], span.roles));
    const link = !sure ? undefined : found.length === 1 && match.length === 1 ? found[0] : same.length === 1 && match.length === 1 ? same[0] : undefined;
    if (link) {
      tags.set(span, link.tag);
      merge(link.tag, span.roles);
      continue;
    }
    let candidates = found.map((entity) => entity.tag);
    // "Y.K." belgede "Yusuf Karabey" varken kesin sayılmaz, sorulur.
    if (span.shape === 'initials' && !found.length) candidates = named().filter((entity) => plainKey(entity).includes(' ') && plainKey(entity).split(' ').map((part) => part[0]).join('') === letters).map((entity) => entity.tag);
    const group = groups.find((item) => item.key === key && (span.roles.length ? shares(item.roles, span.roles) : !item.roles.length));
    if (group) group.spans.push(span);
    else groups.push({ key, value: span.value, roles: span.roles, spans: [span], candidates });
  }
  // Sıfatsız tek ad, aynı adlı tek gruba katılır; birden çok grup varsa ayrı kalır ve sorulur.
  for (const group of groups.filter((item) => !item.roles.length)) {
    const kin = groups.filter((item) => item.key === group.key && item.roles.length);
    if (kin.length === 1 && !group.candidates.some((tag) => !kin[0].candidates.includes(tag)) && !group.candidates.length) {
      kin[0].spans.push(...group.spans);
      groups.splice(groups.indexOf(group), 1);
    }
  }
  const several = (key: string) => groups.filter((item) => item.key === key).length > 1;
  const made = new Map<Group, string>();
  for (const group of groups.sort((a, b) => a.spans[0].start - b.spans[0].start)) {
    const ask = group.candidates.length > 0 || several(group.key);
    const tag = put(group.value, ask ? group.candidates : undefined, ask && group.roles.length ? '|' + [...group.roles].sort().join('+') : '');
    made.set(group, tag);
    for (const span of group.spans) tags.set(span, tag);
    merge(tag, group.roles);
  }
  for (const [group, tag] of made) {
    const kin = [...made].filter(([item, other]) => item.key === group.key && other !== tag).map(([, other]) => other);
    if (kin.length) vault = { ...vault, entities: vault.entities.map((entity) => (entity.tag === tag ? { ...entity, candidates: [...new Set([...(entity.candidates ?? []), ...kin])] } : entity)) };
  }

  let result = '';
  at = 0;
  for (const span of spans) {
    result += source.slice(at, span.start) + tags.get(span) + (span.suffix ? "'" + span.suffix : '');
    at = span.end + span.suffix.length;
  }
  result = quiet(result + source.slice(at));
  const rest = new Set(fold(result.replace(new RegExp(tagPattern, 'g'), ' ')).match(/[\p{L}\d'’-]+/gu) ?? []);
  return { text: result, vault, suspects: [...doubts].filter((word) => !notName(word)).filter((word) => rest.has(fold(word)) || [...rest].some((item) => item.startsWith(fold(word) + "'") || item.startsWith(fold(word) + '’'))) };
}

/**
 * Metnin yazımı değişmez. Tek istisna: sunucunun ad saydığı ifadede, adı olmadığı anlaşılamayan sözcük küçük harfe iner;
 * böyle sözcükler ayrıca kullanıcıya sorulur.
 */
function quiet(text: string) {
  for (const { start, end } of nameRanges(text).reverse()) {
    const run = text.slice(start, end);
    let result = '',
      at = 0;
    for (const word of genericWords(run)) {
      const value = run.slice(word.start, word.end);
      result += run.slice(at, word.start) + (word.safe ? value : value.toLocaleLowerCase('tr-TR'));
      at = word.end;
    }
    text = text.slice(0, start) + result + run.slice(at) + text.slice(end);
  }
  return text;
}
