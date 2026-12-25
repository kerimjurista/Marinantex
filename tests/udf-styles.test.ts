import { Extension, getSchema, type Editor, type JSONContent } from "@tiptap/core";
import Color from "@tiptap/extension-color";
import TextAlign from "@tiptap/extension-text-align";
import TextStyle from "@tiptap/extension-text-style";
import Underline from "@tiptap/extension-underline";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { Packer } from "docx";
import { describe, expect, it } from "vitest";
import { activeStyle, applyNextStyle, applyStyle, captureProps, changeStyles, countStyles, galleryStyles, inspect, resetOverrides, sheetOf, styleOf, styleRanges, withStyles } from "@/apps/web/lib/editor/styles/apply";
import { DocumentStylesExtension } from "@/apps/web/lib/editor/styles/extension";
import { READY_SETS, READY_STYLES, applySet, isStyleDef, isUntouched, readDocumentStyles, resolveProps, styleOfId, type StyleDef, type StyleProps } from "@/apps/web/lib/editor/styles/model";
import { MultiSelection } from "@/apps/web/lib/editor/styles/multi-selection";
import { insertToc, refreshToc } from "@/apps/web/lib/editor/styles/toc";
import { exportUdfFromEditorJson, importUdfArchive, mapEditorJsonToDocModel } from "@/apps/web/lib/editor/udf";
import { importDocxArchive } from "@/apps/web/lib/editor/docx/readDocx";
import { personalizationPatch } from "@/lib/personalization/settings";
import { createWordDocument } from "@/lib/udf/word";

const names = ["textType", "lineHeight", "marginTop", "marginBottom", "marginLeft", "marginRight", "textIndent", "tabStops"];
const Layout = Extension.create({
  name: "layout",
  addGlobalAttributes: () => [
    { types: ["paragraph", "heading"], attributes: Object.fromEntries(names.map((name) => [name, { default: null }])) },
    { types: ["textStyle"], attributes: { fontSize: { default: null }, fontFamily: { default: null } } },
  ],
});
const schema = getSchema([StarterKit, Underline, TextStyle, Color, TextAlign.configure({ types: ["paragraph", "heading"] }), Layout, DocumentStylesExtension]);

function open(...content: JSONContent[]) {
  let state = EditorState.create({ schema, doc: schema.nodeFromJSON({ type: "doc", content }) });
  const editor = {
    get state() {
      return state;
    },
    view: { dispatch: (tr: Transaction) => (state = state.apply(tr)), focus: () => undefined },
  } as unknown as Editor;
  const sheet = () => sheetOf(state.doc);
  return {
    editor,
    sheet,
    select: (from: number, to = from) => editor.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, from, to))),
    apply: (id: string) => applyStyle(editor, sheet(), id),
    define: (id: string, change: Partial<StyleDef>) => changeStyles(editor, [], (own) => withStyles(own, { ...styleOfId(sheet(), id)!, ...change })),
    json: () => state.doc.toJSON() as JSONContent,
    names: () => {
      const found: string[] = [];
      state.doc.descendants((node) => void (node.isTextblock && found.push(styleOf(node, sheet()).name)));
      return found;
    },
  };
}
const p = (value: string, attrs = {}) => ({ type: "paragraph", attrs, content: value ? [{ type: "text", text: value }] : [] });
const own = (id: string, name: string, parentStyleId: string | null, props: StyleProps, rest: Partial<StyleDef> = {}): StyleDef => ({ ...READY_STYLES[1]!, id, name, parentStyleId, props, ...rest });
const marks = (json: JSONContent, block: number, run = 0) => json.content?.[block]?.content?.[run]?.marks;

