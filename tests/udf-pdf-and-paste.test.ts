import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { cleanBlockStyle, cleanListStyle, cleanInlineStyle } from "@/apps/web/lib/editor/clipboard";
import { isUdfFileName, sanitizeBaseName, stripUdfExtension } from "@/apps/web/lib/editor/udf";
import { importUdfArchive } from "@/apps/web/lib/editor/udf/importUdf";
import { applyLetterhead, buildLetterhead } from "@/apps/web/lib/editor/udf/letterhead";
import { mapEditorJsonToDocModel } from "@/apps/web/lib/editor/udf/mapEditorToDocModel";
import { createUdfPdfDocument, estimateBlocksHeightPt, formatPageNumber, keepLeadingSpaces, layoutTable, loadHeaderFonts } from "@/apps/web/lib/editor/udf/renderPdf";
import { uyapContentXml, zipLikeUyap } from "./fixtures/uyap-udf";

describe("UDF'den PDF'e çevirme", () => {
  it("antetli, tablolu ve sekmeli belgeden PDF üretir", async () => {
    const { docModel } = await importUdfArchive(zipLikeUyap({ "content.xml": uyapContentXml().xml }));
    const pdf = await renderToBuffer(createUdfPdfDocument(docModel, "Örnek", path.resolve("public/fonts")));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.toString("latin1")).toContain("LiberationSerif");
  }, 30_000);

  it("aşağı doğru birleşen hücrenin yanındaki hücreyi kendi sütununda tutar", () => {
    const cell = (rowSpan = 1) => ({ kind: "tableCell" as const, colSpan: 1, rowSpan, paragraphs: [] });
    const { rows, columnCount } = layoutTable({
      kind: "table",
      border: "single",
      rows: [{ kind: "tableRow", cells: [cell(2), cell()] }, { kind: "tableRow", cells: [cell()] }],
    });
    expect(columnCount).toBe(2);
    expect(rows[1]?.map((slot) => [slot.column, Boolean(slot.cell)])).toEqual([[0, false], [1, true]]);
    expect(rows[0]?.map((slot) => slot.continues)).toEqual([true, false]);
  });

  it("çok satırlı altbilgi için yer ayırır", () => {
    const line = { kind: "paragraph" as const, alignment: "left" as const, inlines: [{ kind: "text" as const, text: "satır", style: {} }], preserveEmpty: false, sourceNodeType: "test" };
    expect(estimateBlocksHeightPt(Array.from({ length: 8 }, () => line), 450)).toBeCloseTo(8 * 12 * 1.15);
    expect(estimateBlocksHeightPt([{ ...line, inlines: [{ kind: "text", text: "uzun metin ".repeat(20), style: {} }] }], 450)).toBeGreaterThan(2 * 12);
  });

  it("₺ işaretini ve ayrık yazılmış Türkçe harfleri doğru yazı tipiyle yazar", async () => {
    const styles = [[], [{ type: "bold" }], [{ type: "italic" }], [{ type: "bold" }, { type: "italic" }]];
    const model = mapEditorJsonToDocModel({
      type: "doc",
      content: styles.map((marks) => ({ type: "paragraph", content: [{ type: "text", text: "₺1.250 Şükrü Güneş ☐".normalize("NFD"), marks }] })),
    });
    expect(JSON.stringify(model.blocks)).toContain("₺1.250 Şükrü Güneş ☐".normalize("NFC"));
    const pdf = (await renderToBuffer(createUdfPdfDocument(model, "Örnek", path.resolve("public/fonts")))).toString("latin1");
    expect(pdf).toContain("DejaVuSans");
    expect(pdf).not.toContain("Helvetica");
  }, 30_000);

  it("kalın yazı yalnızca antetteyse de Türkçe harfli yazı tipini gömer", async () => {
    const letterhead = buildLetterhead({ officeName: "İĞŞ", details: "", alignment: "center", logo: null, firstPageOnly: false, footerText: "", numbering: "none" });
    const model = mapEditorJsonToDocModel(applyLetterhead({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "metin" }] }] }, letterhead));
    const fonts = path.resolve("public/fonts");
    await loadHeaderFonts(model, fonts);
    const pdf = (await renderToBuffer(createUdfPdfDocument(model, "Örnek", fonts))).toString("latin1");
    expect(pdf).toContain("LiberationSerif-Bold");
    expect(pdf).not.toContain("Helvetica");
  }, 30_000);

  it("çift boşlukta ve sözcük ortasında değişen biçimde satır sonuna tire eklemez", async () => {
    const words = Array.from({ length: 60 }, (_, index) => [
      { type: "text", text: `Sürücü${index}`, marks: [{ type: "bold" }] },
      { type: "text", text: "'nün  kusuru  " },
    ]).flat();
    const model = mapEditorJsonToDocModel({ type: "doc", content: [{ type: "paragraph", attrs: { textAlign: "justify" }, content: words }] });
    const data = new Uint8Array(await renderToBuffer(createUdfPdfDocument(model, "Örnek", path.resolve("public/fonts"))));
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const page = await (await getDocument({ data, verbosity: 0 }).promise).getPage(1);
    const text = (await page.getTextContent()).items.map((item) => ("str" in item ? item.str : "")).join("");
    expect(text).toContain("Sürücü59");
    expect(text).not.toContain("-");
  }, 30_000);

  it("satır başındaki boşlukları korur, aradakilere dokunmaz", () => {
    const text = (value: string) => ({ kind: "text" as const, text: value, style: {} });
    const kept = keepLeadingSpaces([text("   "), text("  BİLİRKİŞİ  RAPORU"), { kind: "lineBreak" }, text(" alt"), text(" satır")]);
    expect(kept.map((inline) => (inline.kind === "text" ? inline.text : "|"))).toEqual(["\u00a0\u00a0 ", "\u00a0 BİLİRKİŞİ  RAPORU", "|", "\u00a0alt", " satır"]);
  });

  it("sayfa numarasını UDF'deki gibi yazar", () => {
    expect(formatPageNumber({ "pageNumber-spec": "BSP32_40", "pageNumber-foreStr": "" }, 1, 2)).toBe("1");
    expect(formatPageNumber({ "pageNumber-spec": "BSP32_2088", "pageNumber-seperator": "/" }, 1, 2)).toBe("1/2");
  });
});

