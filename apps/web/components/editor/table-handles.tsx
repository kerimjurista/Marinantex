"use client";

import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { Grip, Plus } from "lucide-react";
import { insertAndEnter, selectTable } from "../../lib/editor/table/commands";
import { tableLines } from "../../lib/editor/table/resize";

/** Farenin tabloya bu kadar yakın olması düğmeleri gösterir (ekran pikseli). */
const REACH_PX = 26;
const EDGE_PX = 9;

type Handles = {
  pos: number;
  left: number;
  top: number;
  add: { axis: "row" | "column"; line: number; at: number; length: number } | null;
};

function nearest(lines: number[], value: number): number {
  return lines.reduce((best, line, index) => (Math.abs(line - value) < Math.abs((lines[best] ?? 0) - value) ? index : best), 0);
}

/** Word'deki tablo tutamacı ve satır, sütun arasında beliren artı düğmesi. Belgeye yazılmaz. */
export function TableHandles({ editor, scale }: { editor: Editor; scale: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [handles, setHandles] = useState<Handles | null>(null);

  useEffect(() => {
    const layer = ref.current;
    const page = layer?.parentElement;
    if (!layer || !page) return;
    let frame = 0;
    const find = (x: number, y: number) => {
      for (const table of editor.view.dom.querySelectorAll("table")) {
        const box = table.getBoundingClientRect();
        if (x < box.left - REACH_PX || x > box.right + EDGE_PX || y < box.top - REACH_PX || y > box.bottom + EDGE_PX) continue;
        const wrapper = table.closest(".tableWrapper") ?? table;
        const pos = editor.view.posAtDOM(wrapper, 0) - 1;
        if (editor.state.doc.nodeAt(pos)?.type.name !== "table") continue;
        const lines = tableLines(editor.view, pos);
        if (!lines) continue;
        const origin = layer.getBoundingClientRect();
        const toLayer = (value: number, start: number) => (value - start) / scale;
        const add =
          y < box.top + EDGE_PX / 2 && x >= box.left - EDGE_PX
            ? { axis: "column" as const, line: nearest(lines.columns, x) }
            : x < box.left + EDGE_PX / 2 && y >= box.top - EDGE_PX
              ? { axis: "row" as const, line: nearest(lines.rows, y) }
              : null;
        return {
          pos,
          left: toLayer(box.left, origin.left),
          top: toLayer(box.top, origin.top),
          add: add && {
            ...add,
            at: add.axis === "column" ? toLayer(lines.columns[add.line] ?? 0, origin.left) : toLayer(lines.rows[add.line] ?? 0, origin.top),
            length: (add.axis === "column" ? box.height : box.width) / scale,
          },
        };
      }
      return null;
    };
    const update = (event: MouseEvent) => {
      if (event.buttons || (event.target instanceof Node && layer.contains(event.target))) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setHandles(editor.isDestroyed ? null : find(event.clientX, event.clientY)));
    };
    const hide = () => setHandles(null);
    page.addEventListener("mousemove", update);
    page.addEventListener("mouseleave", hide);
    editor.on("update", hide);
    return () => {
      cancelAnimationFrame(frame);
      page.removeEventListener("mousemove", update);
      page.removeEventListener("mouseleave", hide);
      editor.off("update", hide);
    };
  }, [editor, scale]);

  const size = 18 / scale;
  const button =
    "pointer-events-auto absolute inline-flex !min-h-0 !min-w-0 items-center justify-center !border !border-slate-400 bg-white !p-0 text-slate-700 shadow-sm hover:!border-teal-700 hover:bg-teal-50 hover:text-teal-800";
  const box = { width: size, height: size };
  const add = handles?.add;
  return (
    <div ref={ref} className="pointer-events-none absolute inset-0 z-[4]" onMouseDown={(event) => { event.preventDefault(); event.stopPropagation(); }}>
      {handles ? (
        // Klavyeyle aynı işler tablo çubuğundadır.
        <button type="button" tabIndex={-1} aria-label="Tablonun tamamını seç" title="Tablonun tamamını seç" className={`${button} !rounded-[4px]`} style={{ ...box, left: handles.left - size - 3 / scale, top: handles.top - size - 3 / scale }} onClick={() => selectTable(editor, handles.pos)}>
          <Grip style={{ width: size * 0.66, height: size * 0.66 }} aria-hidden />
        </button>
      ) : null}
      {handles && add ? (
        <>
          <span className="absolute bg-teal-700" style={add.axis === "column" ? { left: add.at - 1, top: handles.top, width: 2, height: add.length } : { top: add.at - 1, left: handles.left, height: 2, width: add.length }} />
          <button
            type="button"
            tabIndex={-1}
            aria-label={add.axis === "column" ? "Buraya sütun ekle" : "Buraya satır ekle"}
            title={add.axis === "column" ? "Buraya sütun ekle" : "Buraya satır ekle"}
            className={`${button} !rounded-full`}
            style={{ ...box, ...(add.axis === "column" ? { left: add.at - size / 2, top: handles.top - size - 1 } : { left: handles.left - size - 1, top: add.at - size / 2 }) }}
            onClick={() => insertAndEnter(editor, handles.pos, add.axis, add.line)}
          >
            <Plus style={{ width: size * 0.72, height: size * 0.72 }} aria-hidden />
          </button>
        </>
      ) : null}
    </div>
  );
}
