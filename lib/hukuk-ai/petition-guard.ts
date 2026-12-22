import type { DocumentTask } from './document-tasks';

// Dilekçede uydurma bilgiye karşı son kontrol. Modelin yanıtı belgeyle karşılaştırılır;
// belgede olmayan tarih, tutar, dosya numarası ve taraf adı boşluğa çevrilir.
const lower = (text: string) => text.toLocaleLowerCase('tr-TR').replaceAll('i̇', 'i');
const months = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const dates = () =>
  new RegExp('(?<![\\d.])(?:(\\d{1,2})\\s*[./-]\\s*(\\d{1,2})\\s*[./-]\\s*(\\d{4})|(\\d{1,2})\\s+(' + months.join('|') + ')\\s+(\\d{4}))(?!\\d)', 'giu');
const dateKey = (m: RegExpMatchArray) =>
  [m[3] || m[6], Number(m[2]) || months.indexOf(lower(m[5] || '')) + 1, Number(m[1] || m[4])].join('-');
const amounts = () => /(?<![\d.,])(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?)(?=\s*(?:TL|₺|Türk lirası|lira)(?!\p{L}))/giu;
const amountKey = (text: string) => Number(text.replaceAll('.', '').replace(',', '.'));

export const objectionMerci = '[İTİRAZ EDİLECEK MERCİ]';
export const askTarget =
  'Noblerai’nin sorusu: Neye itiraz edileceği belgeden anlaşılmıyor. İtiraz edilecek işlemi ve bu işlemi yapan veya kararı veren merciyi yazar mısınız?';
export const askAuthority = 'Noblerai’nin sorusu: Dilekçenin verileceği merci belgeden doğrulanamadı. Merciyi yazar mısınız?';
export const responseCourt = '[CEVAP VERİLECEK MAHKEME]';
export const deadlineNotes = {
  objection: 'İtiraz süresini tebliğ tarihine göre kontrol edin.',
  response: 'Cevap süresini tebliğ tarihine göre kontrol edin.',
} as const;

const targets: [string, RegExp][] = [
  ['6183 sayılı Kanun kapsamında ödeme emri', /ödeme emr[\s\S]{0,400}(?:6183|amme alaca|vergi dairesi|sosyal güvenlik)|(?:6183|amme alaca|vergi dairesi|sosyal güvenlik)[\s\S]{0,400}ödeme emr/u],
  ['kambiyo senedine dayanan takipte ödeme emri', /ödeme emr[\s\S]{0,600}(?:kambiyo|bono|çek|poliçe)(?!\p{L})|(?:kambiyo|bono|çek|poliçe)(?!\p{L})[\s\S]{0,600}ödeme emr/u],
  ['ödeme emri', /ödeme emr/u],
  ['idari para cezası', /idar[iî] (?:para ceza|yaptırım)|trafik (?:para )?ceza/u],
  ['bilirkişi raporu', /bilirkişi (?:ek )?rapor/u],
  ['tüketici hakem heyeti kararı', /hakem heyeti/u],
  ['ihtiyati haciz kararı', /ihtiyat[iî] hac[iı]?z/u],
  ['ihtiyati tedbir kararı', /ihtiyat[iî] tedbir/u],
];
/** Belgede adı geçen itiraza konu işlemler. Özel tür bulunduysa genel "ödeme emri" ayrıca sayılmaz. */
export function objectionTargets(text: string): string[] {
  const value = lower(text);
  const found = targets.filter(([, pattern]) => pattern.test(value)).map(([name]) => name);
  return found.some((name) => name !== 'ödeme emri' && name.endsWith('ödeme emri')) ? found.filter((name) => name !== 'ödeme emri') : found;
}
export function hasServiceDate(text: string) {
  const day = '(?:\\d{1,2}\\s*[./-]\\s*\\d{1,2}\\s*[./-]\\s*\\d{4}|\\d{1,2}\\s+(?:' + months.join('|') + ')\\s+\\d{4})';
  return new RegExp('(?:tebliğ|tebellüğ)[^\\n.;]{0,60}?' + day + '|' + day + '[^\\n.;]{0,40}(?:tebliğ|tebellüğ)', 'u').test(lower(text));
}
export function petitionFacts(doc: string, question: string, task: DocumentTask | 'petition') {
  const source = doc + '\n' + question;
  const found = objectionTargets(source);
  return {
    ...(task === 'objection' && {
      itirazaKonuOlabilecekİşlemler: found.length ? found : 'Belgeden anlaşılmıyor. Merciyi tahmin etme.',
    }),
    tebliğTarihi: hasServiceDate(source) ? 'Belgede var.' : 'Belgede yok. Süre veya son gün hesaplama.',
  };
}

