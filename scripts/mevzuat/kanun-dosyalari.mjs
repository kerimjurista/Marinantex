// UDF Editöründeki "Kanunlar" bölümünün dosyalarını üretir: public/mevzuat/<no>.gz ve lib/udf/laws.json.
// Metinler Adalet Bakanlığı'nın mevzuat arşivinden okunur, burada yazılmaz ve düzeltilmez. Veritabanı kullanılmaz.
// Kullanım: node scripts/mevzuat/kanun-dosyalari.mjs [indirme klasörü]   (klasörde duran kanun yeniden indirilmez)
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const SERVICE = 'https://bedesten.adalet.gov.tr/mevzuat/';
const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', AdaletApplicationName: 'UyapMevzuat' };
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '../..');
const cache = process.argv[2] ?? path.join(root, 'node_modules/.cache/mevzuat');
const out = path.join(root, 'public/mevzuat');

/** Sıra ekrandaki sıradır: numara, kısa ad, konu ve aramada da bulunsun diye adında geçmeyen sözler. */
const LAWS = [
  ['6100', 'HMK', 'Usul', 'dava istinaf temyiz delil tanık ihtiyati tedbir ıslah'], ['6098', 'TBK', 'Özel hukuk', 'kira kiracı tahliye sözleşme haksız fiil tazminat alacak vekâlet kefalet ibra'], ['4721', 'TMK', 'Özel hukuk', 'boşanma nafaka velayet miras vasiyet tenkis mal rejimi vesayet evlilik eşya mülkiyet ipotek'], ['2004', 'İİK', 'Usul', 'icra haciz iflas konkordato itirazın iptali kaldırılması ihtiyati haciz'], ['6102', 'TTK', 'Ticaret', 'şirket çek bono poliçe fatura sigorta'],
  ['5237', 'TCK', 'Ceza', 'suç hakaret tehdit dolandırıcılık yaralama'], ['5271', 'CMK', 'Ceza', 'tutuklama soruşturma uzlaştırma savcılık'], ['4857', 'İş K.', 'İş ve sosyal güvenlik', 'işe iade fazla mesai ihbar yıllık izin fesih'], ['2577', 'İYUK', 'İdare ve vergi', 'iptal davası tam yargı yürütmenin durdurulması'], ['6502', 'TKHK', 'Özel hukuk', 'ayıplı mal cayma tüketici hakem heyeti'],
  ['2709', 'Anayasa', 'Anayasa', 'temel haklar bireysel başvuru'], ['7036', 'İş Mahkemeleri K.', 'Usul'], ['6325', 'HUAK', 'Usul'], ['7201', 'Tebligat K.', 'Usul'], ['1136', 'Avukatlık K.', 'Meslek'],
  ['5718', 'MÖHUK', 'Usul'], ['5235', 'Adli Yargı Teşkilatı K.', 'Usul'], ['4787', 'Aile Mahkemeleri K.', 'Usul'], ['4686', 'Milletlerarası Tahkim K.', 'Usul'], ['492', 'Harçlar K.', 'Usul', 'harç'],
  ['3095', 'Faiz K.', 'Özel hukuk', 'temerrüt yasal faiz'], ['634', 'KMK', 'Özel hukuk', 'apartman site aidat'], ['2644', 'Tapu K.', 'Özel hukuk'], ['3402', 'Kadastro K.', 'Özel hukuk'], ['6284', 'Ailenin Korunması K.', 'Özel hukuk', 'şiddet koruma tedbiri uzaklaştırma'],
  ['5395', 'Çocuk Koruma K.', 'Özel hukuk'], ['5490', 'Nüfus Hizmetleri K.', 'Özel hukuk'], ['2918', 'KTK', 'Özel hukuk', 'trafik kaza araç plaka'], ['5846', 'FSEK', 'Özel hukuk', 'telif eser'], ['6769', 'SMK', 'Ticaret', 'marka patent tasarım'],
  ['6698', 'KVKK', 'Özel hukuk', 'kişisel veri aydınlatma'], ['5253', 'Dernekler K.', 'Özel hukuk'], ['5737', 'Vakıflar K.', 'Özel hukuk'], ['5941', 'Çek K.', 'Ticaret'], ['1163', 'Kooperatifler K.', 'Ticaret'],
  ['5411', 'Bankacılık K.', 'Ticaret'], ['5684', 'Sigortacılık K.', 'Ticaret'], ['4054', 'Rekabet K.', 'Ticaret'], ['6362', 'SPKn', 'Ticaret'], ['5510', 'SSGSSK', 'İş ve sosyal güvenlik'],
  ['6331', 'İSG K.', 'İş ve sosyal güvenlik'], ['6356', 'STİSK', 'İş ve sosyal güvenlik'], ['4447', 'İşsizlik Sigortası K.', 'İş ve sosyal güvenlik'], ['1475', '1475 İş K.', 'İş ve sosyal güvenlik', 'kıdem tazminatı'], ['854', 'Deniz İş K.', 'İş ve sosyal güvenlik'],
  ['5953', 'Basın İş K.', 'İş ve sosyal güvenlik'], ['5275', 'CGTİHK', 'Ceza', 'infaz'], ['5326', 'Kabahatler K.', 'Ceza'], ['6136', 'Ateşli Silahlar K.', 'Ceza'], ['5607', 'Kaçakçılık K.', 'Ceza', 'kaçak'],
  ['5651', 'İnternet K.', 'Ceza'], ['2559', 'PVSK', 'Ceza'], ['4483', 'Memur Yargılama K.', 'Ceza'], ['657', 'DMK', 'İdare ve vergi'], ['2575', 'Danıştay K.', 'İdare ve vergi'],
  ['2576', 'İdare Mahkemeleri K.', 'İdare ve vergi'], ['2942', 'Kamulaştırma K.', 'İdare ve vergi', 'acele kamulaştırma bedel tespiti el atma'], ['3194', 'İmar K.', 'İdare ve vergi'], ['6306', 'Kentsel Dönüşüm K.', 'İdare ve vergi', 'riskli yapı afet kentsel dönüşüm'], ['5393', 'Belediye K.', 'İdare ve vergi'],
  ['4734', 'Kamu İhale K.', 'İdare ve vergi'], ['4735', 'Kamu İhale Sözleşmeleri K.', 'İdare ve vergi'], ['213', 'VUK', 'İdare ve vergi'], ['6183', 'AATUHK', 'İdare ve vergi', 'kamu alacağı amme'], ['193', 'GVK', 'İdare ve vergi'],
  ['5520', 'KVK', 'İdare ve vergi'], ['3065', 'KDVK', 'İdare ve vergi'], ['6458', 'YUKK', 'İdare ve vergi', 'sınır dışı ikamet'], ['5901', 'Vatandaşlık K.', 'İdare ve vergi'], ['6216', 'AYM K.', 'Anayasa'],
  ['2247', 'Uyuşmazlık Mahkemesi K.', 'Usul'], ['1512', 'Noterlik K.', 'Meslek'],
];

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function ask(method, data) {
  // Kaynak sık isteği geri çevirir (429); beklenip yeniden denenir.
  for (let wait = 20_000; ; wait *= 2) {
    const response = await fetch(SERVICE + method, { method: 'POST', headers: HEADERS, body: JSON.stringify({ data, applicationName: 'UyapMevzuat', paging: true }), signal: AbortSignal.timeout(60_000) });
    if (response.ok) return (await response.json()).data;
    if (response.status !== 429 || wait > 160_000) throw new Error(method + ' ' + response.status);
    await pause(wait);
  }
}
/** Kaynağın kaydı ve sayfanın kendisi; ikisi de klasörde saklanır. */
async function download(no) {
  const file = path.join(cache, no + '.json');
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const { mevzuatList } = await ask('searchDocuments', { pageSize: 10, pageNumber: 1, mevzuatTurList: ['KANUN'], mevzuatNo: no });
  await pause(1500);
  const law = mevzuatList.find((item) => String(item.mevzuatNo) === no);
  if (!law) throw new Error(no + ' bulunamadı');
  const { content } = await ask('getDocumentContent', { documentType: 'MEVZUAT', id: law.mevzuatId });
  await pause(1500);
  const saved = { name: law.mevzuatAdi, url: law.url, day: new Date().toISOString().slice(0, 10), html: Buffer.from(content, 'base64').toString('utf8') };
  fs.writeFileSync(file, JSON.stringify(saved));
  return saved;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', acirc: 'â', Acirc: 'Â', icirc: 'î', Icirc: 'Î', ucirc: 'û', Ucirc: 'Û', ccedil: 'ç', Ccedil: 'Ç', ouml: 'ö', Ouml: 'Ö', uuml: 'ü', Uuml: 'Ü', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', shy: '', deg: '°', sect: '§', frac12: '½', apos: "'" };
