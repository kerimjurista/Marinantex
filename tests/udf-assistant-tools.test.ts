import { getSchema, type Editor, type JSONContent } from "@tiptap/core";
import Table from "@tiptap/extension-table";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import TableRow from "@tiptap/extension-table-row";
import TextAlign from "@tiptap/extension-text-align";
import StarterKit from "@tiptap/starter-kit";
import { CellSelection } from "@tiptap/pm/tables";
import { EditorState, TextSelection, type Plugin, type PluginKey, type Transaction } from "@tiptap/pm/state";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { findExhibits, missingExhibits, writeExhibits } from "@/apps/web/lib/editor/exhibits";
import { findInDocument, replaceMatches } from "@/apps/web/lib/editor/find-in-document";
import { applyPassage, copyBlocks, insertBlocks, markPassage, textAround } from "@/apps/web/lib/editor/passage";
import { SuggestDelete, SuggestInsert } from "@/apps/web/lib/editor/suggestions";
import { addTotalRow, applyFormat, changeSelectedCase, clearFormatting, parseTurkishNumber, selectionStats, sortTable } from "@/apps/web/lib/editor/word-tools";
import { cleanAnswer, hideDetails, passageWarnings, restoreDetails, revealsDetails } from "@/lib/udf/ai-edit";
import { STARTER_PARAGRAPHS, matches, starterContent, suggestedName } from "@/lib/udf/paragraphs";
import { cellsIn, formatNumber, parseRange, rangeName, readCsv, readNumberFormat, readSpreadsheet, toTable, usedRange } from "@/lib/udf/spreadsheet";

const schema = getSchema([StarterKit, SuggestInsert, SuggestDelete, TextAlign.configure({ types: ["paragraph", "heading"] }), Table, TableRow, TableCell, TableHeader]);
const text = (value: string, ...marks: string[]): JSONContent => ({ type: "text", text: value, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const p = (...content: (JSONContent | string)[]): JSONContent => ({ type: "paragraph", content: content.map((item) => (typeof item === "string" ? text(item) : item)) });
const list = (...items: string[]): JSONContent => ({ type: "orderedList", content: items.map((item) => ({ type: "listItem", content: [p(item)] })) });
const table = (...rows: string[][]): JSONContent => ({
  type: "table",
  content: rows.map((row, index) => ({ type: "tableRow", content: row.map((cell) => ({ type: index ? "tableCell" : "tableHeader", content: [cell ? p(cell) : { type: "paragraph" }] })) })),
});

/** Ekranı olmayan editör: yalnız durum ve işlemler. */
function open(content: JSONContent[], find?: string | [string, string]) {
  const editor = {
    state: EditorState.create({ schema, doc: schema.nodeFromJSON({ type: "doc", content }) }),
    isDestroyed: false,
    view: { dispatch: (tr: Transaction) => void (editor.state = editor.state.apply(tr)), focus: () => undefined },
    registerPlugin: (plugin: Plugin) => void (editor.state = editor.state.reconfigure({ plugins: [...editor.state.plugins, plugin] })),
    unregisterPlugin: (key: PluginKey) => void (editor.state = editor.state.reconfigure({ plugins: editor.state.plugins.filter((plugin) => plugin.spec.key !== key) })),
  };
  const at = (part: string) => {
    let found = -1;
    editor.state.doc.descendants((node, pos) => {
      if (found < 0 && node.isText && node.text!.includes(part)) found = pos + node.text!.indexOf(part);
    });
    if (found < 0) throw new Error(part);
    return found;
  };
  if (find) {
    const [from, to] = typeof find === "string" ? [at(find), at(find)] : [at(find[0]), at(find[1]) + find[1].length];
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, from, to)));
  }
  const lines = () => {
    const result: string[] = [];
    editor.state.doc.descendants((node) => {
      if (node.isTextblock) result.push(node.textContent);
    });
    return result;
  };
  return { editor: editor as unknown as Editor & typeof editor, lines };
}

/** Tabloda ilk hücreden son hücreye sürüklenmiş seçim. */
function openCells(first: string, last: string) {
  const opened = open([p("önce"), table(["aa", "bb", "cc"], ["dd", "ee", "ff"], ["gg", "hh", "ii"])]);
  const { editor } = opened;
  const cell = (part: string) => {
    let found = -1;
    editor.state.doc.descendants((node, pos) => {
      if (/^table(Cell|Header)$/.test(node.type.name) && node.textContent === part) found = pos;
    });
    return found;
  };
  editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, cell(first), cell(last)) as never));
  return opened;
}

