import { describe, expect, it } from "vitest";
import { applyLetterhead, buildLetterhead, exportUdfFromEditorJson, importUdfArchive, mapEditorJsonToDocModel, readLetterhead } from "@/apps/web/lib/editor/udf";
import { checkDocument } from "@/apps/web/lib/editor/review/checkDocument";
import { compareDocuments } from "@/apps/web/lib/editor/review/compareDocuments";
import { isValidIban, isValidTcNumber } from "@/apps/web/lib/editor/review/identifiers";
import { maskPersonalData, maskText } from "@/apps/web/lib/editor/review/maskPersonalData";
import { PETITIONS } from "@/lib/udf/petitions";
import { fillTemplate } from "@/lib/udf/templates";

const doc = (...lines: string[]) => ({
  type: "doc",
  content: lines.map((text) => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) })),
});
const codes = (...lines: string[]) => checkDocument(mapEditorJsonToDocModel(doc(...lines))).map((issue) => issue.code);
const compare = (before: string[], after: string[]) =>
  compareDocuments(mapEditorJsonToDocModel(doc(...before)), mapEditorJsonToDocModel(doc(...after)));

// Algoritmaya uyan, kimseye ait olmayan deneme numaraları.
const TC = "10000000146";
const IBAN = "TR33 0006 1005 1978 6457 8413 26";

describe("belge kontrolü", () => {
  it("eksiksiz dilekçede uyarı vermez", () => {
    expect(codes("İSTANBUL 1. ASLİYE HUKUK MAHKEMESİ'NE", "ESAS NO : 2026/15 E.", "Sözleşme EK-1'de sunulmuştur.", "22.12.2026", "EKLER", "1- Sözleşme")).toEqual([]);
  });

  it("boş alanı, esas numarasını, tarihi ve eki yakalar", () => {
    expect(codes("ANKARA 2. İŞ MAHKEMESİNE", "ESAS NO :", "Davacı ........ alacaklıdır.", "EK-2 incelensin.", "EKLER:", "1. Vekâletname")).toEqual([
      "BLANK", "CASE_NUMBER", "DATE_MISSING", "ATTACHMENT",
    ]);
    expect(codes("Bkz. EK-1")).toEqual(["ATTACHMENT"]);
    expect(codes("31.02.2026 tarihinde")).toEqual(["DATE_INVALID"]);
    expect(codes("ANKARA 2. İŞ MAHKEMESİNE", "ESAS NO : 2026/15 E.", "12 Mart 2026")).toEqual([]);
    expect(checkDocument(mapEditorJsonToDocModel(doc("30 Şubat 2026 tarihinde")))[0]?.message).toContain("30 Şubat 2026");
  });

  it("kimlik numarası ve IBAN hanelerini doğrular", () => {
    expect(isValidTcNumber(TC)).toBe(true);
    expect(isValidIban(IBAN)).toBe(true);
    expect(codes(`T.C. Kimlik No: ${TC}`, `IBAN: ${IBAN}`)).toEqual([]);
    expect(codes("T.C. Kimlik No: 10000000145", "IBAN: TR34 0006 1005 1978 6457 8413 26")).toEqual(["TC", "IBAN"]);
    expect(codes("Fatura no 12345678901")).toEqual([]);
  });

  it("sıradan cümleyi ek listesi veya boşluk sanmaz", () => {
    expect(codes("Ek 6. madde uyarınca ek süre istenmiştir.", "Devam ediyor...")).toEqual(["ATTACHMENT"]);
    expect(codes("Ek süre istenmiştir.", "Devam ediyor...")).toEqual([]);
  });
});

