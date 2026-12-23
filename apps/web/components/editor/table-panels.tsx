"use client";

import { useState } from "react";
import type { Editor } from "@tiptap/react";
import { activeCell, applyDesign, equalizeRows, selectAround, setBorders, setRowHeight, type BorderKind, type TableDesign } from "../../lib/editor/table/commands";
import { setColumnWidth } from "../../lib/editor/table/column-width";
import { ptToPx, pxToPt } from "../../lib/editor/udf/units";
import { addTotalRow, equalizeColumns, sortTable, type TableResult } from "../../lib/editor/word-tools";
import { PanelItem, PanelTitle } from "./toolbar-panels";

const keepSelection = (event: { preventDefault: () => void }) => event.preventDefault();
const PT_PER_CM = 28.3465;
const pxToCm = (px: number) => Math.round((pxToPt(px) / PT_PER_CM) * 100) / 100;
const cmToPx = (cm: number) => ptToPx(cm * PT_PER_CM);

/** Kenarların 24 birimlik karedeki yerleri: dört dış kenar ve iki iç çizgi. */
const LINES = { t: "M3 3H21", b: "M3 21H21", l: "M3 3V21", r: "M21 3V21", h: "M3 12H21", v: "M12 3V21" } as const;
const BORDERS: { id: BorderKind; label: string; lines: (keyof typeof LINES)[] }[] = [
  { id: "all", label: "Bütün kenarlıklar", lines: ["t", "b", "l", "r", "h", "v"] },
  { id: "outer", label: "Dış kenarlıklar", lines: ["t", "b", "l", "r"] },
  { id: "inner", label: "İç kenarlıklar", lines: ["h", "v"] },
  { id: "horizontal", label: "Yalnız yatay çizgiler", lines: ["t", "h", "b"] },
  { id: "none", label: "Kenarlık yok", lines: [] },
  { id: "top", label: "Üst kenarlık", lines: ["t"] },
  { id: "bottom", label: "Alt kenarlık", lines: ["b"] },
  { id: "left", label: "Sol kenarlık", lines: ["l"] },
  { id: "right", label: "Sağ kenarlık", lines: ["r"] },
];

export function TableBordersPanel({ editor }: { editor: Editor }) {
  const cells = activeCell(editor)?.cells;
  return (
    <>
      <div className="grid grid-cols-1">
        {BORDERS.map(({ id, label, lines }) => (
          <PanelItem key={id} onClick={() => setBorders(editor, id)}>
            <span className="flex items-center gap-2.5">
              <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" aria-hidden>
                {Object.entries(LINES).map(([name, path]) => (
                  <path key={name} d={path} stroke={lines.includes(name as keyof typeof LINES) ? "var(--text)" : "color-mix(in srgb, var(--text) 35%, transparent)"} strokeWidth={lines.includes(name as keyof typeof LINES) ? 2 : 1} strokeDasharray={lines.includes(name as keyof typeof LINES) ? undefined : "2 2"} />
                ))}
              </svg>
              {label}
            </span>
          </PanelItem>
        ))}
      </div>
      <p className="px-2 pt-2 text-xs text-slate-500">{cells ? "Seçili hücrelere uygulanır." : "Tablonun tamamına uygulanır. Yalnız bazı hücreler için önce onları fareyle seçin."}</p>
    </>
  );
}

const DESIGNS: { id: TableDesign; label: string }[] = [
  { id: "grid", label: "Tablo kılavuzu" },
  { id: "header", label: "Gri başlık" },
  { id: "banded", label: "Şeritli satırlar" },
  { id: "lines", label: "Yatay çizgiler" },
  { id: "outline", label: "Yalnız dış çerçeve" },
  { id: "none", label: "Çizgisiz" },
];

function DesignPreview({ id }: { id: TableDesign }) {
  const line = "1px solid #0f172a";
  return (
    <span aria-hidden className="grid h-14 w-full grid-cols-3" style={{ background: "#fff", boxShadow: "0 0 0 2px #fff", border: id === "none" ? "1px dashed #cbd5e1" : id === "lines" ? undefined : line, ...(id === "lines" ? { borderBottom: line } : {}) }}>
      {Array.from({ length: 12 }, (_, index) => {
        const row = Math.floor(index / 3);
        const inner = id === "grid" || id === "header" || id === "banded";
        const shade = (id === "header" || id === "banded") && row === 0 ? "#d9d9d9" : id === "banded" && row === 2 ? "#f2f2f2" : undefined;
        return (
          <span
            key={index}
            className="flex items-center px-1"
            style={{ background: shade, borderTop: (inner && row > 0) || id === "lines" ? line : undefined, borderLeft: inner && index % 3 ? line : undefined }}
          >
            <span className={`h-[3px] w-full ${row === 0 && id !== "grid" && id !== "none" && id !== "outline" ? "bg-slate-600" : "bg-slate-300"}`} />
          </span>
        );
      })}
    </span>
  );
}

