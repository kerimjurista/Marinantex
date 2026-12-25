import path from "node:path";
import { Extension, getSchema, type Editor, type JSONContent } from "@tiptap/core";
import Color from "@tiptap/extension-color";
import Superscript from "@tiptap/extension-superscript";
import TextAlign from "@tiptap/extension-text-align";
import TextStyle from "@tiptap/extension-text-style";
import Underline from "@tiptap/extension-underline";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { renderToBuffer } from "@react-pdf/renderer";
import StarterKit from "@tiptap/starter-kit";
import { Packer } from "docx";
import { describe, expect, it } from "vitest";
import { importDocxArchive } from "@/apps/web/lib/editor/docx/readDocx";
import { Footnote, listFootnotes, updateFootnote } from "@/apps/web/lib/editor/footnotes";
import { pageBreakBefore, togglePageBreakBefore } from "@/apps/web/lib/editor/page-break";
import { createPageBoxes, keepSpace } from "@/apps/web/lib/editor/pagination";
import { docModelToPlainText, exportUdfFromEditorJson, importUdfArchive, mapEditorJsonToDocModel } from "@/apps/web/lib/editor/udf";
import { createUdfPdfDocument } from "@/apps/web/lib/editor/udf/renderPdf";
import { personalizationPatch } from "@/lib/personalization/settings";
import { addSource, authorName, citationText, findBibliography, formatSource, removeSource, runsText } from "@/lib/udf/bibliography";
import { sameContent } from "@/lib/udf/browser-documents";
import { createWordDocument } from "@/lib/udf/word";

const names = ["textType", "keepNext", "keepLines", "singleLines", "lineHeight", "marginTop", "marginBottom", "marginLeft", "marginRight", "textIndent", "tabStops"];
const Layout = Extension.create({
  name: "layout",
  addGlobalAttributes: () => [
    { types: ["paragraph", "heading"], attributes: Object.fromEntries(names.map((name) => [name, { default: null }])) },
    { types: ["textStyle"], attributes: { fontSize: { default: null }, fontFamily: { default: null } } },
  ],
});
const schema = getSchema([StarterKit, Underline, Superscript, TextStyle, Color, TextAlign.configure({ types: ["paragraph", "heading"] }), Layout, Footnote]);