const heading = /(?:MAHKEME|H[ÂA]K[İI]ML[İI]|DA[İI]RES|MÜDÜRLÜ|BAŞKANLI|KURUL|HEYET|SAVCILI|MERC[İI])/u;
const bare = (line: string) => line.replace(/[*_#]/g, '').trim();
const party =
  /^([\s>*_-]*(?:DAVACI|DAVALI|İTİRAZ EDEN|KARŞI TARAF|ALACAKLI|BORÇLU|VEK[İI]L[İI]?|MUHATAP|BAŞVURAN|ŞİKÂYET EDEN|AD SOYAD|ADI SOYADI)[^:\n]{0,40}:[\s*_]*)(.+)$/iu;

// Belgedeki işlem türüne göre kabul edilebilecek merciler. Listede olmayan türde mahkeme yeterlidir.
const authorities: Record<string, RegExp> = {
  '6183 sayılı Kanun kapsamında ödeme emri': /(?:VERG[İI]|[İI]DARE|[İI]Ş) MAHKEME/u,
  'kambiyo senedine dayanan takipte ödeme emri': /[İI]CRA (?:HUKUK )?MAHKEME/u,
  'ödeme emri': /[İI]CRA (?:DA[İI]RE|MÜDÜRLÜ)/u,
  'idari para cezası': /SULH CEZA|[İI]DARE MAHKEME|VERG[İI] MAHKEME/u,
  'tüketici hakem heyeti kararı': /TÜKET[İI]C[İI] MAHKEME|ASL[İI]YE HUKUK/u,
};
const court = /(?:[İI]CRA|SULH|ASL[İI]YE|A[ĞG]IR|[İI]DARE|VERG[İI]|TÜKET[İI]C[İI]|[İI]Ş|A[İI]LE|KADASTRO|BÖLGE|F[İI]KR[İI])(?!\p{L}).*$/u;
/** Başlıktaki yer adı veya daire numarası belgede yoksa [YER] olur. */
function knownPlace(line: string, source: string) {
  const type = court.exec(line);
  if (!type) return line;
  const words = line.slice(0, type.index).trim().split(/\s+/).filter(Boolean);
  const known = words.every((word) => word.includes('[') || /^(?:T\.C\.?|SAYIN|NÖBETÇ[İI])$/u.test(word) || source.includes(lower(word)));
  return known ? line : '[YER] ' + type[0];
}

/** Boşluk bırakma, süre uyarısı ve merci kuralları yalnız belgeye dayanan dilekçelerde uygulanır. */
export function groundPetition(answer: string, task: string, doc: string, known: string[] = []): string {
  if (!doc || !['petition', 'objection', 'response'].includes(task) || !answer.trim()) return answer;
  const source = [doc, ...known].join('\n');
  const plain = lower(source);
  const knownDates = new Set(Array.from(source.matchAll(dates()), dateKey));
  const knownAmounts = new Set(Array.from(source.matchAll(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g), (m) => amountKey(m[0])));
  const knownFiles = new Set(Array.from(source.matchAll(/\d{4}\s*\/\s*\d+/g), (m) => m[0].replace(/\s/g, '')));
  let text = answer
    .replace(dates(), (all, ...args) => {
      const [offset, whole] = args.slice(-2) as [number, string];
      // "7.11.2013 tarihli ve 6502 sayılı" kanun künyesidir, olay tarihi değildir.
      if (/^\s*tarihli\s+ve\s+\d{3,4}\s+sayılı/iu.test(whole.slice(offset + all.length))) return all;
      return knownDates.has(dateKey([all, ...args.slice(0, 6)] as unknown as RegExpMatchArray)) ? all : '[TARİH]';
    })
    .replace(amounts(), (all) => (knownAmounts.has(amountKey(all)) ? all : '[TUTAR]'))
    .replace(/(?<![\d/])((?:19|20)\d{2}\s*\/\s*\d+)(?!\s*(?:[EK]\b|esas|karar)|[\d/])/giu, (all) =>
      knownFiles.has(all.replace(/\s/g, '')) ? all : '[DOSYA NO]',
    )
    .split('\n')
    .map((line) => {
      const match = party.exec(line);
      if (!match || match[2].includes('[')) return line;
      const value = bare(match[2]).replace(/^av(?:ukat)?\.?\s*/iu, '');
      const name = value.split(/\s+[-–]\s+|[,(]/)[0].trim();
      const named = /^\p{Lu}[\p{L}.&]*(?:\s+\p{Lu}[\p{L}.&]*)+$/u.test(name);
      return named && !plain.includes(lower(name)) ? match[1] + '[AD SOYAD VEYA UNVAN]' : line;
    })
    .join('\n')
    .trim();

  if (task === 'objection' || task === 'response') {
    const lines = text.split('\n');
    const first = lines.slice(0, 8).findIndex((line) => {
      const value = bare(line);
      return value === value.toLocaleUpperCase('tr-TR') && (heading.test(value) || /\[[^\]]*(?:MERC|MAHKEME)/u.test(value)) && !/^(?:KONU|TARAFLAR)/u.test(value);
    });
    const title = first < 0 ? '' : bare(lines[first]);
    const kinds = objectionTargets(source);
    const blank = task === 'objection' ? objectionMerci : responseCourt;
    // Cevapta mahkeme türü belgede geçmelidir; itirazda merci, belgedeki işlem türüyle uyuşmalıdır.
    const fits =
      task === 'objection'
        ? !!kinds.length && kinds.some((kind) => (authorities[kind] || heading).test(title))
        : plain.includes(lower(court.exec(title)?.[0] || title).replace(/(mahkeme|hâkimli|hakimli|daire|müdürlü).*$/u, '$1'));
    if (!title || !fits || title.includes(blank)) {
      if (first >= 0) lines[first] = '**' + blank + '**';
      else lines.unshift('**' + blank + '**', '');
      const ask = task === 'objection' && !kinds.length ? askTarget : askAuthority;
      if (!text.includes(ask)) lines.push('', ask);
    } else {
      const placed = knownPlace(title, plain);
      if (placed !== title) lines[first] = '**' + placed + '**';
    }
    text = lines.join('\n');
  }
  if ((task === 'objection' || task === 'response') && !hasServiceDate(source)) {
    const note = deadlineNotes[task];
    text = '**' + note + '**\n\n' + text.replace(new RegExp('^[\\s>*_]*' + note.replace('.', '\\.') + '[*_]*\\s*$', 'gmu'), '').trimStart();
  }
  return text;
}
