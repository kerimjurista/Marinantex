import { describe, expect, it } from "vitest";
import { readCmsSignatures, readUdfSignatures } from "@/apps/web/lib/editor/udf";
import { buildZipArchive } from "@/apps/web/lib/editor/udf/zip";
import { ECDSA_SIGNATURE, SIGNED_CONTENT_XML, TWO_SIGNATURES } from "./fixtures/udf-signatures";

const bytes = (base64: string) => new Uint8Array(Buffer.from(base64, "base64"));
const archive = (xml: string, signature: Uint8Array) =>
  buildZipArchive([
    { name: "content.xml", data: xml },
    { name: "sign.sgn", data: signature },
  ]);

describe("UDF imzaları", () => {
  it("her imzalayanın adını, unvanını ve saatini okur, içeriği denetler", async () => {
    const signatures = await readUdfSignatures(archive(SIGNED_CONTENT_XML, bytes(TWO_SIGNATURES)));
    expect(signatures.map(({ name, title, issuer, state }) => ({ name, title, issuer, state })).sort((a, b) => a.name.localeCompare(b.name))).toEqual([
      { name: "DENEME HAKİM", title: "", issuer: "Örnek Deneme Sertifikası", state: "intact" },
      { name: "DENEME ŞİĞDEM", title: "AVUKAT", issuer: "Örnek Deneme Sertifikası", state: "intact" },
    ]);
    expect(signatures.every((signature) => /^\d{4}-\d\d-\d\dT/.test(signature.signedAt ?? ""))).toBe(true);
    expect(JSON.stringify(signatures)).not.toContain("00000000000");
  });

  it("imzadan sonra değişen içeriği bildirir", async () => {
    const signatures = await readUdfSignatures(archive(SIGNED_CONTENT_XML.replace("Deneme", "deneme"), bytes(TWO_SIGNATURES)));
    expect(signatures.map((signature) => signature.state)).toEqual(["changed", "changed"]);
  });

  it("imza değeri bozulmuşsa sağlam demez", async () => {
    const broken = bytes(TWO_SIGNATURES);
    broken[broken.length - 1]! ^= 1;
    const states = (await readCmsSignatures(broken, new TextEncoder().encode(SIGNED_CONTENT_XML))).map((signature) => signature.state);
    expect(states.sort()).toEqual(["changed", "intact"]);
  });

  it("denetleyemediği imza türünü söyler", async () => {
    const [signature] = await readUdfSignatures(archive(SIGNED_CONTENT_XML, bytes(ECDSA_SIGNATURE)));
    expect(signature).toMatchObject({ name: "DENEME ŞİĞDEM", state: "unknown" });
  });

  it("tanınmayan veya yarım imza dosyasında belgeyi engellemez", async () => {
    const content = new TextEncoder().encode(SIGNED_CONTENT_XML);
    expect(await readCmsSignatures(new TextEncoder().encode("deneme"), content)).toEqual([]);
    expect(await readCmsSignatures(new Uint8Array(), content)).toEqual([]);
    expect(await readCmsSignatures(bytes(TWO_SIGNATURES).subarray(0, 900), content)).toEqual([]);
  });
});