describe("belgede bul ve değiştir", () => {
  it("bir bölümü kalın yazılmış söz bulunur ve biçimiyle değişir", () => {
    const { editor, lines } = open([p("Ahmet ", text("Yılmaz", "bold"), " geldi, ahmet YILMAZ gitti")]);
    const found = findInDocument(editor.state.doc, "ahmet yılmaz");
    expect(found.map(({ from, to }) => editor.state.doc.textBetween(from, to))).toEqual(["Ahmet Yılmaz", "ahmet YILMAZ"]);
    replaceMatches(editor, found, "<b>A & B</b>");
    expect(lines()).toEqual(["<b>A & B</b> geldi, <b>A & B</b> gitti"]);
  });

  it("boş karşılık sözü siler, seçim aralığı metinle birlikte kayar", () => {
    const { editor, lines } = open([p("bir iki bir")]);
    const end = replaceMatches(editor, findInDocument(editor.state.doc, "bir"), "", { from: 1, to: 12 });
    expect(lines()).toEqual([" iki "]);
    expect(end).toEqual({ from: 1, to: 6 });
  });

  it("satır sonu ve paragraf aşılmaz", () => {
    const { editor } = open([p("bir", { type: "hardBreak" }, "iki"), p("üç")]);
    expect(findInDocument(editor.state.doc, "biriki")).toEqual([]);
    expect(findInDocument(editor.state.doc, "iki")[0]).toMatchObject({ from: 5, to: 8 });
  });
});

describe("tabloda seçilen hücreler", () => {
  const bold = (editor: Editor) => {
    const found: string[] = [];
    editor.state.doc.descendants((node) => {
      if (node.isText && node.marks.some((mark) => mark.type.name === "bold")) found.push(node.text!);
    });
    return found;
  };

  it("harf düzeni bütün seçili hücrelere uygulanır ve seçim kalır", () => {
    const { editor, lines } = openCells("bb", "ff");
    changeSelectedCase(editor, "upper");
    expect(lines()).toEqual(["önce", "aa", "BB", "CC", "dd", "EE", "FF", "gg", "hh", "ii"]);
    expect(editor.state.selection.ranges).toHaveLength(4);
  });

  it("biçim boyanır ve temizlenir, seçilmeyen hücreye dokunulmaz", () => {
    const { editor } = openCells("bb", "ee");
    applyFormat(editor, { marks: [schema.marks.bold!.create()], block: {}, level: null });
    expect(bold(editor)).toEqual(["bb", "ee"]);
    clearFormatting(editor);
    expect(bold(editor)).toEqual([]);
  });

  it("Noblerai seçili hücreleri belge sırasıyla alır ve yerine yazar", () => {
    // Aşağıdan yukarı sürüklenen seçimde aralıklar ters sırada gelir.
    const { editor, lines } = openCells("ee", "bb");
    const passage = markPassage(editor);
    expect(passage.lines.map((line) => line.text)).toEqual(["bb", "ee"]);
    expect(applyPassage(editor, passage, ["birinci", "ikinci"])).toBe(true);
    expect(lines()).toEqual(["önce", "aa", "birinci", "cc", "dd", "ikinci", "ff", "gg", "hh", "ii"]);
  });

  it("sayım ve hazır paragraf bütün hücreleri içerir", () => {
    const { editor } = openCells("aa", "ff");
    expect(selectionStats(editor.state)?.words).toBe(6);
    expect(copyBlocks(editor.state)?.childCount).toBe(6);
  });
});