const decode = (text) =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, decimal, hex, name) => {
    if (decimal || hex) return String.fromCodePoint(decimal ? Number(decimal) : parseInt(hex, 16));
    if (!(name in ENTITIES)) throw new Error('Bilinmeyen harf kodu: ' + all);
    return ENTITIES[name];
  });
const tidy = (text) => text.replace(/[\s\u00a0\u00ad]+/g, ' ').trim();

/** Sayfanın stil listesinden sınıf ve etiketlerin kalınlığı ile üst simge olup olmadığı. */
function styles(html) {
  const rules = new Map();
  for (const [, selectors, body] of (html.match(/<style[\s\S]*?<\/style>/i)?.[0] ?? '').replace(/\/\*[\s\S]*?\*\/|<!--|-->/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g))
    for (const selector of selectors.split(',')) {
      const key = selector.trim().toLowerCase();
      if (/^(?:[a-z][\da-z]*)?(?:\.[^\s.:]+)?$/.test(key)) rules.set(key, { ...rules.get(key), ...look(body) });
    }
  return rules;
}
/** Bir stil metnindeki kalınlık ve üst simge bilgisi; yazmıyorsa alan hiç konmaz. */
function look(css) {
  const weight = /font-weight:\s*(\w+)/i.exec(css)?.[1];
  const place = /vertical-align:\s*(\w+)/i.exec(css)?.[1];
  return { ...(weight && { bold: /bold|[6-9]00/i.test(weight) }), ...(place && { raised: /super/i.test(place) }) };
}

