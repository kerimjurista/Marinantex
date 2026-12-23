import { getSchema, type Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import Table from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import type { JSONContent } from '@tiptap/react';
import type { Slice } from '@tiptap/pm/model';
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import { CellSelection, TableMap, mergeCells } from '@tiptap/pm/tables';
import { describe, expect, it } from 'vitest';
import { applyDesign, insertAtLine, insertBeside, setBorders, setShading, writeWidths } from '@/apps/web/lib/editor/table/commands';
import { pasteCells } from '@/apps/web/lib/editor/table/paste-cells';
import { TableLook } from '@/apps/web/lib/editor/table/extension';
import { importDocxArchive } from '@/apps/web/lib/editor/docx/readDocx';
import { exportUdfFromEditorJson, importUdfArchive, mapEditorJsonToDocModel } from '@/apps/web/lib/editor/udf';
import { layoutTable } from '@/apps/web/lib/editor/udf/tableLayout';
import { createWordFile } from '@/lib/udf/word';

const schema = getSchema([StarterKit, TextAlign.configure({ types: ['paragraph'] }), TableLook, Table, TableRow, TableHeader, TableCell]);
/** Ekran olmadan, komutların kullandığı kadar editör. */
function open(content: JSONContent) {
  let state = EditorState.create({ schema, doc: schema.nodeFromJSON(content) });
  const dispatch = (tr: Transaction) => void (state = state.apply(tr));
  const editor = { get state() { return state; }, view: { dispatch, focus: () => undefined } } as unknown as Editor;
  return { editor, json: () => state.doc.toJSON() as JSONContent, caret: (at: number) => dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(at)))) };
}
const cell = (text: string, attrs: Record<string, unknown> = {}): JSONContent => ({ type: 'tableCell', attrs, content: [{ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) }] });
const row = (cells: JSONContent[], height?: number): JSONContent => ({ type: 'tableRow', attrs: { height: height ?? null }, content: cells });
const table = (rows: JSONContent[]): JSONContent => ({ type: 'doc', content: [{ type: 'table', content: rows }] });
const GRID = table(['abc', 'def', 'ghi'].map((letters) => row([...letters].map((letter) => cell(letter)))));
const look = (doc: JSONContent) =>
  (doc.content ?? []).find((node) => node.type === 'table')?.content?.map((item) =>
    (item.content ?? []).map(({ attrs, content }) => {
      const text = content?.[0]?.content?.[0]?.text ?? '_';
      const spans = `${(attrs?.colspan ?? 1) > 1 ? `x${attrs?.colspan}` : ''}${(attrs?.rowspan ?? 1) > 1 ? `y${attrs?.rowspan}` : ''}`;
      return `${text}${spans}${attrs?.edges == null ? '' : `[${attrs.edges}]`}${attrs?.background ?? ''}`;
    }),
  );

function select(editor: Editor, from: number, to: number) {
  const node = editor.state.doc.firstChild!;
  const { map } = TableMap.get(node);
  editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, 1 + map[from]!, 1 + map[to]!)));
}

describe('tablo araçları', () => {
  it('kenarlık komşu hücreyle ortak çizgide ikisini birden değiştirir ve sadeleşir', () => {
    const { editor, json, caret } = open(GRID);
    select(editor, 4, 4);
    setBorders(editor, 'none');
    expect(look(json())).toEqual([['a', 'b[trl]', 'c'], ['d[tbl]', 'e[]', 'f[trb]'], ['g', 'h[rbl]', 'i']]);
    setBorders(editor, 'all');
    expect(look(json())).toEqual([['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i']]);
    caret(4);
    setBorders(editor, 'none');
    expect(json().content?.[0]?.content?.[0]?.content?.[0]?.attrs?.edges).toBeNull();
    setBorders(editor, 'outer');
    expect(look(json())).toEqual([['a[tl]', 'b[t]', 'c[tr]'], ['d[l]', 'e[]', 'f[r]'], ['g[bl]', 'h[b]', 'i[rb]']]);
  });

  it('yeni satır ve sütun komşusunun görünüşünü alır, birleşik hücre yalnız büyür', () => {
    const { editor, json, caret } = open(GRID);
    select(editor, 0, 2);
    setShading(editor, '#d9d9d9');
    mergeCells(editor.state, editor.view.dispatch);
    caret(4);
    insertBeside(editor, 'below');
    expect(look(json())?.[1]).toEqual(['_#d9d9d9', '_#d9d9d9', '_#d9d9d9']);
    editor.view.dispatch(insertAtLine(editor.state, 0, 'column', 1)!);
    expect(look(json())).toEqual([[expect.stringContaining('x4')], ['_#d9d9d9', '_#d9d9d9', '_#d9d9d9', '_#d9d9d9'], ['d', '_', 'e', 'f'], ['g', '_', 'h', 'i']]);
  });

  it('sütun eklenince tablonun toplam genişliği değişmez', () => {
    const { editor, json, caret } = open(GRID);
    const { tr } = editor.state;
    writeWidths(tr, 0, [100, 200, 300]);
    editor.view.dispatch(tr);
    editor.view.dispatch(insertAtLine(editor.state, 0, 'column', 3)!);
    const widths = json().content?.[0]?.content?.[1]?.content?.flatMap((item) => item.attrs?.colwidth as number[]) ?? [];
    expect(widths).toHaveLength(4);
    expect(widths.reduce((sum, width) => sum + width, 0)).toBeGreaterThan(597);
    expect(widths.reduce((sum, width) => sum + width, 0)).toBeLessThan(603);
  });

  it('hazır görünüm yazıyı korur', () => {
    const { editor, json, caret } = open(GRID);
    caret(4);
    applyDesign(editor, 'header');
    expect(look(json())).toEqual([['a#d9d9d9', 'b#d9d9d9', 'c#d9d9d9'], ['d', 'e', 'f'], ['g', 'h', 'i']]);
    expect(editor.state.doc.firstChild?.firstChild?.firstChild?.type.name).toBe('tableHeader');
    applyDesign(editor, 'lines');
    expect(look(json())?.[1]).toEqual(['d[tb]', 'e[tb]', 'f[tb]']);
  });
});

