import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { exportUdfFromEditorJson } from "@/apps/web/lib/editor/udf/exportUdf";
import { importUdfArchive } from "@/apps/web/lib/editor/udf/importUdf";
import {
  docModelToPlainText,
  mapEditorJsonToDocModel,
} from "@/apps/web/lib/editor/udf/mapEditorToDocModel";
import { readStoredZipEntryMap } from "@/apps/web/lib/editor/udf/readZip";
import { buildZipArchive } from "@/apps/web/lib/editor/udf/zip";
import { firstChild, parseXml } from "@/apps/web/lib/editor/udf/xmlParser";
import { renderUyapCompatibleHtml } from "@/apps/web/lib/editor/clipboard/renderUyapCompatibleHtml";
import { uyapContentXml, zipLikeUyap } from "./fixtures/uyap-udf";

describe("UDF import adapter", () => {
  it("imports exported archive and reconstructs editor JSON", async () => {
    const input: JSONContent = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { textAlign: "center" },
          content: [{ type: "text", text: "Satir-1\tKolon-2" }],
        },
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "Hucre-1" }] }],
                },
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "Hucre-2" }] }],
                },
              ],
            },
          ],
        },
      ],
    };

    const exported = exportUdfFromEditorJson(input);
    const imported = await importUdfArchive(exported.archive);

    expect(imported.sourceEntry).toBe("content.xml");
    expect(imported.editorJson.type).toBe("doc");
    expect(imported.parserWarnings).toHaveLength(0);

    const originalText = docModelToPlainText(mapEditorJsonToDocModel(input));
    const importedText = docModelToPlainText(mapEditorJsonToDocModel(imported.editorJson));
    expect(importedText).toBe(originalText);
  });

  it("falls back to document.xml when content.xml is absent", async () => {
    const input: JSONContent = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Fallback test" }] }],
    };

    const exported = exportUdfFromEditorJson(input);
    const entryMap = readStoredZipEntryMap(exported.archive);
    const fallbackArchive = buildZipArchive([
      { name: "document.xml", data: entryMap["content.xml"] ?? new Uint8Array() },
      { name: "manifest.json", data: "{}" },
      { name: "warnings.txt", data: "No warnings." },
    ]);

    const imported = await importUdfArchive(fallbackArchive);
    expect(imported.sourceEntry).toBe("document.xml");
    expect(imported.editorJson.type).toBe("doc");
  });

  it("returns parser warnings for malformed references but still produces a document", async () => {
    const malformedXml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<udfContent schemaVersion="1">',
      "<contentBuffer>abc</contentBuffer>",
      "<body>",
      '  <paragraph alignment="left" source="paragraph">',
      '    <text startOffset="99" length="5" />',
      "  </paragraph>",
      "</body>",
      "<warnings />",
      "</udfContent>",
    ].join("\n");

    const archive = buildZipArchive([
      { name: "content.xml", data: malformedXml },
      { name: "manifest.json", data: "{}" },
      { name: "warnings.txt", data: "No warnings." },
    ]);

    const imported = await importUdfArchive(archive);
    expect(imported.editorJson.type).toBe("doc");
    expect(imported.parserWarnings.length).toBeGreaterThan(0);
  });

  it("still opens files downloaded from earlier versions of the app", async () => {
    const legacyXml = [
      '<udfContent schemaVersion="1">',
      "<contentBuffer>Eski belge</contentBuffer>",
      '<body><paragraph alignment="center" source="paragraph"><text startOffset="0" length="10" bold="1" /></paragraph></body>',
      "<warnings />",
      "</udfContent>",
    ].join("");
    const imported = await importUdfArchive(buildZipArchive([{ name: "content.xml", data: legacyXml }]));
    expect(imported.editorJson.content?.[0]).toMatchObject({
      attrs: { textAlign: "center" },
      content: [{ text: "Eski belge", marks: [{ type: "bold" }] }],
    });
  });
});

