import { describe, expect, it } from "vitest";
import { exportUdfFromEditorJson, importUdfArchive } from "@/apps/web/lib/editor/udf";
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
});