function open(...content: JSONContent[]) {
  let state = EditorState.create({ schema, doc: schema.nodeFromJSON({ type: "doc", content }) });
  const editor = {
    get state() {
      return state;
    },
    view: { dispatch: (tr: Transaction) => (state = state.apply(tr)), focus: () => undefined },
  };
  const select = (from: number, to = from) => editor.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
  return { editor: editor as unknown as Editor, select, json: () => state.doc.toJSON() as JSONContent };
}
const text = (value: string, ...marks: string[]) => ({ type: "text", text: value, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const p = (...content: JSONContent[]) => ({ type: "paragraph", content });
const note = (content: string) => ({ type: "footnote", attrs: { content } });
const notesOf = (content: JSONContent) => listFootnotes(schema.nodeFromJSON({ type: "doc", content: content.content })).map((item) => item.text);

describe("dipnot", () => {
  const table: JSONContent = { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [p(text("Hücre"), note("Tablodaki"))] }] }] };
  const content: JSONContent = { type: "doc", content: [p(text("Bir"), note("EREN, Borçlar, s. 5.")), table, p(text("Üç"), note("Üçüncü"), text(" devam"))] };

  it("sırayla numaralanır, notlar belgenin sonuna yazılır", () => {
    const plain = docModelToPlainText(mapEditorJsonToDocModel(content));
    expect(plain).toContain("Bir1");
    expect(plain).toContain("Hücre2");
    expect(plain.trim()).toMatch(/Üç3 devam\s+DİPNOTLAR\s+1 EREN, Borçlar, s\. 5\.\s+2 Tablodaki\s+3 Üçüncü$/);
  });

  it("UDF kaydedilip açılınca yine düzenlenebilir dipnot olur, ikinci kayıtta çoğalmaz", async () => {
    const first = exportUdfFromEditorJson(content);
    expect(first.validation.ok).toBe(true);
    const { editorJson } = await importUdfArchive(first.archive);
    expect(JSON.stringify(editorJson)).not.toContain("DİPNOTLAR");
    expect(JSON.stringify(editorJson).match(/"footnote"/g)).toHaveLength(3);
    expect(exportUdfFromEditorJson(editorJson).contentXml).toBe(exportUdfFromEditorJson((await importUdfArchive(exportUdfFromEditorJson(editorJson).archive)).editorJson).contentXml);
  });

  it("numaralar tutmuyorsa metin olduğu gibi kalır", async () => {
    const mixed = { type: "doc", content: [p(text("Alan 100 m"), text("2", "superscript")), p(text("Bir"), note("Not"))] };
    const { editorJson } = await importUdfArchive(exportUdfFromEditorJson(mixed).archive);
    expect(JSON.stringify(editorJson)).toContain("DİPNOTLAR");
    expect(JSON.stringify(editorJson)).not.toContain('"footnote"');
  });

  it("Word'de gerçek dipnottur", async () => {
    const buffer = await Packer.toBuffer(createWordDocument(mapEditorJsonToDocModel(content), "Deneme"));
    const { editorJson } = await importDocxArchive(new Uint8Array(buffer));
    expect(JSON.stringify(editorJson)).not.toContain("DİPNOTLAR");
    expect(JSON.stringify(editorJson).match(/"content":"(EREN[^"]*|Tablodaki|Üçüncü)"/g)).toHaveLength(3);
  });

  it("düzenlenir ve boş metinle silinir", () => {
    const { editor, json } = open(p(text("Bir"), note("eski")));
    updateFootnote(editor, 4, "  yeni\nnot ");
    expect(notesOf(json())).toEqual(["yeni not"]);
    updateFootnote(editor, 4, "");
    expect(notesOf(json())).toEqual([]);
  });
});

describe("sayfa kuralları", () => {
  it("paragrafın önüne sayfa sonu ekler ve kaldırır", () => {
    const { editor, select, json } = open(p(text("Bir")), p(text("İki")));
    select(7);
    togglePageBreakBefore(editor);
    expect(json().content?.map((node) => node.type)).toEqual(["paragraph", "horizontalRule", "paragraph"]);
    expect(pageBreakBefore(editor.state)).toBe(true);
    togglePageBreakBefore(editor);
    expect(json().content).toHaveLength(2);
  });

  it("sığmayan bölümü sonraki sayfaya iter, sığanı ve sayfadan uzunu bırakır", () => {
    const boxOf = createPageBoxes(1000, () => ({ top: 100, bottom: 100 }));
    const gap = boxOf(1).top - boxOf(0).bottom;
    expect(keepSpace(700, 200, boxOf)).toBe(0);
    expect(keepSpace(850, 100, boxOf)).toBe(50);
    expect(keepSpace(850, 100 + gap, boxOf)).toBe(50);
    expect(keepSpace(850, 900 + gap, boxOf)).toBe(0);
    expect(keepSpace(100, 300, boxOf)).toBe(0);
  });

  it("Word'e yazılır ve geri okunur", async () => {
    const rules = { type: "doc", content: [{ ...p(text("x")), attrs: { keepNext: true, keepLines: true, singleLines: true } }] };
    const buffer = await Packer.toBuffer(createWordDocument(mapEditorJsonToDocModel(rules), "x"));
    expect((await importDocxArchive(new Uint8Array(buffer))).editorJson.content?.[0]?.attrs).toMatchObject({ keepNext: true, keepLines: true });
  });
});

