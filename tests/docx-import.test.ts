import {
  AlignmentType, Document, Footer, FootnoteReferenceRun, Header, ImageRun, LevelFormat, Packer, PageBreak,
  PageNumber, Paragraph, Table, TableCell, TableRow, TextRun,
} from "docx";
import { describe, expect, it } from "vitest";
import { importDocxArchive } from "@/apps/web/lib/editor/docx/readDocx";
import { exportUdfFromEditorJson } from "@/apps/web/lib/editor/udf";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function sample(): Promise<Uint8Array> {
  const doc = new Document({
    styles: { default: { document: { run: { font: "Times New Roman", size: 24 } } } },
    numbering: {
      config: [{ reference: "maddeler", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.START }] }],
    },
    footnotes: { 1: { children: [new Paragraph("Dipnot metni")] } },
    sections: [{
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "ÖRNEK BÜRO", bold: true })] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ children: [new TextRun({ children: ["Sayfa ", PageNumber.CURRENT] })] })] }) },
      children: [
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "İSTANBUL ASLİYE HUKUK MAHKEMESİNE", bold: true, size: 28 })] }),
        new Paragraph({ alignment: AlignmentType.JUSTIFIED, indent: { firstLine: 720 }, children: [new TextRun("Düz "), new TextRun({ text: "eğik", italics: true }), new FootnoteReferenceRun(1)] }),
        new Paragraph({ numbering: { reference: "maddeler", level: 0 }, children: [new TextRun("Birinci")] }),
        new Paragraph({ numbering: { reference: "maddeler", level: 0 }, children: [new TextRun("İkinci")] }),
        new Table({ rows: [
          new TableRow({ children: [new TableCell({ columnSpan: 2, children: [new Paragraph("Başlık")] })] }),
          new TableRow({ children: [new TableCell({ children: [new Paragraph("A")] }), new TableCell({ children: [new Paragraph("B")] })] }),
        ] }),
        new Paragraph({ children: [new ImageRun({ type: "png", data: PNG, transformation: { width: 96, height: 48 } })] }),
        new Paragraph({ children: [new PageBreak()] }),
        new Paragraph("Son sayfa"),
      ],
    }],
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}

describe("Word belgesi açma", () => {
  it("biçimi, listeyi, tabloyu, görseli ve anteti taşır", async () => {
    const { docModel, editorJson, warnings } = await importDocxArchive(await sample());
    const [title, body] = docModel.blocks;
    expect(title).toMatchObject({ alignment: "center", inlines: [{ text: "İSTANBUL ASLİYE HUKUK MAHKEMESİNE", style: { bold: true } }] });
    expect(body).toMatchObject({ alignment: "justify", firstLineIndent: 48 });
    expect(editorJson.content?.map((node) => node.type)).toEqual([
      "paragraph", "paragraph", "orderedList", "table", "image", "horizontalRule", "paragraph",
    ]);
    expect(docModel.blocks.find((block) => block.kind === "image")).toMatchObject({ widthPt: 72, heightPt: 36 });
    expect(docModel.blocks.find((block) => block.kind === "table")).toMatchObject({ border: "single", rows: [{ cells: [{ colSpan: 2 }] }, { cells: [{}, {}] }] });
    expect(docModel.page).toMatchObject({ headerText: "ÖRNEK BÜRO", footerText: "", showPageNumbers: true });
    expect(warnings).toEqual([]);
    expect(editorJson.content?.[1]?.content?.at(-1)).toMatchObject({ type: "footnote", attrs: { content: "Dipnot metni" } });

    const { contentXml, validation } = exportUdfFromEditorJson(editorJson);
    expect(validation.ok).toBe(true);
    expect(contentXml).toContain("DİPNOTLAR\n1 Dipnot metni");
    expect(contentXml.match(/Numbered="true"/g)).toHaveLength(2);
    expect(contentXml).toContain("ÖRNEK BÜRO");
  });

  it("üstbilgideki sayfa numarasını altbilgiye taşır ve bunu bildirir", async () => {
    const open = async (children: Paragraph[]) =>
      importDocxArchive(new Uint8Array(await Packer.toBuffer(new Document({
        sections: [{ headers: { default: new Header({ children }) }, children: [new Paragraph("Metin")] }],
      }))));
    const number = () => new Paragraph({ children: [new TextRun({ children: ["Sayfa ", PageNumber.CURRENT] })] });

    const plain = await open([number()]);
    expect(plain.docModel.page).toMatchObject({ headerText: "", showPageNumbers: true });
    expect(plain.warnings).toEqual(["Üstbilgideki sayfa numarası altbilgiye taşındı."]);

    const named = await open([new Paragraph("ÖRNEK BÜRO"), number()]);
    expect(named.docModel.page).toMatchObject({ headerText: "ÖRNEK BÜRO", showPageNumbers: true });

    const logo = await open([new Paragraph({ children: [new ImageRun({ type: "png", data: PNG, transformation: { width: 96, height: 48 } })] }), number()]);
    expect(logo.docModel.source?.header?.blocks.some((block) => block.kind === "image")).toBe(true);
  });

  it("önceki bölümden devralınan anteti ve altbilgiyi alır", async () => {
    const page = (children: (string | typeof PageNumber.CURRENT)[]) => [new Paragraph({ children: [new TextRun({ children })] })];
    const doc = new Document({
      sections: [
        { headers: { default: new Header({ children: page(["ÖRNEK BÜRO"]) }) }, footers: { default: new Footer({ children: page(["Sayfa ", PageNumber.CURRENT]) }) }, children: [new Paragraph("Bir")] },
        { children: [new Paragraph("İki")] },
      ],
    });
    const { docModel } = await importDocxArchive(new Uint8Array(await Packer.toBuffer(doc)));
    expect(docModel.page).toMatchObject({ headerText: "ÖRNEK BÜRO", footerText: "", showPageNumbers: true });
  });

  it("metnin içindeki sayfa alanını üstbilgi numarası saymaz", async () => {
    const doc = new Document({
      sections: [{ children: [new Paragraph({ children: [new TextRun({ children: ["Bkz. ", PageNumber.CURRENT] })] })] }],
    });
    const { docModel, warnings } = await importDocxArchive(new Uint8Array(await Packer.toBuffer(doc)));
    expect(docModel.page?.showPageNumbers).toBe(false);
    expect(warnings).toEqual([]);
  });

  it("eski veya parolalı dosyada ne yapılacağını söyler", async () => {
    await expect(importDocxArchive(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).rejects.toThrow(".docx olarak kaydedip");
    await expect(importDocxArchive(new Uint8Array(40))).rejects.toThrow("geçerli bir Word");
  });
});
