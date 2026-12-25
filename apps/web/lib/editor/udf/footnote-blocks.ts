import type { BlockNode, InlineNode, ParagraphNode, TextInline } from "./types";
import { ptToPx } from "./units";

/** Dosyalarda ve ekranda notların üstündeki başlık. */
export const FOOTNOTE_HEADING = "DİPNOTLAR";
const FOOTNOTE_BLOCK = "footnotes";
const NOTE_SIZE_PX = ptToPx(10);

export const isFootnoteBlock = (block: BlockNode) => block.kind === "paragraph" && block.sourceNodeType === FOOTNOTE_BLOCK;

function paragraphsOf(blocks: BlockNode[]): ParagraphNode[] {
  return blocks.flatMap((block) => {
    if (block.kind === "paragraph") return [block];
    return block.kind === "table" ? block.rows.flatMap((row) => row.cells.flatMap((cell) => cell.paragraphs)) : [];
  });
}

const textRuns = (blocks: BlockNode[]) => paragraphsOf(blocks).flatMap((paragraph) => paragraph.inlines.filter((inline): inline is TextInline => inline.kind === "text"));

const noteParagraph = (inlines: InlineNode[], spaceBefore?: number): ParagraphNode => ({
  kind: "paragraph",
  alignment: "justify",
  inlines,
  preserveEmpty: false,
  sourceNodeType: FOOTNOTE_BLOCK,
  ...(spaceBefore ? { spaceBefore } : {}),
  spaceAfter: ptToPx(2),
});

/**
 * Dipnotlara sırayla numara verir ve metinlerini belgenin sonuna ekler. UDF'de sayfa altı dipnotu
 * için bir yer görülmediğinden numara üst simge, notlar düz metin olarak yazılır.
 */
export function appendFootnotes(blocks: BlockNode[]): void {
  const notes = textRuns(blocks).filter((inline) => inline.footnote !== undefined);
  if (!notes.length) return;
  notes.forEach((inline, index) => (inline.text = String(index + 1)));
  const { fontFamily } = notes[0]!.style;
  const style = { ...(fontFamily ? { fontFamily } : {}), fontSize: NOTE_SIZE_PX };
  blocks.push(
    noteParagraph([{ kind: "text", text: FOOTNOTE_HEADING, style: { ...style, bold: true } }], ptToPx(18)),
    ...notes.map(({ text, footnote }) =>
      noteParagraph([
        { kind: "text", text, style: { ...style, superscript: true } },
        { kind: "text", text: ` ${footnote}`, style },
      ]),
    ),
  );
}

const plain = (paragraph: ParagraphNode) => paragraph.inlines.map((inline) => (inline.kind === "text" ? inline.text : inline.kind === "image" ? "\ufffc" : " ")).join("");

/**
 * Bu editörün yazdığı UDF'deki not listesini yeniden düzenlenebilir dipnotlara çevirir. Metindeki
 * numaralarla liste birebir tutmuyorsa (örneğin "m²" yüzünden) hiçbir şey değişmez, metin olduğu gibi kalır.
 */
export function restoreFootnotes(blocks: BlockNode[]): void {
  let start = blocks.length - 1;
  while (start >= 0) {
    const block = blocks[start];
    if (block?.kind !== "paragraph") return;
    if (plain(block).trim() === FOOTNOTE_HEADING) break;
    start -= 1;
  }
  if (start < 0) return;
  const rows = (blocks.slice(start + 1) as ParagraphNode[]).filter((row) => plain(row).trim());
  const notes: string[] = [];
  for (const row of rows) {
    const [mark, ...rest] = row.inlines;
    if (mark?.kind !== "text" || !mark.style.superscript || mark.text.trim() !== String(notes.length + 1)) return;
    const text = plain({ ...row, inlines: rest }).trim();
    if (!text) return;
    notes.push(text);
  }
  const marks = textRuns(blocks.slice(0, start)).filter((inline) => inline.style.superscript && inline.text.trim());
  if (!notes.length || marks.length !== notes.length || marks.some((inline, index) => inline.text !== String(index + 1))) return;
  marks.forEach((inline, index) => (inline.footnote = notes[index]));
  blocks.splice(start);
}
