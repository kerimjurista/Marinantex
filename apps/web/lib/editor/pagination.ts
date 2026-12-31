import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

/**
 * Belge tek parça kalır, sayfa araları yalnızca ekranda gösterilir. Metin, sayfa aralarına konan
 * kayan (float) kutuların çevresinden aktığı için satırlar kendiliğinden sonraki sayfaya geçer.
 * Tablolar kayan kutunun yanına sığmaz; onlar satır arasından, boş bir satırla bölünür.
 */

/** Bir sayfada metnin durabileceği dikey aralık; ilk sayfanın üst kenarından piksel olarak. */
export type PageBox = { top: number; bottom: number };
export type PageBoxOf = (page: number) => PageBox;

/** Ekrandaki iki sayfa arasındaki boşluk (px). */
export const PAGE_GAP_PX = 16;
const EPSILON = 0.75;
const MAX_PAGES = 2000;

export function createPageBoxes(sheetHeight: number, edges: (page: number) => { top: number; bottom: number }): PageBoxOf {
  return (page) => {
    const start = page * (sheetHeight + PAGE_GAP_PX);
    const { top, bottom } = edges(page);
    // Çok büyük antet metne yer bırakmazsa sayfalar sonsuza gitmesin.
    return { top: start + Math.min(top, sheetHeight - 96), bottom: start + Math.max(sheetHeight - bottom, Math.min(top, sheetHeight - 96) + 48) };
  };
}

/** Verilen yüksekliğin düştüğü sayfa; sayfa arasına düşen nokta sonraki sayfanındır. */
export function pageAt(y: number, boxOf: PageBoxOf): number {
  let page = 0;
  while (page < MAX_PAGES && y > boxOf(page).bottom + EPSILON) page += 1;
  return page;
}

export type TablePlan = {
  /** Bölünen satırlar: bu satırdan önce konacak boşluk. */
  breaks: Array<{ row: number; height: number }>;
  /** Tablonun üstünden geçtiği sayfa araları; bunlar tabloyu aşağı itmemeli. */
  crossed: number[];
};

/** Tabloyu satır aralarından sayfalara böler. `splittable`, satırın üstünden bölünebildiğini gösterir. */
export function planTable(start: number, rows: Array<{ height: number; splittable: boolean }>, boxOf: PageBoxOf): TablePlan {
  const breaks: TablePlan["breaks"] = [];
  const crossed: number[] = [];
  let page = pageAt(start, boxOf);
  let y = Math.max(start, boxOf(page).top);
  // Birleştirilmiş hücreli satırlar birlikte taşınır.
  const groups: Array<{ row: number; height: number }> = [];
  rows.forEach((row, index) => {
    const last = groups.at(-1);
    if (last && !row.splittable) last.height += row.height;
    else groups.push({ row: index, height: row.height });
  });
  groups.forEach((group, index) => {
    const box = boxOf(page);
    if (y + group.height > box.bottom + EPSILON && y > box.top + EPSILON) {
      const next = boxOf(page + 1).top;
      // İlk satır sığmıyorsa tablo bütünüyle sonraki sayfada başlar; bunu sayfa arası zaten yapar.
      if (index > 0) {
        breaks.push({ row: group.row, height: next - y });
        crossed.push(page);
      }
      page += 1;
      y = next;
    }
    y += group.height;
    // Bir sayfadan uzun satır bölünemez, sayfa arasının üstünden geçer.
    while (y > boxOf(page).bottom + EPSILON && page < MAX_PAGES) {
      crossed.push(page);
      page += 1;
    }
  });
  return { breaks, crossed };
}

type Fill = { pos: number; height: number; kind: "line" } | { pos: number; height: number; kind: "keep" } | { pos: number; height: number; kind: "break" } | { pos: number; height: number; kind: "row"; columns: number };
export type PageLayout = { pages: number; crossed: number[]; fills: Fill[] };

const paginationKey = new PluginKey<DecorationSet>("udf-pagination");

function rowFill(height: number, columns: number) {
  return () => {
    const row = document.createElement("tr");
    row.dataset.pageSpacer = "";
    row.contentEditable = "false";
    row.setAttribute("aria-hidden", "true");
    const cell = row.appendChild(document.createElement("td"));
    cell.colSpan = columns;
    cell.style.cssText = `height:${height}px;padding:0!important;border-width:0!important;background:none!important`;
    return row;
  };
}

function keepFill(height: number) {
  return () => {
    const space = document.createElement("div");
    space.dataset.pageSpacer = "";
    space.contentEditable = "false";
    space.setAttribute("aria-hidden", "true");
    space.style.height = `${height}px`;
    return space;
  };
}