describe("stil uygulama", () => {
  it("Alt başlık ve Başlık uygulanır, Normal metne dönünce boyut ve renk kalkar", () => {
    const doc = open(p("Belge"));
    doc.apply("subtitle");
    expect(doc.names()).toEqual(["Alt başlık"]);
    expect(JSON.stringify(doc.json())).toContain("#595959");
    doc.apply("title");
    expect(doc.names()).toEqual(["Başlık"]);
    expect(JSON.stringify(doc.json())).not.toContain("#595959");
    doc.apply("normal");
    expect(doc.names()).toEqual(["Normal metin"]);
    expect(marks(doc.json(), 0)).toBeUndefined();
  });

  it("paragrafın içindeki elle vurgu stil değişince kalır", () => {
    const doc = open({ type: "paragraph", content: [{ type: "text", text: "Çok " }, { type: "text", text: "önemli", marks: [{ type: "italic" }] }, { type: "text", text: " söz" }] });
    doc.apply("title");
    expect(doc.json().content?.[0]?.content?.map((run) => Boolean(run.marks?.some((mark) => mark.type === "italic")))).toEqual([false, true, false]);
  });

  it("bağlı stil seçili sözcükte karakter stili olur, ikinci kez basınca kalkar", () => {
    const doc = open(p("Güçlü söz"));
    doc.select(1, 6);
    doc.apply("subtitle");
    expect(doc.json().content?.[0]?.attrs?.textType).toBeNull();
    expect(marks(doc.json(), 0)?.[0]?.attrs).toMatchObject({ charStyle: "subtitle", color: "#595959" });
    doc.apply("intenseReference");
    expect(marks(doc.json(), 0)).toEqual(expect.arrayContaining([{ type: "bold" }]));
    doc.apply("intenseReference");
    expect(marks(doc.json(), 0)).toBeUndefined();
  });

  it("UDF'den dönen Başlık görünüşünden tanınır", async () => {
    const doc = open(p("Belge"));
    doc.apply("title");
    const { editorJson } = await importUdfArchive(exportUdfFromEditorJson(doc.json()).archive);
    expect(open(...(editorJson.content ?? [])).names()).toEqual(["Başlık"]);
  });

  it("başlıktan sonra Enter'la gelen boş paragraf Normal metin olur", () => {
    const doc = open(p("Bölüm"), p(""));
    doc.apply("heading1");
    doc.select(8);
    doc.apply("heading1");
    doc.apply("normal");
    const tr = doc.editor.state.tr;
    applyNextStyle(tr, doc.editor.state, doc.sheet(), "heading2");
    doc.editor.view.dispatch(tr);
    expect(doc.names()).toEqual(["Başlık 1", "Başlık 2"]);
  });
});

