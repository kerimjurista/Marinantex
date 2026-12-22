import { openZip } from "./readZip";

export interface UdfSignature {
  /** Sertifikadaki ad. Kimlik numarası bilerek okunmaz. */
  name: string;
  title: string;
  issuer: string;
  /** İmzalayan bilgisayarın yazdığı saat; zaman damgası değildir. */
  signedAt: string | null;
  /** "intact": belge imzadan sonra değişmemiş. "changed": değişmiş. "unknown": denetlenemedi. */
  state: "intact" | "changed" | "unknown";
}

interface DerNode {
  tag: number;
  /** Başlık dahil baytlar. */
  raw: Uint8Array;
  value: Uint8Array;
}

const OID = {
  signedData: "1.2.840.113549.1.7.2",
  signingTime: "1.2.840.113549.1.9.5",
  messageDigest: "1.2.840.113549.1.9.4",
  commonName: "2.5.4.3",
  organization: "2.5.4.10",
  title: "2.5.4.12",
} as const;

const DIGESTS: Record<string, string> = {
  "2.16.840.1.101.3.4.2.1": "SHA-256",
  "2.16.840.1.101.3.4.2.2": "SHA-384",
  "2.16.840.1.101.3.4.2.3": "SHA-512",
};
const RSA_SIGNATURES = new Set([
  "1.2.840.113549.1.1.1",
  "1.2.840.113549.1.1.11",
  "1.2.840.113549.1.1.12",
  "1.2.840.113549.1.1.13",
]);
const MAX_SIGNATURE_BYTES = 1024 * 1024;
const MAX_SIGNERS = 50;

function readNodes(input: Uint8Array): DerNode[] {
  const nodes: DerNode[] = [];
  let cursor = 0;
  while (cursor < input.length) {
    const start = cursor;
    const tag = input[cursor]!;
    let length = input[cursor + 1];
    cursor += 2;
    if (length === undefined || (tag & 0x1f) === 0x1f) throw new Error("DER");
    if (length >= 0x80) {
      const size = length & 0x7f;
      // Uzunluğu belirsiz (BER) ve 16 MB'tan büyük parçalar okunmaz.
      if (size === 0 || size > 3 || cursor + size > input.length) throw new Error("DER");
      length = 0;
      for (let index = 0; index < size; index += 1) length = length * 256 + input[cursor + index]!;
      cursor += size;
    }
    if (cursor + length > input.length) throw new Error("DER");
    nodes.push({ tag, raw: input.subarray(start, cursor + length), value: input.subarray(cursor, cursor + length) });
    cursor += length;
  }
  return nodes;
}

function required(node: DerNode | undefined): DerNode {
  if (!node) throw new Error("DER");
  return node;
}

function readOid(node: DerNode | undefined): string {
  if (node?.tag !== 0x06 || !node.value.length) return "";
  const parts: number[] = [];
  let current = 0;
  for (const byte of node.value) {
    current = current * 128 + (byte & 0x7f);
    if (byte & 0x80) continue;
    parts.push(current);
    current = 0;
  }
  const first = Math.min(2, Math.floor(parts[0]! / 40));
  return [first, parts[0]! - first * 40, ...parts.slice(1)].join(".");
}

function readText(node: DerNode | undefined): string {
  if (!node) return "";
  const encoding = node.tag === 0x1e ? "utf-16be" : node.tag === 0x14 ? "latin1" : "utf-8";
  return new TextDecoder(encoding).decode(node.value).trim();
}

/** X.500 adını öznitelik numarasına göre okur. */
function readName(name: DerNode): Map<string, string> {
  const values = new Map<string, string>();
  for (const set of readNodes(name.value)) {
    for (const attribute of readNodes(set.value)) {
      const [type, value] = readNodes(attribute.value);
      values.set(readOid(type), readText(value));
    }
  }
  return values;
}

function readTime(node: DerNode | undefined): string | null {
  if (!node) return null;
  const match = /^(\d{2}|\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\.\d+)?Z$/.exec(readText(node));
  if (!match || match[1]!.length !== (node.tag === 0x17 ? 2 : 4)) return null;
  const year = node.tag === 0x17 ? Number(match[1]) + (Number(match[1]) < 50 ? 2000 : 1900) : Number(match[1]);
  const date = new Date(Date.UTC(year, Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6])));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

interface Certificate {
  /** Yayımcı adı ve seri numarasının ham baytları. */
  id: string;
  issuer: Map<string, string>;
  subject: Map<string, string>;
  publicKey: Uint8Array;
}

function toKey(...parts: Uint8Array[]): string {
  return parts.map((part) => Array.from(part, (byte) => byte.toString(16).padStart(2, "0")).join("")).join(":");
}