/**
 * Boş satırın genişliği yoktur; sayfa arasındaki kutunun yanına "sığdığı" için imleç kâğıdın dışında, sağ kenarda çizilir.
 * Bir piksellik bu kutu satırı sonraki sayfaya indirir. Boş paragrafınkini `BLANK_LINE_CSS`, Shift+Enter ile açılanınkini `lineFill` koyar.
 */
export const BLANK_LINE_CSS = `[data-paged] .ProseMirror :is(p, h1, h2, h3, h4, h5, h6):not(.is-editor-empty):has(> br:first-child)::before { content: ""; display: inline-block; width: 1px; }
[data-paged] .ProseMirror [data-blank-line] { display: inline-block; width: 1px; }`;

function lineFill() {
  const line = document.createElement("span");
  line.dataset.blankLine = "";
  line.setAttribute("aria-hidden", "true");
  return line;
}

/** Shift+Enter ile açılan boş satırların başları. */
export function blankLines(doc: ProseMirrorNode): number[] {
  const found: number[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "table") return false;
    if (!node.isTextblock) return true;
    node.forEach((child, offset, index) => {
      if (child.type.name !== "hardBreak") return;
      const next = node.maybeChild(index + 1);
      if (!next || next.type.name === "hardBreak") found.push(pos + 1 + offset + child.nodeSize);
    });
    return false;
  });
  return found;
}

function toDecorations(doc: ProseMirrorNode, fills: Fill[]): DecorationSet {
  return DecorationSet.create(
    doc,
    fills.map((fill) =>
      fill.kind === "line"
        ? Decoration.widget(fill.pos, lineFill, { side: -1, key: "blank-line", ignoreSelection: true })
        : fill.kind === "break"
        ? Decoration.node(fill.pos, fill.pos + 1, { style: `height:${fill.height}px`, class: "page-break" })
        : fill.kind === "keep"
        ? Decoration.widget(fill.pos, keepFill(fill.height), { side: -1, key: `keep-${fill.height}`, ignoreSelection: true })
        : Decoration.widget(fill.pos, rowFill(fill.height, fill.columns), { side: -1, key: `row-${fill.height}-${fill.columns}`, ignoreSelection: true }),
    ),
  );
}

/** Sayfa sonlarının ve bölünen tabloların boşluklarını tutar; belgeye ve geri alma geçmişine yazılmaz. */
export const Pagination = Extension.create({
  name: "udfPagination",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: paginationKey,
        state: {
          init: () => DecorationSet.empty,
          apply: (tr, current) => {
            const fills = tr.getMeta(paginationKey) as Fill[] | undefined;
            return fills ? toDecorations(tr.doc, fills) : current.map(tr.mapping, tr.doc);
          },
        },
        props: { decorations: (state) => paginationKey.getState(state) },
      }),
    ];
  },
});

export function applyFills(view: EditorView, fills: Fill[]) {
  view.dispatch(view.state.tr.setMeta(paginationKey, fills).setMeta("addToHistory", false));
}

/**
 * Birlikte kalması gereken bölüm sayfaya sığmıyorsa önüne konacak boşluk. Bölüm iki sayfaya yayılmışsa
 * ölçülen yüksekliğin içinde sayfa arası da vardır. Bir sayfadan uzun bölüm yerinde kalır.
 */
export function keepSpace(start: number, measured: number, boxOf: PageBoxOf): number {
  let page = pageAt(start, boxOf);
  const box = boxOf(page);
  const top = Math.max(start, box.top);
  let end = top + measured;
  let height = measured;
  while (end > boxOf(page).bottom + EPSILON && boxOf(page + 1).top <= end && page < MAX_PAGES) {
    height -= boxOf(page + 1).top - boxOf(page).bottom;
    page += 1;
  }
  end = top + height;
  if (end <= box.bottom + EPSILON || top <= box.top + EPSILON || height > box.bottom - box.top) return 0;
  return box.bottom - start;
}

const round = (value: number) => Math.round(value * 4) / 4;

