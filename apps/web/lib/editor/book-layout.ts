import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { DOMSerializer } from "@tiptap/pm/model";
import { createPageBoxes, keepSpace, pageAt, planTable, type PageBoxOf } from "./pagination";
import { acceptedFragment } from "./suggestions";

/**
 * Belgenin salt okunur kopyasını kitap sayfalarına böler. Editördeki sayfalardan farkı: sayfanın boyu
 * ekrana göredir ve her dipnot, numarasının bulunduğu sayfanın altında durur.
 */

export interface BookSize {
  /** Sayfanın ölçüleri; yazı boyutu bunları bölerek büyür. */
  width: number;
  height: number;
  marginX: number;
  marginY: number;
}
export interface BookNote {
  number: number;
  text: string;
}
export interface BookLayout {
  pages: number;
  /** Her sayfanın dipnotları. */
  notes: BookNote[][];
  /** Her üst düzey bloğun başladığı sayfa; pencere boyutu değişince okunan yer buradan bulunur. */
  blockPages: number[];
}

/** Dipnotlar sayfanın yarısından çoğunu kaplamaz; fazlası kaydırılarak okunur. */
export const NOTES_SHARE = 0.5;

/** Belgenin okunacak hâli: öneriler kabul edilmiş sayılır, yorum ve yazım işaretleri yoktur. */
export function renderBook(doc: ProseMirrorNode, size: BookSize): { flow: HTMLElement; notes: BookNote[] } {
  const flow = document.createElement("div");
  flow.className = "ProseMirror";
  flow.append(DOMSerializer.fromSchema(doc.type.schema).serializeFragment(acceptedFragment(doc.content)));
  const notes = [...flow.querySelectorAll<HTMLElement>("sup[data-footnote]")].map((mark, index) => {
    const text = mark.title;
    // Numaraya basınca not açılır; fareyle bekleyince ikinci bir kutu çıkmasın.
    mark.removeAttribute("title");
    mark.textContent = String(index + 1);
    mark.dataset.note = String(index + 1);
    mark.setAttribute("role", "button");
    mark.setAttribute("aria-label", `Dipnot ${index + 1}`);
    mark.tabIndex = 0;
    return { number: index + 1, text };
  });
  for (const block of flow.querySelectorAll("p, h1, h2, h3, h4, h5, h6")) if (!block.childNodes.length) block.append(document.createElement("br"));
  for (const link of flow.querySelectorAll("a")) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  for (const input of flow.querySelectorAll("input")) input.disabled = true;
  // A4 için verilmiş geniş girinti, telefon ekranında yazıya yer bırakmaz.
  const widest = (size.width - 2 * size.marginX) * 0.3;
  if (size.width < 560) {
    for (const block of flow.querySelectorAll<HTMLElement>("p, h1, h2, h3, h4, h5, h6")) {
      for (const side of ["marginLeft", "marginRight"] as const) if (parseFloat(block.style[side]) > widest) block.style[side] = `${widest}px`;
      if (Math.abs(parseFloat(block.style.textIndent)) > widest) block.style.textIndent = `${Math.sign(parseFloat(block.style.textIndent)) * widest}px`;
    }
  }
  return { flow, notes };
}

/** Bir sayfadaki dipnotların kutusu; hem ölçülür hem gösterilir. */
export function renderNotes(notes: readonly BookNote[]): HTMLElement {
  const box = document.createElement("div");
  box.dataset.bookNotes = "";
  for (const { number, text } of notes) {
    const row = box.appendChild(document.createElement("p"));
    const mark = row.appendChild(document.createElement("sup"));
    mark.textContent = String(number);
    row.append(` ${text}`);
  }
  return box;
}

const TABLE_ASIDE = ";position:absolute;visibility:hidden;inset-inline:0;";
const spacer = (height: number) => {
  const space = document.createElement("div");
  space.dataset.bookSpace = "";
  space.style.height = `${height}px`;
  return space;
};
function rowSpacer(height: number, columns: number) {
  const row = document.createElement("tr");
  row.dataset.bookSpace = "";
  row.dataset.pageSpacer = "";
  const cell = row.appendChild(document.createElement("td"));
  cell.colSpan = columns;
  cell.style.cssText = `height:${height}px;padding:0!important;border-width:0!important;background:none!important`;
  return row;
}
const isSpace = (element: Element | null) => element instanceof HTMLElement && element.dataset.bookSpace !== undefined;

/**
 * `stage` ekranda (görünmeden) duran, sayfa genişliğinde kutudur; içine sayfa araları ve metin konur.
 * Dipnotlar baştan sona, sayfa sayfa yerleştirilir: bir sayfaya ayrılan yer yalnız büyür, böylece
 * numara ile notu iki sayfa arasında gidip gelmez.
 */
