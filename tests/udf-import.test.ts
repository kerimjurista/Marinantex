import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { exportUdfFromEditorJson } from "@/apps/web/lib/editor/udf/exportUdf";
import { docModelToEditorJson, importUdfArchive } from "@/apps/web/lib/editor/udf/importUdf";
import {
  docModelToPlainText,
  mapEditorJsonToDocModel,
} from "@/apps/web/lib/editor/udf/mapEditorToDocModel";
import { readStoredZipEntryMap } from "@/apps/web/lib/editor/udf/readZip";
import { buildZipArchive } from "@/apps/web/lib/editor/udf/zip";
import type { DocModel } from "@/apps/web/lib/editor/udf/types";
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

  it("sayfa sonunu ve görsel boyutunu yazar, açınca aynısını okur", async () => {
    // 2x1 piksellik PNG başlığı; boyut yalnızca başlıktan okunur.
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000020000000108060000", "hex").toString("base64");
    const saved = exportUdfFromEditorJson({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Birinci sayfa" }] },
        { type: "horizontalRule" },
        { type: "image", attrs: { src: `data:image/png;base64,${png}`, widthPt: 120, heightPt: 60, widthPercent: 100 } },
        { type: "image", attrs: { src: `data:image/png;base64,${png}`, widthPt: 120, heightPt: 60, widthPercent: 50 } },
      ],
    });
    expect(saved.warnings).toEqual([]);
    expect(saved.contentXml).toMatch(/<page-break><paragraph [^>]*><content startOffset="14" length="1" \/><\/paragraph><\/page-break>/);
    expect(saved.contentXml).toContain('width="120" height="60"');

    const { docModel } = await importUdfArchive(saved.archive);
    expect(docModel.blocks.map((block) => block.kind)).toEqual(["paragraph", "pageBreak", "image", "image"]);
    expect(docModel.blocks[2]).toMatchObject({ widthPt: 120, heightPt: 60 });
    // Normal kenar boşluğunda metin genişliği 453,53 puntodur.
    const half = docModel.blocks[3] as { widthPt: number; heightPt: number };
    expect(half.widthPt).toBeCloseTo(226.8, 0);
    expect(half.widthPt / half.heightPt).toBeCloseTo(2, 1);
  });

  it("boyutu yazılmamış görselin her pikselini bir punto sayar", async () => {
    const png = Buffer.from("89504e470d0a1a0a0000000d494844520000005e0000001d08060000", "hex").toString("base64");
    const contentXml = `<template format_id="1.8"><content><![CDATA[Ad¸\n\n]]></content><elements><paragraph><content startOffset="0" length="2" /><image imageData="${png}" startOffset="2" length="1" /><content startOffset="3" length="1" /></paragraph></elements></template>`;
    const imported = await importUdfArchive(zipLikeUyap({ "content.xml": contentXml }));
    expect(imported.docModel.blocks[0]).toMatchObject({
      inlines: [{ kind: "text", text: "Ad" }, { kind: "image", widthPt: 94, heightPt: 29 }],
    });
    expect(imported.parserWarnings).toEqual([]);
  });

  it("yazının yanındaki ve tablo hücresindeki görseli yerinde korur", async () => {
    const png = Buffer.from("89504e470d0a1a0a0000000d494844520000005e0000001d08060000", "hex").toString("base64");
    const src = `data:image/png;base64,${png}`;
    const saved = exportUdfFromEditorJson({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Ad " }, { type: "inlineImage", attrs: { src, widthPt: 40, heightPt: 20 } }, { type: "text", text: " Soyad" }] },
        { type: "table", content: [{ type: "tableRow", content: [
          { type: "tableCell", content: [{ type: "image", attrs: { src, widthPt: 300, heightPt: 150, align: "center" } }] },
          { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "İmza" }] }] },
        ] }] },
      ],
    });
    expect(saved.validation.ok).toBe(true);
    expect(saved.warnings).toEqual([]);

    const { docModel, editorJson } = await importUdfArchive(saved.archive);
    expect(docModel.blocks[0]).toMatchObject({
      inlines: [{ text: "Ad " }, { kind: "image", widthPt: 40, heightPt: 20 }, { text: " Soyad" }],
    });
    const cell = docModel.blocks[1]?.kind === "table" ? docModel.blocks[1].rows[0]?.cells[0] : undefined;
    // Hücreden geniş görsel hücreye sığacak kadar küçülür.
    const image = cell?.paragraphs[0]?.inlines[0];
    expect(image?.kind === "image" && image.widthPt).toBeCloseTo(218.8, 0);
    expect(cell?.paragraphs[0]?.alignment).toBe("center");
    expect(JSON.stringify(editorJson)).toContain('"type":"inlineImage"');
  });
});

describe("Birleştirilmiş hücreli tablo", () => {
  const cell = (text: string, colSpan = 1, rowSpan = 1) => ({
    kind: "tableCell" as const, colSpan, rowSpan,
    paragraphs: [{ kind: "paragraph" as const, alignment: "left" as const, inlines: [{ kind: "text" as const, text, style: {} }] }],
  });

  it("sütun genişliklerini korur", () => {
    const editorJson = docModelToEditorJson({
      schemaVersion: 1,
      warnings: [],
      blocks: [{
        kind: "table", border: "single", columnWidths: [120, 180, 300],
        rows: [
          { kind: "tableRow", cells: [cell("Başlık", 3)] },
          { kind: "tableRow", cells: [cell("A", 1, 2), cell("B"), cell("C")] },
          { kind: "tableRow", cells: [cell("D"), cell("E")] },
        ],
      }],
    } as unknown as DocModel);
    const widths = editorJson.content?.[0]?.content?.map((row) => row.content?.map((item) => item.attrs?.colwidth));
    expect(widths).toEqual([[[120, 180, 300]], [[120], [180], [300]], [[180], [300]]]);
    expect(mapEditorJsonToDocModel(editorJson).blocks[0]).toMatchObject({ columnWidths: [120, 180, 300] });
  });

  it("yatay ve dar kenarlı sayfa varsayılana alınınca yeni ayarı yazar, dokunulmayan ayarı korur", async () => {
    const landscape = uyapContentXml().xml.replace('leftMargin="50.5"', 'leftMargin="36.0"').replace('paperOrientation="1"', 'paperOrientation="0"');
    const { editorJson } = await importUdfArchive(zipLikeUyap({ "content.xml": landscape }));
    const pageFormat = (content: JSONContent) => /<pageFormat [^>]*>/.exec(exportUdfFromEditorJson(content).contentXml)?.[0];
    expect(pageFormat(editorJson)).toContain('paperOrientation="0"');
    // Editör, bütün ayarlar varsayılansa pageMeta alanını null yapar.
    const reset = pageFormat({ ...editorJson, pageMeta: null } as JSONContent);
    expect(reset).toContain('paperOrientation="1"');
    expect(reset).not.toContain('leftMargin="36.0"');
    const { pageMeta: _unknown, ...withoutMeta } = editorJson as JSONContent & { pageMeta?: unknown };
    expect(pageFormat(withoutMeta)).toContain('paperOrientation="0"');
  });
});