describe('tablonun dosyalara yazılması', () => {
  const source = table([
    row([cell('Başlık', { colspan: 2, background: '#d9d9d9', verticalAlign: 'middle' }), cell('Sağ', { rowspan: 2, verticalAlign: 'bottom' })], 40),
    row([cell('1', { edges: 'tbl' }), cell('2', { edges: 'trb' })]),
    row([cell('x', { edges: 't' }), cell('y', { edges: 't' }), cell('z', { edges: 't' })]),
  ]);
  const expected = [['Başlıkx2#d9d9d9', 'Sağy2'], ['1[tbl]', '2[trb]'], ['x[t]', 'y[t]', 'z[t]']];

  it('UDF: UYAP’ın öznitelikleriyle yazılır ve aynı okunur', async () => {
    const { contentXml, archive } = exportUdfFromEditorJson(source);
    expect(contentXml).toContain('columnSpans="200,100" height_min="30"');
    expect(contentXml).toContain('fillColor="-2500135" align="vcenter"');
    expect(contentXml).toContain('borderSpec="13"');
    const back = (await importUdfArchive(archive)).editorJson;
    expect(look(back)).toEqual(expected);
    expect(back.content?.[0]?.content?.[0]?.attrs?.height).toBe(40);
    const masks = (xml: string) => xml.match(/borderSpec="\d+"|borderNone/g);
    expect(masks(exportUdfFromEditorJson(back).contentXml)).toEqual(masks(contentXml));
  });

  it('Word: çizgi, renk, yükseklik ve hiza geri okunur', async () => {
    const file = await createWordFile(mapEditorJsonToDocModel(source), 'Tablo');
    const { docModel } = await importDocxArchive(new Uint8Array(await file.arrayBuffer()));
    const rows = docModel.blocks.find((block) => block.kind === 'table')!;
    if (rows.kind !== 'table') throw new Error('tablo yok');
    expect(rows.rows[0]).toMatchObject({ height: 40, cells: [{ background: '#d9d9d9', verticalAlign: 'middle', colSpan: 2 }, { rowSpan: 2, verticalAlign: 'bottom' }] });
    expect(rows.rows[1]?.cells.map((item) => item.edges)).toEqual(['tbl', 'trb']);
    expect(rows.rows[2]?.cells.map((item) => item.edges)).toEqual(['t', 't', 't']);
  });

  it('ortak çizgiyi iki hücre de aynı bilir; birleşen hücrenin içinden çizgi geçmez', () => {
    const block = mapEditorJsonToDocModel(source).blocks[0]!;
    if (block.kind !== 'table') throw new Error('tablo yok');
    const { rows } = layoutTable(block);
    expect(rows[1]?.[0]?.edges).toEqual({ top: true, right: false, bottom: true, left: true });
    expect(rows[2]?.[0]?.edges.top).toBe(true);
    expect(rows[0]?.[1]).toMatchObject({ continues: true, edges: { top: true, bottom: false } });
    expect(rows[1]?.[2]).toMatchObject({ cell: null, edges: { top: false, bottom: true } });
  });
});

describe('hücre yapıştırma ve yeni satır', () => {
  it('alt köşesi birleşik hücreler de yapışır', () => {
    const source = schema.nodeFromJSON(table([row([cell('a'), cell('b', { rowspan: 2 })]), row([cell('c')])]));
    let state = EditorState.create({ schema, doc: schema.nodeFromJSON(GRID) });
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 4)));
    const view = { get state() { return state; }, dispatch: (tr: Transaction) => void (state = state.apply(tr)) };
    const paste = pasteCells().props.handlePaste as unknown as (target: typeof view, event: null, slice: Slice) => boolean;
    expect(paste(view, null, source.slice(0, source.content.size))).toBe(true);
    const pasted = state.doc.child(0);
    expect(TableMap.get(pasted).problems).toBeNull();
    expect([pasted.child(0).textContent, pasted.child(1).textContent, pasted.child(2).textContent]).toEqual(['abc', 'cf', 'ghi']);
  });

  it('üste eklenen satır başlığın değil, imlecin satırının görünüşünü ve yüksekliğini alır', () => {
    const shaded = open(table([row([cell('a', { background: '#d9d9d9' })]), row([cell('b')], 60)]));
    shaded.caret(shaded.editor.state.doc.child(0).child(0).nodeSize + 4);
    insertBeside(shaded.editor, 'above');
    const added = shaded.editor.state.doc.child(0).child(1);
    expect([added.textContent, added.attrs.height, added.child(0).attrs.background]).toEqual(['', 60, null]);
  });
});