describe("Noblerai'ye giden metin", () => {
  const source = "Müvekkilimiz Ahmet Yılmaz, 12345678901 kimlik numarasıyla 2024/123 sayılı dosyada TR33 0006 1005 1978 6457 8413 26 hesabına 12.500,00 TL yatırmıştır.\nAhmet Yılmaz ödemeyi 0532 123 45 67 numarasından bildirmiştir…";

  it("kişisel bilgileri gizler, sunucu denetiminden geçer ve aynen geri yazar", () => {
    const { texts, values } = hideDetails([source]);
    expect(texts[0]).not.toMatch(/Ahmet|Yılmaz|12345678901|2024\/123|0006|0532/);
    expect(texts[0]).toContain("12.500,00 TL");
    expect(texts[0]!.split("\n")).toHaveLength(2);
    expect(revealsDetails(source)).toBe(true);
    expect(revealsDetails(texts[0]!)).toBe(false);
    expect(restoreDetails(texts[0]!, values)).toBe(source);
  });

  it("aynı kişiye her yerde aynı etiketi verir ve yazı dışı öğeleri taşır", () => {
    const { texts, values } = hideDetails(["Ahmet Yılmaz geldi.\ue000Ali Can gitti.", "Ahmet Yılmaz kimdir?"]);
    const tag = /\[KİŞİ\d+\]/.exec(texts[1]!)![0];
    expect(texts[0]).toContain(tag);
    expect(texts[0]).toMatch(/\[İŞARET\d+\]/);
    expect(texts.map((item) => restoreDetails(item, values))).toEqual(["Ahmet Yılmaz geldi.\ue000Ali Can gitti.", "Ahmet Yılmaz kimdir?"]);
  });

  it("büyük harfli başlıkları ve satır sınırlarını korur", () => {
    const heading = "HUKUKİ NEDENLER\nAHMET YILMAZ\nDAVACI : Mehmet Demir";
    const { texts, values } = hideDetails([heading]);
    expect(texts[0]!.split("\n")).toHaveLength(3);
    expect(revealsDetails(texts[0]!)).toBe(false);
    expect(restoreDetails(texts[0]!, values)).toBe(heading);
  });

  it("yanıttaki biçim işaretlerini atar ve değişen sayıları bildirir", () => {
    expect(cleanAnswer("```\n## Başlık\n**Kira** ödenmedi.\n\n“Son” satır.\n```")).toEqual(["Başlık", "Kira ödenmedi.", "“Son” satır."]);
    expect(cleanAnswer("“Kira ödenmedi.”")).toEqual(["Kira ödenmedi."]);
    expect(passageWarnings("5 Mart 2024, 12.500,00 TL", "5 Mart 2025, 12.500,00 TL", new Map(), false)).toEqual(["Metinde olmayan sayı eklendi: 2025", "Şu sayılar çıktı: 2024"]);
    expect(passageWarnings("Ali Can geldi", "Geldi", new Map([["[KİŞİ1]", "Ali Can"]]), false)).toEqual(["Şu ifadeler çıktı: Ali Can"]);
    expect(passageWarnings("a", "a", new Map(), false)).toEqual([]);
  });
});

