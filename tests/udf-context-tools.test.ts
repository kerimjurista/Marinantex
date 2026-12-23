import { getSchema, type Editor, type JSONContent } from '@tiptap/core';
import Link from '@tiptap/extension-link';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { CommentMark, addComment, changeComment, commentTarget, listComments, withoutComments } from '@/apps/web/lib/editor/comment-mark';
import { buildUdfContentXml, mapEditorJsonToDocModel } from '@/apps/web/lib/editor/udf';
import { clearFormatting } from '@/apps/web/lib/editor/word-tools';
import { AI_ACTIONS, EDIT_ACTION_IDS, TRANSLATIONS } from '@/lib/udf/ai-edit';
import { dictionaryLink, normalizeLink } from '@/lib/udf/links';
import { markdownToHtml, toMarkdown } from '@/lib/udf/markdown';
import { createWordFile } from '@/lib/udf/word';

const schema = getSchema([StarterKit, Link, CommentMark, Table, TableRow, TableCell, TableHeader]);
const text = (value: string, ...marks: ({ type: string; attrs?: object } | string)[]): JSONContent => ({
  type: 'text',
  text: value,
  ...(marks.length ? { marks: marks.map((mark) => (typeof mark === 'string' ? { type: mark } : mark)) } : {}),
});
const p = (...content: JSONContent[]): JSONContent => ({ type: 'paragraph', content });

function open(content: JSONContent[], from: number, to = from) {
  const editor = {
    state: EditorState.create({ schema, doc: schema.nodeFromJSON({ type: 'doc', content }) }),
    view: { dispatch: (tr: Transaction) => void (editor.state = editor.state.apply(tr)), focus: () => undefined },
  };
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, from, to)));
  return editor as unknown as Editor;
}

const udfXml = (content: JSONContent) => buildUdfContentXml(mapEditorJsonToDocModel(content)).contentXml;

describe('yorumlar', () => {
  it('biçimle bölünmüş metinde tek yorumdur, değişir ve silinir', () => {
    const editor = open([p(text('Kira '), text('bedeli', 'bold'), text(' ödenmedi'))], 1, 12);
    const id = addComment(editor, 'Tutarı ekle')!;
    expect(listComments(editor.state.doc)).toMatchObject([{ id, body: 'Tutarı ekle', quote: 'Kira bedeli', from: 1, to: 12 }]);
    changeComment(editor, id, 'Tarihi ekle');
    expect(listComments(editor.state.doc)).toMatchObject([{ id, body: 'Tarihi ekle', quote: 'Kira bedeli' }]);
    changeComment(editor, id);
    expect(listComments(editor.state.doc)).toEqual([]);
    expect(editor.state.doc.textContent).toBe('Kira bedeli ödenmedi');
  });

  it('seçim yoksa imleçteki sözcüğe yazılır, boş satıra yazılmaz', () => {
    const editor = open([p(text('Kira bedeli')), { type: 'paragraph' }], 8);
    expect(commentTarget(editor)).toBe('bedeli');
    expect(addComment(editor, 'x')).toBeTruthy();
    expect(addComment(open([{ type: 'paragraph' }], 1), 'x')).toBeNull();
  });

  it('biçim temizlenince kalır; UDF’ye ve şablona geçmez', () => {
    const editor = open([p(text('Kira bedeli', 'bold'))], 1, 5);
    addComment(editor, 'gizli not');
    clearFormatting(editor);
    expect(listComments(editor.state.doc)).toHaveLength(1);
    const json = editor.state.doc.toJSON() as JSONContent;
    expect(udfXml(json)).toContain('Kira bedeli');
    expect(udfXml(json)).not.toContain('gizli not');
    expect(JSON.stringify(withoutComments(json))).not.toContain('comment');
    expect(JSON.stringify(withoutComments(json))).toContain('bold');
  });

  it('panoya giden HTML yorumun metnini taşımaz', () => {
    const html = JSON.stringify(schema.marks.comment!.spec.toDOM!(schema.marks.comment!.create({ id: 'a', body: 'gizli not' }), true));
    expect(html).toContain('doc-comment');
    expect(html).not.toContain('gizli');
  });
});

