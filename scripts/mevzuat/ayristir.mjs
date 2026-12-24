// Resmî mevzuat.gov.tr PDF kopyalarını madde madde ayırır, lib/mevzuat/data/<no>.json dosyalarını yazar.
// lib/mevzuat/index.json madde numaralarının küçük dizinidir; tarayıcıya yalnız o gider.
// Kullanım: node scripts/mevzuat/ayristir.mjs <pdf klasörü>   (dosya adları: 5.6100.pdf, 3.2004.pdf …)
// Kanun metni burada yazılmaz ve düzeltilmez; yalnız kopyadan ve Resmî Gazete'deki değişiklik metninden okunur.
import fs from 'node:fs';
import path from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const folder = process.argv[2];
if (!folder) throw new Error('PDF klasörünü verin.');
const here = path.dirname(new URL(import.meta.url).pathname);
const laws = [
  // copy: mevzuat.gov.tr sayfasının arşivlendiği gün. checked: değişiklik kanunlarının tarandığı son gün.
  { no: '6100', tertip: 5, short: 'HMK', name: 'Hukuk Muhakemeleri Kanunu', copy: '2026-04-22', last: 452 },
  { no: '2004', tertip: 3, short: 'İİK', name: 'İcra ve İflas Kanunu', copy: '2026-12-22', last: 370 },
  { no: '6098', tertip: 5, short: 'TBK', name: 'Türk Borçlar Kanunu', copy: '2026-10-29', last: 649 },
  { no: '4857', tertip: 5, short: 'İş Kanunu', name: 'İş Kanunu', copy: '2026-12-18', last: 122 },
  { no: '5326', tertip: 5, short: 'Kabahatler Kanunu', name: 'Kabahatler Kanunu', copy: '2026-12-20', last: 45 },
  { no: '5271', tertip: 5, short: 'CMK', name: 'Ceza Muhakemesi Kanunu', copy: '2026-12-19', last: 335 },
];
const checked = '2026-12-23';

const tidy = (text) => text.replace(/\s+/g, ' ').trim();
const plain = (parts) => tidy(parts.map((part) => part.text).join(''));

/** PDF satırlarını paragraflara çevirir. Dipnotlar (küçük punto) ayrılır, metindeki dipnot numarası işaretlenir. */
async function read(file) {
  const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(file)), isEvalSupported: false, verbosity: 0 }).promise;
  const paragraphs = [];
  const notes = new Map();
  let note = '';
  for (let number = 1; number <= doc.numPages; number++) {
    const page = await doc.getPage(number);
    await page.getOperatorList();
    const { items } = await page.getTextContent();
    const lines = [];
    let foot = false;
    for (const item of items) {
      const [x, y] = item.transform.slice(4);
      const blank = !item.str.trim();
      if (!item.str && !item.hasEOL) continue;
      if (foot) {
        const digits = item.str.trim();
        if (!blank && item.height < 9 && x < 95 && /^\d+$/.test(digits)) notes.set((note = digits), '');
        else if (note) notes.set(note, notes.get(note) + item.str + (item.hasEOL ? ' ' : ''));
        continue;
      }
      if (!item.str) continue;
      if (!blank && item.height < 9) {
        const digits = item.str.trim();
        if (x < 95 && /^\d+$/.test(digits) && (!lines.length || y < lines.at(-1).y - 3)) {
          foot = true;
          // Önceki sayfadan süren dipnot: numara aynı kalır.
          notes.set((note = digits), notes.get(digits) ?? '');
        } else lines.at(-1)?.parts.push({ text: '', mark: digits });
        continue;
      }
      if (!blank && item.height < 11.5) {
        // Numarasız başlayan küçük punto: önceki sayfadaki dipnotun devamı.
        if (note) notes.set(note, notes.get(note) + ' ' + item.str);
        continue;
      }
      const bold = /Bold/.test(page.commonObjs.get(item.fontName)?.name ?? '');
      let line = lines.at(-1);
      if (!line || Math.abs(line.y - y) > 4) {
        if (blank) continue;
        lines.push((line = { x, y, parts: [] }));
      }
      line.parts.push({ text: item.str, bold });
    }
    for (const line of lines) {
      if (line.x < 95 && paragraphs.length) paragraphs.at(-1).parts.push({ text: ' ', bold: true }, ...line.parts);
      else paragraphs.push({ x: line.x, parts: line.parts });
    }
  }
  return { paragraphs, notes: new Map([...notes].map(([key, value]) => [key, tidy(value)])) };
}