describe("önerinin belgeye yazılması", () => {
  it("yalnız değişen sözcükleri yazar, biçim ve satır sonu korunur", () => {
    const { editor } = open([p("Davalı ", text("kira bedelni", "bold"), { type: "hardBreak" }, "ödemedi")], "Davalı");
    const passage = markPassage(editor);
    expect(passage.lines[0]!.text).toBe("Davalı kira bedelni\ue000ödemedi");
    expect(applyPassage(editor, passage, ["Davalı kira bedelini\ue000ödememiştir"])).toBe(true);
    expect(editor.state.doc.toJSON().content[0].content).toEqual([text("Davalı "), text("kira bedelini", "bold"), { type: "hardBreak" }, text("ödememiştir")]);
    expect(editor.state.plugins).toHaveLength(0);
  });

  it("silinmesi önerilen söz yerinde kalır, sonrasındaki düzeltme kaymaz", () => {
    const { editor, lines } = open([p(text("eski ve uzun ", "suggestDelete"), "kira bedli ödenmedi")], "bedli");
    const passage = markPassage(editor);
    expect(applyPassage(editor, passage, [passage.lines[0]!.text.replace("bedli", "bedeli")])).toBe(true);
    expect(lines()).toEqual(["eski ve uzun kira bedeli ödenmedi"]);
  });

  it("yalnız seçili bölümü değiştirir", () => {
    const { editor, lines } = open([p("bir iki uc dort")], ["iki", "uc"]);
    const passage = markPassage(editor);
    expect(passage.lines.map((line) => line.text)).toEqual(["iki uc"]);
    applyPassage(editor, passage, ["iki üç"]);
    expect(lines()).toEqual(["bir iki üç dort"]);
  });

  it("satır sayısı değişince fazlasını siler veya ekler", () => {
    const less = open([p("a"), p("b"), p("c")], ["a", "b"]);
    applyPassage(less.editor, markPassage(less.editor), ["ab"]);
    expect(less.lines()).toEqual(["ab", "c"]);
    const more = open([list("a", "b")], "b");
    applyPassage(more.editor, markPassage(more.editor), ["b", "yeni"]);
    expect(more.lines()).toEqual(["a", "b", "yeni"]);
    expect(more.editor.state.doc.firstChild!.childCount).toBe(3);
    const item = open([list("a", "b"), p("c")], ["a", "b"]);
    applyPassage(item.editor, markPassage(item.editor), ["ab"]);
    expect(item.editor.state.doc.firstChild!.childCount).toBe(1);
    const cell = open([table(["x", "y"], ["a", "b"])], ["a", "b"]);
    applyPassage(cell.editor, markPassage(cell.editor), ["ab"]);
    cell.editor.state.doc.check();
    expect(cell.lines()).toEqual(["x", "y", "ab", ""]);
  });

  it("bilgiyi altına ekler, boş paragrafı doldurur", () => {
    const below = open([p("a"), p("b")], "a");
    expect(applyPassage(below.editor, markPassage(below.editor), ["yeni"], true)).toBe(true);
    expect(below.lines()).toEqual(["a", "yeni", "b"]);
    const empty = open([{ type: "paragraph" }]);
    expect(applyPassage(empty.editor, markPassage(empty.editor), ["yeni"], true)).toBe(true);
    expect(empty.lines()).toEqual(["yeni"]);
  });

  it("beklerken yazılan metinle birlikte kayar, bölüm değiştiyse dokunmaz", () => {
    const { editor, lines } = open([p("ust"), p("alt metn")], "alt");
    const passage = markPassage(editor);
    editor.view.dispatch(editor.state.tr.insertText("en ", 1));
    expect(textAround(editor, 100)).toBe("en ust");
    expect(applyPassage(editor, passage, ["alt metin"])).toBe(true);
    expect(lines()).toEqual(["en ust", "alt metin"]);
    const changed = open([p("alt metn")], "alt");
    const old = markPassage(changed.editor);
    changed.editor.view.dispatch(changed.editor.state.tr.insertText("X", 3));
    expect(applyPassage(changed.editor, old, ["alt metin"])).toBe(false);
  });
});

describe("hazır paragraflar", () => {
  it("biçimiyle kopyalar ve imleçteki paragrafın altına ekler", () => {
    const { editor } = open([p("a ", text("kalın", "bold"), " b")], ["kalın", " b"]);
    const copy = copyBlocks(editor.state)!.toJSON();
    const target = open([p("üst"), p("alt")], "üst");
    expect(insertBlocks(target.editor, copy)).toBe(true);
    expect(target.lines()).toEqual(["üst", "kalın b", "alt"]);
    expect(target.editor.state.selection.$from.parent.textContent).toBe("kalın b");
    expect(target.editor.state.doc.child(1).firstChild!.marks[0]!.type.name).toBe("bold");
    const inList = open([list("bir", "iki")], "bir");
    insertBlocks(inList.editor, copy);
    expect(inList.lines()).toEqual(["bir", "kalın b", "iki"]);
    expect(inList.editor.state.doc.firstChild!.childCount).toBe(3);
    // Kanun maddesi gibi alıntılar listenin numaralarını değiştirmez.
    const quoted = open([list("bir", "iki")], "bir");
    insertBlocks(quoted.editor, { type: "doc", content: [p("başlık"), p("fıkra")] }, true);
    expect(quoted.lines()).toEqual(["bir", "başlık", "fıkra", "iki"]);
    expect(quoted.editor.state.doc.firstChild!.childCount).toBe(2);
  });

  it("boş belgeye ve tablonun altına eklenir", () => {
    const empty = open([{ type: "paragraph" }]);
    insertBlocks(empty.editor, starterContent("yeni"));
    expect(empty.lines()).toEqual(["yeni"]);
    const cell = open([table(["x"], ["a"]), p("son")], "a");
    insertBlocks(cell.editor, { type: "doc", content: [table(["q"], ["w"])] });
    cell.editor.state.doc.check();
    expect(cell.lines()).toEqual(["x", "a", "q", "w", "son"]);
  });

  it("Türkçe harflerle aranır ve ad önerir", () => {
    const [first] = STARTER_PARAGRAPHS;
    const item = { name: first!.name, content: starterContent(first!.text) };
    expect(matches(item, "İLİŞKİN fazla")).toBe(true);
    expect(matches(item, "kira")).toBe(false);
    expect(suggestedName(item.content).length).toBeLessThanOrEqual(43);
  });
});

