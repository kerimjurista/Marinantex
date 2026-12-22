import type { BlockNode, DocModel, ParagraphNode } from "../udf/types";

export function blockParagraphs(blocks: BlockNode[]): ParagraphNode[] {
  return blocks.flatMap((block) => {
    if (block.kind === "paragraph") return [block];
    return block.kind === "table" ? block.rows.flatMap((row) => row.cells.flatMap((cell) => cell.paragraphs)) : [];
  });
}

export function paragraphText(paragraph: ParagraphNode): string {
  return paragraph.inlines
    .map((inline) => (inline.kind === "text" ? inline.text : inline.kind === "tab" ? "\t" : inline.kind === "lineBreak" ? "\n" : ""))
    .join("");
}

/** Gövdedeki satırlar; tablo hücreleri de sırayla yer alır. */
export function documentLines(model: DocModel): string[] {
  return blockParagraphs(model.blocks).flatMap((paragraph) => paragraphText(paragraph).split("\n"));
}
