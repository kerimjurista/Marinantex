import { Fragment, Slice, type Node as ProseMirrorNode, type ResolvedPos } from "@tiptap/pm/model";
import { Selection, SelectionRange, TextSelection } from "@tiptap/pm/state";
import type { Mappable } from "@tiptap/pm/transform";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

type Range = { from: number; to: number };

class MultiBookmark {
  constructor(private readonly ranges: Range[]) {}
  map(mapping: Mappable) {
    return new MultiBookmark(this.ranges.map(({ from, to }) => ({ from: mapping.map(from, 1), to: mapping.map(to, -1) })));
  }
  resolve(doc: ProseMirrorNode): Selection {
    return MultiSelection.create(doc, this.ranges);
  }
}

/** Belgenin ayrı yerlerindeki yazıların birlikte seçimi; biçim komutları hepsine uygulanır. */
export class MultiSelection extends Selection {
  constructor(ranges: readonly SelectionRange[]) {
    super(ranges[0]!.$from, ranges[0]!.$to, ranges);
    this.visible = false;
  }

  /** Geçerli aralık kalmadıysa sıradan imleç döner. */
  static create(doc: ProseMirrorNode, ranges: readonly Range[]): Selection {
    const inside = ranges.filter(({ from, to }) => from < to && to <= doc.content.size).map(({ from, to }) => [doc.resolve(from), doc.resolve(to)] as [ResolvedPos, ResolvedPos]);
    const valid = inside.filter(([$from, $to]) => $from.parent.isTextblock && $from.sameParent($to));
    const [first] = valid;
    if (!first) return Selection.near(doc.resolve(Math.min(ranges[0]?.from ?? 0, doc.content.size)));
    if (valid.length === 1) return TextSelection.between(first[0], first[1]);
    return new MultiSelection(valid.map(([$from, $to]) => new SelectionRange($from, $to)));
  }

  private get list(): Range[] {
    return this.ranges.map(({ $from, $to }) => ({ from: $from.pos, to: $to.pos }));
  }

  map(doc: ProseMirrorNode, mapping: Mappable): Selection {
    return new MultiBookmark(this.list).map(mapping).resolve(doc);
  }

  eq(other: Selection): boolean {
    return other instanceof MultiSelection && JSON.stringify(other.list) === JSON.stringify(this.list);
  }

  content(): Slice {
    return new Slice(Fragment.fromArray(this.ranges.map(({ $from, $to }) => $from.parent.cut($from.parentOffset, $to.parentOffset))), 1, 1);
  }

  toJSON() {
    return { type: "multi", ranges: this.list };
  }

  static fromJSON(doc: ProseMirrorNode, json: { ranges: Range[] }): Selection {
    return MultiSelection.create(doc, json.ranges);
  }

  getBookmark() {
    return new MultiBookmark(this.list);
  }

  decorations(doc: ProseMirrorNode): DecorationSet {
    return DecorationSet.create(doc, this.list.map(({ from, to }) => Decoration.inline(from, to, { class: "multi-selected" })));
  }
}

Selection.jsonID("multi", MultiSelection);
