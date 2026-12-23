import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

/** Dilekçenin eki. `was` belgedeki eski numarasıdır; sıra değişince metindeki atıflar da yenilenir. */
export interface Exhibit {
  name: string;
  was: number | null;
}

const HEADING = /^EK(?:LER)?[ \t]*:?$/iu;
const LINE = /^Ek[ \t]*-?[ \t]*(\d+)[ \t]*[:.)–-]?[ \t]*(.*)$/iu;
/** "Ek 1 ay" gibi sözler atıf değildir; tireli yazım veya parantez aranır. */
const REFERENCE = /(?<![\p{L}\d])(EK-|Ek-|ek-|(?<=\([ \t]*)(?:EK|Ek|ek)[ \t])(\d+)(?!\d)/gu;

interface ExhibitBlock {
  /** Başlıktan sonraki listenin yeri. */
  from: number;
  to: number;
  model: ProseMirrorNode | null;
  exhibits: Exhibit[];
}

/** "EKLER" başlığı ve altındaki liste. Birden çok başlık varsa sonuncusu geçerlidir. */
export function findExhibits(doc: ProseMirrorNode): ExhibitBlock | null {
  let found: ExhibitBlock | null = null;
  let open = false;
  doc.forEach((node, pos) => {
    const text = node.isTextblock ? node.textContent.trim() : "";
    if (node.isTextblock && HEADING.test(text)) {
      found = { from: pos + node.nodeSize, to: pos + node.nodeSize, model: null, exhibits: [] };
      open = true;
      return;
    }
    if (!open || !found) return;
    const block: ExhibitBlock = found;
    const line = LINE.exec(text);
    if (line) block.exhibits.push({ name: line[2]!.trim(), was: Number(line[1]) });
    else if (node.type.name === "orderedList" && !block.exhibits.length) {
      node.forEach((item) => {
        const name = item.textContent.trim();
        if (name) block.exhibits.push({ name, was: block.exhibits.length + 1 });
      });
    } else {
      open = false;
      return;
    }
    block.model ??= node.isTextblock ? node : null;
    block.to = pos + node.nodeSize;
  });
  return found;
}

/** Metinde geçen, listede karşılığı olmayan ek numaraları. */
export function missingExhibits(doc: ProseMirrorNode, count: number): number[] {
  const list = findExhibits(doc);
  const missing = new Set<number>();
  doc.descendants((node, pos) => {
    if (!node.isText || (list && pos >= list.from && pos < list.to)) return;
    for (const match of (node.text ?? "").matchAll(REFERENCE)) if (Number(match[2]) > count || Number(match[2]) < 1) missing.add(Number(match[2]));
  });
  return [...missing].sort((a, b) => a - b);
}

/**
 * Ek listesini belgeye yazar ve metindeki "Ek-1" atıflarını yeni sıraya göre numaralandırır.
 * Liste yoksa belgenin sonuna eklenir. Listeden çıkarılan eklerin metindeki atıfları olduğu gibi kalır.
 */
export function writeExhibits(editor: Editor, exhibits: Exhibit[]): { removedReferences: number[] } {
  const { state, view } = editor;
  const { schema, doc, tr } = state;
  const paragraph = schema.nodes.paragraph!;
  const list = findExhibits(doc);
  const renumber = new Map(exhibits.flatMap((item, index) => (item.was ? [[item.was, index + 1] as const] : [])));
  const removed = new Set((list?.exhibits ?? []).flatMap(({ was }) => (was && !renumber.has(was) ? [was] : [])));
  const removedReferences = new Set<number>();
  const changes: { from: number; to: number; text: string; node: ProseMirrorNode }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText || (list && pos >= list.from && pos < list.to)) return;
    for (const match of (node.text ?? "").matchAll(REFERENCE)) {
      const number = Number(match[2]);
      if (removed.has(number)) removedReferences.add(number);
      const next = renumber.get(number);
      if (!next || next === number) continue;
      const from = pos + match.index + match[1]!.length;
      changes.push({ from, to: from + match[2]!.length, text: String(next), node });
    }
  });

  const attrs = list?.model?.attrs ?? { textAlign: "left" };
  const lines = exhibits.map(({ name }, index) => paragraph.create(attrs, schema.text(`Ek-${index + 1}: ${name}`)));
  // Liste metnin sonundadır; atıflar konumlar kaymadan sondan başa yazılır.
  const edits: { at: number; run: () => void }[] = changes.map((change) => ({
    at: change.from,
    run: () => void tr.replaceWith(change.from, change.to, schema.text(change.text, change.node.marks)),
  }));
  if (list) edits.push({ at: list.from, run: () => void (lines.length ? tr.replaceWith(list.from, list.to, lines) : tr.delete(list.from, list.to)) });
  else if (lines.length) {
    const heading = paragraph.create({ textAlign: "left" }, schema.text("EKLER", schema.marks.bold ? [schema.marks.bold.create()] : []));
    const blank = doc.lastChild?.isTextblock && !doc.lastChild.content.size ? [] : [paragraph.create()];
    edits.push({ at: doc.content.size, run: () => void tr.insert(doc.content.size, [...blank, heading, ...lines]) });
  }
  for (const edit of edits.sort((a, b) => b.at - a.at)) edit.run();
  if (tr.docChanged) view.dispatch(tr);
  return { removedReferences: [...removedReferences].sort((a, b) => a - b) };
}
