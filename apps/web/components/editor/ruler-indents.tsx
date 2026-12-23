"use client";

import { useState, type PointerEvent } from "react";
import type { Editor } from "@tiptap/react";
import { blockPx, cmToPx, formatBlocks, pxToCm } from "../../lib/editor/word-tools";

type Marker = "first" | "left" | "right";
type Indents = Record<Marker, number>;

const STEP_CM = 0.25;
/** Girintiler ne olursa olsun yazıya kalan en dar satır. */
const MIN_TEXT_PX = cmToPx(2);
const MARKERS: Array<{ id: Marker; label: string }> = [
  { id: "left", label: "Sol girinti" },
  { id: "first", label: "İlk satır girintisi" },
  { id: "right", label: "Sağ girinti" },
];

/** Cetvelde imleçteki paragrafın girintileri; sürüklenerek değişir. Aynı ayarlar "Paragraf ayarları" penceresinde de vardır. */
export function RulerIndents({ editor, width, start, end, zoom }: { editor: Editor; width: number; start: number; end: number; zoom: number }) {
  const [drag, setDrag] = useState<{ marker: Marker; at: number; clientX: number; bottom: number } | null>(null);
  const parent = editor.state.selection.$from.parent;
  // Liste ve tablonun girintisi sayfadan değil kendilerinden gelir.
  if (!parent.isTextblock || !editor.isEditable || editor.isActive("listItem") || editor.isActive("table")) return null;

  const area = width - start - end;
  const left = blockPx(parent.attrs.marginLeft);
  const current: Indents = { left, first: left + blockPx(parent.attrs.textIndent), right: blockPx(parent.attrs.marginRight) };
  const shown = drag ? move(current, drag.marker, drag.at) : current;

  function move(from: Indents, marker: Marker, at: number): Indents {
    if (marker === "right") return { ...from, right: Math.min(Math.max(0, at), area - Math.max(from.left, from.first) - MIN_TEXT_PX) };
    const last = area - from.right - MIN_TEXT_PX;
    if (marker === "first") return { ...from, first: Math.min(Math.max(0, at), last) };
    // Sol girinti ilk satırı da birlikte taşır.
    const offset = from.first - from.left;
    const next = Math.min(Math.max(0, -offset, at), last - Math.max(0, offset));
    return { ...from, left: next, first: next + offset };
  }

  const read = (event: PointerEvent<HTMLElement>, marker: Marker) => {
    const ruler = event.currentTarget.parentElement!.getBoundingClientRect();
    const x = (event.clientX - ruler.left) / zoom;
    const fromEdge = marker === "right" ? width - end - x : x - start;
    const snapped = cmToPx(Math.round(pxToCm(fromEdge) / STEP_CM) * STEP_CM);
    return { marker, at: snapped, clientX: event.clientX, bottom: ruler.bottom };
  };

  const finish = () => {
    if (!drag) return;
    setDrag(null);
    const px = (value: number) => (Math.abs(value) < 0.5 ? null : `${Math.round(value * 100) / 100}px`);
    formatBlocks(editor, { marginLeft: px(shown.left), textIndent: px(shown.first - shown.left), marginRight: px(shown.right) });
  };

  return (
    <div aria-hidden className="absolute inset-0">
      {MARKERS.map(({ id, label }) => {
        const x = id === "right" ? width - end - shown.right : start + shown[id];
        return (
          <span
            key={id}
            data-indent={id}
            title={label}
            className={`absolute flex h-[10px] w-[14px] -translate-x-1/2 cursor-ew-resize touch-none justify-center ${id === "first" ? "top-0" : "bottom-0"}`}
            style={{ left: x * zoom }}
            onPointerDown={(event) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              setDrag({ ...read(event, id), at: shown[id] });
            }}
            onPointerMove={(event) => {
              if (drag?.marker === id) setDrag(read(event, id));
            }}
            onPointerUp={finish}
            onPointerCancel={() => setDrag(null)}
          >
            <svg viewBox="0 0 12 9" className="h-[9px] w-3" style={{ fill: "color-mix(in srgb, var(--ink-accent, #1a4447) 55%, var(--text))", stroke: "var(--surface)" }}>
              <path d={id === "first" ? "M1 1h10L6 8z" : "M1 8h10L6 1z"} />
            </svg>
          </span>
        );
      })}
      {drag ? (
        <>
          <span className="pointer-events-none fixed bottom-8 w-px bg-teal-700/60" style={{ left: drag.clientX, top: drag.bottom }} />
          <span className="pointer-events-none fixed rounded bg-slate-900 px-2 py-1 text-xs text-white" style={{ left: drag.clientX + 8, top: drag.bottom + 8 }}>
            {MARKERS.find(({ id }) => id === drag.marker)?.label}: {String(pxToCm(shown[drag.marker])).replace(".", ",")} cm
          </span>
        </>
      ) : null}
    </div>
  );
}
