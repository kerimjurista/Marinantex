import type { ComponentType } from 'react';
import {
  Combine,
  FileImage,
  FileMinus,
  FileOutput,
  FilePenLine,
  FileSpreadsheet,
  FileText,
  FileType2,
  Hash,
  ImagePlus,
  Info,
  KeyRound,
  LayoutGrid,
  LockKeyhole,
  Minimize2,
  PenLine,
  Scale,
  Scissors,
  ScanText,
  ScrollText,
  Stamp,
  Table2,
  Type,
} from 'lucide-react';
import { messages } from './messages';

// Araç tanımlarının TEK kaynağı. Yeni araç = buraya bir satır + tools/<slug>.tsx dosyası
// (ve tools/index.ts'teki yükleyici satırı). Metinler messages.ts'tedir; burada teknik alanlar durur.
// Bu dosya sunucu sayfalarından da içe aktarılır: araç modüllerine dinamik içe aktarmayla referans VERMEZ,
// yoksa Next onları sayfanın ilk paketine katar.

export type ToolCategory = keyof typeof messages.grid.categories;
export type ToolSlug = keyof typeof messages.tools;
export type ToolStatus = 'active' | 'soon';
export type AcceptedKind = 'pdf' | 'image' | 'word' | 'excel' | 'udf' | 'text';
/** K9: işlemden ÖNCE gösterilecek kayıp uyarıları. */
export type ToolWarning = 'pageOps';

export interface ToolDefinition {
  slug: ToolSlug;
  name: string;
  description: string;
  synonyms: readonly string[];
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  category: ToolCategory;
  accepts: AcceptedKind;
  /** Dönüştürme aracında: çıkan dosyanın türü. */
  output?: AcceptedKind;
  /** Birden fazla dosya kabul eder mi? */
  multiple: boolean;
  minFiles: number;
  maxFiles: number;
  status: ToolStatus;
  warnings: readonly ToolWarning[];
  /** Parolalı dosyayı kabul eder mi (yalnızca parola kaldırma). */
  allowEncrypted: boolean;
}

type Row = Omit<ToolDefinition, 'name' | 'description' | 'synonyms' | 'multiple' | 'minFiles' | 'maxFiles' | 'warnings' | 'allowEncrypted'> &
  Partial<Pick<ToolDefinition, 'minFiles' | 'maxFiles' | 'warnings' | 'allowEncrypted'>>;

const MAX_FILES = 20;

const rows: Row[] = [
  { slug: 'pdf-duzenle', icon: FilePenLine, category: 'duzenle', accepts: 'pdf', status: 'active' },
  { slug: 'pdf-birlestir', icon: Combine, category: 'duzenle', accepts: 'pdf', status: 'active', minFiles: 2, maxFiles: MAX_FILES, warnings: ['pageOps'] },
  { slug: 'pdf-bol', icon: Scissors, category: 'duzenle', accepts: 'pdf', status: 'active', warnings: ['pageOps'] },
  { slug: 'sayfa-cikar', icon: FileOutput, category: 'duzenle', accepts: 'pdf', status: 'active', warnings: ['pageOps'] },
  { slug: 'sayfa-sil', icon: FileMinus, category: 'duzenle', accepts: 'pdf', status: 'active', warnings: ['pageOps'] },
  { slug: 'sayfa-duzenle', icon: LayoutGrid, category: 'duzenle', accepts: 'pdf', status: 'active', warnings: ['pageOps'] },
  { slug: 'word-pdf', icon: FileType2, category: 'pdfe', accepts: 'word', output: 'pdf', status: 'active' },
  { slug: 'excel-pdf', icon: FileSpreadsheet, category: 'pdfe', accepts: 'excel', output: 'pdf', status: 'active' },
  { slug: 'udf-pdf', icon: Scale, category: 'pdfe', accepts: 'udf', output: 'pdf', status: 'active' },
  { slug: 'gorsel-pdf', icon: ImagePlus, category: 'pdfe', accepts: 'image', output: 'pdf', status: 'active', minFiles: 1, maxFiles: MAX_FILES },
  { slug: 'metin-pdf', icon: FileText, category: 'pdfe', accepts: 'text', output: 'pdf', status: 'active' },
  { slug: 'pdf-word', icon: FileType2, category: 'pdften', accepts: 'pdf', output: 'word', status: 'active' },
  { slug: 'pdf-excel', icon: Table2, category: 'pdften', accepts: 'pdf', output: 'excel', status: 'active' },
  { slug: 'pdf-udf', icon: ScrollText, category: 'pdften', accepts: 'pdf', output: 'udf', status: 'active' },
  { slug: 'pdf-gorsel', icon: FileImage, category: 'pdften', accepts: 'pdf', output: 'image', status: 'active' },
  { slug: 'metin-cikar', icon: ScanText, category: 'pdften', accepts: 'pdf', output: 'text', status: 'active' },
  { slug: 'word-udf', icon: ScrollText, category: 'belge', accepts: 'word', output: 'udf', status: 'active' },
  { slug: 'udf-word', icon: FileType2, category: 'belge', accepts: 'udf', output: 'word', status: 'active' },
  { slug: 'filigran', icon: Stamp, category: 'isaretle', accepts: 'pdf', status: 'active' },
  { slug: 'sayfa-numarasi', icon: Hash, category: 'isaretle', accepts: 'pdf', status: 'active' },
  { slug: 'metin-ekle', icon: Type, category: 'isaretle', accepts: 'pdf', status: 'active' },
  { slug: 'imza-ekle', icon: PenLine, category: 'isaretle', accepts: 'pdf', status: 'active' },
  { slug: 'sikistir', icon: Minimize2, category: 'optimize', accepts: 'pdf', status: 'active' },
  { slug: 'belge-bilgileri', icon: Info, category: 'optimize', accepts: 'pdf', status: 'active' },
  { slug: 'parola-kaldir', icon: KeyRound, category: 'optimize', accepts: 'pdf', status: 'active', allowEncrypted: true },
  { slug: 'parola-ekle', icon: LockKeyhole, category: 'optimize', accepts: 'pdf', status: 'active' },
];

