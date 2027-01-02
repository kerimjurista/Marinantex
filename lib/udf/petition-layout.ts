import type { JSONContent } from '@tiptap/react';
import type { Block, Run } from '@/lib/hukuk-ai/draft';
import { tagPattern } from '@/lib/hukuk-ai/tags';

/**
 * Noblerai'nin yazdığı dilekçeyi mahkemeye verilen dilekçe düzeninde editör belgesine çevirir:
 * ortalı makam, hizalı taraf satırları, aralıklı bölüm başlıkları, numaralı açıklamalar, sağda imza, sonda ekler.
 * Aralıklar boş satırla değil paragraf ayarıyla verilir; UDF'de, Word'de ve PDF'de aynı kalır.
 */
const upper = (text: string) => text === text.toLocaleUpperCase('tr-TR') && /\p{L}/u.test(text);
const lower = (text: string) => text.toLocaleLowerCase('tr-TR');
export const blockPlain = (block: Block) => block.runs.map((run) => run.text).join('').trim();

const AUTHORITY = /MAHKEME|H[ÂA]KİM|SAVCILI|BAŞKANLI|MÜDÜRLÜ|DAİRESİ|KURUL|HEYET|MAKAM|MERCİ|VALİLİ|KAYMAKAM|BELEDİYE|BAKANLI|NOTERLİ/u;
const FACTS = /^(?:olaylar(?: ve açıklamalar)?|açıklamalar(?:ımız)?)$/u;
const LAW = /^hukuk[iî] (?:sebepler|nedenler|dayanak(?:lar)?)$/u;
const EVIDENCE = /^(?:hukuk[iî] |sübut )?deliller(?:imiz)?$/u;
const RESULT = /^(?:sonuç(?: ve (?:talep|istem))?|netice(?: ve talep|-?i talep)|talep sonucu|istem sonucu)$/u;
const ANNEX = /^ek(?:ler|leri)?$/u;
const SECTIONS = [FACTS, LAW, EVIDENCE, RESULT, ANNEX];
const SIGNATURE = /^(?:tarih(?!\p{L})|av\.|avukat|vekili|(?:\p{L}+ ){0,3}vekil[iı]?$|\(?(?:e-)?imza|\[?(?:tarih|imza|ad soyad|avukat)|\{\{(?:tarih|avukat)|[\d….]+\s?[./]\s?[\d….]+)/u;
const NUMBER = /^(\d{1,3})(?:[.)]-?|-\)?)\s+/u;
const BULLET = /^[•\-–*]\s+/u;
const LABEL = /^([\p{L}][\p{L}\p{M} .,/’'()-]{1,45}?)\s*:\s*(.*)$/su;

/** "BÖLÜM: metin" satırını bölüm adı ve metne ayırır. */
function sectionOf(text: string) {
  const [, name = text, rest = ''] = LABEL.exec(text) ?? [];
  const key = lower(name.replace(/[:\s]+$/u, '').trim());
  const rule = SECTIONS.find((item) => item.test(key));
  // Cümle içinde geçen "deliller:" gibi sözler başlık değildir; başlık büyük harfle ya da tek başına yazılır.
  return rule && (upper(name) || !rest) ? { rule, name: name.replace(/[:\s]+$/u, '').toLocaleUpperCase('tr-TR'), rest } : null;
}
const courtAt = (blocks: Block[]) => blocks.findIndex((block, at) => {
  const text = blockPlain(block);
  return at < 6 && !block.rows && upper(text) && AUTHORITY.test(text) && !/^[^[]*:/u.test(text);
});
/** Yanıtın kendisi makam başlığı ve bölümleri olan bir dilekçe mi? */
export function isPetition(blocks: Block[]): boolean {
  if (courtAt(blocks) < 0) return false;
  const found = blocks.map((block) => sectionOf(blockPlain(block))?.rule);
  return found.includes(FACTS) && (found.includes(RESULT) || found.includes(EVIDENCE));
}

type Attrs = Record<string, string | boolean | number>;
const px = (pt: number) => `${Math.round((pt * 400) / 3) / 100}px`;
const BODY: Attrs = { textAlign: 'justify', lineHeight: '1.5', marginBottom: px(6) };
const HEADING: Attrs = { textAlign: 'left', marginTop: px(14), marginBottom: px(6), keepNext: true };

const inline = (runs: Run[], bold = false): JSONContent[] =>
  runs.filter((run) => run.text).map((run) => ({ type: 'text', text: run.text, ...((bold || run.bold) && { marks: [{ type: 'bold' }] }) }));
const paragraph = (runs: Run[], attrs: Attrs, bold = false): JSONContent => {
  const content = inline(runs, bold);
  return { type: 'paragraph', attrs, ...(content.length && { content }) };
};
/** Baştaki işaret ve boşluk kadar metni parçalardan düşer; kalın yazılar korunur. */
function cut(runs: Run[], length: number): Run[] {
  let left = length;
  return runs.flatMap((run) => {
    const text = run.text.slice(left);
    left = Math.max(0, left - run.text.length);
    return text ? [{ ...run, text }] : [];
  });
}
const list = (items: Run[][], start: number | null, attrs: Attrs): JSONContent => ({
  type: start === null ? 'bulletList' : 'orderedList',
  ...(start !== null && { attrs: { start } }),
  content: items.map((runs) => ({ type: 'listItem', content: [paragraph(runs, attrs)] })),
});

/** Noblerai'nin [AD SOYAD] gibi boşluklarını editörün doldurma kartının tanıdığı {{alan}} biçimine çevirir. */
function gapNamer() {
  const seen = new Map<string, number>();
  const tag = new RegExp('^' + tagPattern + '$');
  return (runs: Run[], known: (name: string, before: string) => string | undefined = () => undefined): Run[] => {
    let before = '';
    return runs.map((run) => {
      const text = run.text.replace(/\[(\p{Lu}[^[\]{}<>]{1,120})\]/gu, (whole, name: string, at: number) => {
        if (tag.test(whole)) return whole;
        const key = lower(name).trim();
        const field = known(key, before + run.text.slice(0, at));
        if (field) return `{{${field}}}`;
        // Aynı adla istenen iki bilgi (iki ayrı tutar gibi) tek yazışla birlikte dolmasın.
        const count = (seen.get(key) ?? 0) + 1;
        seen.set(key, count);
        return `{{${key}${count > 1 ? ' ' + count : ''}}}`;
      });
      before += run.text;
      return { ...run, text };
    });
  };
}
const NAME = /^(?:(?:avukat |vekil |davacı |davalı |müvekkil )?ad[ıi]? soyad[ıi]?|unvan[ıi]?|ad soyad ?\/ ?unvan|ticaret unvanı)$/u;
const field = (who: string, name: string) =>
  NAME.test(name) ? who : /kimlik|t\.?c\.?|vergi|mersis/u.test(name) ? `${who} kimlik no` : /adres/u.test(name) ? `${who} adresi` : undefined;
const PARTY = /^(?:davacı|davalı|itiraz eden|karşı taraf|ş[iî]k[âa]yet(?:çi| eden)|müşteki|şüpheli|sanık|katılan|mağdur|alacaklı|borçlu|başvuran|başvurucu|istinaf eden|temyiz eden|cevap veren|tedbir isteyen|talep eden|muhatap|keşideci)/u;
const LAWYER = /^vekil(?:i|leri)?$/u;

/** Blok satırlarından dilekçe belgesi. Makam satırından önceki notlar sohbette kalır, belgeye yazılmaz. */
export function petitionContent(blocks: Block[]): JSONContent {
  const gaps = gapNamer();
  const lines = blocks.slice(Math.max(0, courtAt(blocks))).filter((block) => !block.rows && blockPlain(block));
  const content: JSONContent[] = [];
  let at = 0;

  // Makam: ardışık büyük harfli satırlar ("… GÖNDERİLMEK ÜZERE" dahil).
  for (; at < lines.length; at++) {
    const text = blockPlain(lines[at]);
    if (!upper(text) || LABEL.test(text) || sectionOf(text) || /^(?:TARAFLAR|(?:DAVA )?KONU(?:SU)?)$/u.test(text)) break;
    const runs = gaps([{ text: text.replace(/^(?:…|\.{3,})\s*/u, '{{yer}} ') }], (name) => (/mahkeme/u.test(name) ? 'mahkeme' : undefined));
    content.push(paragraph(runs, { textAlign: 'center', lineHeight: '1.5' }, true));
  }
  if (content.length) content.at(-1)!.attrs!.marginBottom = px(20);

  // Taraflar ve konu: etiketler kalın, değerler aynı hizada.
  const facts = lines.findIndex((line, i) => i >= at && sectionOf(blockPlain(line)));
  const head = lines.slice(at, facts < 0 ? lines.length : facts);
  const rows: { label: string; runs: Run[] }[] = [];
  let bare = false;
  for (const line of head) {
    const text = blockPlain(line);
    if (/^TARAFLAR:?$/iu.test(text)) continue;
    if (/^(?:dava )?konu(?:su)?:?$/u.test(lower(text))) {
      rows.push({ label: text.replace(/:$/, '').toLocaleUpperCase('tr-TR'), runs: [] });
      bare = true;
      continue;
    }
    const label = bare ? null : LABEL.exec(text)?.[1];
    if (label) rows.push({ label: upper(label) || PARTY.test(lower(label)) || LAWYER.test(lower(label)) ? label.toLocaleUpperCase('tr-TR') : label, runs: cut(line.runs, text.length - LABEL.exec(text)![2].length) });
    else if (rows.length) rows.at(-1)!.runs.push(...(rows.at(-1)!.runs.length ? [{ text: ' ' }] : []), ...line.runs);
    else rows.push({ label: '', runs: line.runs });
    bare = false;
  }
  const lawyer = rows.findIndex((row) => LAWYER.test(lower(row.label)));
  const parties = rows.map((row, i) => (PARTY.test(lower(row.label)) ? i : -1)).filter((i) => i >= 0);
  const ours = parties.filter((i) => i < lawyer).at(-1) ?? parties[0];
  const theirs = parties.find((i) => i !== ours);
  const owner = (i: number) =>
    i === ours ? 'müvekkil' : i === theirs ? 'karşı taraf' : LAWYER.test(lower(rows[i].label)) ? (i === lawyer ? 'avukat' : 'karşı taraf vekili') : lower(rows[i].label);
  // Sütun en uzun etikete göre açılır; kısa etiketlerde örnek dilekçelerdeki genişlik korunur.
  const column = Math.min(230, Math.max(120, Math.ceil(Math.max(0, ...rows.map((row) => row.label.length)) * 8.8) + 12));
  const rowAttrs = (last: boolean): Attrs => ({ textAlign: 'left', lineHeight: '1.15', marginLeft: px(column + 8), textIndent: px(-column - 8), tabStops: `${column}.0:0:0`, marginBottom: px(last ? 4 : 6) });
  rows.forEach(({ label, runs }, i) => {
    if (!label) return void content.push(paragraph(gaps(runs), BODY));
    const value = gaps(runs, (name) => (i === ours || i === theirs || LAWYER.test(lower(label)) ? field(owner(i), name) : /değeri?$/u.test(lower(label)) && /tutar|değer|bedel/u.test(name) ? 'dava değeri' : undefined));
    if (i === lawyer && value[0]?.text.startsWith('{{avukat}}')) value[0] = { ...value[0], text: 'Av. ' + value[0].text };
    content.push({
      type: 'paragraph',
      attrs: rowAttrs(i === rows.length - 1),
      content: [...inline([{ text: label }], true), ...inline([{ text: '\t: ' }, ...value])],
    });
  });

  // Bölümler
  const party = (name: string, before: string) => {
    const who = /(\p{L}+)\s*$/u.exec(before)?.[1];
    const i = who ? parties.find((p) => lower(rows[p].label) === lower(who)) : undefined;
    return NAME.test(name) && (i === ours || i === theirs) && i !== undefined ? owner(i) : undefined;
  };
  let rule: RegExp | undefined;
  let signing = false;
  let items: Run[][] = [];
  let start: number | null = 1;
  let next = 1;
  const flush = () => {
    if (!items.length) return;
    content.push(list(items, start, rule === FACTS || rule === RESULT ? BODY : { ...BODY, lineHeight: '1.15', marginBottom: px(3) }));
    items = [];
  };
  const write = (runs: Run[]) => {
    const text = runs.map((run) => run.text).join('');
    if (rule === LAW && !BULLET.test(text) && !NUMBER.test(text)) content.push(paragraph(gaps(runs, party), { ...BODY, lineHeight: '1.15' }));
    else content.push(paragraph(gaps(runs, party), // "… nedenlerle;" ve "karar verilmesini …" istem listesiyle tek cümledir, girintisiz yazılır.
      (rule === FACTS || rule === RESULT) && !/^\p{Ll}|[;:]$/u.test(text.trim()) ? { ...BODY, textIndent: px(35.4) } : BODY));
  };
  for (const line of facts < 0 ? [] : lines.slice(facts)) {
    const text = blockPlain(line);
    const section = sectionOf(text);
    if (section) {
      flush();
      [rule, signing, next] = [section.rule, false, 1];
      content.push(paragraph([{ text: section.name }], rule === ANNEX ? { ...HEADING, marginTop: px(24) } : HEADING, true));
      if (section.rest) write(cut(line.runs, text.length - section.rest.length));
      continue;
    }
    if (rule === RESULT && text.length < 90 && (signing || SIGNATURE.test(lower(text)))) {
      flush();
      const runs = gaps([{ text: text.replace(/^tarih\s*:\s*/iu, '') }], (name) => (NAME.test(name) || name === 'avukat' ? 'avukat' : name === 'tarih' ? 'tarih' : name === 'i̇mza' || name === 'imza' ? 'imza' : undefined))
        .map((run) => ({ ...run, text: run.text.replace('{{imza}}', '(İmza)').replace(/^\{\{avukat\}\}$/u, 'Av. {{avukat}}').replace(/^İmza$/u, '(İmza)') }));
      content.push(paragraph(runs, { textAlign: 'center', marginLeft: px(255), lineHeight: '1.15', marginTop: px(signing ? 2 : 22), keepNext: true }));
      signing = true;
      continue;
    }
    signing = false;
    const number = NUMBER.exec(text);
    const bullet = BULLET.exec(text);
    if (!number && !bullet) {
      flush();
      if (line.kind === 'heading') content.push(paragraph(gaps(line.runs, party), { ...HEADING, marginTop: px(8) }, true));
      else write(line.runs);
      continue;
    }
    // Delil, istem ve ekler madde işaretiyle yazılsa da numaralanır; mahkeme bunlara numarayla atıf yapar.
    const counted = number || rule !== FACTS;
    const wanted = number ? Number(number[1]) : counted ? next : null;
    if (items.length && ((start === null) !== (wanted === null) || (wanted !== null && wanted !== next))) flush();
    if (!items.length) start = wanted;
    let runs = cut(line.runs, (number ?? bullet)![0].length);
    // "… yükletilmesine karar verilmesini talep ederiz." son istemin değil, bütün istemlerin kapanışıdır.
    const own = runs.map((run) => run.text).join('');
    const closing = rule === RESULT ? /[,;]?\s+(karar verilmesini\s[^,;]{5,120})$/u.exec(own) : null;
    if (closing && own.length > closing[0].length + 8) {
      let left = own.length - closing[0].length;
      runs = runs.flatMap((run) => {
        const part = run.text.slice(0, left);
        left = Math.max(0, left - run.text.length);
        return part ? [{ ...run, text: part }] : [];
      });
      runs.push({ text: ',' });
    }
    items.push(gaps(runs, party));
    if (wanted !== null) next = wanted + 1;
    if (closing) {
      flush();
      write([{ text: closing[1] }]);
    }
  }
  flush();
  return { type: 'doc', content };
}
