import { openZip } from "./readZip";
import { firstChild, parseXml, type XmlNode } from "./xmlParser";

export interface UdfValidationIssue {
  severity: "error" | "warning";
  code:
    | "MISSING_ENTRY"
    | "INVALID_XML"
    | "INVALID_XML_ROOT"
    | "MISSING_CONTENT"
    | "MISSING_ELEMENTS"
    | "MISSING_BLOCKS"
    | "INVALID_REFERENCE_ATTR"
    | "REFERENCE_OUT_OF_RANGE";
  message: string;
}

export interface UdfValidationResult {
  ok: boolean;
  issues: UdfValidationIssue[];
}

function failed(code: UdfValidationIssue["code"], message: string): UdfValidationResult {
  return { ok: false, issues: [{ severity: "error", code, message }] };
}

/** content.xml metninin UYAP yapısında olduğunu ve metin konumlarının tuttuğunu denetler. */
export function validateUdfContentXml(contentXml: string): UdfValidationResult {
  let template: XmlNode | null;
  try {
    template = firstChild(parseXml(contentXml), "template");
  } catch (error) {
    return failed("INVALID_XML", error instanceof Error ? error.message : "UDF içeriği okunamadı.");
  }
  if (!template) {
    return failed("INVALID_XML_ROOT", "Dosya UYAP'ın UDF yapısında değil.");
  }
  const content = firstChild(template, "content");
  if (!content) {
    return failed("MISSING_CONTENT", "UDF dosyasında metin bölümü yok.");
  }
  const elements = firstChild(template, "elements");
  if (!elements) {
    return failed("MISSING_ELEMENTS", "UDF dosyasında biçim bölümü yok.");
  }
  if (!elements.children.length) {
    return failed("MISSING_BLOCKS", "UDF dosyasında paragraf veya tablo yok.");
  }

  const issues: UdfValidationIssue[] = [];
  const textLength = (content.cdata ?? content.textContent).length;
  const visit = (node: XmlNode) => {
    const { startOffset, length } = node.attrs;
    if (startOffset !== undefined || length !== undefined) {
      if (!/^\d+$/.test(startOffset ?? "") || !/^\d+$/.test(length ?? "")) {
        issues.push({
          severity: "error",
          code: "INVALID_REFERENCE_ATTR",
          message: `${node.name} öğesinin metin konumu geçersiz.`,
        });
      } else if (Number(startOffset) + Number(length) > textLength) {
        issues.push({
          severity: "error",
          code: "REFERENCE_OUT_OF_RANGE",
          message: `${node.name} öğesi metnin dışını gösteriyor.`,
        });
      }
    }
    node.children.forEach(visit);
  };
  visit(elements);

  return { ok: issues.length === 0, issues };
}

export async function validateUdfArchive(archive: Uint8Array): Promise<UdfValidationResult> {
  try {
    const content = await openZip(archive).read("content.xml");
    if (!content) {
      return failed("MISSING_ENTRY", "UDF dosyasında content.xml yok.");
    }
    return validateUdfContentXml(new TextDecoder().decode(content));
  } catch (error) {
    return failed("MISSING_ENTRY", error instanceof Error ? error.message : "UDF dosyası okunamadı.");
  }
}