describe("ek listesi", () => {
  const doc = [p("Vekâletname (Ek-1) ve sözleşme (ek 2) sunulmuştur. Ek 1 ay süre. EK-12"), p(text("EKLER", "bold")), p("Ek-1: Vekâletname"), p("Ek-2: Sözleşme"), p("Saygılarımızla")];

  it("listeyi okur, sırayı değiştirince atıfları yeniler", () => {
    const { editor, lines } = open(doc);
    expect(findExhibits(editor.state.doc)!.exhibits).toEqual([{ name: "Vekâletname", was: 1 }, { name: "Sözleşme", was: 2 }]);
    writeExhibits(editor, [{ name: "İhtar", was: null }, { name: "Sözleşme", was: 2 }, { name: "Vekâletname", was: 1 }]);
    expect(lines()).toEqual(["Vekâletname (Ek-3) ve sözleşme (ek 2) sunulmuştur. Ek 1 ay süre. EK-12", "EKLER", "Ek-1: İhtar", "Ek-2: Sözleşme", "Ek-3: Vekâletname", "Saygılarımızla"]);
    expect(missingExhibits(editor.state.doc, 3)).toEqual([12]);
  });

  it("çıkarılan ekin atfını bildirir, liste yoksa sona yazar", () => {
    const { editor } = open(doc);
    expect(writeExhibits(editor, [{ name: "Sözleşme", was: 2 }])).toEqual({ removedReferences: [1] });
    const none = open([p("metin")]);
    writeExhibits(none.editor, [{ name: "Fatura", was: null }]);
    expect(none.lines()).toEqual(["metin", "", "EKLER", "Ek-1: Fatura"]);
    writeExhibits(none.editor, []);
    expect(none.lines()).toEqual(["metin", "", "EKLER"]);
  });

  it("şablondaki numaralı listeyi ek satırlarına çevirir", () => {
    const { editor, lines } = open([p("EKLER :"), list("Vekâletname", "Dekont"), p("imza")]);
    const { exhibits } = findExhibits(editor.state.doc)!;
    writeExhibits(editor, exhibits);
    expect(lines()).toEqual(["EKLER :", "Ek-1: Vekâletname", "Ek-2: Dekont", "imza"]);
  });
});

describe("tablo işlemleri", () => {
  const rows = [["Kalem", "Tutar", "Oran"], ["Şubat", "1.250,50 TL", "%10"], ["Çatı", "900,00 TL", "%5"], ["Ocak", "10.000,00 TL", "%7"]];
  const cells = (lines: string[]) => Array.from({ length: lines.length / 3 }, (_, index) => lines.slice(index * 3, index * 3 + 3));

  it("sayıya ve Türkçe alfabeye göre sıralar, toplam satırı sonda kalır", () => {
    const { editor, lines } = open([table(...rows)], "900,00");
    expect(addTotalRow(editor)).toBe("done");
    expect(cells(lines()).at(-1)).toEqual(["TOPLAM", "12.150,50 TL", ""]);
    expect(sortTable(editor)).toBe("done");
    expect(cells(lines()).map(([name]) => name)).toEqual(["Kalem", "Çatı", "Şubat", "Ocak", "TOPLAM"]);
    expect(addTotalRow(editor)).toBe("done");
    expect(cells(lines())).toHaveLength(5);
    const names = open([table(...rows)], "Şubat");
    sortTable(names.editor);
    expect(cells(names.lines()).map(([name]) => name)).toEqual(["Kalem", "Çatı", "Ocak", "Şubat"]);
    sortTable(names.editor, true);
    names.editor.state.doc.check();
  });

  it("sayı olmayan tabloya toplam yazmaz", () => {
    const { editor } = open([table(["a", "b"], ["x", "y"])], "y");
    expect(addTotalRow(editor)).toBe("nothing");
    expect([parseTurkishNumber("1.234,5 ₺"), parseTurkishNumber("12.03.2024"), parseTurkishNumber("1,234.50")]).toEqual([1234.5, null, null]);
  });
});

