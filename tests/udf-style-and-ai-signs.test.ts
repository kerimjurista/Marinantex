import { getSchema, type Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { history, undo } from '@tiptap/pm/history';
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { applyFixes, listProofBlocks, listTextBlocks, Proofing, setProofing } from '@/apps/web/lib/editor/proofing';
import { listSuggestions, setSuggesting, SuggestDelete, SuggestInsert, Suggesting } from '@/apps/web/lib/editor/suggestions';
import { findAiSigns } from '@/lib/udf/ai-signs';
import { checkStyle } from '@/lib/udf/proofing/style';

const marks = (text: string) => checkStyle(text).map(({ from, to, suggestions }) => `${text.slice(from, to)} → ${suggestions[0]}`).join('|');

describe('üslup önerileri', () => {
  it.each([
    ['Avukat hakkında disiplin hapsi uygulanamaz. Ama duruşmadan çıkartılabilir.', 'Ama → Ancak|çıkartılabilir → çıkarılabilir'],
    ['Belgeyi çıkarttı, çıkartmış ve çıkartarak ÇIKARTTIĞI', 'çıkarttı → çıkardı|çıkartmış → çıkarmış|çıkartarak → çıkararak|ÇIKARTTIĞI → ÇIKARDIĞI'],
    ['Yapmış olduğu ödeme, vermiş olduğundan, görmüş olduğumuz, imzalamış oldukları', 'Yapmış olduğu → Yaptığı|vermiş olduğundan → verdiğinden|görmüş olduğumuz → gördüğümüz|imzalamış oldukları → imzaladıkları'],
    ['ödemek suretiyle, etmek suretiyle, reddetmek suretiyle, yönetmek suretiyle', 'ödemek suretiyle → ödeyerek|etmek suretiyle → ederek|reddetmek suretiyle → reddederek|yönetmek suretiyle → yöneterek'],
    ['Bedelin geri iadesine ve en asgari tutara', 'geri iadesine → iadesine|en asgari → asgari'],
    ['yaklaşık 10.000 TL civarında', 'yaklaşık 10.000 TL civarında → 10.000 TL civarında'],
    ['Ödeme gerçekleştirilmiştir, görüşmeyi gerçekleştiren', 'gerçekleştirilmiştir → yapılmıştır|gerçekleştiren → yapan'],
    ['Mahkemenin taktirine bırakılmıştır, mahsuru yoktur.', 'taktirine → takdirine|mahsur → mahzur'],
  ])('%s', (text, expected) => expect(marks(text)).toBe(expected));

  it.each([
    'Tanık “ama ben görmedim, geri iade ettim” demiştir.',
    'Kıbrıs çıkartması sırasında çocuk çıkartma yapıştırdı, dişini çıkarttırdı.',
    'Yüzüğün gümüş olduğu, kişinin altmış olduğu ve geçmiş olduğu',
    'Projeyi gerçekleştirdi, hedefini gerçekleştirir.',
    'Takdiri mahkemeye aittir, işçi mahsur kalmıştır.',
  ])('dokunmaz: %s', (text) => expect(marks(text)).toBe(''));
});

const schema = getSchema([StarterKit, SuggestInsert, SuggestDelete]);
const plugins = [Proofing, Suggesting].flatMap((extension) => extension.config.addProseMirrorPlugins!.call({} as never));
const text = (value: string, ...marked: string[]) => ({ type: 'text', text: value, marks: marked.map((type) => ({ type })) });
const CONTENT = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [text('Birinci paragraf, ama kısa.')] },
    { type: 'paragraph', content: [text('Ama '), text('duruşmadan', 'bold'), text(' '), text('çıkartılabilir', 'italic'), text('.')] },
    { type: 'paragraph' },
  ],
};

function open() {
  let state = EditorState.create({ schema, plugins: [...plugins, history()], doc: schema.nodeFromJSON(CONTENT) });
  const dispatch = (tr: Transaction) => void (state = state.apply(tr));
  const editor = { isEditable: true, get state() { return state; }, view: { dispatch, focus: () => undefined } } as unknown as Editor;
  setProofing(editor, { result: (value) => checkStyle(value), request: () => undefined, listen: () => () => undefined }, () => false);
  return {
    editor,
    select: (from: number, to = from) => dispatch(state.tr.setSelection(TextSelection.create(state.doc, from, to))),
    undo: () => undo(state, dispatch),
    json: () => state.doc.toJSON() as unknown,
    fix: () => applyFixes(editor, listProofBlocks(state, true).flatMap((block) => block.issues).map(({ from, to, suggestions }) => ({ from, to, replacement: suggestions[0]! }))),
  };
}

