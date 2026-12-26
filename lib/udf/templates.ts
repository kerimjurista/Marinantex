import type { JSONContent } from '@tiptap/react';

/** Şablonlardaki alanlar; "Dosyadan doldur" bunları seçilen dosyadan yazar. */
export type CaseFields = {
  'müvekkil': string;
  'dosya adı': string;
  'dosya no': string;
  'avukat': string;
  'tarih': string;
  'avukat adresi': string;
  'mahkeme': string;
  'ceza mahkemesi': string;
  'icra dairesi': string;
  'icra dosya no': string;
  'esas no': string;
  'yer': string;
  'müvekkil adresi': string;
  'karşı taraf': string;
  'karşı taraf adresi': string;
};

// Yerin ardından gelen kurum adı, değerin sonunda da varsa bir kez yazılır.
const REPEATED: [after: RegExp, end: RegExp][] = [
  [/^\s+ceza mahkemesi/, /\s+ceza mahkemesi$/],
  [/^\s+mahkemesi/, /\s+mahkemesi$/],
  [/^\s+icra dairesi/, /\s+icra (dairesi|müdürlüğü)$/],
];
const HEADING = /^\s+[\p{Lu}\s]*(MAHKEMESİ|DAİRESİ|HÂKİMLİĞİ|BAŞSAVCILIĞI|HEYETİ)/u;

/** Değeri dilekçedeki yerine uydurur: "Av." ve "Mahkemesi" iki kez yazılmaz, büyük harfli başlıkta büyük harf kullanılır. */
export function fitValue(before: string, value: string, after: string): string {
  let fitted = /(^|[^\p{L}])av\.\s*$/iu.test(before) ? value.replace(/^av\.\s*/iu, '') : value;
  for (const [next, end] of REPEATED) {
    const repeated = next.test(after.toLocaleLowerCase('tr')) && end.exec(fitted.toLocaleLowerCase('tr'));
    if (repeated) fitted = fitted.slice(0, repeated.index);
  }
  return HEADING.test(after) ? fitted.toLocaleUpperCase('tr') : fitted;
}

/** "{{Müvekkil}}" gibi alanları doldurur. Değeri olmayan alan olduğu gibi kalır. */
export function fillTemplate(content: JSONContent, fields: Partial<CaseFields>): { content: JSONContent; filled: number } {
  let filled = 0;
  const values = new Map(Object.entries(fields));
  const fill = (text: string) =>
    text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (field, name: string, at: number) => {
      const value = values.get(name.toLocaleLowerCase('tr'))?.trim();
      if (!value) return field;
      filled += 1;
      return fitValue(text.slice(0, at), value, text.slice(at + field.length));
    });
  const visit = (node: JSONContent): JSONContent => ({
    ...node,
    ...(typeof node.text === 'string' ? { text: fill(node.text) } : {}),
    ...(node.content ? { content: node.content.map(visit) } : {}),
  });
  const next = visit(content);
  return { content: next, filled };
}
