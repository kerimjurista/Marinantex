import { describe, expect, it } from "vitest";
import { scanToContent, type ScanLine } from "@/lib/udf/scan-layout";

/** Harf başına 10 birim genişlikte, 20 birim yükseklikte satır. */
function line(text: string, left: number, top: number, right = left + text.length * 10): ScanLine {
  const words: ScanLine["words"] = [];
  const scale = (right - left) / text.length;
  for (const match of text.matchAll(/\S+/g)) {
    words.push({ text: match[0], left: left + match.index * scale, right: left + (match.index + match[0].length) * scale });
  }
  return { left, right, top, bottom: top + 20, words };
}
const read = (...pages: ScanLine[][]) =>
  scanToContent(pages.map((lines) => ({ width: 1000, lines }))).content!.map((node) => [node.attrs!.textAlign, node.content![0]!.text]);

describe("Tarama düzeni", () => {
  it("başlığı ortalar, satırları paragrafta birleştirir, imza bölümünü sağa yaslar", () => {
    expect(
      read([
        line("ÖRNEK MAHKEMESİNE", 415, 100),
        line("Müvekkil adına açılan davada mahke-", 100, 160, 900),
        line("menin kararını istinaf ediyoruz.", 100, 184, 500),
        line("İkinci paragraf burada başlar.", 100, 208, 700),
        line("Davacı Vekili", 770, 300),
      ]),
    ).toEqual([
      ["center", "ÖRNEK MAHKEMESİNE"],
      ["justify", "Müvekkil adına açılan davada mahkemenin kararını istinaf ediyoruz."],
      ["justify", "İkinci paragraf burada başlar."],
      ["right", "Davacı Vekili"],
    ]);
  });

  it("aynı hizadaki parçaları sekmeyle tek satır yapar", () => {
    const wide = line("Bu satır sayfanın tamamını kaplayan bir satırdır.", 100, 300, 900);
    expect(read([line("DAVACI", 100, 100), line(": Deneme Kişi", 300, 102), line("KONU", 100, 124), line(": Deneme", 300, 124), wide])).toEqual([
      ["justify", "DAVACI\t: Deneme Kişi"],
      ["justify", "KONU\t: Deneme"],
      ["justify", "Bu satır sayfanın tamamını kaplayan bir satırdır."],
    ]);
  });

  it("numaralı maddeyi ayırır, cümle içindeki madde numarasını ayırmaz", () => {
    expect(
      read([
        line("1. Birinci açıklama Türk Medeni Kanununun", 100, 100, 900),
        line("5. maddesine dayanır ve satırın sonunda biter.", 100, 124, 900),
        line("2. İkinci açıklama.", 100, 148),
      ]).map(([, text]) => text),
    ).toEqual(["1. Birinci açıklama Türk Medeni Kanununun 5. maddesine dayanır ve satırın sonunda biter.", "2. İkinci açıklama."]);
  });

  it("sayfa numarasını atar, sayfa sonunda bölünen cümleyi sürdürür", () => {
    expect(
      read(
        [line("Cümle ilk sayfada başlayıp", 100, 900, 900), line("1/2", 485, 960)],
        [line("ikinci sayfada biter.", 100, 100), line("2/2", 485, 960)],
      ),
    ).toEqual([["justify", "Cümle ilk sayfada başlayıp ikinci sayfada biter."]]);
  });

  it("yanlış okunan sayfa numarasını yerinden tanır, tek sayfalık belgede kısa satırı korur", () => {
    const text = line("Bu satır sayfanın tamamını kaplayan bir satırdır.", 100, 100, 900);
    expect(read([text, line("LZ", 490, 960)], [text, line("Ek 1", 100, 960)]).map(([, value]) => value)).toEqual([
      "Bu satır sayfanın tamamını kaplayan bir satırdır.",
      "Bu satır sayfanın tamamını kaplayan bir satırdır.",
      "Ek 1",
    ]);
    expect(read([text, line("LZ", 490, 960)])).toHaveLength(2);
  });

  it("boş sayfada içerik üretmez", () => {
    expect(scanToContent([{ width: 1000, lines: [] }]).content).toEqual([]);
  });
});