const letters = 'a-zçğıöşü';
const head = new RegExp('^(ek |geçici )?madde ?(\\d+)(?: ?/ ?([' + letters + ']{1,2})(?![' + letters + ']))? ?(?:[-–—.]+|$|(?= [(\\p{Lu}]))', 'iu');
const lower = (text) => text.toLocaleLowerCase('tr-TR');
/** "Ek Madde 2" → "ek-2", "Madde 128/A" → "128/a". */
export const articleId = (kind, number, letter) => (kind ? lower(kind).trim() + '-' : '') + number + (letter ? '/' + lower(letter) : '');

// Madde metnine karışmayacak değişiklik notları: "(Değişik: 2/7/2012-6352/12 md.)", "(Ek fıkra: …)", "(İptal: …)".
const change = /\s*\((?=(?:[^()]|\([^()]*\))*?(?:md\.|m\.|sayılı|maddesi|\/\d+))(?:Başlığı ile Birlikte |Yeniden |Asıl |Mülga|İptal|Değişik|Ek|Anayasa Mahkemesinin)(?:[^()]|\([^()]*\))*\)/gu;
const gone = /^\(?(?:Mülga|İptal)/u;

function parse(law, { paragraphs, notes }) {
  const articles = [];
  let current = null;
  let titles = [];
  // Kenar başlığındaki dipnot numaraları da maddenindir ("… elkoyma²⁹ ³⁰ ³¹").
  let titleMarks = [];
  const marksOf = (parts) => parts.filter((part) => part.mark).flatMap((part) => (part.mark.length > 3 ? part.mark.match(/\d{1,2}/g) : [part.mark]));
  const reached = () => articles.some((item) => item.id === String(law.last));
  for (const { x, parts } of paragraphs) {
    let text = plain(parts);
    if (!text) continue;
    const shown = parts.filter((part) => part.text.trim());
    const bold = shown.every((part) => part.bold);
    // "GEÇİCİ MADDE": düzenli ifade İ ile i harfini eşleştirmez; uzunluk değişmeden I yapılır.
    const upper = text.replaceAll('İ', 'I');
    const match = shown[0].bold || /^(?:ek|geçici) madde/iu.test(upper) ? head.exec(upper) : null;
    if (match?.[1]) match[1] = text.slice(0, match[1].length);
    // Kanun metninin sonu: işlenemeyen hükümler ve değişiklik çizelgesi.
    const tail = text.search(/(?:\d{1,2}\/\d{1,2}\/\d{4} TARİHLİ [Vv][Ee] )?\d{4} SAYILI KANUNA|İŞLENEMEYEN HÜKÜMLER/u);
    if (reached() && tail >= 0 && !match) break;
    if (match) {
      current = { id: articleId(match[1], match[2], match[3]), label: tidy((match[1] ? (/^ek/iu.test(match[1]) ? 'Ek ' : 'Geçici ') : '') + 'Madde ' + match[2] + (match[3] ? '/' + match[3] : '')), title: titles.join(' / '), body: [], notes: [], marks: titleMarks };
      articles.push(current);
      titles = [];
      titleMarks = [];
      current.body.push((tail > 0 ? text.slice(0, tail) : text).slice(match[0].length));
      current.marks.push(...parts.filter((part) => part.mark).map((part) => part.mark));
      if (tail > 0) break;
      continue;
    }
    if (bold && !/^\(/.test(text)) {
      // Ortalanmış bölüm başlıkları madde başlığı değildir; üst üste gelen kenar başlıkları birleştirilir.
      if (x > 125) (titles = []), (titleMarks = []);
      else {
        titles.push(tidy(text.replace(change, '')).replace(/\s*:$/, ''));
        titleMarks.push(...marksOf(parts));
      }
      continue;
    }
    if (!current) continue;
    // Başlık sanılan kalın satırdan sonra madde gelmediyse o satır metnin parçasıdır.
    if (titles.length) current.body.push(...titles.splice(0));
    current.marks.push(...titleMarks.splice(0));
    current.body.push(text);
    current.marks.push(...parts.filter((part) => part.mark).map((part) => part.mark));
  }
  return articles.map(({ marks, ...item }) => {
    const own = [];
    const body = item.body
      .map((line) => {
        const found = [];
        const rest = tidy(line.replace(change, (note) => (found.push(tidy(note)), '')));
        own.push(...found);
        // Tamamı kaldırılmış fıkra veya bent boş görünmesin.
        if (/^(?:\(\d+\)|[a-zçğıöşü\d]{1,3}[).])?$/iu.test(rest) && found.some((note) => gone.test(note))) return tidy(rest + ' ' + (/İptal/u.test(found.findLast((note) => gone.test(note))) ? '(İptal)' : '(Mülga)'));
        return rest;
      })
      .filter(Boolean);
    const bare = body.filter((line) => !/^\((?:Mülga|İptal)\)$/u.test(line));
    const last = own.findLast((note) => /Mülga|İptal|Yeniden/u.test(note)) ?? '';
    const status = bare.length ? 'yürürlükte' : /İptal/u.test(last) ? 'iptal' : 'mülga';
    return { id: item.id, label: item.label, title: item.title, status, text: status === 'yürürlükte' ? body.join('\n') : '', notes: [...own, ...marks.map((mark) => notes.get(mark)).filter(Boolean)] };
  });
}

/** 7589 sayılı Kanunun HMK değişiklikleri; kopya (22/4/2026) bu değişikliklerden eskidir. */
function apply7589(articles) {
  const source = fs.readFileSync(path.join(here, '7589-hmk.txt'), 'utf8');
  const quoted = (number) => {
    const from = source.indexOf('\nMADDE ' + number + '-');
    const block = source.slice(from, source.indexOf(number === 25 ? '\nGEÇİCİ MADDE 1-' : '\nMADDE ' + (number + 1) + '-', from) >>> 0);
    return block.slice(block.indexOf('“') + 1, block.lastIndexOf('”')).split('\n').map(tidy);
  };
  const edit = (id, md, change) => {
    const item = articles.find((article) => article.id === id);
    if (!item) throw new Error('HMK ' + id + ' yok');
    const before = item.text;
    change(item);
    if (item.text === before) throw new Error('HMK ' + id + ' değişmedi');
    item.notes.push((item.status === 'mülga' ? '(Mülga' : '(Değişiklik') + ': 16/7/2026-7589/' + md + ' md.)');
    item.copy = '2026-07-31';
  };
  edit('107', 19, (item) => Object.assign(item, { status: 'mülga', old: item.text, text: '' }));
  // Geçici m. 1/10: madde, kaldırılmadan önce açılan davalarda uygulanmaya devam eder.
  articles.find((article) => article.id === '107').notes.push(tidy(source.slice(source.indexOf('\nGEÇİCİ MADDE 1-')).replace(/^\s*GEÇİCİ MADDE 1- \(10\)/, '7589 sayılı Kanun geçici m. 1/10:')));
  edit('109', 20, (item) => (item.text += '\n' + quoted(20).join('\n')));
  edit('147', 21, (item) => (item.text += '\n' + quoted(21).join('\n')));
  edit('149', 22, (item) => {
    const lines = item.text.split('\n').map((line) => line.replace(/^\((\d)\)/, (all, n) => (Number(n) > 3 ? '(' + (Number(n) + 1) + ')' : all)));
    lines.splice(lines.findLastIndex((line) => line.startsWith('(3)')) + 1, 0, ...quoted(22));
    item.text = lines.join('\n');
  });
  edit('166', 23, (item) => {
    const lines = item.text.split('\n');
    const sentences = lines[0].split(/(?<=\.)\s+(?=\p{Lu})/u);
    if (sentences.length < 2 || !/^Birleştirme kararı/u.test(sentences[1])) throw new Error('HMK 166/1 beklenen yapıda değil: ' + lines[0]);
    sentences[1] = quoted(23)[0];
    item.text = [sentences.join(' '), ...lines.slice(1)].join('\n');
  });
  edit('168', 24, (item) => (item.text = quoted(24).join('\n').replace(/^MADDE 168- /, '')));
  edit('362', 25, (item) => (item.text += '\n' + quoted(25).join('\n')));
}

/** İleri tarihte yürürlüğe giren iptal kararları: notun kendisi ve tarihi. */
function annulments(article) {
  const found = article.notes.flatMap((note) => {
    const match = /iptal[\s\S]*\((\d{1,2})\/(\d{1,2})\/(\d{4})\)\s*yürürlüğe gir/u.exec(note);
    return match ? [{ date: [match[3], match[2].padStart(2, '0'), match[1].padStart(2, '0')].join('-'), note }] : [];
  });
  if (found.length) article.annulments = found;
}

const out = path.join(here, '../../lib/mevzuat/data');
fs.mkdirSync(out, { recursive: true });
const index = await Promise.all(
  laws.map(async ({ last, ...law }) => {
    const articles = parse({ ...law, last }, await read(path.join(folder, law.tertip + '.' + law.no + '.pdf')));
    if (law.no === '6100') apply7589(articles);
    articles.forEach(annulments);
    const url = 'https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=' + law.no + '&MevzuatTur=1&MevzuatTertip=' + law.tertip;
    const json = { ...law, url, checked, articles };
    fs.writeFileSync(path.join(out, law.no + '.json'), JSON.stringify(json, null, 1) + '\n');
    const numbers = new Set(articles.filter((item) => /^\d+$/.test(item.id)).map((item) => Number(item.id)));
    const missing = Array.from({ length: last }, (_, index) => index + 1).filter((number) => !numbers.has(number));
    const twice = articles.map((item) => item.id).filter((id, index, all) => all.indexOf(id) !== index);
    const count = (status) => articles.filter((item) => item.status === status).length;
    const empty = articles.filter((item) => item.status === 'yürürlükte' && item.text.length < 15);
    console.log(law.no, 'madde', articles.length, '| yürürlükte', count('yürürlükte'), 'mülga', count('mülga'), 'iptal', count('iptal'), '| ek/geçici/harfli', articles.filter((item) => !/^\d+$/.test(item.id)).length, '| eksik', missing.join(',') || '-', '| yinelenen', twice.join(',') || '-', '| boş', empty.map((item) => item.id).join(',') || '-', '| başlıksız', articles.filter((item) => !item.title && item.status === 'yürürlükte' && /^\d/.test(item.id)).length);
    // Tarayıcıya yalnız bu küçük dizin gider: hangi madde var, hangisi yürürlükte değil. Metin sunucuda kalır.
    return { no: law.no, tertip: law.tertip, short: law.short, name: law.name, last, extra: articles.filter((item) => !/^\d+$/.test(item.id)).map((item) => item.id).join(' '), gone: articles.filter((item) => item.status !== 'yürürlükte').map((item) => item.id).join(' ') };
  }),
);
fs.writeFileSync(path.join(out, '../index.json'), JSON.stringify(index, null, 1) + '\n');
