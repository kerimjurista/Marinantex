import type { JSONContent } from "@tiptap/react";
import type { BlockNode, InlineNode, UdfPagePart, UdfSource } from "../udf/types";
import { blockParagraphs } from "./documentText";
import { IBAN_PATTERN, isValidTcNumber } from "./identifiers";

export const MASK_KINDS = {
  tc: "T.C. kimlik no",
  taxNumber: "Vergi no",
  iban: "IBAN",
  phone: "Telefon",
  email: "E-posta",
  address: "Adres satırı",
} as const;

export type MaskKind = keyof typeof MASK_KINDS;

export interface MaskOptions {
  kinds: MaskKind[];
  /** Ad, soyad veya şirket adı gibi elle yazılan ifadeler. */
  words: string[];
}

export interface MaskResult {
  content: JSONContent;
  counts: Record<MaskKind | "word", number>;
  hasImages: boolean;
}

const MASK = "*****";
type Range = { start: number; end: number; kind: MaskKind | "word" };

const PHONE = /(?<![\d/.])(?:\+?90[\s.-]?|0[\s.-]?)?\(?0?[2-58]\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}(?![\d/])/g;
const EMAIL = /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/gu;

function escapeRegExp(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findRanges(text: string, { kinds, words }: MaskOptions): Range[] {
  const lower = text.toLocaleLowerCase("tr");
  const ranges: Range[] = [];
  const add = (kind: Range["kind"], pattern: RegExp, source = text, accept: (value: string) => boolean = () => true) => {
    for (const match of source.matchAll(pattern)) {
      // Yakalama grubu varsa yalnızca o bölüm gizlenir, etiketi kalır.
      const value = match[1] ?? match[0];
      const start = match.index + match[0].lastIndexOf(value);
      if (value.trim() && accept(value)) ranges.push({ kind, start, end: start + value.length });
    }
  };
  const labelled = /(?<!\p{L})t\.?\s?c\.?|k[iı]ml[iı]k/u.test(lower);
  for (const kind of kinds) {
    if (kind === "tc") {
      add(kind, /(?<!\d)[1-9]\d{10}(?!\d)/g, text, (value) => labelled || isValidTcNumber(value));
      // Boşluklu yazım: etiketin hemen ardındaysa veya denetim basamakları tutuyorsa gizlenir.
      add(kind, /(?:(?<!\p{L})t\.?\s?c\.?|k[iı]ml[iı]k)[^\d\n]{0,40}([1-9](?:[ .-]?\d){10})(?!\d)/gu, lower);
      add(kind, /(?<!\d)[1-9](?: ?\d){10}(?!\d)/g, text, (value) => isValidTcNumber(value.replaceAll(" ", "")));
    }
    if (kind === "taxNumber") add(kind, /(?:verg[iı][^\d\n]{0,40}|(?<!\p{L})v\.?\s?k\.?\s?n\.?[^\d\n]{0,10})(\d(?:[ .-]?\d){9})(?!\d)/gu, lower);
    if (kind === "iban") add(kind, IBAN_PATTERN);
    if (kind === "phone") add(kind, PHONE);
    if (kind === "email") add(kind, EMAIL);
    if (kind === "address") add(kind, /(?<!\p{L})adres(?:i|leri)?[ \t]*:\s*([^\n]+)/gu, lower);
  }
  for (const word of words) {
    const term = word.trim().toLocaleLowerCase("tr");
    if (term.length < 2) continue;
    add("word", new RegExp(`(?<![\\p{L}\\d])${escapeRegExp(term).replaceAll(/\s+/g, "\\s+")}(?![\\p{L}\\d])`, "gu"), lower);
  }
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  // Örtüşen eşleşmeler birleşir; biri atılırsa ötekinin taşan kısmı açıkta kalır.
  const merged: Range[] = [];
  for (const range of ranges) {
    const previous = merged[merged.length - 1];
    if (previous && range.start < previous.end) previous.end = Math.max(previous.end, range.end);
    else merged.push(range);
  }
  return merged;
}

/** Biçimi farklı parçalara bölünmüş metinde de çalışır: eşleşme birden çok parçaya yayılabilir. */
function maskSegments(segments: string[], options: MaskOptions, counts?: MaskResult["counts"]): string[] {
  const ranges = findRanges(segments.join(""), options);
  if (!ranges.length) return segments;
  let offset = 0;
  const output = segments.map((segment) => {
    const from = offset;
    offset += segment.length;
    let result = "";
    let cursor = from;
    for (const range of ranges) {
      if (range.end <= from || range.start >= offset) continue;
      result += segment.slice(cursor - from, Math.max(0, range.start - from));
      if (range.start >= from) result += MASK;
      cursor = Math.min(offset, range.end);
    }
    return result + segment.slice(cursor - from);
  });
  if (counts) for (const range of ranges) counts[range.kind] += 1;
  return output;
}

export function maskText(text: string, options: MaskOptions, counts?: MaskResult["counts"]): string {
  return maskSegments([text], options, counts)[0] ?? "";
}

function maskBlocks(blocks: BlockNode[], options: MaskOptions, counts?: MaskResult["counts"]) {
  for (const paragraph of blockParagraphs(blocks)) {
    const segments = paragraph.inlines.map((inline) => (inline.kind === "text" ? inline.text : inline.kind === "tab" ? "\t" : "\n"));
    const masked = maskSegments(segments, options, counts);
    paragraph.inlines = paragraph.inlines.flatMap((inline, index): InlineNode[] => {
      if (inline.kind !== "text") return [inline];
      return masked[index] ? [{ ...inline, text: masked[index] }] : [];
    });
  }
}

/** Belgenin, seçilen kişisel bilgileri gizlenmiş bir kopyasını döndürür; aslı değişmez. */
export function maskPersonalData(source: JSONContent, options: MaskOptions): MaskResult {
  const content = structuredClone(source);
  const counts: MaskResult["counts"] = { tc: 0, taxNumber: 0, iban: 0, phone: 0, email: 0, address: 0, word: 0 };
  let hasImages = false;

  const visit = (node: JSONContent) => {
    if (node.type === "image" || node.type === "inlineImage") hasImages = true;
    // Metnin düğüm özelliğinde durduğu öğeler: dipnot, alan ve madde atfı.
    for (const key of ["content", "value", "text", "label"]) {
      const raw: unknown = node.attrs?.[key];
      if (node.type !== "text" && typeof raw === "string" && raw) node.attrs![key] = maskSegments([raw], options, counts)[0];
    }
    const children = node.content;
    if (!children) return;
    if (children.some((child) => child.type === "text")) {
      const segments = children.map((child) => (child.type === "text" ? child.text ?? "" : "\n"));
      const masked = maskSegments(segments, options, counts);
      node.content = children.filter((child, index) => {
        if (child.type === "text") child.text = masked[index];
        return child.type !== "text" || Boolean(child.text);
      });
    }
    node.content?.forEach(visit);
  };
  visit(content);

  const root = content as { udfSource?: UdfSource; pageMeta?: Record<string, unknown> | null };
  for (const name of ["header", "footer"] as const) {
    const key = `${name}Text` as const;
    const part: UdfPagePart | undefined = root.udfSource?.[name];
    const page = root.udfSource?.page;
    const live = root.pageMeta?.[key];
    // Menüden değiştirilen antet dosyadakinin yerine geçer; sayım belgede görünene göredir.
    const replaced = typeof live === "string" && (!part || live !== page?.[key]);
    if (part) {
      maskBlocks(part.blocks, options, replaced ? undefined : counts);
      hasImages ||= (part.blocks.some((block) => block.kind === "image") || blockParagraphs(part.blocks).some((item) => item.inlines.some((inline) => inline.kind === "image")));
    }
    // Düz metin karşılığı iki yerde durur; ikisi aynı kalmazsa antetin biçimi kaybolur.
    if (page?.[key]) page[key] = maskText(page[key], options);
    if (root.pageMeta && typeof live === "string") root.pageMeta[key] = maskText(live, options, replaced ? counts : undefined);
  }
  return { content, counts, hasImages };
}
