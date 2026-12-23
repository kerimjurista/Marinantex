import type { ComponentType } from 'react';
import {
  Combine,
  FileImage,
  FileMinus,
  FileOutput,
  FilePenLine,
  FileText,
  FileType2,
  Hash,
  ImagePlus,
  Info,
  KeyRound,
  LayoutGrid,
  Minimize2,
  PenLine,
  Scissors,
  ScanText,
  Stamp,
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
export type AcceptedKind = 'pdf' | 'image' | 'word' | 'text';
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
  { slug: 'word-pdf', icon: FileType2, category: 'donustur', accepts: 'word', status: 'active' },
  { slug: 'gorsel-pdf', icon: ImagePlus, category: 'donustur', accepts: 'image', status: 'active', minFiles: 1, maxFiles: MAX_FILES },
  { slug: 'metin-pdf', icon: FileText, category: 'donustur', accepts: 'text', status: 'active' },
  { slug: 'pdf-gorsel', icon: FileImage, category: 'donustur', accepts: 'pdf', status: 'active' },
  { slug: 'metin-cikar', icon: ScanText, category: 'donustur', accepts: 'pdf', status: 'active' },
  { slug: 'filigran', icon: Stamp, category: 'isaretle', accepts: 'pdf', status: 'active' },
  { slug: 'sayfa-numarasi', icon: Hash, category: 'isaretle', accepts: 'pdf', status: 'active' },
  { slug: 'metin-ekle', icon: Type, category: 'isaretle', accepts: 'pdf', status: 'active' },
  { slug: 'imza-ekle', icon: PenLine, category: 'isaretle', accepts: 'pdf', status: 'active' },
  { slug: 'sikistir', icon: Minimize2, category: 'optimize', accepts: 'pdf', status: 'active' },
  { slug: 'belge-bilgileri', icon: Info, category: 'optimize', accepts: 'pdf', status: 'active' },
  { slug: 'parola-kaldir', icon: KeyRound, category: 'optimize', accepts: 'pdf', status: 'active', allowEncrypted: true },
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

export const CATEGORY_ORDER: readonly ToolCategory[] = ['duzenle', 'donustur', 'isaretle', 'optimize'];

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

/** Araç adı ve eş anlamlılarında arar. Ada uyan araçlar önce gelir. */
export function searchTools(query: string, tools: readonly ToolDefinition[] = TOOLS): ToolDefinition[] {
  const needle = normalizeSearch(query);
  if (!needle) return [...tools];
  const scored = tools
    .map((tool) => {
      const name = normalizeSearch(tool.name);
      const synonyms = tool.synonyms.map(normalizeSearch);
      const score = name.includes(needle) ? 2 : synonyms.some((synonym) => synonym.includes(needle)) ? 1 : 0;
      return { tool, score };
    })
    .filter((entry) => entry.score > 0);
  return scored.sort((a, b) => b.score - a.score).map((entry) => entry.tool);
}

export const ACCEPT_ATTRIBUTE: Record<AcceptedKind, string> = {
  pdf: '.pdf,application/pdf',
  word: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  text: '.txt,text/plain',
  image: '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp',
};
