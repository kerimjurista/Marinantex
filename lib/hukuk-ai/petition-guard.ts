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

// Kambiyo senedi: "gerçek" içindeki "çek", çek- fiili ve sigorta poliçesi sayılmaz.
const bill = "(?:kambiyo|emre (?:muharrer|yazılı) sene\\p{L}*|bono(?!\\p{L})|bono(?:ya|yu|dan|da|nun|lar|su|suna)\\p{L}*|(?<!\\p{L})çek(?:e|i|in|ten|te|ler\\p{L}*)?(?!\\p{L})|(?<!(?:sigorta|sigortası|kasko|trafik|dask|konut|hayat) )poliçe(?! (?:no|numara))\\p{L}*)";
const order = '(?:ödeme emr|takib|takip|haciz yol)';
const near = (a: string, b: string, size: number) => new RegExp(a + '[\\s\\S]{0,' + size + '}' + b + '|' + b + '[\\s\\S]{0,' + size + '}' + a, 'u');
export const billOrder = 'kambiyo senedine dayanan takipte ödeme emri';
export const plainOrder = 'ilamsız takipte ödeme emri';
export const openOrder = 'ödeme emri';
export const bankruptOrder = 'iflas yoluyla takipte ödeme emri';
export const billBankruptOrder = 'kambiyo senedine dayanan iflas takibinde ödeme emri';
export const rentOrder = 'kira alacağı ve tahliye takibinde ödeme emri';
export const pledgeOrder = 'rehnin paraya çevrilmesi takibinde ödeme emri';
/** Kamu alacağı takibi; İİK'daki itiraz yolu uygulanmaz. */
export const publicOrder = '6183 sayılı Kanun kapsamında ödeme emri';
const publicDebt = '(?:6183|amme alaca|vergi dairesi|sosyal güvenlik|(?<!\\p{L})sgk(?!\\p{L}))';
const formNo = (text: string) => new Set(Array.from(text.matchAll(/örnek\s*(?:no|numarası|numaralı)?\s*[:.-]?\s*(\d{1,2})(?!\d)/gu), (match) => match[1]));
/**
 * Ödeme emrinin takip türü. Boş: ödeme emri yok; "ödeme emri": tür belli değil; birden çok: metin iki türü de anıyor.
 * Madde eşlemesi de bu tespiti kullanır, ayrı kural yazılmaz.
 */
export function paymentOrders(text: string): string[] {
  const value = lower(text);
  const forms = formNo(value);
  const issued = /ödeme emr/u.test(value);
  const challenged = /takib\p{L}*.{0,40}itiraz|itiraz.{0,40}(?:icra )?takib/u.test(value) && !/icra emr|ilaml[ıi]/u.test(value);
  if (!issued && !challenged && !forms.has('10')) return [];
  // Basılı form numarası, metinde geçen diğer sözcüklerden önce gelir.
  const printed = forms.has('7') !== forms.has('10');
  if (!printed && near('ödeme emr', publicDebt, 400).test(value)) return [publicOrder];
  const bills = forms.has('10') || near(bill, order, 600).test(value);
  if (/ifl[aâ]s\p{L}* (?:yol|takib|takip|ödeme)|ödeme emr.{0,60}ifl[aâ]s|ifl[aâ]s\p{L}*.{0,40}ödeme emr/u.test(value) && !printed) return [bills ? billBankruptOrder : bankruptOrder];
  if (printed) return [forms.has('7') ? plainOrder : billOrder];
  if (/ipote[kğ]|taşınır rehn|reh[ni]n\p{L}* paraya çevril/u.test(value)) return [pledgeOrder];
  const plain = /ilams[ıi]z|genel haciz/u.test(value);
  // Çeke dayanarak genel haciz yoluyla da takip yapılabilir; açık yazım esas alınır.
  if (plain && bills) return /kambiyo/u.test(value) ? [plainOrder, billOrder] : [plainOrder];
  if (bills) return [billOrder];
  if (/(?<!\p{L})kira(?:sı|sın|yı|ya|dan|lar|cı|lanan|lık)?\p{L}{0,6}(?!\p{L})|tahliye/u.test(value)) return [rentOrder];
  return [plain ? plainOrder : openOrder];
}

