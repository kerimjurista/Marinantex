// Resmî arşiv kopyalarını (public/mevzuat/<no>.gz) Noblerai'nin madde biçimine çevirir: lib/mevzuat/data/<no>.json.
// Kopyaları kanun-dosyalari.mjs Adalet Bakanlığı'nın mevzuat arşivinden indirir; metin burada yazılmaz ve düzeltilmez.
// PDF'ten ayrıştırılan altı kanuna (ayristir.mjs) dokunulmaz. Kullanım: node scripts/mevzuat/arsivden.mjs
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

const root = path.join(path.dirname(new URL(import.meta.url).pathname), '../..');
const laws = [
  { no: '2577', short: 'İYUK' },
  { no: '5237', short: 'TCK' },
  { no: '4721', short: 'TMK' },
  { no: '6102', short: 'TTK' },
  { no: '6325', short: 'HUAK' },
  { no: '7036', short: 'İş Mahkemeleri Kanunu' },
  { no: '6502', short: 'TKHK' },
];
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'lib/udf/laws.json'), 'utf8'));
const lower = (text) => text.toLocaleLowerCase('tr-TR');

/** "Ek Madde 2" → "ek-2", "Madde 18/B" → "18/b", "Madde 11-16" → 11, 12 … 16. */
function ids(label) {
  const range = /^Madde (\d+)-(\d+)$/.exec(label);
  if (range) return Array.from({ length: range[2] - range[1] + 1 }, (_, at) => String(Number(range[1]) + at));
  const match = /^(Ek |Geçici )?Madde (\d+)(?:\/(\p{L}+))?$/u.exec(label);
  if (!match) throw new Error('Tanınmayan madde adı: ' + label);
  return [(match[1] ? lower(match[1]).trim() + '-' : '') + match[2] + (match[3] ? '/' + lower(match[3]) : '')];
}

const file = path.join(root, 'lib/mevzuat/index.json');
const index = JSON.parse(fs.readFileSync(file, 'utf8')).filter((law) => !laws.some(({ no }) => no === law.no));
for (const { no, short } of laws) {
  const { name, day, url } = catalog.find((law) => law.no === no);
  const tertip = Number(/MevzuatTertip=(\d+)/.exec(url)[1]);
  const rows = JSON.parse(gunzipSync(fs.readFileSync(path.join(root, 'public/mevzuat', no + '.gz'))).toString());
  const articles = rows.flatMap(([label, title, text, gone = '']) => {
    const list = ids(label);
    return list.map((id) => ({
      id,
      label: list.length > 1 ? 'Madde ' + id : label,
      title,
      status: text ? 'yürürlükte' : /İptal/u.test(gone) ? 'iptal' : 'mülga',
      text,
      notes: gone ? [gone] : [],
    }));
  });
  const numbers = articles.filter(({ id }) => /^\d+$/.test(id)).map(({ id }) => Number(id));
  const last = Math.max(...numbers);
  const missing = Array.from({ length: last }, (_, at) => at + 1).filter((number) => !numbers.includes(number));
  if (missing.length || new Set(articles.map(({ id }) => id)).size !== articles.length) throw new Error(no + ' eksik veya yinelenen madde: ' + missing);
  fs.writeFileSync(path.join(root, 'lib/mevzuat/data', no + '.json'), JSON.stringify({ no, tertip, short, name, copy: day, url, checked: day, articles }, null, 1) + '\n');
  index.push({
    no, tertip, short, name, last,
    extra: articles.filter(({ id }) => !/^\d+$/.test(id)).map(({ id }) => id).join(' '),
    gone: articles.filter(({ status }) => status !== 'yürürlükte').map(({ id }) => id).join(' '),
  });
  console.log(no, short, articles.length, 'madde, son', last, '| yürürlükte değil', articles.filter(({ status }) => status !== 'yürürlükte').length, '| kopya', day);
}
fs.writeFileSync(file, JSON.stringify(index, null, 1) + '\n');