describe("UYAP dosya yapısı", () => {
  const { xml, text } = uyapContentXml();
  const bodyText = (contentXml: string) =>
    firstChild(firstChild(parseXml(contentXml), "template")!, "content")!.cdata;

  it("sıkıştırılmış dosyayı biçimiyle açar", async () => {
    const imported = await importUdfArchive(zipLikeUyap({ "content.xml": xml }));
    const [title, party, first, second, table, closing] = imported.docModel.blocks;

    expect(imported.signed).toBe(false);
    expect(title).toMatchObject({ alignment: "center", spaceAfter: 8, inlines: [{ text: "ÖRNEK MAHKEMESİ’NE", style: { bold: true } }] });
    expect(party).toMatchObject({ alignment: "justify", inlines: [{ text: "DAVACI" }, { kind: "tab" }, { text: ": Deneme <Kişi> & Ortağı", style: { color: "#ff0000" } }] });
    expect((party as { firstLineIndent: number }).firstLineIndent).toBeCloseTo((-85 * 4) / 3, 1);
    expect(docModelToPlainText({ ...imported.docModel, blocks: [first!, second!] })).toMatch(/1\) Birinci talep\s+2\) İkinci talep/);
    expect(table).toMatchObject({ kind: "table", rows: [{ cells: [{ paragraphs: [{ inlines: [{ text: "Kalem" }] }] }, { paragraphs: [{ inlines: [{ text: "Tutar" }] }] }] }] });
    expect(closing).toMatchObject({ alignment: "right", lineHeight: 1.5 });
    expect(imported.docModel.page).toMatchObject({ headerText: "ÖRNEK HUKUK BÜROSU", footerText: "Örnek altbilgi", showPageNumbers: true });
  });

  it("açıp kaydedince metni, anteti ve kenar boşluklarını korur", async () => {
    const imported = await importUdfArchive(zipLikeUyap({ "content.xml": xml }));
    const saved = exportUdfFromEditorJson(imported.editorJson);

    expect(saved.validation).toEqual({ ok: true, issues: [] });
    expect(bodyText(saved.contentXml)?.replace(/\d\) /g, "")).toBe(text);
    expect(saved.contentXml).toContain('leftMargin="50.5"');
    expect(saved.contentXml).toMatch(/<header [^>]*startPage="1"/);
    expect(saved.contentXml).toContain('pageNumber-spec="BSP32_40"');

    const reopened = await importUdfArchive(saved.archive);
    expect(reopened.docModel.blocks).toEqual(imported.docModel.blocks);
    expect(reopened.docModel.source?.header?.blocks).toEqual(imported.docModel.source?.header?.blocks);
  });

  it("imzayı fark eder ve kaydedilen kopyaya taşımaz", async () => {
    const imported = await importUdfArchive(zipLikeUyap({ "content.xml": xml, "sign.sgn": "deneme" }));
    expect(imported.signed).toBe(true);
    expect((await importUdfArchive(exportUdfFromEditorJson(imported.editorJson).archive)).signed).toBe(false);
  });

  it("dosyadaki HTML benzeri değerleri etkisiz bırakır", async () => {
    const hostile = xml.replace('family="Times New Roman"', 'family="x&quot;&gt;&lt;img src=x onerror=alert(1)&gt;"');
    const imported = await importUdfArchive(zipLikeUyap({ "content.xml": hostile }));
    const html = renderUyapCompatibleHtml(imported.docModel);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;Kişi&gt;");
  });

  it("UDF olmayan veya bozuk dosyayı açıklayarak reddeder", async () => {
    await expect(importUdfArchive(new TextEncoder().encode("düz metin"))).rejects.toThrow();
    await expect(importUdfArchive(zipLikeUyap({ "content.xml": "<baska />" }))).rejects.toThrow("yapısı tanınmadı");
    await expect(importUdfArchive(zipLikeUyap({ "baska.xml": xml }))).rejects.toThrow("UDF içeriği bulunamadı");
  });
});