describe('metni düzelt', () => {
  it('imlecin paragrafını, seçimi veya bütün belgeyi verir', () => {
    const { editor, select } = open();
    select(35);
    expect(listProofBlocks(editor.state, false).map((block) => block.text)).toEqual(['Ama duruşmadan çıkartılabilir.']);
    expect(listProofBlocks(editor.state, true).map((block) => block.issues.length)).toEqual([1, 2]);
  });

  it('yapay zekâ izi yalnız seçilen yere bakar', () => {
    const { editor } = open();
    const { doc } = editor.state;
    const blocks = listTextBlocks(editor.state, { from: 19, to: 34 });
    expect(blocks.map((block) => block.text)).toEqual(['ama kısa.', 'Ama ']);
    expect(doc.textBetween(blocks[0]!.place(4, false), blocks[0]!.place(8, true))).toBe('kısa');
    expect(listTextBlocks(editor.state, { from: 5, to: 5 })).toEqual([]);
  });

  it('hepsini biçimi koruyarak tek adımda işler, tek geri almayla döner', () => {
    const { editor, fix, json, undo: back } = open();
    const before = json();
    expect(fix()).toBe(true);
    const { doc } = editor.state;
    expect(doc.textBetween(0, doc.content.size, '|')).toBe('Birinci paragraf, ancak kısa.|Ancak duruşmadan çıkarılabilir.|');
    expect(doc.child(1).child(1).marks.map((mark) => mark.type.name)).toEqual(['bold']);
    expect(doc.child(1).child(3).marks.map((mark) => mark.type.name)).toEqual(['italic']);
    expect(listProofBlocks(editor.state, true).flatMap((block) => block.issues)).toEqual([]);
    back();
    expect(json()).toEqual(before);
  });

  it('öneri modunda düzeltmeler öneri olarak kalır', () => {
    const { editor, fix } = open();
    setSuggesting(editor, true);
    fix();
    expect(listSuggestions(editor.state.doc).map(({ deleted, inserted }) => `${deleted}>${inserted}`)).toEqual(['ama>ancak', 'Ama>Ancak', 'çıkartılabilir>çıkarılabilir']);
  });
});

const REPORT = [
  'İş hukuku, çalışan ile işveren arasındaki dengeyi sağlamak açısından hayati bir öneme sahiptir. Bu yazıda, işe iade davasının temel aşamalarını, dikkat edilmesi gereken noktaları ve olası sonuçları ele alacağız.',
  'Bu dava, işçinin yalnızca işine geri dönmesini sağlamakla kalmaz, aynı zamanda iş güvencesinin korunmasına da önemli katkılar sunar. Belirtmek gerekir ki arabuluculuk aşaması, sürecin vazgeçilmez bir parçasıdır. Arabulucuya başvurmadan açılan dava usulden reddedilir.',
];
const PLAIN = Array.from({ length: 12 }, (_, index) => `Davacı ${index + 1}. taksiti gününde ödemiş, dekontu dosyaya sunmuştur. Davalı buna itiraz etmemiştir. Ödeme defterde de kayıtlıdır, tanık da aynı yönde beyanda bulunmuştur.`);

describe('yapay zekâ izi', () => {
  it('kalıplarla dolu metni gösterir, sade dilekçeyi göstermez', () => {
    expect(findAiSigns(REPORT).level).toBe('strong');
    expect(findAiSigns(PLAIN)).toMatchObject({ level: 'none', signs: [] });
  });

  it('uzun belgeye yapıştırılmış bölümü kaçırmaz ve yerini doğru verir', () => {
    const paragraphs = [...PLAIN, ...PLAIN, ...REPORT, ...PLAIN];
    const { level, signs } = findAiSigns(paragraphs);
    expect(level).toBe('strong');
    expect([...new Set(signs.map((sign) => sign.paragraph))]).toEqual([24, 25]);
    expect(paragraphs[24]!.slice(signs[0]!.from, signs[0]!.to)).toBe('hayati bir öneme sahiptir');
  });

  it.each(['Elbette! İşte ihtarname taslağınız:', 'Umarım bu taslak işinize yarar.', 'Kaynak: ornek.com/?utm_source=chatgpt.com', 'Bir yapay zekâ dil modeli olarak hukuki görüş veremem.'])(
    'sohbet robotundan kalan söz kısa metinde de bulunur: %s',
    (text) => expect(findAiSigns([text]).level).toBe('certain'),
  );

  it('kısa metin, yıldızlı söz ve dilekçe başlıkları tek başına iz sayılmaz', () => {
    expect(findAiSigns(['Sonuç olarak, davanın kabulünü dileriz.']).level).toBe('short');
    expect(findAiSigns([...PLAIN, '**Önemli:** ek 1']).level).toBe('none');
    expect(findAiSigns([...PLAIN, 'DAVACI: Ali Veli ve arkadaşları adına vekili', 'DAVALI: Örnek Limited Şirketi ve ortakları', 'KONU: Alacak davasıdır, dilekçemiz ektedir']).signs).toEqual([]);
  });
});