export function layoutBook(stage: HTMLElement, gaps: HTMLElement, flow: HTMLElement, doc: ProseMirrorNode, notes: readonly BookNote[], size: BookSize): BookLayout {
  const reserved: number[] = [];
  const boxOf: PageBoxOf = createPageBoxes(size.height, (page) => ({ top: size.marginY, bottom: size.marginY + (reserved[page] ?? 0) }));
  const blocks = [...flow.children] as HTMLElement[];
  const marks = [...flow.querySelectorAll<HTMLElement>("sup[data-note]")];
  const ratio = stage.getBoundingClientRect().width / size.width || 1;
  let origin = 0;
  const box = (element: Element) => {
    const rect = element.getBoundingClientRect();
    return { top: (rect.top - origin) / ratio, bottom: (rect.bottom - origin) / ratio };
  };

  // Başlık, altındaki metinden ayrı kalmaz.
  const keepsNext = (at: number) => {
    const item = doc.child(at);
    return item.isTextblock && (item.attrs.keepNext || item.type.name === "heading");
  };
  /** Yerleştirilmiş blok sayısı; gerisi gizli bekler, uzun belgede her adım yalnız kendi sayfasını ölçer. */
  let placed = 0;
  for (const element of blocks) element.style.display = "none";
  /** Verilen sayfaya ulaşan ilk blok; öncekilerin yeri değişmez. */
  const firstOn = (page: number) => {
    let low = 0;
    let high = placed;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (pageAt(box(blocks[middle]!).bottom, boxOf) < page) low = middle + 1;
      else high = middle;
    }
    while (low > 0 && keepsNext(low - 1)) low -= 1;
    return low;
  };

  const lead = document.createElement("div");
  let frozen = 0;
  /**
   * Bitmiş sayfaların blokları gizlenir, yerlerini tek boş kutu tutar; yoksa her adım bütün belgeyi yeniden dizdirir.
   * Boşluğu hesaplansın diye son bitmiş blok görünür kalır.
   */
  const freeze = (count: number) => {
    const anchor = blocks[count];
    if (!anchor || count <= frozen) return;
    const { top } = box(anchor);
    if (!lead.parentElement) flow.prepend(lead);
    for (; frozen < count; frozen += 1) {
      const element = blocks[frozen]!;
      if (isSpace(element.previousElementSibling)) (element.previousElementSibling as HTMLElement).style.display = "none";
      element.style.display = "none";
    }
    lead.style.height = `${Math.max(1, top - boxOf(0).top)}px`;
    lead.style.height = `${Math.max(1, parseFloat(lead.style.height) + top - box(anchor).top)}px`;
  };
  const unfreeze = () => {
    lead.remove();
    for (let index = 0; index < frozen; index += 1) {
      const element = blocks[index]!;
      if (isSpace(element.previousElementSibling)) (element.previousElementSibling as HTMLElement).style.display = "";
      element.style.display = "";
    }
  };

  const gapOf: HTMLElement[] = [];
  let filled = 0;
  /** Verilen sayfadan başlayıp `lastPage` sayfasının sonuna kadar yeniden yerleştirir. */
  const settle = (page: number, lastPage: number) => {
    origin = stage.getBoundingClientRect().top;
    const start = page ? firstOn(page) : 0;
    freeze(start - 1);
    for (let index = start; index < placed; index += 1) {
      const element = blocks[index]!;
      if (isSpace(element.previousElementSibling)) element.previousElementSibling!.remove();
      if (doc.child(index).type.name === "table") element.querySelectorAll("[data-book-space]").forEach((row) => row.remove());
      element.style.display = "none";
    }
    placed = start;
    const reveal = (index: number) => {
      for (; placed <= index; placed += 1) blocks[placed]!.style.display = "";
    };
    /** Metnin ulaştığı yere kadar sayfa araları konur. */
    const extend = (pages: number) => {
      for (; filled < pages; filled += 1) {
        const from = boxOf(filled).top;
        const { bottom } = boxOf(filled);
        const column = gaps.appendChild(document.createElement("div"));
        column.style.cssText = `float:left;clear:both;width:0;height:${bottom - from}px`;
        const gap = gaps.appendChild(document.createElement("div"));
        gap.style.cssText = `float:left;clear:both;width:100%;height:${boxOf(filled + 1).top - bottom}px`;
        gapOf.push(gap);
      }
    };
    const cover = () => {
      for (let turn = 0; turn < 50; turn += 1) {
        const needed = pageAt(box(flow).bottom, boxOf) + 2;
        if (needed <= filled) return;
        extend(needed);
      }
    };
    while (gaps.childElementCount > 2 * page) gaps.lastElementChild!.remove();
    gapOf.length = filled = Math.min(filled, page);
    cover();

    /** Bloğun, sayfa arası onu itmemişken başlayacağı yer. */
    const natural = (index: number) => {
      const element = blocks[index]!;
      const margin = parseFloat(getComputedStyle(element).marginTop) || 0;
      let previous = element.previousElementSibling;
      while (isSpace(previous)) previous = previous!.previousElementSibling;
      if (!previous) return boxOf(0).top + margin;
      return box(previous).bottom + Math.max(margin, parseFloat(getComputedStyle(previous).marginBottom) || 0);
    };
    let keptUntil = 0;
    for (let index = start; index < blocks.length; index += 1) {
      const element = blocks[index]!;
      const node = doc.child(index);
      const isTable = node.type.name === "table";
      // Uzun tablo, üstünden geçeceği sayfa araları bilinmeden akışa girerse hepsinin altına itilir.
      if (isTable) element.style.cssText += TABLE_ASIDE;
      reveal(index);
      cover();
      if (!isTable && pageAt(box(element).top + 2, boxOf) > lastPage) return;
      if (node.type.name === "horizontalRule") {
        const { top } = box(element);
        element.style.height = `${boxOf(pageAt(top, boxOf) + 1).top - top}px`;
        cover();
        continue;
      }
      if (isTable) {
        const table = element.matches("table") ? element : element.querySelector("table");
        if (!table) continue;
        const rows = [...table.querySelectorAll<HTMLElement>("tr")].filter((row) => row.closest("table") === table);
        let covered = 0;
        const sizes = rows.map((row, at) => {
          const splittable = covered <= 0;
          node.maybeChild(at)?.forEach((cell) => (covered = Math.max(covered, (cell.attrs.rowspan as number | undefined) ?? 1)));
          covered -= 1;
          const { top, bottom } = box(row);
          return { height: bottom - top, splittable };
        });
        let columns = 0;
        node.firstChild?.forEach((cell) => (columns += (cell.attrs.colspan as number | undefined) ?? 1));
        const plan = planTable(natural(index), sizes, boxOf);
        for (const { row, height } of plan.breaks) rows[row]?.before(rowSpacer(height, columns));
        // Tablo kayan kutunun yanına sığmaz; üstünden geçtiği araların genişliği kaldırılır.
        extend(Math.max(-1, ...plan.crossed) + 2);
        for (const page of plan.crossed) if (gapOf[page]) gapOf[page].style.width = "0";
        element.style.position = element.style.visibility = element.style.insetInline = "";
        cover();
        continue;
      }
      if (index < keptUntil || !node.isTextblock) continue;
      if (!keepsNext(index) && !node.attrs.keepLines) continue;
      let last = index;
      while (keepsNext(last) && last + 1 < doc.childCount && doc.child(last + 1).type.name !== "horizontalRule") last += 1;
      keptUntil = last + 1;
      if (doc.child(last).type.name !== "table") reveal(last);
      else reveal(last - 1);
      cover();
      if (doc.child(last).type.name === "table") last -= 1;
      const end = box(blocks[last]!);
      const whole = last === index || doc.child(last).attrs.keepLines || doc.child(last).type.name === "heading";
      const until = whole ? end.bottom : Math.min(end.bottom, end.top + (parseFloat(getComputedStyle(blocks[last]!).lineHeight) || 20));
      const height = keepSpace(natural(index), until - Math.min(box(element).top, until), boxOf);
      if (height) {
        element.before(spacer(height));
        cover();
      }
    }
  };

  const notesAt = (page: number, pageOf: number[]) => notes.filter((_, index) => pageOf[index] === page);
  /** Henüz yerleştirilmemiş dipnotun sayfası yoktur. */
  const measure = () => marks.map((mark) => (mark.getClientRects().length ? pageAt((box(mark).top + box(mark).bottom) / 2, boxOf) : -1));
  const heights = new Map<string, number>();
  const heightOf = (list: BookNote[]) => {
    if (!list.length) return 0;
    const key = list.map((note) => note.number).join();
    let height = heights.get(key);
    if (height === undefined) {
      const element = renderNotes(list);
      element.style.cssText = `position:absolute;left:${size.marginX}px;right:${size.marginX}px;top:0`;
      stage.append(element);
      height = Math.min(element.getBoundingClientRect().height / ratio + 1, (size.height - 2 * size.marginY) * NOTES_SHARE);
      element.remove();
      heights.set(key, height);
    }
    return height;
  };

  let pageOf: number[] = [];
  if (!marks.length) settle(0, Infinity);
  else {
    let page = 0;
    do {
      settle(page, page);
      pageOf = measure();
      for (let turn = 0; turn < 8; turn += 1) {
        const needed = heightOf(notesAt(page, pageOf));
        if (needed <= (reserved[page] ?? 0)) break;
        reserved[page] = needed;
        settle(page, page);
        pageOf = measure();
      }
      page += 1;
    } while (placed < blocks.length || page <= pageAt(box(flow).bottom, boxOf));
  }
  unfreeze();
  pageOf = measure();
  const last = blocks[blocks.length - 1];
  const pages = last ? pageAt(box(last).bottom, boxOf) + 1 : 1;
  return {
    pages,
    notes: Array.from({ length: pages }, (_, page) => notesAt(page, pageOf)),
    blockPages: blocks.map((element) => Math.min(pages - 1, pageAt(box(element).top + 2, boxOf))),
  };
}
