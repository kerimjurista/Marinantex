import type { JSONContent } from '@tiptap/react';
import type { BrowserDocument } from './browser-documents';

export const paragraphsKey = (owner: string) => `lexlieu:udf-paragraphs:${owner}`;

/** Yeni kullanıcının listesi boş görünmesin; genel kalıplardır, olay veya kanun maddesi içermez. */
export const STARTER_PARAGRAPHS: { name: string; text: string }[] = [
  { name: 'Fazlaya ilişkin haklar', text: 'Fazlaya ilişkin her türlü talep ve dava haklarımızı saklı tutuyoruz.' },
  { name: 'Deliller', text: '{{delil listesi}}, tanık, bilirkişi incelemesi, keşif, yemin ve her türlü yasal delil. Karşı tarafın sunacağı delillere karşı delil sunma hakkımızı saklı tutuyoruz.' },
  { name: 'Faiz talebi', text: 'Alacağın {{faiz başlangıç tarihi}} tarihinden itibaren işleyecek {{faiz türü}} faiziyle birlikte davalıdan tahsiline,' },
  { name: 'Yargılama gideri ve vekâlet ücreti', text: 'Yargılama giderleri ile vekâlet ücretinin karşı tarafa yükletilmesine karar verilmesini vekâleten saygılarımızla talep ederiz.' },
  { name: 'Süre talebi', text: 'Dosyanın incelenmesi ve beyanlarımızın hazırlanması için tarafımıza süre verilmesini talep ederiz.' },
];

export function starterContent(text: string): JSONContent {
  return { type: 'doc', content: [{ type: 'paragraph', attrs: { textAlign: 'justify' }, content: [{ type: 'text', text }] }] };
}

export function plainText(content: JSONContent): string {
  if (content.type === 'text') return content.text ?? '';
  const inner = (content.content ?? []).map(plainText);
  return inner.join(content.content?.some((node) => node.type !== 'text' && node.type !== 'hardBreak') ? ' ' : '');
}

/** Ad veya metinde geçen bütün sözcükler aranır. */
export function matches(item: Pick<BrowserDocument, 'name' | 'content'>, query: string): boolean {
  const text = `${item.name} ${plainText(item.content)}`.toLocaleLowerCase('tr-TR');
  return query.toLocaleLowerCase('tr-TR').split(/\s+/).every((word) => text.includes(word));
}

export function suggestedName(content: JSONContent): string {
  const text = plainText(content).replace(/\s+/g, ' ').trim();
  return text.length > 40 ? `${text.slice(0, 40).replace(/\s\S*$/, '')}...` : text;
}