describe("kalıtım ve güncelleme", () => {
  it("üst stilin değişikliği alt stile geçer, alt stilin kendi yazdığı kalır", () => {
    const doc = open(p("Bir"), p("İki"));
    changeStyles(doc.editor, [], (current) => withStyles(current, own("s-a", "Ana", "normal", { fontSize: 14, spaceAfter: 6 }), own("s-b", "Alt", "s-a", { fontSize: 10 })));
    doc.apply("s-b");
    doc.define("s-a", { props: { fontSize: 20, spaceAfter: 12 } });
    expect(resolveProps(doc.sheet(), styleOfId(doc.sheet(), "s-b")!)).toMatchObject({ fontSize: 10, spaceAfter: 12 });
    expect(doc.json().content?.[0]?.attrs?.marginBottom).toBe("16px");
    expect(doc.names()).toEqual(["Alt", "Normal metin"]);
  });

  it("tanım değişince elle verilen biçim yerinde kalır", () => {
    const doc = open(p("Bir"), p("Elle", { textAlign: "center" }), p("Üç"));
    for (const at of [1, 6, 12]) {
      doc.select(at);
      doc.apply("body");
    }
    doc.editor.view.dispatch(doc.editor.state.tr.setNodeAttribute(5, "textAlign", "center"));
    doc.define("body", { props: { textAlign: "right", lineHeight: 2 } });
    expect(doc.json().content?.map((node) => [node.attrs?.textAlign, node.attrs?.lineHeight, node.attrs?.textIndent])).toEqual([["right", "2", null], ["center", "2", null], ["right", "2", null]]);
  });

  it("seçimle eşleşen güncelleme elle verilen farkı stile yazar", () => {
    const doc = open(p("Bir"), p("İki"));
    doc.apply("heading1");
    doc.select(6);
    doc.apply("heading1");
    doc.editor.view.dispatch(doc.editor.state.tr.setNodeAttribute(5, "textAlign", "center"));
    const style = styleOfId(doc.sheet(), "heading1")!;
    const props = captureProps(doc.editor.state, doc.sheet(), style);
    expect(props).toEqual({ bold: true, fontSize: 16, textAlign: "center" });
    doc.define("heading1", { props });
    expect(doc.json().content?.map((node) => node.attrs?.textAlign)).toEqual(["center", "center"]);
    expect(inspect(doc.editor.state, doc.sheet())).toMatchObject({ block: [], run: [] });
  });

  it("silinen stilin paragrafı üst stile geçer", () => {
    const doc = open(p("Bir"));
    changeStyles(doc.editor, [], (current) => withStyles(current, own("s-a", "Ana", "normal", { bold: true, spaceAfter: 6 })));
    doc.apply("s-a");
    changeStyles(doc.editor, [], () => ({ list: [] }));
    expect(doc.names()).toEqual(["Normal metin"]);
    expect(doc.json().content?.[0]?.attrs?.marginBottom).toBeNull();
    expect(marks(doc.json(), 0)).toBeUndefined();
  });

  it("set bütün başlıkları değiştirir, Sade set eski hâline döndürür", () => {
    const doc = open(p("Bölüm"), p("Metin"));
    doc.apply("heading1");
    const first = doc.json().content;
    for (const id of ["modern", "default"]) {
      changeStyles(doc.editor, [], (current) => withStyles(current, ...applySet(doc.sheet(), READY_SETS.find((set) => set.id === id)!)));
      if (id === "modern") expect(JSON.stringify(doc.json().content)).toMatch(/#1f3864.*Arial|Arial.*#1f3864/);
    }
    expect(doc.json().content).toEqual(first);
    expect(doc.sheet().every(isUntouched)).toBe(true);
  });
});

describe("denetçi ve seçim", () => {
  it("elle verilen farkları stilden ayrı gösterir, tek tek sıfırlar", () => {
    const doc = open(p("Bölüm"));
    doc.apply("heading2");
    const { state, view } = doc.editor;
    view.dispatch(state.tr.setNodeAttribute(0, "textAlign", "center").addMark(1, 6, schema.marks.italic!.create()));
    const keys = () => {
      const found = inspect(doc.editor.state, doc.sheet())!;
      return [found.style.id, ...found.block.map((item) => item.key), ...found.run.map((item) => item.key)];
    };
    expect(keys()).toEqual(["heading2", "textAlign", "italic"]);
    resetOverrides(doc.editor, doc.sheet(), "textAlign");
    expect(keys()).toEqual(["heading2", "italic"]);
    resetOverrides(doc.editor, doc.sheet());
    expect(keys()).toEqual(["heading2"]);
  });

  it("örnekleri sayar ve birlikte seçer", () => {
    const doc = open(p("Bir"), p("Ara"), p("İki"));
    doc.apply("quote");
    doc.select(12);
    doc.apply("quote");
    expect(countStyles(doc.editor.state.doc, doc.sheet()).get("quote")).toBe(2);
    const selection = MultiSelection.create(doc.editor.state.doc, styleRanges(doc.editor.state.doc, doc.sheet(), "quote"));
    expect(selection.ranges).toHaveLength(2);
    doc.editor.view.dispatch(doc.editor.state.tr.setSelection(selection));
    doc.apply("title");
    expect(doc.names()).toEqual(["Başlık", "Normal metin", "Başlık"]);
  });

  it("menüde Başlık 4 ancak Başlık 3 kullanılınca görünür", () => {
    const doc = open(p("Bir"));
    const shown = () => galleryStyles(doc.sheet(), countStyles(doc.editor.state.doc, doc.sheet())).map((style) => style.name);
    expect(shown()).toEqual(["Normal metin", "Aralık Yok", "Başlık", "Alt başlık", "Başlık 1", "Başlık 2", "Başlık 3"]);
    doc.apply("heading3");
    expect(shown()).toContain("Başlık 4");
    expect(shown()).not.toContain("Başlık 5");
  });
});

describe("içindekiler ve anahat", () => {
  it("başlıklardan kurulur, başlık değişince yenilenir", () => {
    const doc = open(p("Olaylar"), p("İhtar"));
    expect(insertToc(doc.editor)).toBe(false);
    doc.apply("heading1");
    doc.select(11);
    doc.apply("heading2");
    doc.select(1);
    expect(insertToc(doc.editor)).toBe(true);
    const lines = () => doc.json().content?.map((node) => [node.attrs?.textType, node.content?.[0]?.text]);
    expect(lines()?.slice(0, 3)).toEqual([["tocTitle", "İÇİNDEKİLER"], ["toc1", "Olaylar"], ["toc2", "İhtar"]]);
    const before = doc.editor.state.doc;
    doc.editor.view.dispatch(doc.editor.state.tr.insertText("!", before.content.size - 1));
    const tr = doc.editor.state.tr;
    expect(refreshToc(tr, before, doc.editor.state.doc)).toBe(true);
    doc.editor.view.dispatch(tr);
    expect(lines()?.[2]).toEqual(["toc2", "İhtar!"]);
  });

  it("Word'e başlık düzeyi, kenarlık ve gölge yazılır", async () => {
    const doc = open(p("Bölüm", { border: "bottom", shading: "#eeeeee" }));
    doc.apply("heading2");
    doc.editor.view.dispatch(doc.editor.state.tr.setNodeAttribute(0, "border", "bottom").setNodeAttribute(0, "shading", "#eeeeee"));
    const buffer = new Uint8Array(await Packer.toBuffer(createWordDocument(mapEditorJsonToDocModel(doc.json()), "x")));
    const { default: JSZip } = await import("jszip");
    const xml = await (await JSZip.loadAsync(buffer)).file("word/document.xml")!.async("string");
    expect(xml).toContain('<w:outlineLvl w:val="1"/>');
    expect(xml).toMatch(/<w:pBdr><w:bottom/);
    expect(xml).toMatch(/w:fill="eeeeee"/i);
    expect((await importDocxArchive(buffer)).editorJson.content?.length).toBeGreaterThan(0);
  });
});

describe("denetim", () => {
  it("hazır stiller geçerlidir, bozuk veya tehlikeli tanım alınmaz", () => {
    expect(READY_STYLES.every(isStyleDef)).toBe(true);
    const good = own("s-a", "Ana", "normal", { fontSize: 14 });
    expect(personalizationPatch.safeParse({ textStyles: [good] }).success).toBe(true);
    const bad = [{ ...good, props: { color: "red;background:url(x)" } }, { ...good, props: { fontFamily: "a;b" } }, { ...good, props: { fontSize: 9999 } }, { ...good, shortcuts: ["Ctrl-W"] }, { ...good, extra: 1 }];
    expect(bad.some(isStyleDef)).toBe(false);
    expect(readDocumentStyles({ list: [good, ...bad] })?.list).toEqual([good]);
    expect(readDocumentStyles("x")).toBeNull();
  });

  it("kendine dönen üst stil zinciri takılmaz", () => {
    const loop = [own("a", "A", "b", { bold: true }), own("b", "B", "a", { italic: true })];
    expect(resolveProps(loop, loop[0]!)).toMatchObject({ bold: true, italic: true });
  });
});