describe("dışarıdan yapıştırma", () => {
  it("hizalamayı ve vurguyu korur, Word'e özgü stilleri atar", () => {
    const block = cleanBlockStyle({ "text-align": "justify", "mso-pagination": "none", position: "absolute" });
    expect(block["text-align"]).toBe("justify");
    expect(block).not.toHaveProperty("mso-pagination");
    expect(block).not.toHaveProperty("position");
    const inline = cleanInlineStyle({ "font-weight": "bold", "mso-fareast-language": "TR" });
    expect(inline["font-weight"]).toBe("bold");
    expect(inline).not.toHaveProperty("mso-fareast-language");
  });
});

describe("UDF dosya adları", () => {
  it("Türkçe harfleri korur ve çift uzantıyı tanır", () => {
    expect(sanitizeBaseName("İtiraz dilekçesi")).toContain("İtiraz");
    expect(sanitizeBaseName("İtiraz dilekçesi".normalize("NFD"))).toBe("İtiraz-dilekçesi".normalize("NFC"));
    expect(isUdfFileName("dilekce.udf.zip")).toBe(true);
    expect(isUdfFileName("arsiv.zip")).toBe(false);
    expect(stripUdfExtension("dilekce.UDF")).toBe("dilekce");
    expect(stripUdfExtension("dilekce.udf.zip")).toBe("dilekce");
  });

  it("yapıştırılan listenin harfli ve Roma rakamlı numarasını korur", () => {
    expect(cleanListStyle("lower-roman")).toEqual({ "list-style-type": "lower-roman" });
    expect(cleanListStyle(undefined, "A")).toEqual({ "list-style-type": "upper-alpha" });
    expect(cleanListStyle(undefined, null, "lower-latin")).toEqual({ "list-style-type": "lower-alpha" });
    expect(cleanListStyle("decimal", "a")).toEqual({});
    expect(cleanListStyle("url(x)")).toEqual({});
  });
});
