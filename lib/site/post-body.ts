import type { JSONContent } from '@tiptap/core';
import { cssLengthToPx } from '@/apps/web/lib/editor/udf/units';

/**
 * Yazının gövdesi. Yazma ekranından, UDF'den veya Word'den gelen her belge buradan geçer; yalnız tanınan öğeler ve
 * öznitelikler kalır. Sunucu da kaydederken aynı süzgeci kullanır, siteye ham HTML hiç yazılmaz.
 */
export type Body = { type: 'doc'; content: JSONContent[] };

export const MAX_BODY_LENGTH = 700_000;
export const MAX_IMAGES = 30;
const MAX_DEPTH = 12;
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const MARKS = ['bold', 'italic', 'underline', 'strike', 'subscript', 'superscript'];
export const LIST_STYLES = ['decimal', 'lower-alpha', 'upper-alpha', 'lower-roman', 'upper-roman'];
const ALIGN = ['center', 'right', 'justify'];
/** A4 sayfada yazı alanının genişliği, punto. */
const PAGE_WIDTH = 453;

const list = (value: unknown): JSONContent[] => (Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : []);
const words = (value: unknown, max = 100_000) => (typeof value === 'string' ? value.normalize('NFC').replace(/[^\P{Cc}\t\n]/gu, '').slice(0, max) : '');
const whole = (value: unknown, min: number, max: number, fallback: number) => {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

/** Yalnız web ve e-posta bağlantısı; `javascript:` gibi adresler düz yazı kalır. */
export function safeLink(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 1500 || !/^(https?:\/\/|mailto:)/i.test(value.trim())) return null;
  try {
    return new URL(value.trim()).href;
  } catch {
    return null;
  }
}

function cleanMarks(marks: unknown, heading: boolean): JSONContent['marks'] {
  const kept: NonNullable<JSONContent['marks']> = [];
  for (const mark of list(marks)) {
    const type = mark.type ?? '';
    if (kept.some((other) => other.type === type)) continue;
    if (MARKS.includes(type) && !(heading && type === 'bold')) kept.push({ type });
    const href = type === 'link' && safeLink(mark.attrs?.href);
    if (href) kept.push({ type, attrs: { href } });
  }
  return kept.length ? kept : undefined;
}

function cleanImage(node: JSONContent): JSONContent | null {
  const { id, alt, width, align, widthPercent, widthPt } = node.attrs ?? {};
  if (typeof id !== 'string' || !ID.test(id)) return null;
  const share = width ?? (Number(widthPercent) > 0 && Number(widthPercent) < 100 ? widthPercent : Number(widthPt) > 0 ? (Number(widthPt) / PAGE_WIDTH) * 100 : 100);
  return { type: 'image', attrs: { id, alt: words(alt, 200).replace(/\s+/g, ' ').trim(), width: whole(share, 10, 100, 100), align: align === 'left' || align === 'right' ? align : 'center' } };
}

type Line = { inlines: JSONContent[]; images: JSONContent[]; tabbed: boolean };
function cleanLine(nodes: unknown, heading: boolean): Line {
  const line: Line = { inlines: [], images: [], tabbed: false };
  const add = (text: string, marks?: JSONContent['marks']) => {
    text.split('\n').forEach((part, at) => {
      if (at) line.inlines.push({ type: 'hardBreak' });
      let rest = part;
      if (!line.inlines.length && /^\s*\t/.test(rest)) line.tabbed = true;
      if (!line.inlines.length) rest = rest.replace(/^[\t ]+/, '');
      if (rest) line.inlines.push({ type: 'text', text: rest.replace(/\t/g, '\u2003'), ...(marks ? { marks } : {}) });
    });
  };
  for (const node of list(nodes)) {
    const { type, attrs = {} } = node;
    if (type === 'text') add(words(node.text), cleanMarks(node.marks, heading));
    else if (type === 'hardBreak') line.inlines.push({ type });
    else if (type === 'footnote') {
      const content = words(attrs.content, 2000).replace(/\s+/g, ' ').trim();
      if (content) line.inlines.push({ type, attrs: { content } });
    } else if (type === 'inlineImage' || type === 'image') {
      const image = cleanImage(node);
      if (image) line.images.push(image);
    } else if (type === 'lawMention') add(words(attrs.text) || words(attrs.label));
    else if (type === 'dynamicField') add(words(attrs.value) || `[${words(attrs.label)}]`);
    else if (node.content) {
      const inner = cleanLine(node.content, heading);
      line.inlines.push(...inner.inlines);
      line.images.push(...inner.images);
    }
  }
  return line;
}

