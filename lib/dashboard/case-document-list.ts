import { istanbulDate, timeZone, todayKey } from '@/lib/date';

/** Dosyadaki belgelerin tarih sırası, türü ve süzgeci. Kullanıcının girdiği bilgi hep öndedir. */
export type ListedDocument = {
  id: string;
  name: string;
  /** Kullanıcının girdiği belge tarihi (yyyy-aa-gg). */
  documentDate?: string | null;
  /** Kullanıcının seçtiği tür. */
  chosenKind?: string | null;
  /** Belge eklenirken içinden okunan tarih ve tür; hiç okunmadıysa boştur. */
  found?: { date: string | null; kind: string | null } | null;
  /** Belgenin dosyaya eklendiği an. */
  addedAt?: string | null;
  format: string;
  size?: number;
  code?: string | null;
  clientVisible?: boolean;
};

export const DOCUMENT_KINDS = ['Dilekçe', 'Karar', 'Rapor', 'Tutanak', 'Tebligat ve yazışma', 'Sözleşme', 'Delil ve ek', 'Fotoğraf ve görsel', 'Diğer'] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
const isKind = (value: unknown): value is DocumentKind => DOCUMENT_KINDS.includes(value as DocumentKind);
const KINDS: Array<[DocumentKind, RegExp]> = [
  ['Fotoğraf ve görsel', /foto[ğg]raf|ekran g[öo]r[üu]nt/],
  ['Tebligat ve yazışma', /ihtar|^(?!.*(itiraz|beyan)).*(tebligat|mazbata)/],
  ['Dilekçe', /dilek[çc]e|beyan|itiraz|layiha/],
  ['Karar', /karar|h[üu]k[üu]m|ilam|tensip/],
  ['Rapor', /bilirki[şs]i|rapor|ke[şs]if/],
  ['Tutanak', /tutana|zab[ıi]t|zapt|duru[şs]ma/],
  ['Tebligat ve yazışma', /tebli[ğg]|mazbata|m[üu]zekkere|yaz[ıi][şs]ma/],
  ['Sözleşme', /s[öo]zle[şs]me|protokol|taahh[üu]t/],
  ['Delil ve ek', /delil|fatura|makbuz|dekont|vekalet|vekâlet|[çc]izelge|\bek[ -]?\d/],
];
export const OTHER_KIND: DocumentKind = 'Diğer';
export function documentKind(name: string): DocumentKind {
  const text = name.normalize('NFC').toLocaleLowerCase('tr');
  return KINDS.find(([, pattern]) => pattern.test(text))?.[0] ?? OTHER_KIND;
}

/** Var olan bir takvim günüyse yyyy-aa-gg, değilse null. */
export function validDay(value: string): string | null {
  const [, year, month, day] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(value) ?? [];
  if (!year) return null;
  const date = new Date(Date.UTC(+year, +month - 1, +day));
  return +year >= 1900 && +year <= 2100 && date.toISOString().slice(0, 10) === value ? value : null;
}

/** "Dava dilekçesi 12.03.2024.udf" gibi adlardaki tarih. */
export function dayFromName(name: string): string | null {
  const iso = /(?<!\d)(\d{4})[-._](\d\d)[-._](\d\d)(?!\d)/.exec(name);
  if (iso) return validDay(`${iso[1]}-${iso[2]}-${iso[3]}`);
  const tr = /(?<!\d)(\d{1,2})[-._](\d{1,2})[-._](\d{4})(?!\d)/.exec(name);
  return tr ? validDay(`${tr[3]}-${tr[2].padStart(2, '0')}-${tr[1].padStart(2, '0')}`) : null;
}

/** Sıra: seçilen tür, belge adı, belgenin içi; hiçbiri yoksa görseller kendi türünde toplanır. */
export function kindOf(item: Pick<ListedDocument, 'name' | 'chosenKind' | 'found' | 'format'>): DocumentKind {
  if (isKind(item.chosenKind)) return item.chosenKind;
  const named = documentKind(item.name);
  if (named !== OTHER_KIND) return named;
  if (isKind(item.found?.kind)) return item.found.kind;
  return /^(JPE?G|PNG)$/.test(item.format) ? 'Fotoğraf ve görsel' : OTHER_KIND;
}

export type DaySource = 'entered' | 'name' | 'found' | 'added' | 'none';
/** Sıralamada kullanılan gün: önce girilen, sonra addaki, sonra belgeden okunan tarih, yoksa ekleme günü. */
export function documentDay(item: Pick<ListedDocument, 'name' | 'documentDate' | 'found' | 'addedAt'>): { day: string; source: DaySource } {
  const entered = item.documentDate && validDay(item.documentDate);
  if (entered) return { day: entered, source: 'entered' };
  const named = dayFromName(item.name);
  if (named) return { day: named, source: 'name' };
  const found = item.found?.date && validDay(item.found.date);
  if (found) return { day: found, source: 'found' };
  const added = item.addedAt ? todayKey(item.addedAt) : '';
  return added ? { day: added, source: 'added' } : { day: '', source: 'none' };
}

export type DocumentRow = ListedDocument & { kind: DocumentKind; day: string; source: DaySource };
export type DocumentGroup = { key: string; label: string; items: DocumentRow[] };
const monthLabel = (day: string) => istanbulDate(day).toLocaleDateString('tr-TR', { timeZone, month: 'long', year: 'numeric' });

export const describeDocuments = (items: ListedDocument[]): DocumentRow[] =>
  items.map((item) => ({ ...item, kind: kindOf(item), ...documentDay(item) }));

/** Süzülen belgeleri aylara böler; tarihi bilinmeyenler her iki sırada da en sonda durur. */
export function groupDocuments(rows: DocumentRow[], { query = '', kind = '', oldestFirst = false } = {}): DocumentGroup[] {
  const lower = (text: string) => text.normalize('NFC').toLocaleLowerCase('tr');
  const wanted = lower(query.trim());
  const direction = oldestFirst ? 1 : -1;
  const sorted = rows
    .filter((row) => (!kind || row.kind === kind) && (!wanted || lower([row.name, row.kind, row.code].join(' ')).includes(wanted)))
    .sort((a, b) => {
      if (!a.day || !b.day) return Number(!a.day) - Number(!b.day);
      return direction * (a.day.localeCompare(b.day) || (a.addedAt ?? '').localeCompare(b.addedAt ?? '')) || a.name.localeCompare(b.name, 'tr');
    });
  const groups: DocumentGroup[] = [];
  for (const row of sorted) {
    const key = row.day.slice(0, 7);
    if (groups.at(-1)?.key !== key) groups.push({ key, label: row.day ? monthLabel(row.day) : 'Tarihi bilinmeyenler', items: [] });
    groups.at(-1)!.items.push(row);
  }
  return groups;
}

export function formatName(fileName: string, mimeType = ''): string {
  const extension = /\.([a-z0-9]{2,5})$/i.exec(fileName)?.[1] ?? mimeType.split('/').pop() ?? '';
  return extension.length <= 5 ? extension.toLocaleUpperCase('en') : 'Belge';
}
const number = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
export const sizeName = (bytes: number) =>
  bytes < 1048576 ? `${number.format(Math.max(bytes / 1024, 0.1))} KB` : `${number.format(bytes / 1048576)} MB`;
