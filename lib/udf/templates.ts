import type { JSONContent } from '@tiptap/react';

/** Şablonlardaki alanlar; "Davadan doldur" bunları seçilen dosyadan yazar. */
export type CaseFields = {
  'müvekkil': string;
  'dosya adı': string;
  'dosya no': string;
  'avukat': string;
  'tarih': string;
};

export type DocumentTemplate = { id: string; name: string; content: JSONContent };

type Line = { text: string; align?: 'center' | 'right' | 'justify'; bold?: boolean };

function paragraph({ text, align = 'justify', bold }: Line): JSONContent {
  // "ETİKET : değer" satırlarında etiket kalın yazılır ve değerler alt alta gelir.
  const label = /^([\p{Lu}\s./()]+)\t(.*)$/u.exec(text);
  const strong = [{ type: 'bold' }];
  return {
    type: 'paragraph',
    attrs: { textAlign: align, ...(label ? { tabStops: '150.0:0:0' } : {}) },
    ...(text
      ? {
          content: label
            ? [
                { type: 'text', text: label[1], marks: strong },
                { type: 'text', text: `\t${label[2]}` },
              ]
            : [{ type: 'text', text, ...(bold ? { marks: strong } : {}) }],
        }
      : {}),
  };
}

function numbered(items: string[]): JSONContent {
  return {
    type: 'orderedList',
    attrs: { start: 1 },
    content: items.map((text) => ({ type: 'listItem', content: [paragraph({ text })] })),
  };
}

const heading = (text: string) => paragraph({ text, bold: true });
const court = paragraph({ text: '{{mahkeme}} MAHKEMESİNE', align: 'center', bold: true });
const blank = paragraph({ text: '' });
const signature = [
  blank,
  paragraph({ text: '{{tarih}}', align: 'right' }),
  paragraph({ text: 'Av. {{avukat}}', align: 'right' }),
];

export const DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    id: 'dava',
    name: 'Dava dilekçesi',
    content: {
      type: 'doc',
      content: [
        court,
        blank,
        paragraph({ text: 'DAVACI\t: {{müvekkil}}' }),
        paragraph({ text: 'VEKİLİ\t: Av. {{avukat}}' }),
        paragraph({ text: 'DAVALI\t: {{karşı taraf}}' }),
        paragraph({ text: 'KONU\t: {{konu}}' }),
        blank,
        heading('AÇIKLAMALAR'),
        numbered(['{{birinci açıklama}}', '{{ikinci açıklama}}']),
        blank,
        paragraph({ text: 'HUKUKİ NEDENLER\t: {{ilgili mevzuat}}' }),
        paragraph({ text: 'HUKUKİ DELİLLER\t: {{deliller}}' }),
        blank,
        heading('SONUÇ VE İSTEM'),
        paragraph({
          text: 'Yukarıda açıklanan nedenlerle davanın kabulüne, yargılama giderleri ile vekâlet ücretinin karşı tarafa yükletilmesine karar verilmesini vekâleten arz ve talep ederiz.',
        }),
        ...signature,
        blank,
        heading('EKLER'),
        numbered(['Vekâletname', '{{ek}}']),
      ],
    },
  },
  {
    id: 'beyan',
    name: 'Beyan dilekçesi',
    content: {
      type: 'doc',
      content: [
        court,
        blank,
        paragraph({ text: 'ESAS NO\t: {{esas no}}' }),
        paragraph({ text: 'BEYANDA BULUNAN\t: {{müvekkil}}' }),
        paragraph({ text: 'VEKİLİ\t: Av. {{avukat}}' }),
        paragraph({ text: 'KONU\t: {{konu}}' }),
        blank,
        heading('AÇIKLAMALAR'),
        numbered(['{{birinci açıklama}}', '{{ikinci açıklama}}']),
        blank,
        paragraph({ text: 'Beyanlarımızın dikkate alınmasını vekâleten arz ve talep ederiz.' }),
        ...signature,
      ],
    },
  },
  {
    id: 'mazeret',
    name: 'Mazeret dilekçesi',
    content: {
      type: 'doc',
      content: [
        court,
        blank,
        paragraph({ text: 'ESAS NO\t: {{esas no}}' }),
        paragraph({ text: 'MAZERET SUNAN\t: Av. {{avukat}}' }),
        paragraph({ text: 'KONU\t: {{duruşma tarihi}} tarihli duruşmaya ilişkin mazeretimizin sunulmasıdır.' }),
        blank,
        paragraph({
          text: 'Yukarıda esas numarası yazılı dosyanın {{duruşma tarihi}} tarihli duruşmasına {{mazeret nedeni}} nedeniyle katılamayacağım. Mazeretimin kabulüne ve yeni duruşma gününün tarafıma bildirilmesine karar verilmesini arz ve talep ederim.',
        }),
        ...signature,
      ],
    },
  },
];

/** "{{Müvekkil}}" gibi alanları doldurur. Değeri olmayan alan olduğu gibi kalır. */
export function fillTemplate(content: JSONContent, fields: Partial<CaseFields>): { content: JSONContent; filled: number } {
  let filled = 0;
  const values = new Map(Object.entries(fields));
  const fill = (text: string) =>
    text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (field, name: string) => {
      const value = values.get(name.toLocaleLowerCase('tr'))?.trim();
      if (!value) return field;
      filled += 1;
      return value;
    });
  const visit = (node: JSONContent): JSONContent => ({
    ...node,
    ...(typeof node.text === 'string' ? { text: fill(node.text) } : {}),
    ...(node.content ? { content: node.content.map(visit) } : {}),
  });
  const next = visit(content);
  return { content: next, filled };
}