const targets: [string, RegExp][] = [
  ['idari para cezası', /idar[iî] (?:para ceza|yaptırım)|trafik (?:para )?ceza/u],
  ['bilirkişi raporu', /bilirkişi (?:ek )?rapor/u],
  ['tüketici hakem heyeti kararı', /hakem heyeti/u],
  ['ihtiyati haciz kararı', /ihtiyat[iî] hac[iı]?z/u],
  ['ihtiyati tedbir kararı', /ihtiyat[iî] tedbir/u],
];
/** Belgede adı geçen itiraza konu işlemler; ödeme emri varsa takip türüyle birlikte. */
export function objectionTargets(text: string): string[] {
  const value = lower(text);
  return [...new Set([...paymentOrders(text), ...targets.filter(([, pattern]) => pattern.test(value)).map(([name]) => name)])];
}
/** Takip türünün kanundaki itiraz süresi ve mercii (İİK m. 62, 150, 155, 168, 172, 269). */
const procedures: Record<string, string> = {
  [plainOrder]: 'İtiraz süresi ödeme emrinin tebliğinden itibaren 7 gün, merci icra dairesidir (İİK m. 62).',
  [billOrder]: 'Kambiyo takibinde itiraz süresi ödeme emrinin tebliğinden itibaren 5 gün, merci icra mahkemesidir (İİK m. 168).',
  [bankruptOrder]: 'İflas yoluyla takipte itiraz süresi 7 gün, merci icra dairesidir (İİK m. 155).',
  [billBankruptOrder]: 'Kambiyo senedine dayanan iflas takibinde itiraz süresi 5 gün, merci icra dairesidir (İİK m. 172).',
  [rentOrder]: 'Kira takibinde itiraz süresi kural olarak 7 gün, merci icra dairesidir; süre bazı kira türlerinde 3 gündür (İİK m. 269).',
  [openOrder]: 'Takip türünü ödeme emrinden kontrol edin: ilamsız takipte itiraz süresi 7 gün, merci icra dairesidir (İİK m. 62). Kambiyo takibinde süre 5 gün, merci icra mahkemesidir (İİK m. 168).',
};
export function orderNote(text: string): string | null {
  const kinds = paymentOrders(text);
  return kinds.length > 1 ? procedures[openOrder] : (procedures[kinds[0]] ?? null);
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
    ...(task === 'objection' && orderNote(source) && { süreVeMerci: orderNote(source) }),
    tebliğTarihi: hasServiceDate(source) ? 'Belgede var.' : 'Belgede yok. Süre veya son gün hesaplama.',
  };
}

const heading = /(?:MAHKEME|H[ÂA]K[İI]ML[İI]|DA[İI]RES|MÜDÜRLÜ|BAŞKANLI|KURUL|HEYET|SAVCILI|MERC[İI])/u;
const bare = (line: string) => line.replace(/[*_#]/g, '').trim();
const party =
  /^([\s>*_-]*(?:DAVACI|DAVALI|İTİRAZ EDEN|KARŞI TARAF|ALACAKLI|BORÇLU|VEK[İI]L[İI]?|MUHATAP|BAŞVURAN|ŞİKÂYET EDEN|AD SOYAD|ADI SOYADI)[^:\n]{0,40}:[\s*_]*)(.+)$/iu;

// Belgedeki işlem türüne göre kabul edilebilecek merciler. Listede olmayan türde mahkeme yeterlidir.
const authorities: Record<string, RegExp> = {
  [publicOrder]: /(?:VERG[İI]|[İI]DARE|[İI]Ş) MAHKEME/u,
  [billOrder]: /[İI]CRA (?:HUKUK )?MAHKEME/u,
  [plainOrder]: /[İI]CRA (?:DA[İI]RE|MÜDÜRLÜ)/u,
  [openOrder]: /[İI]CRA (?:DA[İI]RE|MÜDÜRLÜ)/u,
  [bankruptOrder]: /[İI]CRA (?:DA[İI]RE|MÜDÜRLÜ)/u,
  [billBankruptOrder]: /[İI]CRA (?:DA[İI]RE|MÜDÜRLÜ)/u,
  [rentOrder]: /[İI]CRA (?:DA[İI]RE|MÜDÜRLÜ)/u,
  [pledgeOrder]: /[İI]CRA (?:DA[İI]RE|MÜDÜRLÜ)/u,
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
    // Kambiyo takibinde merci kanunda bellidir (İİK m. 168); yalnız yeri belgeden bilinmeyebilir.
    const fixed = task === 'objection' && kinds.length === 1 && kinds[0] === billOrder;
    const blank = fixed ? '[YER] İCRA MAHKEMESİNE' : task === 'objection' ? objectionMerci : responseCourt;
    // Cevapta mahkeme türü belgede geçmelidir; itirazda merci, belgedeki işlem türüyle uyuşmalıdır.
    const fits =
      task === 'objection'
        ? !!kinds.length && kinds.some((kind) => (authorities[kind] || heading).test(title))
        : plain.includes(lower(court.exec(title)?.[0] || title).replace(/(mahkeme|hâkimli|hakimli|daire|müdürlü).*$/u, '$1'));
    if (!title || !fits || title.includes(blank)) {
      if (first >= 0) lines[first] = '**' + blank + '**';
      else lines.unshift('**' + blank + '**', '');
      const ask = task === 'objection' && !kinds.length ? askTarget : askAuthority;
      if (!fixed && !text.includes(ask)) lines.push('', ask);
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
  // Ödeme emrinde süre ve merci takip türüne göre değişir; doğru süre taslağın üstünde yazılı kalır.
  const own = task === 'objection' ? orderNote(source) : null;
  if (own) text = '**' + own + '**\n\n' + text.replaceAll('**' + own + '**', '').trimStart();
  return text;
}
