import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { cmToPx } from '@/apps/web/lib/editor/word-tools';
import { ptToPx } from '@/apps/web/lib/editor/udf/units';

/** Kaynak türleri ve alanları. Yalnız `required` alanlar zorunludur, boş alan künyeye yazılmaz. */
export const SOURCE_TYPES = {
  book: {
    label: 'Kitap',
    fields: [
      { id: 'author', label: 'Yazar', placeholder: 'Ad Soyad; birden çoksa ; ile ayırın', required: true },
      { id: 'title', label: 'Kitabın adı', required: true },
      { id: 'edition', label: 'Baskı', placeholder: '3' },
      { id: 'publisher', label: 'Yayınevi' },
      { id: 'place', label: 'Yer', placeholder: 'Ankara' },
      { id: 'year', label: 'Yıl', placeholder: '2024' },
    ],
  },
  article: {
    label: 'Makale',
    fields: [
      { id: 'author', label: 'Yazar', placeholder: 'Ad Soyad; birden çoksa ; ile ayırın', required: true },
      { id: 'title', label: 'Makalenin adı', required: true },
      { id: 'journal', label: 'Dergi' },
      { id: 'volume', label: 'Cilt' },
      { id: 'issue', label: 'Sayı' },
      { id: 'year', label: 'Yıl' },
      { id: 'pages', label: 'Sayfalar', placeholder: '15-42' },
    ],
  },
  decision: {
    label: 'Mahkeme kararı',
    fields: [
      { id: 'court', label: 'Mahkeme ve daire', placeholder: 'Yargıtay 2. Hukuk Dairesi', required: true },
      { id: 'file', label: 'Esas no', placeholder: '2023/123' },
      { id: 'number', label: 'Karar no', placeholder: '2024/456' },
      { id: 'date', label: 'Karar tarihi', placeholder: '12.03.2024' },
      { id: 'where', label: 'Nereden alındı', placeholder: 'karararama.yargitay.gov.tr' },
    ],
  },
  law: {
    label: 'Mevzuat',
    fields: [
      { id: 'title', label: 'Kanunun veya yönetmeliğin adı', placeholder: '6098 sayılı Türk Borçlar Kanunu', required: true },
      { id: 'date', label: 'Resmî Gazete tarihi', placeholder: '04.02.2011' },
      { id: 'number', label: 'Resmî Gazete sayısı', placeholder: '27836' },
    ],
  },
  web: {
    label: 'İnternet sayfası',
    fields: [
      { id: 'author', label: 'Yazar veya kurum' },
      { id: 'title', label: 'Sayfanın başlığı', required: true },
      { id: 'url', label: 'Adres', placeholder: 'https://', required: true },
      { id: 'date', label: 'Erişim tarihi', placeholder: '25.12.2026' },
    ],
  },
  free: { label: 'Elle yaz', fields: [{ id: 'text', label: 'Künye', required: true }] },
} as const satisfies Record<string, { label: string; fields: readonly { id: string; label: string; placeholder?: string; required?: boolean }[] }>;

export type SourceType = keyof typeof SOURCE_TYPES;
export type SourceValues = Record<string, string>;
export type Run = { text: string; italic?: boolean };

