import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { parsePlainText } from '@/apps/web/lib/editor/clipboard/parsePlainText';
import { pageBreakTransaction } from '@/apps/web/lib/editor/page-break';

const schema = getSchema([StarterKit]);
const p = (text = '') => ({ type: 'paragraph', ...(text && { content: [{ type: 'text', text }] }) });
const li = (text: string) => ({ type: 'listItem', content: [p(text)] });
const state = (content: object[], at: number) => {
  const doc = schema.nodeFromJSON({ type: 'doc', content });
  return EditorState.create({ doc, selection: TextSelection.create(doc, at) });
};
const outline = (doc: EditorState['doc']) =>
  doc.content.content.map((node) => (node.type.name === 'horizontalRule' ? '---' : node.type.name === 'orderedList' ? `${node.attrs.start}[${node.content.content.map((item) => item.textContent).join('|')}]` : `${node.type.name === 'heading' ? '# ' : ''}${node.textContent}`));
const breakAt = (content: object[], at: number) => {
  const next = state(content, at).apply(pageBreakTransaction(state(content, at)));
  return { page: outline(next.doc), cursor: next.selection.$from.parent.textContent };
};

describe('yeni sayfa', () => {
  const two = [p('birinci'), p('ikinci')];
  it('cümle ortasında paragrafı böler, boş satır bırakmaz', () => expect(breakAt(two, 4)).toEqual({ page: ['bir', '---', 'inci', 'ikinci'], cursor: 'inci' }));
  it('paragraf sonunda yeni sayfada boş paragraf açar', () => expect(breakAt(two, 8)).toEqual({ page: ['birinci', '---', '', 'ikinci'], cursor: '' }));
  it('paragraf başında yalnız sayfayı böler', () => expect(breakAt(two, 10)).toEqual({ page: ['birinci', '---', 'ikinci'], cursor: 'ikinci' }));
  it('başlığın sonunda düz paragrafla sürer', () => expect(breakAt([{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'KONU' }] }], 5).page).toEqual(['# KONU', '---', '']));
  it('numaralı liste yeni sayfada kaldığı numaradan sürer', () => {
    const list = [{ type: 'orderedList', content: [li('bir'), li('iki')] }];
    expect(breakAt(list, 10)).toEqual({ page: ['1[bir]', '---', '2[iki]'], cursor: 'iki' });
    expect(breakAt(list, 6).page).toEqual(['1[bir]', '---', '2[|iki]']);
  });
  it('alt maddeden bölünen liste yeni sayfada kalan maddelerle sürer', () => {
    const nested = [{ type: 'orderedList', content: [{ type: 'listItem', content: [p('bir'), { type: 'orderedList', content: [li('alt'), li('son')] }] }, li('iki')] }];
    expect(breakAt(nested, 11)).toEqual({ page: ['1[bira]', '---', '2[lt|son]', '2[iki]'], cursor: 'lt' });
    expect(breakAt(nested, 17)).toEqual({ page: ['1[biralt]', '---', '2[son]', '2[iki]'], cursor: 'son' });
    expect(breakAt(nested, 10)).toEqual({ page: ['1[bir]', '---', '1[alt|son]', '2[iki]'], cursor: 'alt' });
  });
});

describe('düz metin yapıştırma', () => {
  const paste = (text: string, at = 4) => {
    const start = state([p('birinci')], at);
    return outline(start.apply(start.tr.replaceSelection(parsePlainText(text, start.selection.$from))).doc);
  };
  it('tek satır cümlenin içine girer', () => expect(paste('X')).toEqual(['birXinci']));
  it('satır sonuyla kopyalanan tek satır paragrafı bölmez', () => expect(paste('X\r\n')).toEqual(['birXinci']));
  it('çok satırda boş satırlar kalır', () => expect(paste('A\n\nB')).toEqual(['birA', '', 'Binci']));
});