function readCertificate(node: DerNode): Certificate {
  const fields = readNodes(required(readNodes(node.value)[0]).value);
  // İsteğe bağlı sürüm alanı [0] ile başlar.
  const offset = fields[0]?.tag === 0xa0 ? 1 : 0;
  const issuer = required(fields[offset + 2]);
  const subject = required(fields[offset + 4]);
  return {
    id: toKey(issuer.raw, required(fields[offset]).raw),
    issuer: readName(issuer),
    subject: readName(subject),
    publicKey: required(fields[offset + 5]).raw,
  };
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

async function checkSignature(
  content: Uint8Array,
  certificate: Certificate,
  digestName: string | undefined,
  attributes: DerNode,
  messageDigest: Uint8Array | undefined,
  algorithm: string,
  signature: Uint8Array,
): Promise<UdfSignature["state"]> {
  if (!digestName || !messageDigest || !globalThis.crypto?.subtle) return "unknown";
  const digest = new Uint8Array(await crypto.subtle.digest(digestName, new Uint8Array(content)));
  if (!sameBytes(digest, messageDigest)) return "changed";
  if (!RSA_SIGNATURES.has(algorithm)) return "unknown";
  // İmza, özniteliklerin SET etiketli hâli üzerinden atılır.
  const signed = new Uint8Array(attributes.raw);
  signed[0] = 0x31;
  const scheme = { name: "RSASSA-PKCS1-v1_5", hash: digestName };
  try {
    const key = await crypto.subtle.importKey("spki", new Uint8Array(certificate.publicKey), scheme, false, ["verify"]);
    return (await crypto.subtle.verify(scheme.name, key, new Uint8Array(signature), signed)) ? "intact" : "changed";
  } catch {
    return "unknown";
  }
}

/** Ayrık PKCS#7/CMS imzasını okur. Sertifikanın geçerliliği ve iptali denetlenmez. */
export async function readCmsSignatures(signatureFile: Uint8Array, content: Uint8Array): Promise<UdfSignature[]> {
  if (signatureFile.length > MAX_SIGNATURE_BYTES) return [];
  try {
    const [type, wrapped] = readNodes(required(readNodes(signatureFile)[0]).value);
    if (readOid(type) !== OID.signedData) return [];
    const fields = readNodes(required(readNodes(required(wrapped).value)[0]).value);
    const certificates = new Map<string, Certificate>();
    for (const node of readNodes(fields.find((field) => field.tag === 0xa0)?.value ?? new Uint8Array())) {
      if (node.tag !== 0x30) continue;
      const certificate = readCertificate(node);
      certificates.set(certificate.id, certificate);
    }

    const signatures: UdfSignature[] = [];
    // İmzalayanlar, SignedData'nın son alanıdır.
    for (const signer of readNodes(required(fields.at(-1)).value).slice(0, MAX_SIGNERS)) {
      const parts = readNodes(signer.value);
      const [issuer, serial] = readNodes(required(parts[1]).value);
      const certificate = certificates.get(toKey(required(issuer).raw, required(serial).raw));
      const attributes = parts.find((part) => part.tag === 0xa0);
      if (!certificate || !attributes) {
        signatures.push({ name: "", title: "", issuer: "", signedAt: null, state: "unknown" });
        continue;
      }
      const values = new Map<string, DerNode | undefined>();
      for (const attribute of readNodes(attributes.value)) {
        const [name, set] = readNodes(attribute.value);
        values.set(readOid(name), readNodes(required(set).value)[0]);
      }
      const rest = parts.slice(parts.indexOf(attributes) + 1);
      signatures.push({
        name: certificate.subject.get(OID.commonName) ?? "",
        title: certificate.subject.get(OID.title) ?? "",
        issuer: certificate.issuer.get(OID.commonName) ?? certificate.issuer.get(OID.organization) ?? "",
        signedAt: readTime(values.get(OID.signingTime)),
        state: await checkSignature(
          content,
          certificate,
          DIGESTS[readOid(readNodes(required(parts[2]).value)[0])],
          attributes,
          values.get(OID.messageDigest)?.value,
          readOid(readNodes(required(rest[0]).value)[0]),
          required(rest[1]).value,
        ),
      });
    }
    return signatures;
  } catch {
    // Tanınmayan imza dosyası belgenin açılmasını engellemez.
    return [];
  }
}

export async function readUdfSignatures(archive: Uint8Array): Promise<UdfSignature[]> {
  const zip = openZip(archive);
  const content = await zip.read("content.xml");
  if (!content) return [];
  const signatures: UdfSignature[] = [];
  for (const name of zip.names.filter((entry) => entry.toLowerCase().endsWith(".sgn"))) {
    const file = await zip.read(name);
    if (file) signatures.push(...(await readCmsSignatures(file, content)));
  }
  return signatures;
}