describe("Excel okuma", () => {
  it("tarih, para ve yüzde biçimlerini Türkçe yazar", () => {
    const format = (value: number, code?: string, id = 164) => formatNumber(value, readNumberFormat(id, code));
    expect(format(45356, undefined, 14)).toBe("05.03.2024");
    expect(format(45356, "dd/mm/yyyy")).toBe("05.03.2024");
    expect(format(1234.5, '#,##0.00\\ "TL"')).toBe("1.234,50 TL");
    expect(format(-1234.5, '#,##0.00\\ [$₺-41F];[Red]-#,##0.00\\ [$₺-41F]')).toBe("-1.234,50 ₺");
    expect(format(1234.5, "[$₺-41F]#,##0.00")).toBe("₺1.234,50");
    expect(format(0.18, undefined, 9)).toBe("%18");
    expect(format(0.1 + 0.2, undefined, 0)).toBe("0,3");
    expect(format(45356.5, "dd.mm.yyyy hh:mm")).toBe("05.03.2024 12:00");
    expect(format(0.75, undefined, 20)).toBe("18:00");
    expect(format(12345678901, undefined, 0)).toBe("12345678901");
  });

  it("çalışma kitabını okur ve tabloya çevirir", async () => {
    const zip = new JSZip();
    zip.file("xl/workbook.xml", '<?xml version="1.0"?><workbook xmlns:r="x"><sheets><sheet name="Gizli" sheetId="1" state="hidden" r:id="rId1"/><sheet name="Alacak" sheetId="2" r:id="rId2"/></sheets></workbook>');
    zip.file("xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>');
    zip.file("xl/sharedStrings.xml", "<sst><si><t>Dönem</t></si><si><r><t>Kira </t></r><r><t>bedeli</t></r><rPh><t>x</t></rPh></si></sst>");
    zip.file("xl/styles.xml", '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;TL&quot;"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/></cellXfs></styleSheet>');
    zip.file("xl/worksheets/sheet1.xml", "<worksheet><sheetData/></worksheet>");
    zip.file("xl/worksheets/sheet2.xml", '<worksheet><sheetData><row r="2"><c r="B2" t="s"><v>0</v></c><c r="C2" t="s"><v>1</v></c></row><row r="3"><c r="B3" s="1"><v>45356</v></c><c r="C3" s="2"><f>1+1</f><v>12500</v></c></row></sheetData></worksheet>');
    const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
    const [sheet, ...rest] = await readSpreadsheet("a.xlsx", bytes);
    expect(rest).toHaveLength(0);
    const range = usedRange(sheet!)!;
    expect(rangeName(range)).toBe("B2:C3");
    expect(parseRange("c3:b2")).toEqual(range);
    expect(cellsIn(sheet!, range).map((row) => row.map((cell) => cell.text))).toEqual([["Dönem", "Kira bedeli"], ["05.03.2024", "12.500,00 TL"]]);
    const { editor } = open([{ type: "paragraph" }]);
    insertBlocks(editor, { type: "doc", content: [toTable(cellsIn(sheet!, range), true)] });
    editor.state.doc.check();
    expect(editor.state.doc.firstChild!.type.name).toBe("table");
  });

  it("CSV'yi ve Türkçe Windows harflerini okur, eski biçimi açıkça reddeder", async () => {
    expect(readCsv('Ad;Tutar\r\n"A; ""B""";1.250,00\r\n')[1]).toEqual([{ text: 'A; "B"', numeric: false }, { text: "1.250,00", numeric: true }]);
    const [sheet] = await readSpreadsheet("a.csv", new Uint8Array([0xde, 0x65, 0x68, 0x69, 0x72, 0x3b, 0xdd, 0x6c]));
    expect(sheet!.rows[0]!.map((cell) => cell.text)).toEqual(["Şehir", "İl"]);
    await expect(readSpreadsheet("a.xls", new Uint8Array(4))).rejects.toThrow("eski Excel");
    await expect(readSpreadsheet("a.xlsx", new Uint8Array(40))).rejects.toThrow("açılamadı");
  });
});
