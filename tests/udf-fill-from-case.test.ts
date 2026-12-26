import { getSchema, type Editor } from '@tiptap/core';
import type { JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { EditorState, type Transaction } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { SuggestDelete, SuggestInsert, Suggesting, setSuggesting } from '@/apps/web/lib/editor/suggestions';
import { caseFields } from '@/lib/udf/case-fields';
import { fillFromCase, listGaps } from '@/lib/udf/gaps';
import { fillTemplate } from '@/lib/udf/templates';
import { PETITIONS } from '@/lib/udf/petitions';

const schema = getSchema([StarterKit, SuggestInsert, SuggestDelete]);
const plugins = Suggesting.config.addProseMirrorPlugins!.call({} as never);
const text = (value: string, ...marks: string[]) => ({ type: 'text', text: value, marks: marks.map((type) => ({ type })) });

function open(...lines: JSONContent[][]) {
  let state = EditorState.create({ schema, plugins, doc: schema.nodeFromJSON({ type: 'doc', content: lines.map((content) => ({ type: 'paragraph', content })) }) });
  let steps = 0;
  const dispatch = (tr: Transaction) => {
    steps += 1;
    state = state.apply(tr);
  };
  return { editor: { get state() { return state; }, view: { dispatch, focus: () => undefined } } as unknown as Editor, read: () => state.doc.textBetween(0, state.doc.content.size, '\n'), json: () => state.doc.toJSON() as JSONContent, steps: () => steps };
}

const file = { title: 'Kira alacağı', clientName: null, linkedClients: [{ fullName: 'Ayşe Işıldak' }], fileNo: null, lawyer: 'Av. Çağrı Işık' };

const details = { court: '', caseNumber: '2026/145', clientAddress: 'Çiçek Sokak 1, Ankara', opponent: 'Deneme A.Ş.', opponentAddress: 'Sanayi Caddesi 5, İzmir' };

/** Hazır dilekçenin yazı satırları. */
const lines = (node: JSONContent): JSONContent[][] =>
  node.content?.some((child) => typeof child.text === 'string')
    ? [node.content.filter((child) => typeof child.text === 'string').map((child) => ({ type: 'text', text: child.text }))]
    : (node.content ?? []).flatMap(lines);

describe('dosyadan doldur', () => {
  it('kayıtlı müvekkilin adını yazar, yoksa elle yazılan adı kullanır', () => {
    expect(caseFields(file)['müvekkil']).toBe('Ayşe Işıldak');
    expect(caseFields({ ...file, linkedClients: [{ fullName: 'Mavi Ltd.' }, { fullName: ' ' }, { fullName: 'İrfan Öz' }] })['müvekkil']).toBe('Mavi Ltd., İrfan Öz');
    expect(caseFields({ ...file, clientName: 'Elle Yazılan', linkedClients: [] })['müvekkil']).toBe('Elle Yazılan');
    expect(caseFields({ title: 'Boş' })['müvekkil']).toBe('');
  });

  it('büyük küçük harfe ve satır içi biçime bakmadan tek adımda doldurur, dosyada olmayanı söyler', () => {
    const page = open([text('{{mü'), text('vek', 'bold'), text('kil}} ve '), text('{{MÜVEKKİL}}', 'bold')], [text('{{ Avukat }}, {{dosya no}}, {{mahkeme}}')]);
    expect(fillFromCase(page.editor, caseFields(file))).toEqual({ filled: 3, missing: ['dosya no', 'mahkeme'], left: 2 });
    expect(page.read()).toBe('Ayşe Işıldak ve Ayşe Işıldak\nAv. Çağrı Işık, {{dosya no}}, {{mahkeme}}');
    expect(page.json().content?.[0].content?.at(-1)?.marks?.[0].type).toBe('bold');
    expect(page.steps()).toBe(1);
  });

  it('önünde "Av." yazan yere unvanı ikinci kez yazmaz', () => {
    const page = open([text('Vekili: Av. {{avukat}}')], [text('{{avukat}} ve Av.'), text(' {{avukat}}', 'bold')]);
    fillFromCase(page.editor, caseFields(file));
    expect(page.read()).toBe('Vekili: Av. Çağrı Işık\nAv. Çağrı Işık ve Av. Çağrı Işık');
    expect(fillTemplate({ type: 'text', text: 'Av. {{avukat}}, {{avukat}}' }, caseFields(file)).content.text).toBe('Av. Çağrı Işık, Av. Çağrı Işık');
  });

  it('öneri modunda doldurulan yer yeniden sorulmaz ve ikinci kez yazılmaz', () => {
    const page = open([text('{{müvekkil}} vekili {{avukat}}')], [text('{{mahkeme}}')]);
    setSuggesting(page.editor, true);
    expect(fillFromCase(page.editor, caseFields(file))).toEqual({ filled: 2, missing: ['mahkeme'], left: 1 });
    expect(listGaps(page.editor).map(({ key }) => key)).toEqual(['mahkeme']);
    const once = page.read();
    expect(fillFromCase(page.editor, caseFields(file)).filled).toBe(0);
    expect(page.read()).toBe(once);
  });

  it('mahkeme bilgisini dilekçedeki yerine göre yazar', () => {
    const court = (name: string, caseNumber = '2026/145') => caseFields({ ...file, petitionDetails: { ...details, court: name, caseNumber } });
    const heading = (template: string, fields: object) => fillTemplate({ type: 'text', text: template }, fields).content.text;
    expect(heading('{{mahkeme}} MAHKEMESİNE', court('Ankara 3. Asliye Hukuk Mahkemesi'))).toBe('ANKARA 3. ASLİYE HUKUK MAHKEMESİNE');
    expect(heading('{{mahkeme}} MAHKEMESİNE', court('Bakırköy 12. İş'))).toBe('BAKIRKÖY 12. İŞ MAHKEMESİNE');
    expect(heading('{{mahkeme}} Mahkemesinin kararı', court('İzmir 1. Aile Mahkemesi'))).toBe('İzmir 1. Aile Mahkemesinin kararı');
    expect(heading('Dosya {{mahkeme}} önündedir', court('İzmir 1. Aile Mahkemesi'))).toBe('Dosya İzmir 1. Aile Mahkemesi önündedir');
    expect(heading('{{ceza mahkemesi}} CEZA MAHKEMESİNE', court('Ankara 3. Asliye Ceza Mahkemesi'))).toBe('ANKARA 3. ASLİYE CEZA MAHKEMESİNE');
    expect(heading('{{yer}} SULH HUKUK MAHKEMESİNE', court('İstanbul Anadolu 7. Aile Mahkemesi'))).toBe('İSTANBUL ANADOLU SULH HUKUK MAHKEMESİNE');
    expect(heading('{{icra dairesi}} İCRA DAİRESİNE {{icra dosya no}} {{mahkeme}} {{esas no}}', court('Ankara 5. İcra Müdürlüğü', '2026/9'))).toBe('ANKARA 5. İCRA DAİRESİNE 2026/9 {{mahkeme}} {{esas no}}');
    expect('yer' in court('Aile Mahkemesi')).toBe(false);
  });

  it('temyizde istinaf dairesinin esas numarasını ayrı sorar', () => {
    for (const id of ['temyiz', 'ceza-temyiz']) {
      const written = JSON.stringify(PETITIONS.find((item) => item.id === id)?.content);
      expect(written).toContain('{{istinaf esas no}}');
      expect(written).not.toContain('{{esas no}}');
    }
  });

  it.each(PETITIONS.map((item) => [item.name, item] as const))('%s: dosyadaki bütün bilgiler yazılır, yerler tekrarsız dolar', (_name, item) => {
    const page = open(...lines(item.content));
    const expected = listGaps(page.editor).map(({ key }) => key);
    const fields = caseFields({ ...file, fileNo: '2026/9', lawyerAddress: 'Kızılay, Ankara', petitionDetails: { ...details, court: 'Ankara 3. Asliye Ceza Mahkemesi' } });
    fillFromCase(page.editor, fields);
    expect(listGaps(page.editor).map(({ key }) => key)).toEqual(expected.filter((key) => !(key in fields)));
    expect(page.read()).not.toMatch(/av\. av\.|mahkemesi mahkemesi|ceza mahkemesi ceza|undefined/i);
  });
});
