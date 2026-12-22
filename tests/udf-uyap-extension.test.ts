import { readFileSync, readdirSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { openZip } from "@/apps/web/lib/editor/udf/readZip";

type Item = { id: string; date: string; name: string; unique?: boolean };
type Evrak = {
  readList: (data: unknown) => Item[];
  pageTotal: (data: unknown) => number;
  nameAll: (items: Item[]) => Array<Item & { unique: boolean }>;
  isPresent: (item: Item, names: string[]) => boolean;
  extension: (disposition: string | null, bytes: Uint8Array) => string;
};
let evrak: Evrak;
beforeAll(async () => {
  // @ts-expect-error Eklenti dosyası düz tarayıcı betiğidir.
  await import("../extensions/uyap/evrak.js");
  evrak = (globalThis as unknown as { LexlieuEvrak: Evrak }).LexlieuEvrak;
});

describe("UYAP eklentisi evrak listesi", () => {
  it("evrakı ekleriyle okur, son 20 kopyasını saymaz", () => {
    const karar = { evrakId: "A1==", tur: "Gerekçeli Karar", onaylandigiTarih: "05.03.2026 14:20", birimEvrakNo: "2026/12", ekEvrakListesi: [{ evrakId: "A2==" }] };
    const list = evrak.readList({ tumEvraklar: { ana: [karar], ekler: [[{ evrakId: "A3==", tur: "Dilekçe", tarih: "2026-03-04" }]] }, son20Evrak: [karar], pageTotal: 2 });
    expect(list.map((item) => item.name)).toEqual(["2026-03-05 Gerekçeli Karar 2026-12", "2026-03-05 Ek Evrak", "2026-03-04 Dilekçe"]);
    expect(evrak.readList({ son20Evrak: [karar] })).toHaveLength(2);
    expect(evrak.pageTotal({ pageTotal: 2 })).toBe(2);
    expect(evrak.pageTotal({})).toBe(1);
  });

  it("yalnız adı tek olan evrakı davada var sayar", () => {
    const items = evrak.nameAll([
      { id: "1", date: "", name: "Karar" },
      { id: "2", date: "", name: "Ek" },
      { id: "3", date: "", name: "Ek" },
    ]);
    expect(items.map((item) => item.name)).toEqual(["Karar", "Ek", "Ek (2)"]);
    expect(items.map((item) => evrak.isPresent(item, ["Karar.udf", "Ek.udf", "Ek (2).pdf"]))).toEqual([true, false, false]);
  });

  it("dosya türünü addan, yoksa içerikten bulur", () => {
    const bytes = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));
    expect(evrak.extension('attachment; filename="belge.EYP"', bytes("PK"))).toBe("eyp");
    expect(evrak.extension(null, bytes("%PDF-1.7"))).toBe("pdf");
    expect(evrak.extension(null, bytes("PK\x03\x04"))).toBe("udf");
    expect(evrak.extension(null, bytes("<html>"))).toBe("bin");
  });
});

it("indirilen ZIP eklentinin güncel hâlidir", async () => {
  const zip = openZip(new Uint8Array(readFileSync("public/assets/uyap-eklentisi.zip")));
  const files = readdirSync("extensions/uyap").sort();
  expect([...zip.names].sort()).toEqual(files);
  for (const name of files) {
    expect(Buffer.from((await zip.read(name))!).equals(readFileSync(`extensions/uyap/${name}`)), name).toBe(true);
  }
});