export const TOOLS: readonly ToolDefinition[] = rows.map((row) => {
  const maxFiles = row.maxFiles ?? 1;
  return {
    ...row,
    ...messages.tools[row.slug],
    minFiles: row.minFiles ?? 1,
    maxFiles,
    multiple: maxFiles > 1,
    warnings: row.warnings ?? [],
    allowEncrypted: row.allowEncrypted ?? false,
  };
});

/** "Hepsi" görünümünün sırası: en çok aranan işlemler başta, kalanlar kategori sırasında. */
const POPULAR: readonly ToolSlug[] = ['pdf-birlestir', 'pdf-bol', 'sikistir', 'pdf-duzenle', 'pdf-word', 'word-pdf', 'pdf-udf', 'udf-pdf', 'gorsel-pdf', 'pdf-gorsel', 'pdf-excel', 'excel-pdf'];
export const POPULAR_FIRST: readonly ToolDefinition[] = [
  ...POPULAR.flatMap((slug) => TOOLS.filter((tool) => tool.slug === slug)),
  ...TOOLS.filter((tool) => !POPULAR.includes(tool.slug)),
];

export const CATEGORY_ORDER: readonly ToolCategory[] = ['duzenle', 'pdfe', 'pdften', 'belge', 'isaretle', 'optimize'];

/** Seçilen dosyayla çalışan araçlar. Parola kaldırma yalnızca parolalı PDF'te anlamlıdır. Tek PDF'te birleştirme de görünür: ikinci dosya araçta eklenir. */
export function toolsForFiles(files: { kind: AcceptedKind; count: number; encrypted: boolean }): ToolDefinition[] {
  return TOOLS.filter(
    (tool) => tool.status === 'active' && tool.accepts === files.kind && (files.count === 1 || tool.multiple) && files.encrypted === tool.allowEncrypted,
  );
}

export function getTool(slug: string): ToolDefinition | undefined {
  return TOOLS.find((tool) => tool.slug === slug);
}

/** Yalnızca açılabilen (aktif) araç. Aktif her aracın tools/index.ts'te modülü vardır (testle korunur). */
export function getActiveTool(slug: string): ToolDefinition | undefined {
  const tool = getTool(slug);
  return tool && tool.status === 'active' ? tool : undefined;
}

