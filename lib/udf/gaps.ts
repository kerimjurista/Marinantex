import type { Editor, JSONContent } from '@tiptap/react';
import { isDeletedNode } from '@/apps/web/lib/editor/suggestions';
import { fitValue, type CaseFields } from './templates';

/** Dilekçede doldurulmayı bekleyen "{{...}}" yerleri. */
export type Gap = { key: string; label: string };

// Aynı dilekçede her geçişinde başka bilgi istenen alanlar; diğerleri tek yazışla her yerde dolar.
const SEPARATE = new Set(['delil', 'vakıa', 'ek', 'tanık adı soyadı', 'tanık adresi']);
const PATTERN = /\{\{\s*([^{}]+?)\s*\}\}/g;
const title = (name: string) => name.charAt(0).toLocaleUpperCase('tr-TR') + name.slice(1);

function namer() {
  const seen = new Map<string, number>();
  return (raw: string): Gap => {
    const name = raw.toLocaleLowerCase('tr');
    if (!SEPARATE.has(name)) return { key: name, label: title(raw) };
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return { key: `${name}#${count}`, label: `${title(raw)} (${count})` };
  };
}

export function hasGaps(content: JSONContent): boolean {
  return (typeof content.text === 'string' && content.text.search(PATTERN) >= 0) || (content.content ?? []).some(hasGaps);
}

type Place = Gap & { from: number; to: number; before: string; after: string };

/** Belgedeki yerler, belgedeki sırayla. */
function places(editor: Editor): Place[] {
  const found: Place[] = [];
  const name = namer();
  editor.state.doc.descendants((node, position) => {
    if (!node.isTextblock) return true;
    // Yazı dışındaki öğeler tek harf sayılır; sıra numarası belgedeki yerle aynı kalır.
    // Öneri modunda silinmesi önerilen yer dolmuş sayılır, yeniden sorulmaz.
    let text = '';
    node.forEach((child) => {
      text += child.isText && !isDeletedNode(child) ? child.text : '\ufffc'.repeat(child.nodeSize);
    });
    for (const match of text.matchAll(PATTERN)) {
      const from = position + 1 + match.index;
      found.push({ ...name(match[1]), from, to: from + match[0].length, before: text.slice(0, match.index), after: text.slice(match.index + match[0].length) });
    }
    return false;
  });
  return found;
}

export function listGaps(editor: Editor): Gap[] {
  return [...new Map(places(editor).map(({ key, label }) => [key, { key, label }])).values()];
}

/** Yazılan bilgileri belgeye geçirir; "Geri al" hepsini bir adımda döndürür. Dolan yer sayısını verir. */
export function fillGaps(editor: Editor, values: Record<string, string>): number {
  const targets = places(editor).filter(({ key }) => values[key]?.trim());
  if (!targets.length) return 0;
  const { tr } = editor.state;
  for (const { key, from, to, before, after } of targets.reverse()) tr.insertText(fitValue(before, values[key].trim(), after), from, to);
  editor.view.dispatch(tr);
  return targets.length;
}

/** Dosyadaki bilgileri belgeye yazar; belgede istenip dosyada kayıtlı olmayanları da verir. */
export function fillFromCase(editor: Editor, fields: Partial<CaseFields>): { filled: number; missing: string[]; left: number } {
  const missing = listGaps(editor).filter(({ key }) => key in fields && !fields[key as keyof CaseFields]?.trim()).map(({ key }) => key);
  const filled = fillGaps(editor, fields as Record<string, string>);
  return { filled, missing, left: listGaps(editor).length };
}

/** Yeri belgede seçip görünür yapar; yazma imleci kartta kalır. */
export function showGap(editor: Editor, key: string) {
  const place = places(editor).find((item) => item.key === key);
  if (place) editor.commands.command(({ commands }) => commands.setTextSelection({ from: place.from, to: place.to }) && commands.scrollIntoView());
}
