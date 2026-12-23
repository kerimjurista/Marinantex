import { PdfEngineError } from './types';

// Word, Excel ve UDF dosyalarının XML'ini okumak için küçük ayrıştırıcı. DOMParser Web Worker'da yoktur.
// Ad alanı önekleri atılır (w:p -> p); DTD işlenmez, varlık genişletme yapılmaz.

export interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  /** Yalnızca bu düğümün kendi metni. */
  text: string;
  /** CDATA içindeki metin; UDF'de harf konumları yalnızca buna göre sayılır. */
  cdata?: string;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decode(value: string): string {
  if (!value.includes('&')) return value;
  return value.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (match, body: string) => {
    if (body[0] !== '#') return ENTITIES[body] ?? match;
    const code = body[1] === 'x' || body[1] === 'X' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

const local = (name: string) => name.slice(name.indexOf(':') + 1);

/** Yarıda kesilmiş belge reddedilir: okunabilen kısmı vermek, eksik sayfayı sessizce kaybetmek olur. */
export function parseXml(source: string): XmlNode {
  const root: XmlNode = { name: '', attrs: {}, children: [], text: '' };
  const stack = [root];
  const pattern = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<(\/?)([^\s/>]+)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+)/g;
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    const [, cdata, closing, name, rest, text] = match;
    const top = stack[stack.length - 1];
    if (text !== undefined) top.text += decode(text);
    else if (cdata !== undefined) {
      top.text += cdata;
      top.cdata = (top.cdata ?? '') + cdata;
    }
    else if (name === undefined) continue;
    else if (closing) {
      if (stack.length > 1) stack.pop();
    } else {
      const node: XmlNode = { name: local(name), attrs: {}, children: [], text: '' };
      for (const [, key, double, single] of rest.matchAll(/([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.attrs[local(key)] = decode(double ?? single ?? '');
      top.children.push(node);
      if (!rest.trimEnd().endsWith('/')) stack.push(node);
    }
  }
  if (stack.length > 1) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'broken' });
  return root;
}

export const child = (node: XmlNode | undefined, name: string) => node?.children.find((item) => item.name === name);
export const all = (node: XmlNode | undefined, name: string) => node?.children.filter((item) => item.name === name) ?? [];

/** Ağacın herhangi bir derinliğindeki ilk düğüm. */
export function find(node: XmlNode | undefined, name: string): XmlNode | undefined {
  for (const item of node?.children ?? []) {
    if (item.name === name) return item;
    const inner = find(item, name);
    if (inner) return inner;
  }
  return undefined;
}