/** "Fikret Eren" ve "Eren, Fikret" yazımını "EREN, Fikret" yapar. Virgül yoksa son sözcük soyadı sayılır. */
export function authorName(raw: string): string {
  return raw
    .split(';')
    .map((name) => name.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((name) => {
      const comma = name.indexOf(',');
      if (comma > 0) return `${name.slice(0, comma).trim().toLocaleUpperCase('tr')}, ${name.slice(comma + 1).trim()}`;
      const space = name.lastIndexOf(' ');
      return space < 0 ? name.toLocaleUpperCase('tr') : `${name.slice(space + 1).toLocaleUpperCase('tr')}, ${name.slice(0, space)}`;
    })
    .join(' / ');
}

/** Boş zorunlu alanın adı; hepsi doluysa `null`. */
export function missingField(type: SourceType, values: SourceValues): string | null {
  const fields: readonly { id: string; label: string; required?: boolean }[] = SOURCE_TYPES[type].fields;
  return fields.find((field) => field.required && !values[field.id]?.trim())?.label ?? null;
}

/** Kaynağın künyesi; kitap ve dergi adı eğik yazılır. */
export function formatSource(type: SourceType, values: SourceValues): Run[] {
  const value = (id: string) => (values[id] ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().replace(/[.,;]+$/, '');
  const prefixed = (prefix: string, id: string) => (value(id) ? `${prefix}${value(id)}` : '');
  /** Dolu parçaları virgülle birleştirir. */
  const join = (parts: (Run | string)[]): Run[] => {
    const filled = parts.map((part) => (typeof part === 'string' ? { text: part } : part)).filter((part) => part.text);
    return filled.flatMap((part, index) => (index ? [{ text: ', ' }, part] : [part]));
  };
  const end = (runs: Run[]): Run[] => [...runs, { text: '.' }];
  switch (type) {
    case 'book':
      return end([{ text: `${authorName(value('author'))}: ` }, ...join([{ text: value('title'), italic: true }, /^\d+$/.test(value('edition')) ? `${value('edition')}. Baskı` : value('edition'), value('publisher'), [value('place'), value('year')].filter(Boolean).join(' ')])]);
    case 'article':
      return end([{ text: `${authorName(value('author'))}: ` }, ...join([`“${value('title')}”`, { text: value('journal'), italic: true }, prefixed('C. ', 'volume'), prefixed('S. ', 'issue'), value('year'), prefixed('s. ', 'pages')])]);
    case 'decision':
      return end(join([value('court'), prefixed('E. ', 'file'), prefixed('K. ', 'number'), prefixed('T. ', 'date'), value('where') && `(${value('where')})`]));
    case 'law':
      return end(join([value('title'), prefixed('RG ', 'date'), prefixed('S. ', 'number')]));
    case 'web': {
      // Kurum adı ters çevrilmez; kişi "Soyadı, Ad" yazarsa soyadı büyür.
      const author = value('author').includes(',') ? authorName(value('author')) : value('author');
      return end([...(author ? [{ text: `${author}: ` }] : []), ...join([`“${value('title')}”`, value('url')]), ...(value('date') ? [{ text: ` (Erişim tarihi: ${value('date')})` }] : [])]);
    }
    case 'free':
      return end([{ text: value('text') }]);
  }
}

export const runsText = (runs: Run[]) => runs.map((run) => run.text).join('');

const HEADING = /^KAYNAK(?:ÇA|LAR)\s*:?$/;

interface Entry {
  pos: number;
  text: string;
  node: ProseMirrorNode;
}

/** "KAYNAKÇA" başlığı ve altındaki künyeler; ilk boş satırda veya paragraf olmayan bölümde biter. */
export function findBibliography(doc: ProseMirrorNode): { from: number; entries: Entry[] } | null {
  let found: { from: number; entries: Entry[] } | null = null;
  let open = false;
  doc.forEach((node, pos) => {
    const text = node.isTextblock ? node.textContent.trim() : '';
    if (text && HEADING.test(text.toLocaleUpperCase('tr'))) {
      found = { from: pos + node.nodeSize, entries: [] };
      open = true;
    } else if (open && found && text && node.type.name === 'paragraph') found.entries.push({ pos, text, node });
    else open = false;
  });
  return found;
}

const ENTRY_LAYOUT = { textAlign: 'justify', marginLeft: `${cmToPx(1.25)}px`, textIndent: `${-cmToPx(1.25)}px`, marginBottom: `${ptToPx(6)}px` };
const collator = new Intl.Collator('tr');
/** Tırnak ve boşluk sıralamayı etkilemez. */
const sortKey = (text: string) => text.replace(/^[^\p{L}\p{N}]+/u, '');

/** Künyeyi alfabetik yerine yazar; kaynakça yoksa belgenin sonunda açar. Aynı künye varsa `false` döner. */
export function addSource(editor: Editor, runs: Run[]): boolean {
  const { state, view } = editor;
  const { schema, doc, tr } = state;
  const text = runsText(runs);
  const list = findBibliography(doc);
  if (list?.entries.some((entry) => entry.text === text)) return false;
  const { bold, italic } = schema.marks;
  const content = runs.filter((run) => run.text).map((run) => schema.text(run.text, run.italic && italic ? [italic.create()] : []));
  const entry = schema.nodes.paragraph!.create(list?.entries[0]?.node.attrs ?? ENTRY_LAYOUT, content);
  if (list) {
    const next = list.entries.find((item) => collator.compare(sortKey(item.text), sortKey(text)) > 0);
    const last = list.entries[list.entries.length - 1];
    tr.insert(next?.pos ?? (last ? last.pos + last.node.nodeSize : list.from), entry);
  } else {
    const heading = schema.nodes.paragraph!.create({ textAlign: 'left', marginTop: `${ptToPx(12)}px`, marginBottom: `${ptToPx(6)}px`, keepNext: true }, schema.text('KAYNAKÇA', bold ? [bold.create()] : []));
    const { lastChild } = doc;
    // Belgenin sonundaki boş satırın yerine geçer; belge boşsa başlık en üste gelir.
    const at = lastChild?.type.name === 'paragraph' && !lastChild.content.size ? doc.content.size - lastChild.nodeSize : doc.content.size;
    tr.replaceWith(at, doc.content.size, [heading, entry]);
  }
  view.dispatch(tr);
  return true;
}

/** Künyeyi listeden siler; son künye silinince başlık kalır. */
export function removeSource(editor: Editor, text: string): void {
  const entry = findBibliography(editor.state.doc)?.entries.find((item) => item.text === text);
  if (entry) editor.view.dispatch(editor.state.tr.delete(entry.pos, entry.pos + entry.node.nodeSize));
}

/** Kaynağa yapılan atıfın dipnot metni. */
export function citationText(source: string, page: string): string {
  const base = source.trim().replace(/\.$/, '');
  const at = page.trim().replace(/^s\.?\s*/i, '').replace(/\.$/, '');
  return at ? `${base}, s. ${at}.` : `${base}.`;
}