describe("kişisel veri gizleme", () => {
  const all = { kinds: ["tc", "taxNumber", "iban", "phone", "email", "address"] as const, words: ["Ayşe Yılmaz", "IŞIK"] };

  it("seçilen bilgileri gizler, aslını değiştirmez", () => {
    const source = doc(
      `Ayşe YILMAZ, T.C. ${TC}, 0532 000 00 00, a.b@ornek.com`,
      "Adres : Örnek Mah. No 1",
      `Vergi No: 1234567890 ${IBAN} ışık`,
      "Esas 2026/15, bedel 150.000,00 TL, 22.12.2026",
    );
    const before = structuredClone(source);
    const { content, counts } = maskPersonalData(source, { kinds: [...all.kinds], words: all.words });
    const lines = content.content?.map((node) => node.content?.map((item) => item.text).join(""));
    expect(lines).toEqual([
      "*****, T.C. *****, *****, *****",
      "Adres : *****",
      "Vergi No: ***** ***** *****",
      "Esas 2026/15, bedel 150.000,00 TL, 22.12.2026",
    ]);
    expect(counts).toEqual({ tc: 1, taxNumber: 1, iban: 1, phone: 1, email: 1, address: 1, word: 2 });
    expect(source).toEqual(before);
  });

  it("boşluklu ve noktalı yazılan numaraları da gizler", () => {
    const masked = (text: string) => maskText(text, { kinds: ["tc", "taxNumber"], words: [] });
    for (const text of ["TC: 123 456 789 01", "KİMLİK NO : 12345678901", "VKN 123 456 78 90", "V.K.N.: 1234567890", "Vergi Kimlik No: 123 456 7890", `Numara ${TC.slice(0, 3)} ${TC.slice(3)}`]) {
      expect(masked(text)).not.toMatch(/\d/);
    }
    for (const text of ["Tel: 0532 123 45 67", "Fatura no 123 456 789 01", "Bitcoin 12345678901"]) expect(masked(text)).toBe(text);
  });

  it("biçimi farklı parçalara bölünmüş adı da gizler", () => {
    const source = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Davacı Ayşe " }, { type: "text", text: "Yılmaz", marks: [{ type: "bold" }] }, { type: "text", text: " geldi" }] }],
    };
    const { content } = maskPersonalData(source, { kinds: [], words: ["ayşe yılmaz"] });
    expect(content.content?.[0]?.content?.map((item) => item.text)).toEqual(["Davacı *****", " geldi"]);
  });

  it("antetteki bilgiyi de gizler ve antetin biçimini korur", () => {
    const letterhead = buildLetterhead({ officeName: "IŞIK HUKUK", details: "0212 000 00 00", alignment: "center", logo: null, firstPageOnly: false, footerText: "", numbering: "none" });
    const { content } = maskPersonalData(applyLetterhead(doc("metin"), letterhead), { kinds: ["phone"], words: ["ışık"] });
    const { contentXml } = exportUdfFromEditorJson(content);
    expect(contentXml).toContain("***** HUKUK\n*****\n");
    expect(contentXml).toContain('bold="true"');
  });

  it("örtüşen ifadelerin tamamını gizler", () => {
    expect(maskText("Ali Veli Can geldi", { kinds: [], words: ["Ali Veli", "Veli Can"] })).toBe("***** geldi");
  });

  it("menüden yazılan antetteki bilgiyi bir kez sayar", () => {
    const options = { kinds: ["email" as const], words: [] };
    const typed = { ...doc("metin"), pageMeta: { headerText: "a.b@ornek.com", footerText: "" } };
    const result = maskPersonalData(typed, options);
    expect(result.counts.email).toBe(1);
    expect(JSON.stringify(result.content)).not.toContain("a.b@");
    const letterhead = buildLetterhead({ officeName: "a.b@ornek.com", details: "", alignment: "left", logo: null, firstPageOnly: false, footerText: "", numbering: "none" });
    const applied = applyLetterhead(doc("metin"), letterhead) as { pageMeta: Record<string, unknown> };
    expect(maskPersonalData(applied, options).counts.email).toBe(1);
    const replaced = maskPersonalData({ ...applied, pageMeta: { ...applied.pageMeta, headerText: "c.d@ornek.com e.f@ornek.com" } } as never, options);
    expect(replaced.counts.email).toBe(2);
    expect(JSON.stringify(replaced.content)).not.toContain("@");
  });
});

describe("belge karşılaştırma", () => {
  it("değişen sözcüğü, eklenen ve silinen satırı ayırır", () => {
    const rows = compare(["Aynı satır", "Bedel 100 TL olarak ödenir", "Silinecek paragraf"], ["Aynı satır", "Bedel 250 TL olarak ödenir", "Aynı satır iki"]);
    expect(rows.map((row) => row.type)).toEqual(["same", "changed", "removed", "added"]);
    expect(rows[1]?.parts).toEqual([
      { type: "same", text: "Bedel " },
      { type: "removed", text: "100" },
      { type: "added", text: "250" },
      { type: "same", text: " TL olarak ödenir" },
    ]);
  });

  it("aynı belgede fark göstermez, uzun belgede takılmaz", () => {
    expect(compare(["a", "b"], ["a", " b "]).every((row) => row.type === "same")).toBe(true);
    const long = Array.from({ length: 1500 }, (_, index) => `Satır ${index} metni`);
    const started = Date.now();
    compare(long, long.map((line) => `${line} yeni`));
    expect(Date.now() - started).toBeLessThan(4000);
  });
});