function cleanParagraph(node: JSONContent): JSONContent[] {
  const { attrs = {} } = node;
  const heading = node.type === 'heading';
  const { inlines, images, tabbed } = cleanLine(node.content, heading);
  const kept: Record<string, unknown> = {};
  if (ALIGN.includes(attrs.textAlign)) kept.textAlign = attrs.textAlign;
  if (heading) kept.level = whole(attrs.level, 1, 3, 1);
  else {
    const indent = attrs.indent ?? (cssLengthToPx(attrs.marginLeft) ?? 0) / 33;
    if (whole(indent, 0, 6, 0)) kept.indent = whole(indent, 0, 6, 0);
    if (attrs.first === true || tabbed || (cssLengthToPx(attrs.textIndent) ?? 0) > 8) kept.first = true;
  }
  const paragraph = { type: heading ? 'heading' : 'paragraph', ...(Object.keys(kept).length ? { attrs: kept } : {}), ...(inlines.length ? { content: inlines } : {}) };
  // Yalnız görsel taşıyan satırdan geriye boş paragraf kalmaz.
  return [...(inlines.length || !images.length ? [paragraph] : []), ...images];
}

function cleanTable(node: JSONContent, depth: number): JSONContent[] {
  const rows = list(node.content).filter((row) => row.type === 'tableRow').slice(0, 400).flatMap((row) => {
    const cells = list(row.content).filter((cell) => cell.type === 'tableCell' || cell.type === 'tableHeader').slice(0, 30).map((cell) => {
      const { colspan, rowspan, colwidth } = cell.attrs ?? {};
      const span = whole(colspan, 1, 30, 1);
      const widths = Array.isArray(colwidth) && colwidth.length === span && colwidth.every((width) => Number(width) > 0) ? colwidth.map((width) => whole(width, 20, 2000, 100)) : null;
      const content = cleanBlocks(cell.content, depth + 1, true);
      return { type: cell.type, attrs: { colspan: span, rowspan: whole(rowspan, 1, 400, 1), colwidth: widths }, content: content.length ? content : [{ type: 'paragraph' }] };
    });
    return cells.length ? [{ type: 'tableRow', content: cells }] : [];
  });
  return rows.length ? [{ type: 'table', attrs: { plain: node.attrs?.plain === true || node.attrs?.tableStyle === 'borderless' }, content: rows }] : [];
}

function cleanList(node: JSONContent, depth: number): JSONContent[] {
  const items = list(node.content).flatMap((item) => {
    const content = cleanBlocks(item.type === 'listItem' || item.type === 'taskItem' ? item.content : [item], depth + 1, true);
    // Editörde madde paragrafla başlar.
    return content.length ? [{ type: 'listItem', content: content[0].type === 'paragraph' ? content : [{ type: 'paragraph' }, ...content] }] : [];
  });
  if (!items.length) return [];
  if (node.type !== 'orderedList') return [{ type: 'bulletList', content: items }];
  const { start, listStyleType } = node.attrs ?? {};
  return [{ type: 'orderedList', attrs: { start: whole(start, 1, 9999, 1), listStyleType: LIST_STYLES.includes(listStyleType) ? listStyleType : 'decimal' }, content: items }];
}

function cleanBlocks(nodes: unknown, depth: number, inside = false): JSONContent[] {
  if (depth > MAX_DEPTH) return [];
  return list(nodes).flatMap((node): JSONContent[] => {
    switch (node.type) {
      case 'paragraph':
      case 'codeBlock':
        return cleanParagraph({ ...node, type: 'paragraph' });
      case 'heading':
        // Tabloda ve listede başlık, sayfanın başlık sırasını bozar.
        return cleanParagraph(inside ? { ...node, type: 'paragraph' } : node);
      case 'image':
      case 'inlineImage': {
        const image = cleanImage(node);
        return image ? [image] : [];
      }
      case 'bulletList':
      case 'orderedList':
      case 'taskList':
        return cleanList(node, depth);
      case 'table':
        // İç içe tablo telefonda okunmaz; hücrelerin yazısı alt alta kalır.
        return inside ? list(node.content).flatMap((row) => list(row.content)).flatMap((cell) => cleanBlocks(cell.content, depth + 1, true)) : cleanTable(node, depth);
      case 'blockquote': {
        const content = cleanBlocks(node.content, depth + 1, true);
        return inside || !content.length ? content : [{ type: 'blockquote', content }];
      }
      case 'text':
        return cleanParagraph({ type: 'paragraph', content: [node] });
      default:
        return node.content ? cleanBlocks(node.content, depth + 1, inside) : [];
    }
  });
}

export const EMPTY_BODY: Body = { type: 'doc', content: [{ type: 'paragraph' }] };
export function cleanBody(value: unknown): Body {
  const content = cleanBlocks((value as JSONContent | null)?.content, 0);
  return content.length ? { type: 'doc', content } : EMPTY_BODY;
}

