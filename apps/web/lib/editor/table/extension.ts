import { Extension } from "@tiptap/core";
import { TableView } from "@tiptap/extension-table";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { ALL_EDGES, readEdges } from "../udf/tableLayout";
import { cssColorToHex, cssLengthToPx } from "../udf/units";
import { insertBeside } from "./commands";
import { pasteCells } from "./paste-cells";
import { tableResize } from "./resize";

const SIDES = [["t", "top"], ["r", "right"], ["b", "bottom"], ["l", "left"]] as const;
export const EDGE_LINE = "1px solid #000";

/** Hazır görünümlerin ekranda da görünmesi için tablo öğesine stil adını yazar. */
export class StyledTableView extends TableView {
  constructor(node: ProseMirrorNode, cellMinWidth: number) {
    super(node, cellMinWidth);
    this.table.dataset.tableStyle = String(node.attrs.tableStyle ?? "grid");
  }

  update(node: ProseMirrorNode): boolean {
    if (!super.update(node)) return false;
    this.table.dataset.tableStyle = String(node.attrs.tableStyle ?? "grid");
    return true;
  }
}

/** Hücre rengi, dikey hizalama, tek tek kenarlar ve satır yüksekliği. */
export const TableLook = Extension.create({
  name: "tableLook",
  // Kenar sürükleme ve Sekme tuşu, tablonun kendi davranışından önce bakılır.
  priority: 1000,
  addGlobalAttributes() {
    return [
      {
        types: ["tableCell", "tableHeader"],
        attributes: {
          background: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const color = cssColorToHex(element.style.backgroundColor || element.getAttribute("bgcolor"));
              return color && color !== "#ffffff" ? color : null;
            },
            renderHTML: ({ background }: { background?: string | null }) => (background ? { style: `background-color:${background}` } : {}),
          },
          verticalAlign: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const align = element.style.verticalAlign || element.getAttribute("valign");
              return align === "middle" || align === "bottom" ? align : null;
            },
            renderHTML: ({ verticalAlign }: { verticalAlign?: string | null }) => (verticalAlign ? { style: `vertical-align:${verticalAlign}` } : {}),
          },
          edges: {
            default: null,
            parseHTML: (element: HTMLElement) => readEdges(element.dataset.edges) ?? null,
            renderHTML: ({ edges }: { edges?: string | null }) => {
              const own = readEdges(edges);
              if (own === undefined) return {};
              return { "data-edges": own, style: SIDES.map(([edge, side]) => `border-${side}:${own.includes(edge) ? EDGE_LINE : "none"}`).join(";") };
            },
          },
        },
      },
      {
        types: ["tableRow"],
        attributes: {
          height: {
            default: null,
            parseHTML: (element: HTMLElement) => cssLengthToPx(element.style.height) || null,
            renderHTML: ({ height }: { height?: number | null }) => (height ? { style: `height:${height}px` } : {}),
          },
        },
      },
    ];
  },
  addKeyboardShortcuts() {
    return {
      // Son hücrede Sekme, Word'deki gibi üstündekiyle aynı görünen yeni satır açar.
      Tab: () => {
        if (!this.editor.isActive("table")) return false;
        if (this.editor.commands.goToNextCell()) return true;
        insertBeside(this.editor, "below");
        return this.editor.commands.goToNextCell();
      },
    };
  },
  addProseMirrorPlugins() {
    return [tableResize(), pasteCells()];
  },
});

/** Yapıştırılan hücrenin çizgisi yazılıysa `data-edges` değeri; dört kenarı da çizgiliyse `undefined`. */
export function pastedEdges(style: CSSStyleDeclaration): string | undefined {
  const values = SIDES.map(([edge, side]) => [edge, style.getPropertyValue(`border-${side}-style`)] as const);
  if (values.every(([, value]) => !value)) return undefined;
  const edges = values.filter(([, value]) => value && value !== "none" && value !== "hidden").map(([edge]) => edge).join("");
  return edges === ALL_EDGES ? undefined : edges;
}