describe("antet ve şablon", () => {
  it("yazılan antet UDF'ye geçer ve geri okunur", async () => {
    const letterhead = buildLetterhead({ officeName: "ÖRNEK HUKUK", details: "Adres satırı\nTelefon", alignment: "right", logo: null, firstPageOnly: true, footerText: "Alt metin", numbering: "total" });
    const { archive, contentXml, validation } = exportUdfFromEditorJson(applyLetterhead(doc("gövde"), letterhead));
    expect(validation.ok).toBe(true);
    expect(contentXml).toContain('<header stopPage="1" >');
    expect(contentXml).toContain('pageNumber-seperator="/"');
    const reopened = readLetterhead((await importUdfArchive(archive)).editorJson);
    expect(reopened.numbering).toBe("total");
    expect(reopened.header?.blocks).toHaveLength(4);
    expect(reopened.footer?.blocks[0]).toMatchObject({ alignment: "left", inlines: [{ text: "Alt metin" }] });
    // UYAP Editör numarayı aynı satırın ortasına çizer; yazı ona ulaşmamalı.
    expect(contentXml).toMatch(/<footer [^>]*><paragraph Alignment="0" RightIndent="2[5-6]\d/);
    const again = exportUdfFromEditorJson((await importUdfArchive(archive)).editorJson);
    expect(again.contentXml).toMatch(/<footer [^>]*><paragraph Alignment="0" RightIndent="2[5-6]\d/);
  });

  it("editörün sayfa ayarlarında değişen anteti ve numarayı okur", () => {
    const typed = { ...doc("gövde"), pageMeta: { headerText: "Menüden yazılan", footerText: "", showPageNumbers: true } };
    const current = readLetterhead(typed);
    expect(current.numbering).toBe("current");
    expect(current.header?.blocks[0]).toMatchObject({ inlines: [{ text: "Menüden yazılan" }] });
    expect(exportUdfFromEditorJson(applyLetterhead(doc("yeni"), current)).contentXml).toContain("Menüden yazılan");
  });

  it("numarasız altbilgi ortada kalır, dosyadaki numaralı altbilginin yeri değişmez", () => {
    const form = { officeName: "", details: "", alignment: "left" as const, logo: null, firstPageOnly: false, footerText: "Alt metin" };
    const plain = applyLetterhead(doc("gövde"), buildLetterhead({ ...form, numbering: "none" }));
    expect(exportUdfFromEditorJson(plain).contentXml).toMatch(/<footer ><paragraph Alignment="1">/);
    const menu = { ...doc("gövde"), pageMeta: { headerText: "", footerText: "Alt metin", showPageNumbers: true } };
    expect(exportUdfFromEditorJson(menu).contentXml).toMatch(/<footer [^>]*><paragraph Alignment="0" RightIndent=/);

    const own = readLetterhead(applyLetterhead(doc("gövde"), buildLetterhead({ ...form, numbering: "total" })));
    const centered = { ...own, footer: { attrs: own.footer?.attrs ?? {}, blocks: buildLetterhead({ ...form, numbering: "none" }).footer?.blocks ?? [] } };
    expect(exportUdfFromEditorJson(applyLetterhead(doc("yeni"), centered)).contentXml).toMatch(/<footer [^>]*><paragraph Alignment="1">/);
  });

  it("anteti kaldırınca dosyada iz kalmaz", () => {
    const letterhead = buildLetterhead({ officeName: "ÖRNEK", details: "", alignment: "left", logo: null, firstPageOnly: false, footerText: "", numbering: "current" });
    const withHead = applyLetterhead(doc("gövde"), letterhead);
    const { contentXml } = exportUdfFromEditorJson(applyLetterhead(withHead, { header: null, footer: null, numbering: "none" }));
    expect(contentXml).not.toMatch(/<header|<footer|ÖRNEK/);
  });

  it("şablon alanlarını doldurur, kalanları kontrol yakalar", () => {
    for (const template of PETITIONS) {
      const { content, filled } = fillTemplate(template.content, { "avukat": "Deneme Avukat", "tarih": "22.12.2026" });
      expect(filled).toBeGreaterThan(1);
      const issues = checkDocument(mapEditorJsonToDocModel(content));
      expect(issues.map((issue) => issue.code)).toContain("BLANK");
      expect(exportUdfFromEditorJson(content).validation.ok).toBe(true);
    }
  });
});