/** Ekrandaki belgeyi ölçer. Bir boşluk eklenince altındakiler kayar; sonuç değişmeyene kadar yinelenir. */
export function measureLayout(view: EditorView, originTop: number, scale: number, boxOf: PageBoxOf): PageLayout {
  const { doc } = view.state;
  const fills: Fill[] = [];
  const crossed = new Set<number>();
  for (const pos of blankLines(doc)) fills.push({ pos, kind: "line", height: 0 });
  const box = (element: Element) => {
    const rect = element.getBoundingClientRect();
    return { top: (rect.top - originTop) / scale, bottom: (rect.bottom - originTop) / scale };
  };
  let bottom = 0;
  const own = (element: Element | null): Element | null => (element?.matches("[data-page-spacer]") ? own(element.previousElementSibling) : element);
  let keptUntil = 0;
  doc.forEach((node, offset, index) => {
    if (index < keptUntil || !node.isTextblock || !(node.attrs.keepNext || node.attrs.keepLines)) return;
    const elements: HTMLElement[] = [];
    let at = offset;
    let last = index;
    for (; last < doc.childCount; last += 1) {
      const child = doc.child(last);
      const element = view.nodeDOM(at);
      if (!(element instanceof HTMLElement) || child.type.name === "horizontalRule") break;
      elements.push(element);
      if (!child.isTextblock || !child.attrs.keepNext) break;
      at += child.nodeSize;
    }
    const first = elements[0];
    const end = elements[elements.length - 1];
    if (!first || !end) return;
    keptUntil = index + elements.length;
    const previous = own(first.previousElementSibling);
    const style = getComputedStyle(first);
    const margin = parseFloat(style.marginTop) || 0;
    const start = previous && !previous.contains(first) ? box(previous).bottom + Math.max(margin, parseFloat(getComputedStyle(previous).marginBottom) || 0) : boxOf(0).top + margin;
    // Zincirin sonundaki paragrafın yalnız ilk satırı öncekiyle kalmak zorundadır.
    const wholeEnd = Boolean(doc.child(keptUntil - 1).attrs.keepLines) || elements.length === 1;
    const endBox = box(end);
    const until = wholeEnd ? endBox.bottom : Math.min(endBox.bottom, endBox.top + (parseFloat(getComputedStyle(end).lineHeight) || 20));
    const height = keepSpace(start, until - Math.min(box(first).top, until), boxOf);
    if (height) fills.push({ pos: offset, kind: "keep", height: round(height) });
  });
  doc.forEach((node, offset, index) => {
    const isLast = index === doc.childCount - 1;
    const isTable = node.type.name === "table";
    if (node.type.name !== "horizontalRule" && !isTable && !isLast) return;
    const element = view.nodeDOM(offset);
    if (!(element instanceof HTMLElement)) return;
    if (node.type.name === "horizontalRule") {
      const { top } = box(element);
      fills.push({ pos: offset, kind: "break", height: round(boxOf(pageAt(top, boxOf) + 1).top - top) });
    }
    if (isTable) {
      const table = element.querySelector("table") ?? element;
      // Sayfa arası tabloyu aşağı itmiş olabilir; asıl yeri kendinden önceki bloğun bitişidir.
      const previous = own(element.previousElementSibling);
      const margin = parseFloat(getComputedStyle(element).marginTop) || 0;
      // Çerçevenin içindeki pay; tablo çerçevesinden ayrı da itilebildiği için ekrandaki farktan değil, biçimden okunur.
      const inset = table === element ? 0 : (parseFloat(getComputedStyle(element).paddingTop) || 0) + (parseFloat(getComputedStyle(table).marginTop) || 0);
      const start =
        (previous ? box(previous).bottom + Math.max(margin, parseFloat(getComputedStyle(previous).marginBottom) || 0) : boxOf(0).top + margin) + inset;
      let covered = 0;
      let columns = 0;
      node.firstChild?.forEach((cell) => {
        columns += (cell.attrs.colspan as number | undefined) ?? 1;
      });
      const positions: number[] = [];
      const rows = Array.from({ length: node.childCount }, (_, row) => {
        const splittable = covered <= 0;
        node.child(row).forEach((cell) => {
          covered = Math.max(covered, (cell.attrs.rowspan as number | undefined) ?? 1);
        });
        covered -= 1;
        const pos: number = row === 0 ? offset + 1 : (positions[row - 1] ?? 0) + node.child(row - 1).nodeSize;
        positions.push(pos);
        const rowElement = view.nodeDOM(pos);
        const size = rowElement instanceof HTMLElement ? box(rowElement) : { top: 0, bottom: 0 };
        return { height: size.bottom - size.top, splittable };
      });
      const plan = planTable(start, rows, boxOf);
      for (const { row, height } of plan.breaks) fills.push({ pos: positions[row] ?? offset + 1, kind: "row", height: round(height), columns });
      plan.crossed.forEach((page) => crossed.add(page));
    }
    if (isLast) bottom = box(element).bottom;
  });
  const notes = view.dom.querySelector("[data-footnote-list]");
  if (notes) bottom = box(notes).bottom;
  return { pages: pageAt(bottom, boxOf) + 1, crossed: [...crossed].sort((a, b) => a - b), fills };
}
