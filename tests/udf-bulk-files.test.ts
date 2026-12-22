import { describe, expect, it } from "vitest";
import { buildZipArchive } from "@/apps/web/lib/editor/udf/zip";
import { extract } from "@/lib/hukuk-ai/files";
import { listBulkFiles } from "@/lib/udf/bulk-files";
import { uyapContentXml } from "./fixtures/uyap-udf";

const file = (name: string, data: Uint8Array | string = "x") => new File([typeof data === "string" ? data : new Uint8Array(data)], name);

describe("Davaya toplu ekleme", () => {
  it("ZIP içindekileri çıkarır, klasörü yalnız ad çakışınca yazar", async () => {
    const zip = buildZipArchive([
      { name: "2026/karar.udf", data: "bir" },
      { name: "2025/karar.udf", data: "iki" },
      { name: "__MACOSX/._karar.udf", data: "yok" },
      { name: ".DS_Store", data: "yok" },
    ]);
    const listed = await listBulkFiles([file("evrak.zip", zip), file("karar.udf"), file("dilekce.udf.zip"), file("ek.pdf")]);
    expect(listed.map((item) => item.name)).toEqual(["karar.udf", "2025 - karar.udf", "karar (2).udf", "dilekce.udf", "ek.pdf"]);
    const second = await listed[1]!.load();
    expect([second.name, await second.text()]).toEqual(["2025 - karar.udf", "iki"]);
    expect((await listed[4]!.load()).type).toBe("application/pdf");
  });

  it("eklenemeyecek dosyayı ve bozuk ZIP’i nedeniyle listeler", async () => {
    const listed = await listBulkFiles([file("not.exe"), file("bozuk.zip")]);
    expect(listed.map((item) => item.problem)).toEqual(["Bu dosya türü davaya eklenemiyor.", "ZIP dosyası açılamadı."]);
  });
});

describe("Noblerai belge metni", () => {
  it("UDF metnini cihazda okur", async () => {
    const udf = buildZipArchive([{ name: "content.xml", data: uyapContentXml().xml }]);
    const text = await extract(file("dilekce.udf", udf));
    expect(text).toContain("Birinci talep");
    expect(text).not.toContain("<paragraph");
    await expect(extract(file("bozuk.udf"))).rejects.toThrow();
  });
});
