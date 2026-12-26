import type { JSONContent } from '@tiptap/react';

/** Şablonlardaki alanlar; "Dosyadan doldur" bunları seçilen dosyadan yazar. */
export type CaseFields = {
  'müvekkil': string;
  'dosya adı': string;
  'dosya no': string;
  'avukat': string;
  'tarih': string;
};

/** Dilekçede yerin önünde zaten "Av." yazıyorsa addaki unvan ikinci kez yazılmaz. */
export const withoutRepeatedTitle = (before: string, value: string) => (/(^|[^\p{L}])av\.\s*$/iu.test(before) ? value.replace(/^av\.\s*/iu, '') : value);

/** "{{Müvekkil}}" gibi alanları doldurur. Değeri olmayan alan olduğu gibi kalır. */
export function fillTemplate(content: JSONContent, fields: Partial<CaseFields>): { content: JSONContent; filled: number } {
  let filled = 0;
  const values = new Map(Object.entries(fields));
  const fill = (text: string) =>
    text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (field, name: string, at: number) => {
      const value = values.get(name.toLocaleLowerCase('tr'))?.trim();
      if (!value) return field;
      filled += 1;
      return withoutRepeatedTitle(text.slice(0, at), value);
    });
  const visit = (node: JSONContent): JSONContent => ({
    ...node,
    ...(typeof node.text === 'string' ? { text: fill(node.text) } : {}),
    ...(node.content ? { content: node.content.map(visit) } : {}),
  });
  const next = visit(content);
  return { content: next, filled };
}
