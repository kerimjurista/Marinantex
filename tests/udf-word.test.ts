import { Packer } from "docx";
import { describe, expect, it } from "vitest";
import { importDocxArchive } from "@/apps/web/lib/editor/docx/readDocx";
import type { DocModel, ParagraphNode } from "@/apps/web/lib/editor/udf/types";
import { createWordDocument } from "@/lib/udf/word";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const line = (text: string, extra: Partial<ParagraphNode> = {}): ParagraphNode => ({
  kind: "paragraph",
  alignment: "justify",
  inlines: text ? [{ kind: "text", text, style: {} }] : [],
  preserveEmpty: true,
  sourceNodeType: "paragraph",
  ...extra,
});
const numbered = (value: number, text: string): ParagraphNode =>
  line("", {
    inlines: [{ kind: "text", text: `${value}. `, style: {} }, { kind: "text", text, style: {} }],
    indentLeft: 33,
    firstLineIndent: -18,
    list: { kind: "number", value, attrs: { NumberType: "NUMBER_TYPE_NUMBER_DOT", LeftIndent: "25.0" } },
  });
const roundTrip = async (model: DocModel) => importDocxArchive(new Uint8Array(await Packer.toBuffer(createWordDocument(model, "Deneme"))));

describe("Word olarak indirme", () => {
  it("biçimi, listeyi, tabloyu, görseli, anteti ve sayfa sonunu korur", async () => {
    const { docModel, warnings } = await roundTrip({
      schemaVersion: 1,
      warnings: [],
      page: { orientation: "landscape", marginPreset: "normal", headerText: "ÖRNEK BÜRO", footerText: "", showPageNumbers: true },
      blocks: [
        line("", { alignment: "center", inlines: [{ kind: "text", text: "İŞ MAHKEMESİNE\u000b", style: { bold: true, underline: true, color: "#ff0000", fontSize: 18.67 } }] }),
        line("Girintili", { firstLineIndent: 48, lineHeight: 1.5 }),
        numbered(3, "Üçüncü"),
        line("Ara açıklama"),
        numbered(4, "Dördüncü"),
        numbered(1, "Yeni liste"),
        line("", { inlines: [{ kind: "text", text: "Kaşe ", style: {} }, { kind: "image", mime: "image/png", base64: PNG, widthPt: 72, heightPt: 36 }] }),
        {
          kind: "table",
          border: "single",
          columnWidths: [1, 3],
          rows: [
            { kind: "tableRow", cells: [{ kind: "tableCell", colSpan: 1, rowSpan: 2, paragraphs: [line("Taraf")] }, { kind: "tableCell", colSpan: 1, rowSpan: 1, paragraphs: [line("Davacı")] }] },
            { kind: "tableRow", cells: [{ kind: "tableCell", colSpan: 1, rowSpan: 1, paragraphs: [line("Davalı")] }] },
          ],
        },
        { kind: "pageBreak" },
        line("İkinci sayfa"),
      ],
    });
    expect(warnings).toEqual([]);
    expect(docModel.page).toMatchObject({ orientation: "landscape", headerText: "ÖRNEK BÜRO", showPageNumbers: true });
    expect(docModel.blocks.map((block) => block.kind)).toEqual([
      "paragraph", "paragraph", "paragraph", "paragraph", "paragraph", "paragraph", "paragraph", "table", "pageBreak", "paragraph",
    ]);
    const [title, body, third, , fourth, first, stamp, table] = docModel.blocks;
    expect(title).toMatchObject({ alignment: "center", inlines: [{ text: "İŞ MAHKEMESİNE", style: { bold: true, underline: true, color: "#ff0000", fontSize: 18.67 } }] });
    expect(body).toMatchObject({ alignment: "justify", firstLineIndent: 48, lineHeight: 1.5 });
    expect([third, fourth, first].map((block) => (block as ParagraphNode).list?.value)).toEqual([3, 4, 1]);
    expect(stamp).toMatchObject({ inlines: [{ text: "Kaşe " }, { kind: "image", widthPt: 72, heightPt: 36 }] });
    expect(table).toMatchObject({ border: "single", rows: [{ cells: [{ rowSpan: 2 }, {}] }, { cells: [{}] }] });
  });

  it("boş belgeden ve yalnız tablodan açılan dosya üretir", async () => {
    expect((await roundTrip({ schemaVersion: 1, warnings: [], blocks: [] })).docModel.blocks.length).toBeLessThanOrEqual(1);
    const cell = { kind: "tableCell" as const, colSpan: 1, rowSpan: 1, paragraphs: [] };
    const table = { kind: "table" as const, border: "none" as const, rows: [{ kind: "tableRow" as const, cells: [cell] }] };
    const { docModel } = await roundTrip({ schemaVersion: 1, warnings: [], blocks: [table, table] });
    expect(docModel.blocks.filter((block) => block.kind === "table")).toHaveLength(2);
  });
});
