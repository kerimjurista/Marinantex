import { Node, mergeAttributes } from "@tiptap/core";
import { ptToPx } from "../../../lib/editor/udf/units";

/** UDF'de yazıyla aynı satırda duran görsel; örneğin antetteki küçük logo veya e-imza işareti. */
export const InlineImage = Node.create({
  name: "inlineImage",
  group: "inline",
  inline: true,
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: null },
      widthPt: { default: null, parseHTML: (el) => Number(el.getAttribute("data-width-pt")) || null, renderHTML: ({ widthPt }) => (widthPt ? { "data-width-pt": widthPt } : {}) },
      heightPt: { default: null, parseHTML: (el) => Number(el.getAttribute("data-height-pt")) || null, renderHTML: ({ heightPt }) => (heightPt ? { "data-height-pt": heightPt } : {}) },
    };
  },
  parseHTML() {
    return [{ tag: "img[data-inline-image]", priority: 60 }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const { widthPt } = node.attrs as { widthPt: number | null };
    const size = widthPt ? `width:${ptToPx(widthPt)}px;` : "";
    return ["img", mergeAttributes(HTMLAttributes, { "data-inline-image": "", alt: "", style: `display:inline;vertical-align:baseline;margin:0;${size}max-width:100%;height:auto` })];
  },
});
