import { existsSync } from "node:fs";
import { join } from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import type { JSONContent } from "@tiptap/react";
import { describe, expect, it } from "vitest";
import { normalizeFontFamily } from "@/apps/web/lib/editor/udf/font-normalization";
import { mapEditorJsonToDocModel } from "@/apps/web/lib/editor/udf";
import { FONT_FACE_CSS, SHARED_FONTS } from "@/apps/web/lib/editor/udf/shared-fonts";
import { createUdfPdfDocument } from "@/apps/web/lib/editor/udf/renderPdf";
import { FREQUENT_PETITIONS, PETITIONS, PETITION_CATEGORIES } from "@/lib/udf/petitions";

const FONTS = join(process.cwd(), "public", "fonts");
const texts = (node: JSONContent): string[] => [...(node.text ? [node.text] : []), ...(node.content ?? []).flatMap(texts)];

describe("hazır dilekçeler", () => {
  it("kimlikler tektir ve her konuda dilekçe vardır", () => {
    expect(new Set(PETITIONS.map((item) => item.id)).size).toBe(PETITIONS.length);
    expect(new Set(PETITIONS.map((item) => item.name)).size).toBe(PETITIONS.length);
    for (const category of PETITION_CATEGORIES) expect(PETITIONS.some((item) => item.category === category)).toBe(true);
    expect(FREQUENT_PETITIONS.every(Boolean)).toBe(true);
  });

  it.each(PETITIONS.map((item) => [item.id, item] as const))("%s: alanlar düzgün, süre notu belgenin dışında", (_id, item) => {
    const all = texts(item.content);
    for (const text of all) {
      expect(text).not.toContain("\n");
      expect(text.replaceAll(/\{\{[^{}]+\}\}/g, "")).not.toMatch(/[{}]/);
      expect(text).not.toMatch(/ {2}|\s[.,;]|\.\.|undefined/);
    }
    expect(all.join(" ")).not.toContain(item.note);
    expect(item.note.length).toBeGreaterThan(20);
  });

  it("dava dilekçesinde HMK m. 119'daki unsurlar bulunur", () => {
    const text = texts(PETITIONS.find((item) => item.id === "dava")!.content).join(" ");
    for (const part of ["MAHKEMESİNE", "müvekkil kimlik no", "müvekkil adresi", "karşı taraf adresi", "avukat adresi", "DAVA DEĞERİ", "AÇIKLAMALAR", "HUKUKİ NEDENLER", "DELİLLER", "talep sonucu"]) expect(text).toContain(part);
  });
});

describe("sitede duran yazı tipleri", () => {
  it("dört biçimin dosyası da vardır ve sayfaya tanıtılır", () => {
    for (const { file } of SHARED_FONTS)
      for (const face of ["Regular", "Bold", "Italic", "BoldItalic"]) {
        expect(existsSync(join(FONTS, `${file}-${face}.ttf`)), `${file}-${face}`).toBe(true);
        expect(FONT_FACE_CSS).toContain(`/fonts/${file}-${face}.ttf`);
      }
  });

  it("adını dosyada ve editörde korur", () => {
    for (const { name } of SHARED_FONTS) expect(normalizeFontFamily(name).normalized.replaceAll("'", "").split(",")[0]).toBe(name);
  });

  it("PDF'e kendi dosyasıyla gömülür", async () => {
    const model = mapEditorJsonToDocModel({
      type: "doc",
      content: SHARED_FONTS.map(({ name }) => ({
        type: "paragraph",
        content: [{ type: "text", text: "Ğğ Üü Şş İı Öö Çç Ââ ₺ § “”", marks: [{ type: "textStyle", attrs: { fontFamily: name } }] }],
      })),
    });
    const pdf = (await renderToBuffer(createUdfPdfDocument(model, "Örnek", FONTS))).toString("latin1");
    for (const { file } of SHARED_FONTS) expect(pdf, file).toMatch(new RegExp(`/FontName /[A-Z]{6}\\+${file}`));
  }, 30_000);
});