describe("kaynakça", () => {
  it("künyeleri yazar", () => {
    expect(authorName("Fikret Eren; Oğuzman, Kemal")).toBe("EREN, Fikret / OĞUZMAN, Kemal");
    expect(runsText(formatSource("book", { author: "Fikret Eren", title: "Borçlar Hukuku", edition: "28", publisher: "Yetkin", place: "Ankara", year: "2023" }))).toBe("EREN, Fikret: Borçlar Hukuku, 28. Baskı, Yetkin, Ankara 2023.");
    expect(runsText(formatSource("article", { author: "Ali İnce", title: "Kira", journal: "TBB Dergisi", issue: "5", pages: "1-9" }))).toBe("İNCE, Ali: “Kira”, TBB Dergisi, S. 5, s. 1-9.");
    expect(runsText(formatSource("decision", { court: "Yargıtay 2. HD", file: "2023/1", number: "2024/2", date: "01.02.2024" }))).toBe("Yargıtay 2. HD, E. 2023/1, K. 2024/2, T. 01.02.2024.");
    expect(citationText("EREN, Fikret: Borçlar Hukuku.", "s. 12")).toBe("EREN, Fikret: Borçlar Hukuku, s. 12.");
  });

  it("alfabetik ekler, aynısını eklemez, siler; araya giren metne dokunmaz", () => {
    const { editor, json } = open(p(text("Metin")), { type: "paragraph" });
    const add = (value: string) => addSource(editor, [{ text: value }]);
    expect([add("OĞUZMAN: B."), add("ÇELİK: A."), add("CAN: C."), add("“Kira”, D."), add("CAN: C.")]).toEqual([true, true, true, true, false]);
    expect(json().content?.map((node) => node.content?.[0]?.text)).toEqual(["Metin", "KAYNAKÇA", "CAN: C.", "ÇELİK: A.", "“Kira”, D.", "OĞUZMAN: B."]);
    removeSource(editor, "ÇELİK: A.");
    expect(findBibliography(editor.state.doc)?.entries).toHaveLength(3);
  });
});

it("yeni boş özellikler eski taslağı farklı göstermez", () => {
  expect(sameContent({ attrs: { textAlign: "left" } }, { attrs: { textAlign: "left", textType: null, keepNext: null } })).toBe(true);
  expect(sameContent({ attrs: { textType: "title" } }, { attrs: { textType: null } })).toBe(false);
});

describe("PDF'de bir arada tutma", () => {
  const plain = (value: string, attrs = {}): JSONContent => ({ type: "paragraph", attrs, content: [{ type: "text", text: value }] });
  const long = "Uzun metin ".repeat(60).trim();
  async function pages(lines: number, ...end: JSONContent[]) {
    const content = [...Array.from({ length: lines }, (_, index) => plain(`Satır ${index}`)), ...end];
    const data = new Uint8Array(await renderToBuffer(createUdfPdfDocument(mapEditorJsonToDocModel({ type: "doc", content }), "Deneme", path.resolve("public/fonts"))));
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const pdf = await getDocument({ data, verbosity: 0 }).promise;
    return Promise.all(
      Array.from({ length: pdf.numPages }, async (_, index) => (await (await pdf.getPage(index + 1)).getTextContent()).items.map((item) => ("str" in item ? item.str : "")).join(" ")),
    );
  }

  it("başlık, bölünmeyen sonraki paragrafla birlikte yeni sayfaya geçer", async () => {
    expect((await pages(46, plain("BAŞLIK"), plain(long, { keepLines: true })))[0]).toContain("BAŞLIK");
    const [first, second] = await pages(46, plain("ÜST", { keepNext: true }), plain("BAŞLIK", { keepNext: true }), plain(long, { keepLines: true }));
    expect(first).not.toMatch(/ÜST|BAŞLIK|Uzun/);
    expect(second).toMatch(/ÜST.*BAŞLIK.*Uzun/);
  }, 30_000);

  it("sayfaya sığmayan paragrafı kesmez", async () => {
    const all = (await pages(3, plain("BAŞLIK", { keepNext: true }), plain(`${"Uzun metin ".repeat(1500)}SON`, { keepLines: true }))).join(" ");
    expect(all.match(/Uzun/g)).toHaveLength(1500);
    expect(all).toContain("SON");
  }, 30_000);
});