/** Türkçe büyük/küçük harf ve aksanları sadeleştirir: "BÖL" ve "bol" aynı sonucu verir. */
export function normalizeSearch(value: string): string {
  return value
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Aramada anlam taşımayan sözcükler; başlarına göre tanınır ("yap", "yapma", "yapmak"). */
const FILLERS = /^(to|ile|ve|bir|icin|olarak|nasil|yap\w*|et|etme\w*|isti\w*|lazim)$/;

/** "Word'den PDF'e" → ["word", "pdf"]: kesmeden sonraki ek atılır. */
function searchWords(value: string): string[] {
  return normalizeSearch(value.replace(/['’]\p{L}*/gu, ' '))
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Türkçe ekler sözcüğün sonuna gelir: "birleştirme" ile "birleştir" başlangıçtan eşleşir. */
const sameStem = (word: string, query: string) => word === query || (query.length >= 2 && word.startsWith(query)) || (word.length >= 3 && query.startsWith(word));

/** Tek harflik yazım hatası: eksik, fazla, yanlış ya da yer değiştirmiş harf. */
function almostSame(word: string, query: string): boolean {
  if (query.length < 4 || Math.abs(word.length - query.length) > 1) return false;
  let start = 0;
  while (start < word.length && word[start] === query[start]) start++;
  const rest = (value: string, skip: number) => value.slice(start + skip);
  return rest(word, 1) === rest(query, 1) || rest(word, 1) === rest(query, 0) || rest(word, 0) === rest(query, 1) || (word[start] === query[start + 1] && word[start + 1] === query[start] && rest(word, 2) === rest(query, 2));
}

interface SearchIndex {
  phrases: { name: string; synonyms: string[] };
  name: string[];
  synonyms: string[];
  description: string[];
}
const indexes = new Map<ToolSlug, SearchIndex>();
function indexOf(tool: ToolDefinition): SearchIndex {
  let index = indexes.get(tool.slug);
  if (!index) {
    index = {
      phrases: { name: normalizeSearch(tool.name), synonyms: tool.synonyms.map(normalizeSearch) },
      name: searchWords(tool.name),
      // Adında geçmese de PDF ile çalışan araç "pdf sıkıştır" gibi aramalarda bulunur.
      synonyms: [...tool.synonyms.flatMap(searchWords), ...(tool.accepts === 'pdf' ? ['pdf'] : [])],
      description: searchWords(tool.description).filter((word) => !FILLERS.test(word)),
    };
    indexes.set(tool.slug, index);
  }
  return index;
}

/**
 * Araç adı, eş anlamlıları ve açıklamasında arar. Bütün sözcükleri karşılayan araçlar gelir; yoksa en çoğunu
 * karşılayanlar. Sözcük sırası yönü belirler: "word pdf" önce Word → PDF'i, "pdf word" önce PDF → Word'ü verir.
 */
export function searchTools(query: string, tools: readonly ToolDefinition[] = TOOLS): ToolDefinition[] {
  const needle = normalizeSearch(query);
  if (!needle) return [...tools];
  const all = searchWords(query);
  const meaningful = all.filter((word) => !FILLERS.test(word));
  const words = meaningful.length > 0 ? meaningful : all;
  const find = (same: (word: string, query: string) => boolean) =>
    tools
      .map((tool) => {
        const index = indexOf(tool);
        let found = 0;
        let score = index.phrases.name.includes(needle) ? 20 : index.phrases.synonyms.some((synonym) => synonym.includes(needle)) ? 10 : 0;
        const places: number[] = [];
        for (const word of words) {
          const place = index.name.findIndex((item) => same(item, word));
          if (place >= 0) places.push(place);
          const points = place >= 0 ? 4 : index.synonyms.some((item) => same(item, word)) ? 2 : index.description.some((item) => same(item, word)) ? 1 : 0;
          if (points > 0) found++;
          score += points;
        }
        if (places.length > 1 && places.every((place, at) => at === 0 || place > places[at - 1])) score += 3;
        return { tool, score, found: score >= 10 ? words.length : found };
      })
      .filter((entry) => entry.score > 0);
  let scored = find(sameStem);
  if (scored.length === 0) scored = find(almostSame);
  const most = Math.max(0, ...scored.map((entry) => entry.found));
  // Yalnızca her araçta bulunan "pdf" karşılandıysa ("pdf html") sonuç yanıltıcı olur.
  if (most < words.length && words.includes('pdf')) scored = scored.filter(({ tool }) => words.some((word) => word !== 'pdf' && [...indexOf(tool).name, ...indexOf(tool).synonyms, ...indexOf(tool).description].some((item) => sameStem(item, word))));
  return scored
    .filter((entry) => entry.found === most)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.tool);
}

export const ACCEPT_ATTRIBUTE: Record<AcceptedKind, string> = {
  pdf: '.pdf,application/pdf',
  word: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  excel: '.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  // UDF'nin tanımlı türü yoktur; işletim sistemi yalnızca uzantıdan süzer.
  udf: '.udf',
  text: '.txt,text/plain',
  image: '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp',
};
