import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { cleanBlockStyle, cleanInlineStyle } from "@/apps/web/lib/editor/clipboard";
import { isUdfFileName, sanitizeBaseName, stripUdfExtension } from "@/apps/web/lib/editor/udf";
import { importUdfArchive } from "@/apps/web/lib/editor/udf/importUdf";
import { createUdfPdfDocument, formatPageNumber } from "@/apps/web/lib/editor/udf/renderPdf";
import { uyapContentXml, zipLikeUyap } from "./fixtures/uyap-udf";

describe("UDF'den PDF'e çevirme", () => {
  it("antetli, tablolu ve sekmeli belgeden PDF üretir", async () => {
    const { docModel } = await importUdfArchive(zipLikeUyap({ "content.xml": uyapContentXml().xml }));
    const pdf = await renderToBuffer(createUdfPdfDocument(docModel, "Örnek", path.resolve("public/fonts")));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.toString("latin1")).toContain("LiberationSerif");
  }, 30_000);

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
    expect(isUdfFileName("dilekce.udf.zip")).toBe(true);
    expect(isUdfFileName("arsiv.zip")).toBe(false);
    expect(stripUdfExtension("dilekce.UDF")).toBe("dilekce");
    expect(stripUdfExtension("dilekce.udf.zip")).toBe("dilekce");
  });
});
