import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
  type PDFDocument,
  type PDFObject,
  type PDFPage,
} from 'pdf-lib';
import { PdfEngineError } from './types';

// Sayfa içeriğini komut komut okur ve metin gösterme komutlarından seçilen harfleri ÇIKARIR.
// Konum hesabı burada yapılmaz: harflerin yeri ve genişliği pdf.js'ten gelir (page-text.ts). İki taraf
// metin komutlarının sırasıyla eşleşir; sayılar tutmazsa hiçbir şey değiştirilmez.

const WHITE = new Set([0, 9, 10, 12, 13, 32]);
const DELIMITERS = new Set([...'()<>[]{}/%'].map((char) => char.charCodeAt(0)));
const isRegular = (byte: number) => !WHITE.has(byte) && !DELIMITERS.has(byte);

export interface Token {
  kind: 'number' | 'name' | 'string' | 'array' | 'dict' | 'other';
  start: number;
  end: number;
  /** Sayı ya da ad. */
  value?: number | string;
  bytes?: Uint8Array;
  items?: Token[];
}

export interface Operation {
  operator: string;
  start: number;
  end: number;
  operands: Token[];
}

const unreadable = () => new PdfEngineError('TEXT_NOT_EDITABLE');

class Scanner {
  at = 0;
  constructor(readonly bytes: Uint8Array) {}

  skipSpace(): void {
    const { bytes } = this;
    while (this.at < bytes.length) {
      const byte = bytes[this.at];
      if (WHITE.has(byte)) this.at++;
      else if (byte === 0x25) while (this.at < bytes.length && bytes[this.at] !== 10 && bytes[this.at] !== 13) this.at++;
      else break;
    }
  }

  private word(): string {
    const from = this.at;
    while (this.at < this.bytes.length && isRegular(this.bytes[this.at])) this.at++;
    return String.fromCharCode(...this.bytes.subarray(from, this.at));
  }

