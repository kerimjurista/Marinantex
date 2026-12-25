import { getSchema, type JSONContent } from "@tiptap/core";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import TextAlign from "@tiptap/extension-text-align";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { changeTextCase, nextTextCase } from "@/apps/web/lib/editor/text-case";
import {
  applyLetterhead,
  buildUdfContentXml,
  docModelToEditorJson,
  mapEditorJsonToDocModel,
  normalizeFontFamily,
  pageMarginsPt,
  readLetterhead,
} from "@/apps/web/lib/editor/udf";
import { readUyapTemplate } from "@/apps/web/lib/editor/udf/readTemplate";
import { firstChild, parseXml } from "@/apps/web/lib/editor/udf/xmlParser";
import { documentOutline, documentStats, textStats } from "@/apps/web/lib/editor/word-tools";
import { formatDecimal, parseDecimal } from "@/components/tools/udf/decimal";

const text = (value: string, ...marks: string[]) => ({ type: "text", text: value, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const paragraph = (attrs: Record<string, unknown>, ...content: JSONContent[]) => ({ type: "paragraph", attrs, content });

describe("harf düzeni", () => {
  it("Türkçe i ve ı harflerini doğru çevirir", () => {
    expect(changeTextCase("istanbul ılıca", "upper")).toBe("İSTANBUL ILICA");
    expect(changeTextCase("İSTANBUL ILICA", "lower")).toBe("istanbul ılıca");
    expect(changeTextCase("İSTANBUL'UN ÇIĞIR AÇAN ŞİRKETİ", "title")).toBe("İstanbul'un Çığır Açan Şirketi");
    expect(changeTextCase("DAVA AÇILDI. İTİRAZ EDİLDİ! 2. MADDE", "sentence")).toBe("Dava açıldı. İtiraz edildi! 2. Madde");
  });

  it("metnin uzunluğunu değiştirmez ve sırayla döner", () => {
    expect(changeTextCase("Straße", "upper")).toHaveLength(6);
    expect(["iş", "İş", "İŞ"].map(nextTextCase)).toEqual(["title", "upper", "lower"]);
  });
});

const readXml = (xml: string) => readUyapTemplate(firstChild(parseXml(xml), "template")!);

describe("paragraf ve sayfa ayarları", () => {
  const content: JSONContent = {
    type: "doc",
    content: [
      paragraph({ textAlign: "justify", marginLeft: "47.24px", marginRight: "47.24px", textIndent: "47.24px", marginTop: "16px", marginBottom: "8px", lineHeight: "1.5" }, text("Alıntı "), text("2", "superscript"), text("x", "subscript")),
    ],
    pageMeta: { pageMargins: { top: 56.7, right: 42.5, bottom: 56.7, left: 85.05 } },
  } as JSONContent;

  it("sağ girinti, üst ve alt simge UDF'ye yazılıp geri okunur", () => {
    const { contentXml } = buildUdfContentXml(mapEditorJsonToDocModel(content));
    expect(contentXml).toContain('RightIndent="35.43"');
    expect(contentXml).toMatch(/superscript="true"[\s\S]*subscript="true"/);
    const { docModel, parserWarnings } = readXml(contentXml);
    expect(parserWarnings).toEqual([]);
    const attrs = docModelToEditorJson(docModel).content?.[0]?.attrs;
    expect(attrs).toMatchObject({ textAlign: "justify", lineHeight: "1.5" });
    expect(parseFloat(String(attrs?.marginRight))).toBeCloseTo(47.24, 1);
  });

  it("elle verilen kenar boşluğu UDF'ye geçer, antet uygulanınca kaybolmaz", () => {
    const { contentXml } = buildUdfContentXml(mapEditorJsonToDocModel(content));
    expect(contentXml).toContain('leftMargin="85.05" rightMargin="42.5" topMargin="56.7" bottomMargin="56.7"');
    const { docModel } = readXml(contentXml);
    expect(pageMarginsPt(docModel)).toEqual({ top: 56.7, right: 42.5, bottom: 56.7, left: 85.05 });
    const withLetterhead = applyLetterhead(content, readLetterhead(content));
    expect(pageMarginsPt(mapEditorJsonToDocModel(withLetterhead)).left).toBe(85.05);
  });

  it("açılan dosyanın kenar boşluğu elle değiştirilince yenisi geçerli olur", () => {
    const { docModel } = readXml(buildUdfContentXml(mapEditorJsonToDocModel(content)).contentXml);
    const opened = docModelToEditorJson(docModel) as JSONContent & { pageMeta: Record<string, unknown> };
    const margins = { top: 40, right: 40, bottom: 40, left: 40 };
    const changed = mapEditorJsonToDocModel({ ...opened, pageMeta: { ...opened.pageMeta, pageMargins: margins } } as JSONContent);
    expect(pageMarginsPt(changed)).toEqual(margins);
    expect(buildUdfContentXml(changed).contentXml).toContain('leftMargin="40"');
  });

  it("bozuk kenar boşluğu yok sayılır", () => {
    const broken = { ...content, pageMeta: { pageMargins: { top: 1, left: "x" } } } as JSONContent;
    expect(pageMarginsPt(mapEditorJsonToDocModel(broken)).left).toBe(70.875);
  });
});

describe("yazı tipleri", () => {
  it("araç çubuğundaki yazı tipleri adını korur", () => {
    for (const font of ["Arial Narrow", "Bookman Old Style", "Candara", "Century Gothic", "Consolas", "Constantia", "Corbel", "Palatino Linotype", "Garamond"]) {
      expect(normalizeFontFamily(font).normalized.replaceAll("'", "").split(",")[0]).toBe(font);
    }
  });
});

describe("ana hat, sayım ve ölçü yazımı", () => {
  const schema = getSchema([StarterKit, TextAlign.configure({ types: ["paragraph", "heading"] }), Subscript, Superscript]);
  const doc = schema.nodeFromJSON({
    type: "doc",
    content: [
      paragraph({ textAlign: "center" }, text("ANKARA İŞ MAHKEMESİNE", "bold")),
      paragraph({}, text("Bu "), text("önemli", "bold"), text(" bir konu.")),
      paragraph({ textAlign: "left" }, text("DELİLLER", "bold")),
      { type: "heading", attrs: { level: 3 }, content: [text("Ek liste")] },
    ],
  });

  it("başlıkları ve bütünü kalın kısa satırları listeler", () => {
    expect(documentOutline(doc).map(({ text: title, level }) => [title, level])).toEqual([["ANKARA İŞ MAHKEMESİNE", 1], ["DELİLLER", 2], ["Ek liste", 3]]);
  });

  it("sözcük, karakter ve paragraf sayar", () => {
    expect(textStats(doc)).toEqual({ words: 10, characters: 56, charactersWithoutSpaces: 50, paragraphs: 4 });
    // Paragraf paragraf sayım aynı sonucu verir; ikinci çağrı saklanan sayılardan gelir.
    expect(documentStats(doc)).toEqual(textStats(doc));
    expect(documentStats(doc)).toEqual(textStats(doc));
  });

  it("virgüllü ölçüyü okur", () => {
    expect([parseDecimal("2,5"), parseDecimal(" 3 "), parseDecimal("-1"), parseDecimal("")]).toEqual([2.5, 3, null, null]);
    expect(formatDecimal(1.2512)).toBe("1,25");
  });
});