export function TableDesignPanel({ editor, close }: { editor: Editor; close: () => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {DESIGNS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          onMouseDown={keepSelection}
          onClick={() => {
            applyDesign(editor, id);
            close();
          }}
          className="flex !min-h-0 flex-col items-stretch gap-1.5 !rounded-md border border-slate-200 bg-white !p-2 text-left text-xs text-slate-700 hover:border-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
        >
          <DesignPreview id={id} />
          {label}
        </button>
      ))}
    </div>
  );
}

function LengthField({ label, value, max, onCommit }: { label: string; value: number | null; max: number; onCommit: (cm: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = value === null ? "" : String(pxToCm(value)).replace(".", ",");
  const commit = () => {
    if (draft === null) return;
    const cm = Number(draft.replace(",", "."));
    setDraft(null);
    if (!draft.trim()) onCommit(null);
    else if (cm > 0) onCommit(Math.min(max, cm));
  };
  return (
    <label className="flex items-center justify-between gap-2 px-2 text-sm text-slate-700">
      {label}
      <span className="flex items-center gap-1">
        <input
          inputMode="decimal"
          value={draft ?? shown}
          placeholder="kendiliğinden"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
          }}
          className="!h-8 !min-h-0 w-28 rounded-md border border-slate-300 bg-white !px-2 !py-0 text-right text-slate-800"
        />
        cm
      </span>
    </label>
  );
}

export function TableSizePanel({ editor }: { editor: Editor }) {
  const cell = activeCell(editor);
  if (!cell) return null;
  return (
    <div className="space-y-2">
      <LengthField label="Satır yüksekliği" value={cell.rowHeight} max={25} onCommit={(cm) => setRowHeight(editor, cm === null ? null : cmToPx(cm))} />
      <LengthField label="Sütun genişliği" value={cell.columnWidth} max={25} onCommit={(cm) => cm !== null && setColumnWidth(editor, cmToPx(cm))} />
      <div className="grid grid-cols-2 border-t border-slate-200 pt-1">
        <PanelItem onClick={() => equalizeRows(editor)}>Satırları eşitle</PanelItem>
        <PanelItem onClick={() => equalizeColumns(editor)}>Sütunları eşitle</PanelItem>
      </div>
      <p className="px-2 text-xs text-slate-500">Çizgileri fareyle sürükleyerek de değiştirebilirsiniz.</p>
    </div>
  );
}

export function TableMorePanel({ editor }: { editor: Editor }) {
  const [message, setMessage] = useState("");
  const report = (result: TableResult, nothing: string) => setMessage(result === "done" ? "" : result === "merged" ? "Birleştirilmiş hücresi olan tabloda bu işlem yapılamaz." : nothing);
  return (
    <>
      <PanelTitle>Seç</PanelTitle>
      <div className="grid grid-cols-3">
        <PanelItem onClick={() => selectAround(editor, "row")}>Satır</PanelItem>
        <PanelItem onClick={() => selectAround(editor, "column")}>Sütun</PanelItem>
        <PanelItem onClick={() => selectAround(editor, "table")}>Tablo</PanelItem>
      </div>
      <PanelTitle>Veriler</PanelTitle>
      <PanelItem onClick={() => report(sortTable(editor), "Sıralanacak satır yok.")}>Sırala (A-Z, 1-9)</PanelItem>
      <PanelItem onClick={() => report(sortTable(editor, true), "Sıralanacak satır yok.")}>Tersten sırala</PanelItem>
      <PanelItem onClick={() => report(addTotalRow(editor), "Toplanacak sayı sütunu bulunamadı.")}>Toplam satırı ekle</PanelItem>
      {message ? <p role="alert" className="px-2 py-1 text-xs text-red-700">{message}</p> : null}
      <div className="mt-1 border-t border-slate-200 pt-1">
        <PanelItem onClick={() => editor.chain().focus().deleteTable().run()}>Tabloyu sil</PanelItem>
      </div>
    </>
  );
}