const VOID = /^(?:br|img|hr|input|meta|link|col|o:p)$/;
/** Sayfayı paragraflara ayırır; tablo satırı tek paragraf olur, dipnotlar ve metindeki numaraları atılır. */
function paragraphs(html) {
  const rules = styles(html);
  const list = [];
  const stack = [{ tag: '', bold: false, raised: false, row: false }];
  let line = null;
  const finish = () => {
    if (!line) return;
    const text = tidy(line.parts.map((part) => part.text).join('')).replace(/\s?\[\d+\]/g, '').replace(/(?<=\S) (?=[,;.](?:\s|$))/g, '');
    if (/[\p{L}\d]/u.test(text)) list.push({ text, bold: line.parts.every((part) => part.bold || !/[\p{L}\d]/u.test(part.text)), centered: line.centered });
    line = null;
  };
  const body = html.slice(html.search(/<body/i)).replace(/<!--[\s\S]*?-->|<(style|script)[\s\S]*?<\/\1>/gi, '');
  for (const [, close, name, attrs, text] of body.matchAll(/<(\/?)([a-z][\w:]*)([^>]*)>|([^<]+)/gi)) {
    const now = stack.at(-1);
    if (text !== undefined) {
      if (now.raised && /^[\s\d,*\[\]]+$/.test(decode(text))) continue;
      if (!line && !text.trim()) continue;
      line ??= { parts: [], centered: now.centered };
      line.parts.push({ text: decode(text), bold: now.bold });
      continue;
    }
    const tag = name.toLowerCase();
    const block = /^(?:p|pre|h\d|li|div|tr|table)$/.test(tag);
    if (!close && tag === 'div' && /id=["']?ftn/i.test(attrs)) break;
    // Hücrelerdeki paragraflar satırı bölmez.
    if (block && (!now.row || tag === 'tr' || tag === 'table')) finish();
    if (/^t[dh]$/.test(tag) && close && line) line.parts.push({ text: ' ', bold: true });
    if (tag === 'br' && line) line.parts.push({ text: ' ', bold: now.bold });
    if (VOID.test(tag)) continue;
    if (close) {
      const at = stack.findLastIndex((item) => item.tag === tag);
      if (at > 0) stack.length = at;
      continue;
    }
    const type = /class=["']?([^\s"'>]+)/i.exec(attrs)?.[1]?.toLowerCase();
    const css = /style=(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    stack.push({
      ...now,
      ...(/^(?:b|strong|h\d)$/.test(tag) && { bold: true }),
      ...(tag === 'sup' && { raised: true }),
      ...rules.get(tag),
      ...(type && { ...rules.get('.' + type), ...rules.get(tag + '.' + type) }),
      ...look(css?.[1] ?? css?.[2] ?? ''),
      tag,
      row: tag === 'tr' || (now.row && tag !== 'table'),
      centered: block ? /align=["']?center|text-align:\s*center/i.test(attrs) : now.centered,
    });
  }
  finish();
  return list;
}

// "GEÇİCİ" ayrıca yazılır: büyük-küçük harf ayrımı kapalıyken bile "İ" ile "i" eşleşmez.
const HEAD = /^(ek (?:geçici|GEÇİCİ) |ek |geçici |GEÇİCİ )?madde ?(\d+)(?: ?\/ ?([a-zçğıöşü]{1,2})(?![a-zçğıöşü]))? ?(?:[-–—.:]+|(?= ?\())/iu;
/** Ayracı unutulmuş madde: "MADDE 428 İşyerinin …". */
const BARE = /^((?:EK|Ek|GEÇİCİ|Geçici) )?(?:MADDE|Madde) (\d+)(?:\/([A-ZÇĞİÖŞÜ]))? (?=\p{Lu})/u;
/** Birlikte yazılmış maddeler: "Madde 49-50 –", "MADDE 146 ila 149 –". */
const RANGE = /^madde (\d+) ?(?:[-–—]|ilâ|ila) ?(\d+) ?(?:[-–—]+|(?=\())/iu;
// "(Değişik: 2/7/2012-6352/12 md.)" gibi notlar dilekçeye geçmesin diye metinden ayrılır.
const CHANGE = /\s*\((?=(?:[^()]|\([^()]*\))*?(?:md\.|m\.|sayılı|maddesi|\/\d+))(?:Başlığı ile Birlikte |Yeniden |Asıl |Mülga|İptal|Değişik|Ek|Anayasa Mahkemesinin)(?:[^()]|\([^()]*\))*\)/gu;
const GONE = /^\(?(?:Mülga|İptal)/u;
const EMPTY = /^(?:\(\d+\)|[a-zçğıöşü\d]{1,3}[).])?[\s.–-]*$/iu;
const END = /^(?:\(\d\) ?)?Bu kanun.{0,160}(?:yürütür|memurdur|yerine getirir)\.?$/iu;
/** Kanunun metni bittikten sonra gelen değişiklik çizelgesi ve başka kanunların işlenmemiş maddeleri. */
const TAIL = /TARİHLİ VE \d+ SAYILI|(?:SAYILI|Sayılı) (?:ANA |Ana )?(?:KANUN|Kanuna İşlen)|^\d{3,4} (?:SAYILI|[\d, ]{3,})|EK VE DEĞİŞİKLİK|İŞLENEMEYEN|İŞLENEMİYEN|YÜRÜRLÜĞE GİR(?:İŞ|DİĞİ) TARİH|TARİHİNİ GÖSTER|tarihli ve \d+ sayılı Kanunun (?:geçici|işlenemeyen) (?:madde|hüküm)/u;
/** Sona eklenen başka kanunlar: "1- 23/7/1995 tarihli ve 4121 sayılı Kanunun hükmüdür". */
const OTHER = /^\d+ ?[-–] ?\d{1,2}\/\d{1,2}\/\d{4} tarih(?:li)? ve \d+ sayılı Kanunun/iu;
const LIST = /^\(?(\d+|[IVX]+)\)?(?: |-)?(?:SAYILI|Sayılı) (TARİFE|CETVEL|LİSTE|Tarife|Cetvel|Liste)/u;

/** Kalın yazılmamış kenar başlığı bir önceki maddenin sonunda kalır; onu yeni maddeye taşır. */
function looseTitles(body, all) {
  const found = [];
  while (body.length > 1) {
    const line = body.at(-1).trim();
    const title = all
      ? !/[.,;!?…”"’)]$/u.test(line.replace(/\s*\(\d+\)$/, ''))
      : /^\p{Lu}(?!\))[^.;,]{3,79}(?<!eder|dır|dir)$/u.test(line) && /[.)]$/.test(body.at(-2).trim());
    if (!title) break;
    found.unshift(tidy(body.pop().replace(CHANGE, '')).replace(/\s*:$/, ''));
    if (!all) break;
  }
  return found;
}

function articles(items, no) {
  const rows = [];
  let titles = [];
  let current = null;
  let over = false;
  for (const { text: raw, bold, centered } of items) {
    const text = raw.replace(/^Madde 4l7/, 'Madde 417'); // kaynaktaki yazım hatası
    // "Bu Kanun hükümlerini … yürütür." son maddedir; ardından yalnız geçici maddeler ve ekli listeler gelir.
    over ||= END.test(current?.body.at(-1)?.trim() ?? '');
    if (OTHER.test(text) || (over && TAIL.test(text) && !HEAD.test(text))) break;
    const range = RANGE.exec(text);
    const match = HEAD.exec(text) ?? BARE.exec(text);
    if (range && Number(range[2]) > Number(range[1])) {
      current = { label: `Madde ${range[1]}-${range[2]}`, title: titles.join(' / '), body: [text.slice(range[0].length)] };
      titles = [];
      rows.push(current);
      continue;
    }
    if (match) {
      if (!titles.length && current) titles = looseTitles(current.body, no === '2709');
      const kind = match[1] ? (/^ek ge/iu.test(match[1]) ? 'Ek Geçici ' : /^ek/iu.test(match[1]) ? 'Ek ' : 'Geçici ') : '';
      const letter = match[3] ? '/' + match[3].toLocaleUpperCase('tr-TR') : '';
      current = { label: kind + 'Madde ' + match[2] + letter, title: titles.join(' / '), body: [text.slice(match[0].length)] };
      titles = [];
      rows.push(current);
      continue;
    }
    if (over) {
      const list = LIST.exec(text);
      if (list) rows.push((current = { label: `(${list[1]}) sayılı ${list[2].toLocaleLowerCase('tr-TR')}`, title: '', body: [] }));
      else if (END.test(current?.body.at(-1)?.trim() ?? '')) rows.push((current = { label: 'Ekler', title: 'Kanuna ekli cetvel ve notlar', body: [text] }));
      else current.body.push(text);
      continue;
    }
    if (bold && !/^\(/.test(text) && text.length < 400) {
      const name = tidy(text.replace(CHANGE, '')).replace(/\s*:$/, '');
      if (centered || /^(?:BİRİNCİ|İKİNCİ|ÜÇÜNCÜ|DÖRDÜNCÜ|BEŞİNCİ|ALTINCI|YEDİNCİ|SEKİZİNCİ|DOKUZUNCU|ON|YİRMİ)\b.*(?:KISIM|KİTAP|BÖLÜM|AYIRIM|BAP|FASIL)/u.test(name)) titles = [];
      else titles.push(name);
      continue;
    }
    if (!current) continue;
    // Kalın sanılan satırdan sonra madde gelmediyse o satır metnin parçasıdır.
    current.body.push(...titles.splice(0), text);
  }
  return rows.map(({ label, title, body }) => {
    const notes = [];
    const lines = body
      .map((line) => {
        const found = [];
        const rest = tidy(line.replace(CHANGE, (note) => (found.push(tidy(note)), '')));
        notes.push(...found);
        return EMPTY.test(rest) && found.some((note) => GONE.test(note)) ? tidy(rest + ' (Mülga)') : rest;
      })
      .filter((line) => line && !/^[\s.–-]+$/.test(line));
    const live = lines.some((line) => !/^(?:\(\d+\) ?|[a-zçğıöşü\d]{1,3}[).] ?)?\(Mülga\)$/iu.test(line));
    return live ? [label, title, lines.join('\n')] : [label, title, '', notes.findLast((note) => /Mülga|İptal/u.test(note)) ?? ''];
  }).filter(([label, , text]) => text || /Madde \d/.test(label));
}

const upper = (word) => word.charAt(0).toLocaleUpperCase('tr-TR') + word.slice(1).toLocaleLowerCase('tr-TR');
/** "TÜRK CEZA KANUNU" → "Türk Ceza Kanunu" */
const lawName = (name) => tidy(name).split(' ').map((word, index) => (index && /^(?:VE|İLE|VEYA|İÇİN)$/u.test(word) ? word.toLocaleLowerCase('tr-TR') : upper(word))).join(' ').replace(/([(/-])(\p{Ll})/gu, (all, mark, letter) => mark + letter.toLocaleUpperCase('tr-TR'));

fs.mkdirSync(cache, { recursive: true });
fs.mkdirSync(out, { recursive: true });
const index = [];
for (const [no, short, group, also] of LAWS) {
  const source = await download(no);
  const rows = articles(paragraphs(source.html), String(no));
  const plain = rows.flatMap(([label]) => {
    const [, first, end = first] = /^Madde (\d+)(?:-(\d+))?$/.exec(label) ?? [];
    return first ? Array.from({ length: end - first + 1 }, (_, at) => Number(first) + at) : [];
  });
  const last = Math.max(...plain);
  const missing = Array.from({ length: last }, (_, at) => at + 1).filter((number) => !plain.includes(number));
  const twice = rows.map(([label]) => label).filter((label, at, all) => all.indexOf(label) !== at);
  const blank = rows.filter(([, , text, note]) => !text && !note).map(([label]) => label);
  // mtime yazılmaz; metin değişmediyse dosya da değişmez.
  const file = gzipSync(JSON.stringify(rows), { level: 9 });
  fs.writeFileSync(path.join(out, no + '.gz'), file);
  index.push({ no, short, name: lawName(source.name.replace(/ ?\(.*$/s, '')), group, ...(also && { also }), day: source.day, url: source.url, count: rows.length });
  console.log(no, short, '|', rows.length, 'madde, son', last, '|', Math.round(file.length / 1024), 'KB | eksik', missing.join(',') || '-', '| yinelenen', [...new Set(twice)].join(',') || '-', '| boş', blank.join(',') || '-');
}
fs.writeFileSync(path.join(root, 'lib/udf/laws.json'), '[\n' + index.map((law) => '  ' + JSON.stringify(law)).join(',\n') + '\n]\n');
