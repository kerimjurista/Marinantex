import type { JSONContent } from '@tiptap/react';
import { documentId, readDocuments, recentKey, sameContent, trashKey, type BrowserDocument, type BrowserStore } from './browser-documents';

const LINK_LIMIT = 300;
const linksKey = (owner: string) => `lexlieu:udf-file-links:${owner}`;

/**
 * Dosyanın içeriğinden çıkan değişmez kimlik. Aynı dosya hangi sekmede veya bilgisayarda açılırsa açılsın aynı belge sayılır.
 * Sahip de katılır: iki kişinin açtığı aynı dosya ayrı belgelerdir.
 */
export async function fileIdentity(owner: string, file: Blob, purpose = ''): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const head = new TextEncoder().encode(`${owner}\n${purpose}\n`);
  const all = new Uint8Array(head.length + bytes.length);
  all.set(head);
  all.set(bytes, head.length);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', all)).slice(0, 16);
  hash[6] = (hash[6]! & 0x0f) | 0x80;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function readLinks(store: BrowserStore, owner: string): Array<[string, string]> {
  try {
    const links: unknown = JSON.parse(store.getItem(linksKey(owner)) ?? '[]');
    return Array.isArray(links) ? links.filter((link): link is [string, string] => Array.isArray(link) && link.length === 2 && link.every((id) => typeof id === 'string')) : [];
  } catch {
    return [];
  }
}

/** Dosyanın hangi belgeye ait olduğunu yazar: belgeden indirilen dosya yeniden açılınca o belge sürer. */
export function linkFile(store: BrowserStore, owner: string, file: string, document: string) {
  try {
    store.setItem(linksKey(owner), JSON.stringify([[file, document], ...readLinks(store, owner).filter(([id]) => id !== file)].slice(0, LINK_LIMIT)));
  } catch {
    // Yer yoksa yalnız bu bağ kurulmaz.
  }
}

/** Dosyanın açacağı belge. Çöpteki belgenin üstüne yazılmaz, dosya yeni bir belge olur. */
export function documentOfFile(store: BrowserStore, owner: string, file: string): string {
  const id = readLinks(store, owner).find(([source]) => source === file)?.[1] ?? file;
  if (!readDocuments(store, trashKey(owner)).some((item) => item.id === id)) return id;
  const fresh = crypto.randomUUID();
  linkFile(store, owner, file, fresh);
  return fresh;
}

/** Belgenin listede duran son hâli; öteki sekme değiştirmiş olabilir. */
export function findRecent(store: BrowserStore, owner: string, id: string): BrowserDocument | undefined {
  const items = readDocuments(store, recentKey(owner));
  return items.find((item) => item.id === id) ?? items.find((item) => documentId(item) === id);
}

/** "Dilekçe (2)" ve "Dilekçe (kopya)" aynı belgenin fazladan kaydı olabilir. */
export const plainName = (name: string) => name.replace(/(?:\s*\((?:kopya|\d+)\))+$/i, '').trim().toLocaleLowerCase('tr-TR');

/** Aynı adı ve aynı metni taşıyan kayıtlar; her öbekte yalnız ilki kalmalıdır. Sayfa ayarı farkı ayrı belge saydırmaz. */
export function sameTexts<Item extends Pick<BrowserDocument, 'name'> & { content: JSONContent }>(items: Item[]): Item[][] {
  const groups: Item[][] = [];
  for (const item of items) {
    const group = groups.find(([first]) => plainName(first!.name) === plainName(item.name) && sameContent(first!.content.content, item.content.content));
    if (group) group.push(item);
    else groups.push([item]);
  }
  return groups.filter((group) => group.length > 1);
}