  private literal(start: number): Token {
    const { bytes } = this;
    const out: number[] = [];
    let depth = 1;
    this.at++;
    while (this.at < bytes.length) {
      let byte = bytes[this.at++];
      if (byte === 0x5c) {
        byte = bytes[this.at++];
        const simple = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 }[byte];
        if (simple !== undefined) out.push(simple);
        else if (byte >= 48 && byte <= 55) {
          let code = byte - 48;
          for (let i = 0; i < 2 && bytes[this.at] >= 48 && bytes[this.at] <= 55; i++) code = code * 8 + bytes[this.at++] - 48;
          out.push(code & 255);
        } else if (byte === 13) {
          if (bytes[this.at] === 10) this.at++;
        } else if (byte !== 10 && byte !== undefined) out.push(byte);
        continue;
      }
      if (byte === 0x28) depth++;
      else if (byte === 0x29 && --depth === 0) break;
      if (byte === 13) {
        if (bytes[this.at] === 10) this.at++;
        byte = 10;
      }
      out.push(byte);
    }
    return { kind: 'string', start, end: this.at, bytes: Uint8Array.from(out) };
  }

  private hex(start: number): Token {
    const digits: number[] = [];
    this.at++;
    while (this.at < this.bytes.length) {
      const byte = this.bytes[this.at++];
      if (byte === 0x3e) break;
      const digit = Number.parseInt(String.fromCharCode(byte), 16);
      if (!Number.isNaN(digit)) digits.push(digit);
    }
    if (digits.length % 2) digits.push(0);
    return { kind: 'string', start, end: this.at, bytes: Uint8Array.from({ length: digits.length / 2 }, (_, i) => digits[i * 2] * 16 + digits[i * 2 + 1]) };
  }

  /** Sonraki işlenen ya da komut; akış bittiyse null. */
  next(depth = 0): Token | { kind: 'operator'; start: number; end: number; value: string } | null {
    this.skipSpace();
    const { bytes } = this;
    if (this.at >= bytes.length) return null;
    if (depth > 60) throw unreadable();
    const start = this.at;
    const byte = bytes[start];
    if (byte === 0x2f) {
      this.at++;
      const raw = this.word();
      return { kind: 'name', start, end: this.at, value: raw.replace(/#([0-9a-f]{2})/gi, (_, code: string) => String.fromCharCode(Number.parseInt(code, 16))) };
    }
    if (byte === 0x28) return this.literal(start);
    if (byte === 0x3c && bytes[start + 1] !== 0x3c) return this.hex(start);
    if (byte === 0x5b || byte === 0x3c) {
      const array = byte === 0x5b;
      this.at += array ? 1 : 2;
      const items: Token[] = [];
      for (;;) {
        this.skipSpace();
        if (this.at >= bytes.length) break;
        if (array ? bytes[this.at] === 0x5d : bytes[this.at] === 0x3e) {
          this.at += array ? 1 : 2;
          break;
        }
        const item = this.next(depth + 1);
        if (!item) break;
        items.push(item.kind === 'operator' ? { kind: 'other', start: item.start, end: item.end, value: item.value } : item);
      }
      return { kind: array ? 'array' : 'dict', start, end: this.at, items };
    }
    if (!isRegular(byte)) {
      // Yerinde olmayan ayraç: pdf.js de atlar.
      this.at++;
      return this.next(depth);
    }
    const word = this.word();
    if (/^[+-]*(\d+\.?\d*|\.\d+)(-\d*)?$/.test(word)) return { kind: 'number', start, end: this.at, value: Number.parseFloat(word.replace(/^[+-]*(?=[+-])/, '')) };
    if (word === 'true' || word === 'false' || word === 'null') return { kind: 'other', start, end: this.at, value: word };
    return { kind: 'operator', start, end: this.at, value: word };
  }

  /** Satır içi görselin ikili verisini atlar (BI … ID veri EI). */
  skipInlineImage(): void {
    const { bytes } = this;
    this.at++;
    for (let i = this.at; i + 1 < bytes.length; i++) {
      if (bytes[i] !== 0x45 || bytes[i + 1] !== 0x49 || !WHITE.has(bytes[i - 1]) || !(i + 2 >= bytes.length || WHITE.has(bytes[i + 2]))) continue;
      // Verinin içinde rastlantıyla geçen "EI" değilse ardından okunur komutlar gelir.
      const after = bytes.subarray(i + 2, i + 14);
      if (after.every((byte) => WHITE.has(byte) || (byte >= 32 && byte < 127))) {
        this.at = i + 2;
        return;
      }
    }
    this.at = bytes.length;
  }
}

export function readOperations(bytes: Uint8Array): Operation[] {
  const scanner = new Scanner(bytes);
  const operations: Operation[] = [];
  let operands: Token[] = [];
  for (let token = scanner.next(); token; token = scanner.next()) {
    if (token.kind !== 'operator') {
      operands.push(token);
      continue;
    }
    if (token.value === 'ID') {
      scanner.skipInlineImage();
      operands = [];
      continue;
    }
    if (token.value === 'BI') {
      operands = [];
      continue;
    }
    operations.push({ operator: token.value, start: operands[0]?.start ?? token.start, end: token.end, operands });
    operands = [];
  }
  return operations;
}

// --- Sayfanın içerik ağacı --------------------------------------------------------------------

export function decodeStream(stream: PDFObject | undefined): Uint8Array {
  if (stream instanceof PDFRawStream) {
    try {
      return decodePDFRawStream(stream).decode();
    } catch {
      throw unreadable();
    }
  }
  if (stream instanceof PDFStream) return (stream as unknown as { getUnencodedContents?: () => Uint8Array }).getUnencodedContents?.() ?? stream.getContents();
  return new Uint8Array();
}

export function pageContent(page: PDFPage): Uint8Array {
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? Array.from({ length: contents.size() }, (_, index) => contents.lookup(index)) : contents ? [contents] : [];
  const parts = streams.map(decodeStream);
  const output = new Uint8Array(parts.reduce((sum, part) => sum + part.length + 1, 0));
  let at = 0;
  for (const part of parts) {
    output.set(part, at);
    at += part.length;
    output[at++] = 10;
  }
  return output;
}

/** Metin gösteren tek komut (Tj, TJ, ', "). Sırası pdf.js'in showText sırasıyla aynıdır. */
export interface ShowText {
  operation: Operation;
  /** Komuttaki metin parçaları, sırayla. */
  strings: Uint8Array[];
  /** Geçerli yazı tipinin kaynağı; bulunamadıysa undefined. */
  font: PDFObject | undefined;
  /** Maske içindeki metin görünmez katmandır; değiştirilmez. */
  editable: boolean;
}

export interface ContentNode {
  bytes: Uint8Array;
  resources: PDFDict | undefined;
  /** Komut sırasına göre metinler ve çağrılan alt içerikler. */
  shows: { index: number; show: ShowText }[];
  forms: { operation: Operation; name: string; stream: PDFRawStream; node: ContentNode }[];
  marks: { operation: Operation; from: number; to: number }[];
}

const MAX_DEPTH = 20;

const dictAt = (dict: PDFDict | undefined, key: string): PDFDict | undefined => {
  const value = dict?.lookup(PDFName.of(key));
  return value instanceof PDFDict ? value : undefined;
};

/** İçeriği, pdf.js'in gezdiği sırayla gezer. */
export function readContent(page: PDFPage): { root: ContentNode; shows: ShowText[] } {
  const shows: ShowText[] = [];

  function visit(bytes: Uint8Array, resources: PDFDict | undefined, editable: boolean, depth: number, initialFont: PDFObject | undefined): ContentNode {
    if (depth > MAX_DEPTH) throw unreadable();
    const node: ContentNode = { bytes, resources, shows: [], forms: [], marks: [] };
    const fonts = dictAt(resources, 'Font');
    let font = initialFont;
    const stack: (PDFObject | undefined)[] = [];
    const open: { operation: Operation; from: number }[] = [];
    const enter = (stream: PDFObject | undefined, allowed: boolean) => {
      if (!(stream instanceof PDFRawStream)) return null;
      return visit(decodeStream(stream), dictAt(stream.dict, 'Resources') ?? resources, allowed, depth + 1, font);
    };
    for (const operation of readOperations(bytes)) {
      const { operator, operands } = operation;
      const last = operands[operands.length - 1];
      switch (operator) {
        case 'q':
          stack.push(font);
          break;
        case 'Q':
          if (stack.length > 0) font = stack.pop();
          break;
        case 'Tf': {
          const name = operands[operands.length - 2];
          if (name?.kind === 'name') font = fonts?.get(PDFName.of(String(name.value)));
          break;
        }
        case 'gs': {
          const state = last?.kind === 'name' ? dictAt(resources, 'ExtGState')?.lookup(PDFName.of(String(last.value))) : undefined;
          if (!(state instanceof PDFDict)) break;
          const entry = state.lookup(PDFName.of('Font'));
          if (entry instanceof PDFArray) font = entry.get(0);
          const mask = state.lookup(PDFName.of('SMask'));
          if (mask instanceof PDFDict) enter(mask.lookup(PDFName.of('G')), false);
          break;
        }
        case 'Do': {
          if (last?.kind !== 'name') break;
          const stream = dictAt(resources, 'XObject')?.lookup(PDFName.of(String(last.value)));
          if (!(stream instanceof PDFRawStream) || stream.dict.lookup(PDFName.of('Subtype')) !== PDFName.of('Form')) break;
          const child = enter(stream, editable);
          if (child) node.forms.push({ operation, name: String(last.value), stream, node: child });
          break;
        }
        case 'Tj':
        case "'":
        case '"':
        case 'TJ': {
          const needed = operator === '"' ? 3 : 1;
          if (operands.length < needed || !last) break;
          const strings = operator === 'TJ' ? (last.items ?? []).flatMap((item) => (item.bytes ? [item.bytes] : [])) : last.bytes ? [last.bytes] : [];
          const show: ShowText = { operation, strings, font, editable };
          node.shows.push({ index: shows.length, show });
          shows.push(show);
          break;
        }
        case 'BMC':
        case 'BDC':
          open.push({ operation, from: shows.length });
          break;
        case 'EMC': {
          const mark = open.pop();
          if (mark) node.marks.push({ ...mark, to: shows.length });
          break;
        }
      }
    }
    return node;
  }

  const root = visit(pageContent(page), page.node.Resources(), true, 0, undefined);
  return { root, shows };
}

// --- Yeniden yazma ----------------------------------------------------------------------------

/** Bir komuttan çıkarılacak harfler: sıra numarası → yerini tutacak TJ sayısı (binde em). */
export type Removal = Map<number, number>;

const latin1 = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));
const hexOf = (bytes: Uint8Array) => `<${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}>`;
export const formatNumber = (value: number) => {
  const text = value.toFixed(4).replace(/\.?0+$/, '');
  return text === '-0' || text === '' ? '0' : text;
};

