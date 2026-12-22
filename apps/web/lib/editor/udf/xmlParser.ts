export interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  /** Etiketin içindeki düz metin ve CDATA. */
  textContent: string;
  /** Yalnızca CDATA bölümleri; hiç yoksa null. */
  cdata: string | null;
}

const MAX_XML_DEPTH = 64;
const MAX_XML_NODES = 400_000;

const NAMED_ENTITIES: Record<string, string> = {
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  amp: "&",
};

export function decodeXmlEntities(value: string): string {
  if (!value.includes("&")) {
    return value;
  }
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body.startsWith("#")) {
      const hex = body[1] === "x" || body[1] === "X";
      const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

function createNode(name: string): XmlNode {
  return { name, attrs: {}, children: [], textContent: "", cdata: null };
}

/** Tırnak içindeki ">" karakterini atlayarak etiketin bittiği yeri bulur. */
function findTagEnd(xml: string, from: number): number {
  let quote = "";
  for (let index = from; index < xml.length; index += 1) {
    const char = xml[index];
    if (quote) {
      const close = xml.indexOf(quote, index);
      if (close < 0) {
        return -1;
      }
      index = close;
      quote = "";
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ">") {
      return index;
    }
  }
  return -1;
}

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([^\s=/"']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (const match of raw.matchAll(attrRegex)) {
    attrs[match[1] ?? ""] = decodeXmlEntities(match[2] ?? match[3] ?? "");
  }
  return attrs;
}

/**
 * Tarayıcıda ve sunucuda aynı sonucu veren küçük bir XML okuyucu.
 * DOCTYPE kabul etmez; bu nedenle dış varlık veya varlık genişletme yoktur.
 */
export function parseXml(source: string): XmlNode {
  const xml = source.replaceAll("\r\n", "\n").replaceAll("\r", "\n");
  const root = createNode("__root__");
  const stack: XmlNode[] = [root];
  let cursor = 0;
  let nodeCount = 0;

  while (cursor < xml.length) {
    const current = stack[stack.length - 1] ?? root;
    const open = xml.indexOf("<", cursor);
    if (open < 0) {
      current.textContent += decodeXmlEntities(xml.slice(cursor));
      break;
    }
    if (open > cursor) {
      current.textContent += decodeXmlEntities(xml.slice(cursor, open));
    }

    if (xml.startsWith("<![CDATA[", open)) {
      const end = xml.indexOf("]]>", open + 9);
      if (end < 0) {
        throw new Error("UDF içeriği bozuk: CDATA kapanmıyor.");
      }
      const value = xml.slice(open + 9, end);
      current.textContent += value;
      current.cdata = (current.cdata ?? "") + value;
      cursor = end + 3;
      continue;
    }
    if (xml.startsWith("<!--", open)) {
      const end = xml.indexOf("-->", open + 4);
      cursor = end < 0 ? xml.length : end + 3;
      continue;
    }
    if (xml.startsWith("<?", open)) {
      const end = xml.indexOf("?>", open + 2);
      cursor = end < 0 ? xml.length : end + 2;
      continue;
    }
    if (xml.startsWith("<!", open)) {
      throw new Error("UDF içeriği desteklenmeyen bir XML bildirimi içeriyor.");
    }

    const end = findTagEnd(xml, open + 1);
    if (end < 0) {
      throw new Error("UDF içeriği bozuk: etiket kapanmıyor.");
    }
    const body = xml.slice(open + 1, end);
    cursor = end + 1;

    if (body.startsWith("/")) {
      const name = body.slice(1).trim();
      if (stack.length < 2 || current.name !== name) {
        throw new Error(`UDF içeriği bozuk: beklenmeyen </${name}> etiketi.`);
      }
      stack.pop();
      continue;
    }

    const selfClosing = body.endsWith("/");
    const content = selfClosing ? body.slice(0, -1) : body;
    const name = /^[^\s/]+/.exec(content)?.[0] ?? "";
    if (!name) {
      throw new Error("UDF içeriği bozuk: adsız etiket.");
    }
    nodeCount += 1;
    if (nodeCount > MAX_XML_NODES || stack.length > MAX_XML_DEPTH) {
      throw new Error("UDF içeriği çok karmaşık, açılamadı.");
    }
    const node = createNode(name);
    node.attrs = parseAttrs(content.slice(name.length));
    current.children.push(node);
    if (!selfClosing) {
      stack.push(node);
    }
  }

  if (stack.length > 1) {
    throw new Error("UDF içeriği bozuk: belge yarım kalmış.");
  }
  return root;
}

export function firstChild(node: XmlNode, name: string): XmlNode | null {
  return node.children.find((child) => child.name === name) ?? null;
}

export function childrenByName(node: XmlNode, name: string): XmlNode[] {
  return node.children.filter((child) => child.name === name);
}