const inlineText = (nodes: JSONContent[] = []) => nodes.map((node) => (node.type === 'hardBreak' ? '\n' : (node.text ?? ''))).join('');
const visit = (nodes: JSONContent[], see: (node: JSONContent) => void) => nodes.forEach((node) => { see(node); visit(node.content ?? [], see); });

export function bodyNotes(body: Body): string[] {
  const notes: string[] = [];
  visit(body.content, (node) => node.type === 'footnote' && notes.push(String(node.attrs?.content)));
  return notes;
}
export function bodyImages(body: Body): string[] {
  const ids: string[] = [];
  visit(body.content, (node) => node.type === 'image' && ids.push(String(node.attrs?.id)));
  return ids;
}
/** Kontrol ve arama için düz metin; dipnotlar sonda. */
export function bodyText(body: Body): string {
  const rows: string[] = [];
  visit(body.content, (node) => {
    if (node.type === 'paragraph' || node.type === 'heading') rows.push(inlineText(node.content));
    if (node.type === 'image') rows.push(String(node.attrs?.alt ?? ''));
  });
  return [...rows, ...bodyNotes(body)].filter((row) => row.trim()).join('\n');
}
export const isEmptyBody = (body: Body) => !bodyText(body).trim() && !bodyImages(body).length;

/** Özet yazılmamışsa ilk paragrafın başı. */
export function excerpt(body: Body, max = 200): string {
  const first = body.content.find((node) => node.type === 'paragraph' && inlineText(node.content).trim());
  const text = inlineText(first?.content).replace(/\s+/g, ' ').trim();
  return text.length <= max ? text : text.slice(0, max).replace(/\s+\S*$/, '') + '…';
}

/** UDF'de başlık türü yoktur: kendi başına duran, bütünüyle kalın kısa satır başlık sayılır. */
function looksLikeHeading(node: JSONContent): boolean {
  const content = node.content ?? [];
  const text = inlineText(content).trim();
  return node.type === 'paragraph' && text.length > 2 && text.length <= 140 && !/[.;,:]$/.test(text) && !text.includes('\n') &&
    node.attrs?.textAlign !== 'right' && content.every((item) => item.type === 'footnote' || (item.type === 'text' && (!item.text?.trim() || item.marks?.some((mark) => mark.type === 'bold'))));
}

/** Word'ün "Konu Başlığı" stili düz paragraf olarak gelir; belgenin 16 punto ve üstü ilk satırı başlıktır. */
function withTitle(document: JSONContent): JSONContent {
  const content = document.content ?? [];
  const at = content.findIndex((node) => node.type !== 'paragraph' || inlineText(node.content).trim());
  const first = content[at];
  const text = inlineText(first?.content).trim();
  const size = (node: JSONContent) => parseFloat(node.marks?.find((mark) => mark.type === 'textStyle')?.attrs?.fontSize) || 0;
  if (first?.type !== 'paragraph' || text.length > 180 || !first.content?.every((node) => node.type === 'text' && (!node.text?.trim() || size(node) >= 21))) return document;
  return { ...document, content: content.with(at, { ...first, type: 'heading', attrs: { level: 1 } }) };
}

/** Belgeyi yazıya çevirir. Boş satırlar atılır, çünkü sitede paragrafların arası zaten açıktır. Belgenin başındaki başlık yazının başlığı olur. */
export function fromDocument(document: JSONContent): { title: string; body: Body } {
  const titled = withTitle(document);
  const blocks = cleanBody(titled).content.filter((node) => node.type !== 'paragraph' || inlineText(node.content).trim() || node.content?.some((item) => item.type === 'footnote'));
  const styled = blocks.some((node, at) => node.type === 'heading' && (at > 0 || titled === document));
  const content = blocks.map((node) => {
    if (styled || !looksLikeHeading(node)) return node;
    const text = inlineText(node.content);
    const big = node.attrs?.textAlign === 'center' || text === text.toLocaleUpperCase('tr');
    return cleanParagraph({ type: 'heading', attrs: { level: big ? 1 : 2, ...(node.attrs?.textAlign ? { textAlign: node.attrs.textAlign } : {}) }, content: node.content })[0];
  });
  const [first] = content;
  const title = first?.type === 'heading' && content.length > 1 && !first.content?.some((item) => item.type === 'footnote') ? inlineText(first.content).replace(/\s+/g, ' ').trim() : '';
  if (title && title.length <= 180) content.shift();
  return { title: title.length <= 180 ? title : '', body: content.length ? { type: 'doc', content } : EMPTY_BODY };
}