function rewriteShow({ operation }: ShowText, removal: Removal, glyphLength: number): string {
  const { operator, operands } = operation;
  const last = operands[operands.length - 1];
  const source = operator === 'TJ' ? (last.items ?? []) : [last];
  const parts: string[] = [];
  let glyph = 0;
  let pending = 0;
  const flush = () => {
    if (pending !== 0) parts.push(formatNumber(pending));
    pending = 0;
  };
  for (const item of source) {
    if (item.kind === 'number') pending += Number(item.value);
    if (!item.bytes) continue;
    let kept: number[] = [];
    const push = () => {
      if (kept.length === 0) return;
      parts.push(hexOf(Uint8Array.from(kept)));
      kept = [];
    };
    for (let at = 0; at < item.bytes.length; at += glyphLength, glyph++) {
      const shift = removal.get(glyph);
      if (shift === undefined) {
        flush();
        kept.push(...item.bytes.subarray(at, at + glyphLength));
      } else {
        push();
        pending += shift;
      }
    }
    push();
  }
  flush();
  const show = `[${parts.join(' ')}] TJ`;
  if (operator === "'") return `T* ${show}`;
  if (operator === '"') return `${formatNumber(Number(operands[0].value))} Tw ${formatNumber(Number(operands[1].value))} Tc T* ${show}`;
  return show;
}