describe('bağlantı ve sözlük', () => {
  it.each([
    ['www.mevzuat.gov.tr', 'https://www.mevzuat.gov.tr/'],
    ['http://ornek.com/a?b=1', 'http://ornek.com/a?b=1'],
    ['ali@ornek.com', 'mailto:ali@ornek.com'],
    ['javascript:alert(1)', null],
    ['data:text/html,x.y', null],
    ['iki kelime', null],
    ['adres', null],
  ])('%s', (input, expected) => expect(normalizeLink(input)).toBe(expected));

  it('Türkçe büyük harfi doğru küçültüp arar', () => {
    expect(decodeURIComponent(dictionaryLink('ISLAH'))).toBe('https://sozluk.gov.tr/?ara=ıslah');
  });

  it('Word’de tıklanır, UDF’de yalnız yazısı kalır', async () => {
    const model = mapEditorJsonToDocModel({ type: 'doc', content: [p(text('mevzuat', { type: 'link', attrs: { href: 'https://www.mevzuat.gov.tr/' } }), text(' kötü', { type: 'link', attrs: { href: 'javascript:alert(1)' } }))] });
    const xml = buildUdfContentXml(model).contentXml;
    expect(xml).toContain('mevzuat kötü');
    expect(xml).not.toContain('https://');
    const zip = await JSZip.loadAsync(await (await createWordFile(model, 'deneme')).arrayBuffer());
    expect(await zip.file('word/_rels/document.xml.rels')!.async('string')).toContain('https://www.mevzuat.gov.tr/');
    expect(await zip.file('word/document.xml')!.async('string')).not.toContain('javascript');
  });
});

describe('Markdown', () => {
  const doc = (...content: JSONContent[]) => toMarkdown(schema.nodeFromJSON({ type: 'doc', content }).content.content.slice());

  it('başlık, kalın, liste, tablo ve bağlantıyı yazar; düz metni bozmaz', () => {
    expect(
      doc(
        { type: 'heading', attrs: { level: 2 }, content: [text('KONU')] },
        p(text('Kira '), text('bedeli ', 'bold', 'italic'), text('*5'), text(' adres', { type: 'link', attrs: { href: 'https://a.b/(c)' } })),
        p(text('1. madde')),
        { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [p(text('bir'))] }, { type: 'listItem', content: [p(text('iki')), { type: 'bulletList', content: [{ type: 'listItem', content: [p(text('alt'))] }] }] }] },
        { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableHeader', content: [p(text('a|b'))] }, { type: 'tableHeader', content: [p(text('c'))] }] }, { type: 'tableRow', content: [{ type: 'tableCell', content: [p(text('1'))] }, { type: 'tableCell', content: [{ type: 'paragraph' }] }] }] },
      ),
    ).toBe('## KONU\n\nKira ***bedeli*** \\*5 [adres](<https://a.b/(c)>)\n\n1\\. madde\n\n3. bir\n4. iki\n\n   - alt\n\n| a\\|b | c |\n| --- | --- |\n| 1 |  |');
  });

  it('okurken HTML’yi çalıştırmaz', () => {
    const html = markdownToHtml('# Başlık\n\n**kalın** <img src=x onerror=alert(1)>\n\n1. bir\n2. iki\n\n[a](javascript:alert(1))');
    expect(html).toContain('<h1>Başlık</h1>');
    expect(html).toContain('<strong>kalın</strong> &lt;img');
    expect(html).toContain('<ol>');
    expect(html).not.toContain('href');
  });
});

it('çeviri, düzeltme listesinde görünmez ama sunucunun tanıdığı bir işlemdir', () => {
  expect(EDIT_ACTION_IDS).toHaveLength(7);
  for (const action of TRANSLATIONS) {
    expect(EDIT_ACTION_IDS).not.toContain(action);
    expect(AI_ACTIONS[action].instruction).toContain('çevir');
  }
});
