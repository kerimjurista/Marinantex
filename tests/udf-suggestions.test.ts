import { getSchema, type Editor } from '@tiptap/core';
import type { JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import { splitBlock } from '@tiptap/pm/commands';
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { SuggestDelete, SuggestInsert, Suggesting, hasSuggestions, listSuggestions, resolveSuggestions, setSuggesting, withoutSuggestions } from '@/apps/web/lib/editor/suggestions';
import { exportUdfFromEditorJson } from '@/apps/web/lib/editor/udf';

const schema = getSchema([StarterKit, SuggestInsert, SuggestDelete]);
const plugins = Suggesting.config.addProseMirrorPlugins!.call({} as never);
const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

/** Belgeyi [eklenen] ve {silinen} imleriyle yazar. */
const show = (doc: JSONContent) =>
  (doc.content ?? [])
    .map((block) => (block.content ?? []).map((node) => (node.marks?.some((mark) => mark.type === 'suggestInsert') ? `[${node.text}]` : node.marks?.some((mark) => mark.type === 'suggestDelete') ? `{${node.text}}` : node.text)).join(''))
    .join(' / ');

function open(...texts: string[]) {
  let state = EditorState.create({ schema, plugins, doc: schema.nodeFromJSON({ type: 'doc', content: texts.map(paragraph) }) });
  const dispatch = (tr: Transaction) => void (state = state.apply(tr));
  const editor = { get state() { return state; }, view: { dispatch, focus: () => undefined } } as unknown as Editor;
  setSuggesting(editor, true);
  return {
    editor,
    select: (from: number, to = from) => dispatch(state.tr.setSelection(TextSelection.create(state.doc, from, to))),
    type: (text: string) => [...text].forEach((letter) => dispatch(state.tr.insertText(letter))),
    backspace: () => dispatch(state.selection.empty ? state.tr.delete(state.selection.from - 1, state.selection.from) : state.tr.deleteSelection()),
    forward: () => dispatch(state.tr.delete(state.selection.from, state.selection.from + 1)),
    enter: () => splitBlock(state, dispatch),
    show: () => show(state.doc.toJSON() as JSONContent),
    json: () => state.doc.toJSON() as JSONContent,
  };
}

describe('öneri modu', () => {
  it('yazılanı ekler, silineni metinde bırakır; aynı yerdekiler tek öneridir', () => {
    const doc = open('kira bedeli');
    doc.select(1, 5);
    doc.type('aidat');
    expect(doc.show()).toBe('{kira}[aidat] bedeli');
    expect(listSuggestions(doc.editor.state.doc)).toMatchObject([{ inserted: 'aidat', deleted: 'kira' }]);
    resolveSuggestions(doc.editor, true);
    expect(doc.show()).toBe('aidat bedeli');
  });

  it('geri tuşu ve silme tuşu harf harf ilerler, kendi önerisini gerçekten siler', () => {
    const doc = open('abcdef');
    doc.select(4);
    doc.backspace();
    doc.backspace();
    expect(doc.show()).toBe('a{bc}def');
    expect(listSuggestions(doc.editor.state.doc)).toHaveLength(1);
    doc.type('xy');
    doc.backspace();
    expect(doc.show()).toBe('a[x]{bc}def');
    doc.select(6);
    doc.forward();
    doc.forward();
    expect(doc.show()).toBe('a[x]{bc}d{ef}');
    resolveSuggestions(doc.editor, false);
    expect(doc.show()).toBe('abcdef');
  });

  it('paragraflar arasındaki silmeyi geri koyar; kabul edilince paragraflar birleşir', () => {
    const doc = open('birinci satır', 'ikinci satır', 'son');
    doc.select(9, 23);
    doc.backspace();
    expect(doc.show()).toBe('birinci {satır} / {ikinci }satır / son');
    const [first] = listSuggestions(doc.editor.state.doc);
    resolveSuggestions(doc.editor, true, first!.id);
    expect(doc.show()).toBe('birinci satır / son');
  });

  it('Enter doğrudan uygulanır; seçiliyken metni silinecek diye bırakır', () => {
    const doc = open('bir iki');
    doc.select(4);
    doc.enter();
    expect(doc.show()).toBe('bir /  iki');
    expect(hasSuggestions(doc.json())).toBe(false);
  });

  it('kapalıyken bitişiğe yazılan öneriye katılmaz', () => {
    const doc = open('ab');
    doc.select(3);
    doc.type('c');
    setSuggesting(doc.editor, false);
    doc.type('d');
    expect(doc.show()).toBe('ab[c]d');
    doc.select(1, 2);
    doc.backspace();
    expect(doc.show()).toBe('b[c]d');
  });

  it('dosyaya kabul edilmiş hâli yazılır ve kullanıcıya söylenir', () => {
    const doc = open('kira bedeli');
    doc.select(1, 5);
    doc.type('aidat');
    const { contentXml, warnings } = exportUdfFromEditorJson(doc.json());
    expect(contentXml).toContain('<![CDATA[aidat bedeli\n');
    expect(contentXml).not.toContain('kira');
    expect(warnings.map((warning) => warning.code)).toEqual(['SUGGESTIONS_ACCEPTED']);
    expect(show(withoutSuggestions(doc.json()))).toBe('aidat bedeli');
  });

  it('hücrelerden silinen yazı kabul edilince hücreler yerinde kalır', () => {
    const withTable = getSchema([StarterKit, Table, TableRow, TableHeader, TableCell, SuggestInsert, SuggestDelete]);
    const attrs = { id: 'tek', at: '' };
    const cell = (text: string) => ({ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text, marks: [{ type: 'suggestDelete', attrs }] }] }] });
    let state = EditorState.create({
      schema: withTable,
      doc: withTable.nodeFromJSON({ type: 'doc', content: [paragraph('üst'), { type: 'table', content: [{ type: 'tableRow', content: [cell('bir'), cell('iki')] }] }] }),
    });
    const editor = { get state() { return state; }, view: { dispatch: (tr: Transaction) => void (state = state.apply(tr)), focus: () => undefined } } as unknown as Editor;
    resolveSuggestions(editor, true);
    expect(state.doc.childCount).toBe(2);
    expect(state.doc.child(1).firstChild?.childCount).toBe(2);
    expect(state.doc.textContent).toBe('üst');
  });
});