/** Silinen metnin görünmeyen kopyası (/ActualText) da gider. */
function cleanMark(operation: Operation, resources: PDFDict | undefined): string | null {
  const [tag, props] = operation.operands;
  if (operation.operator !== 'BDC' || !props || tag?.kind !== 'name') return null;
  if (props.kind === 'name') {
    const dict = dictAt(resources, 'Properties')?.lookup(PDFName.of(String(props.value)));
    if (!(dict instanceof PDFDict) || !dict.has(PDFName.of('ActualText'))) return null;
    const id = dict.lookup(PDFName.of('MCID'));
    return `/${tag.value} <<${id ? ` /MCID ${id.toString()}` : ''} >> BDC`;
  }
  if (!props.items?.some((item) => item.kind === 'name' && item.value === 'ActualText')) return null;
  const id = props.items.findIndex((item) => item.kind === 'name' && item.value === 'MCID');
  return `/${tag.value} <<${id >= 0 ? ` /MCID ${props.items[id + 1]?.value ?? 0}` : ''} >> BDC`;
}

let counter = 0;

/**
 * Harfleri içerikten çıkarır. Sayfanın kaynakları ve içeriği kopyalanarak değiştirilir: aynı içeriği
 * paylaşan başka sayfalar etkilenmez.
 */
export function removeGlyphs(doc: PDFDocument, page: PDFPage, root: ContentNode, removals: ReadonlyMap<number, Removal>, glyphLengths: readonly number[]): void {
  const { context } = doc;

  function rewrite(node: ContentNode): { bytes: Uint8Array; resources: PDFDict | undefined } | null {
    const edits: { start: number; end: number; text: string }[] = [];
    for (const { index, show } of node.shows) {
      const removal = removals.get(index);
      if (!removal || removal.size === 0) continue;
      if (!show.editable) throw unreadable();
      edits.push({ start: show.operation.start, end: show.operation.end, text: rewriteShow(show, removal, glyphLengths[index]) });
    }
    for (const { operation, from, to } of node.marks) {
      let touched = false;
      for (let index = from; index < to; index++) if ((removals.get(index)?.size ?? 0) > 0) touched = true;
      const text = touched ? cleanMark(operation, node.resources) : null;
      if (text) edits.push({ start: operation.start, end: operation.end, text });
    }
    let resources = node.resources;
    let xobjects: PDFDict | null = null;
    for (const form of node.forms) {
      const result = rewrite(form.node);
      if (!result) continue;
      const dict = form.stream.dict.clone(context);
      for (const key of ['Filter', 'DecodeParms', 'Length']) dict.delete(PDFName.of(key));
      if (result.resources) dict.set(PDFName.of('Resources'), result.resources);
      const packed = context.flateStream(result.bytes);
      for (const [key, value] of packed.dict.entries()) dict.set(key, value);
      const ref = context.register(PDFRawStream.of(dict, packed.getContents()));
      const name = `LexForm${Date.now().toString(36)}${counter++}`;
      if (!xobjects) {
        resources = (resources ?? context.obj({})).clone(context);
        xobjects = (dictAt(resources, 'XObject') ?? context.obj({})).clone(context);
        resources.set(PDFName.of('XObject'), xobjects);
      }
      xobjects.set(PDFName.of(name), ref);
      edits.push({ start: form.operation.start, end: form.operation.end, text: `/${name} Do` });
    }
    if (edits.length === 0) return null;
    edits.sort((a, b) => a.start - b.start);
    const chunks: Uint8Array[] = [];
    let at = 0;
    for (const edit of edits) {
      chunks.push(node.bytes.subarray(at, edit.start), latin1(` ${edit.text} `));
      at = edit.end;
    }
    chunks.push(node.bytes.subarray(at));
    const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return { bytes, resources };
  }

  const result = rewrite(root);
  if (!result) return;
  page.node.set(PDFName.of('Contents'), context.register(context.flateStream(result.bytes)));
  if (result.resources) page.node.set(PDFName.of('Resources'), result.resources);
}

/** Etiketli PDF'in yapı ağacında silinen metnin kopyası kalmasın (/ActualText, /Alt, /E). */
export function scrubStructure(doc: PDFDocument, removed: readonly string[]): void {
  const plain = (text: string) => text.replace(/\s+/g, '');
  const needles = removed.map(plain).filter((text) => text.length > 1);
  if (needles.length === 0) return;
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict) || !object.has(PDFName.of('S')) || !object.has(PDFName.of('P'))) continue;
    for (const key of ['ActualText', 'Alt', 'E', 'T']) {
      const value = object.lookup(PDFName.of(key));
      if (!(value instanceof PDFString || value instanceof PDFHexString)) continue;
      const text = plain(value.decodeText());
      if (text.length > 1 && needles.some((needle) => text.includes(needle) || needle.includes(text))) object.delete(PDFName.of(key));
    }
  }
}

export const isRef = (value: PDFObject | undefined): value is PDFRef => value instanceof PDFRef;
