import { describe, expect, it } from "vitest";
import { importDocxArchive } from "@/apps/web/lib/editor/docx/readDocx";
import { exportUdfFromEditorJson, importUdfArchive, mapEditorJsonToDocModel } from "@/apps/web/lib/editor/udf";
import { createWordFile } from "@/lib/udf/word";
import { zipLikeUyap } from "./fixtures/uyap-udf";

function template(paragraphs: Array<[attrs: string, text: string]>): Record<string, string> {
  let text = "";
  const elements = paragraphs.map(([attrs, value]) => {
    const startOffset = text.length;
    text += `${value}\n`;
    return `<paragraph ${attrs}><content startOffset="${startOffset}" length="${value.length + 1}" /></paragraph>`;
  });
  return {
    "content.xml": `<?xml version="1.0" encoding="UTF-8" ?><template format_id="1.8"><content><![CDATA[${text}]]></content><elements resolver="hvl-default">${elements.join("")}</elements></template>`,
  };
}

const NUMBERED =
  'Alignment="3" LeftIndent="25.0" Hanging="26.5" Numbered="true" NumberType="NUMBER_TYPE_NUMBER_PARANTHESE" ListLevel="1" ListId="7"';
const item = (text: string) => ({ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("UDF otomatik listeler", () => {
  it("numaralı paragrafları gerçek liste olarak açar ve aynı biçimle yazar", async () => {
    const imported = await importUdfArchive(
      zipLikeUyap(template([[NUMBERED, "Birinci"], [NUMBERED, "İkinci"], ['Alignment="3"', "Ara metin"], [NUMBERED, "Üçüncü"]])),
    );
    const [first, between, second] = imported.editorJson.content ?? [];
    expect(first).toMatchObject({ type: "orderedList", attrs: { start: 1 } });
    expect(first?.content).toHaveLength(2);
    expect(between?.type).toBe("paragraph");
    expect(second).toMatchObject({ type: "orderedList", attrs: { start: 3 } });
    expect(imported.parserWarnings).toEqual([]);

    const { contentXml, warnings } = exportUdfFromEditorJson(imported.editorJson);
    const numbered = contentXml.match(/<paragraph [^>]*Numbered="true"[^>]*>/g) ?? [];
    expect(numbered).toHaveLength(3);
    expect(new Set(numbered.map((tag) => /ListId="(\d+)"/.exec(tag)?.[1])).size).toBe(1);
    expect(numbered[0]).toContain('Hanging="26.5"');
    expect(numbered[0]).toContain('NumberType="NUMBER_TYPE_NUMBER_PARANTHESE"');
    expect(contentXml).toContain("<![CDATA[Birinci\nİkinci\nAra metin\nÜçüncü\n");
    expect(warnings).toEqual([]);
  });

  it("yeni listeye yeni kimlik, madde işaretine kendi türünü verir", () => {
    const { contentXml } = exportUdfFromEditorJson({
      type: "doc",
      content: [
        { type: "orderedList", content: [item("a"), item("b")] },
        paragraph("ara"),
        { type: "orderedList", content: [item("c")] },
        { type: "bulletList", content: [item("d"), item("e")] },
      ],
    });
    const ids = [...contentXml.matchAll(/ListId="(\d+)"/g)].map((match) => match[1]);
    expect(ids).toEqual(["1", "1", "2", "3", "3"]);
    expect(contentXml).toContain('BulletType="BULLET_TYPE_ELLIPSE" Bulleted="true"');
  });

  it("UYAP'ın gösteremeyeceği numaraları düz metin yazar ve söyler", () => {
    const { contentXml, warnings } = exportUdfFromEditorJson({
      type: "doc",
      content: [{ type: "orderedList", attrs: { start: 5 }, content: [item("beşinci")] }],
    });
    expect(contentXml).toContain("5. beşinci");
    expect(contentXml).not.toContain("Numbered");
    expect(warnings.map((warning) => warning.code)).toContain("LIST_AS_TEXT");
  });

  it("madde içindeki satır sonunu ikinci bir madde yapmaz", () => {
    const { contentXml } = exportUdfFromEditorJson({
      type: "doc",
      content: [{
        type: "orderedList",
        content: [{
          type: "listItem",
          content: [{ type: "paragraph", content: [{ type: "text", text: "üst" }, { type: "hardBreak" }, { type: "text", text: "alt" }] }],
        }],
      }],
    });
    expect(contentXml.match(/Numbered="true"/g)).toHaveLength(1);
    expect(contentXml.match(/<paragraph /g)).toHaveLength(2);
  });

  const nested = {
    type: "doc",
    content: [{
      type: "orderedList",
      content: [
        { type: "listItem", content: [paragraph("bir"), { type: "orderedList", attrs: { listStyleType: "lower-alpha" }, content: [item("a1"), item("b1")] }] },
        { type: "listItem", content: [paragraph("iki"), { type: "bulletList", content: [{ type: "listItem", content: [paragraph("im"), { type: "orderedList", attrs: { listStyleType: "lower-roman" }, content: [item("derin")] }] }] }] },
        { type: "listItem", content: [paragraph("üç"), { type: "orderedList", attrs: { listStyleType: "lower-alpha" }, content: [item("a2")] }] },
      ],
    }],
  };

  it("iç içe maddeleri düzeyiyle yazar; üst liste kaldığı yerden sürer", async () => {
    const { contentXml, warnings, archive } = exportUdfFromEditorJson(nested);
    const lists = [...contentXml.matchAll(/ListLevel="(\d)" ListId="(\d+)"/g)].map((match) => `${match[1]}:${match[2]}`);
    expect(lists).toEqual(["1:1", "2:2", "2:2", "1:1", "2:3", "3:4", "1:1", "2:5"]);
    expect(contentXml).toContain('NumberType="NUMBER_TYPE_CHAR_SMALL_DOT" SecListTypeLevel2="NUMBER_TYPE_CHAR_SMALL_DOT"');
    expect(contentXml).toContain('LeftIndent="75.0"');
    expect(contentXml).toContain("<![CDATA[bir\na1\nb1\niki\nim\nderin\nüç\na2\n");
    expect(warnings).toEqual([]);

    const back = await importUdfArchive(archive);
    expect(back.parserWarnings).toEqual([]);
    expect(back.editorJson.content).toHaveLength(1);
    const items = back.editorJson.content?.[0]?.content ?? [];
    expect(items).toHaveLength(3);
    expect(items[0]?.content?.[1]).toMatchObject({ type: "orderedList", attrs: { start: 1, listStyleType: "lower-alpha" } });
    expect(items[0]?.content?.[1]?.content).toHaveLength(2);
    expect(items[1]?.content?.[1]?.content?.[0]?.content?.[1]).toMatchObject({ type: "orderedList", attrs: { listStyleType: "lower-roman" } });
    expect(exportUdfFromEditorJson(back.editorJson).contentXml.replaceAll(` size="12"`, "")).toBe(contentXml.replaceAll(` size="12"`, ""));
  });

  it("UYAP dördüncü harfi farklı saydığı için uzun harfli listeyi düz metin yazar", () => {
    const letters = { type: "doc", content: [{ type: "orderedList", attrs: { listStyleType: "lower-alpha" }, content: ["w", "x", "y", "z"].map(item) }] };
    const { contentXml } = exportUdfFromEditorJson(letters);
    expect(contentXml).not.toContain("Numbered");
    expect(contentXml).toContain("d. z");
  });
});

it("iç içe listeler Word dosyasında gerçek düzeyleriyle durur", async () => {
  const nested = { ...item("bir"), content: [...item("bir").content, { type: "bulletList", content: [item("alt"), item("alt iki")] }] };
  const model = mapEditorJsonToDocModel({ type: "doc", content: [{ type: "orderedList", attrs: { start: 1 }, content: [nested, item("iki")] }] });
  const file = await createWordFile(model, "Liste");
  const { editorJson } = await importDocxArchive(new Uint8Array(await file.arrayBuffer()));
  expect(editorJson.content).toHaveLength(1);
  expect(editorJson.content?.[0]?.content).toHaveLength(2);
  expect(editorJson.content?.[0]?.content?.[0]?.content?.[1]).toMatchObject({ type: "bulletList", content: [{}, {}] });
});
