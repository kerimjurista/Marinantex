"use client";

import { useLayoutEffect, useRef } from "react";
import type { Editor } from "@tiptap/react";
import {
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Ellipsis,
  Grid2x2,
  PaintBucket,
  PanelTop,
  Ruler,
  TableCellsMerge,
  TableCellsSplit,
  TableProperties,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { activeCell, insertBeside, setVerticalAlign, type VerticalAlign } from "../../lib/editor/table/commands";
import { Divider, ToolButton } from "./toolbar-button";

export type TableMenuId = "tableBorders" | "tableShade" | "tableSize" | "tableDesign" | "tableMore";

const ALIGNS: { id: VerticalAlign; label: string; icon: LucideIcon }[] = [
  { id: "top", label: "Yazıyı hücrenin üstüne al", icon: AlignVerticalJustifyStart },
  { id: "middle", label: "Yazıyı hücrede dikey ortala", icon: AlignVerticalJustifyCenter },
  { id: "bottom", label: "Yazıyı hücrenin altına al", icon: AlignVerticalJustifyEnd },
];

function TextButton({ label, title, onClick }: { label: string; title: string; onClick: () => void }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className="inline-flex !h-8 !min-h-0 shrink-0 items-center !rounded-md !border-0 bg-transparent !px-2 !py-1 text-[13px] text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--text)_8%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring,var(--primary))]"
    >
      {label}
    </button>
  );
}

function GroupLabel({ children }: { children: string }) {
  return <span className="shrink-0 pl-1.5 text-xs text-[var(--secondary)]">{children}</span>;
}

/** Word'deki tablo sekmesi: imleç tablodayken araç çubuğunun altında açılır. */
export function TableBar({ editor, open, onMenu }: { editor: Editor; open: string | null; onMenu: (id: TableMenuId, button: HTMLButtonElement, clicks: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // Çubuk açılınca sayfa aşağı kaymasın; tıklanan hücre farenin altında kalır.
  useLayoutEffect(() => {
    const scroller = document.querySelector<HTMLElement>("[data-document-scroll]");
    const height = ref.current?.offsetHeight ?? 0;
    if (scroller) scroller.scrollTop += height;
    return () => {
      if (scroller) scroller.scrollTop -= height;
    };
  }, []);

  const run = () => editor.chain().focus();
  const can = editor.can();
  const cell = activeCell(editor);
  const menu = (id: TableMenuId, icon: LucideIcon, label: string) => <ToolButton icon={icon} label={label} menu={open === id} onClick={(button, clicks) => onMenu(id, button, clicks)} />;
  return (
    <div ref={ref} className="pt-1.5">
      <div
        role="toolbar"
        aria-label="Tablo araçları"
        className="flex items-center gap-x-px overflow-x-auto rounded-[20px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 [scrollbar-width:none] max-lg:pr-7 max-lg:[mask-image:linear-gradient(to_right,#000_calc(100%-1.75rem),transparent)]"
      >
        {menu("tableDesign", TableProperties, "Tablo görünümü")}
        {menu("tableBorders", Grid2x2, "Kenarlıklar")}
        {menu("tableShade", PaintBucket, "Hücre rengi")}
        <Divider />
        <GroupLabel>Satır</GroupLabel>
        <TextButton label="Üste" title="Üste satır ekle" onClick={() => insertBeside(editor, "above")} />
        <TextButton label="Alta" title="Alta satır ekle" onClick={() => insertBeside(editor, "below")} />
        <ToolButton icon={Trash2} label="Satırı sil" onClick={() => run().deleteRow().run()} />
        <Divider />
        <GroupLabel>Sütun</GroupLabel>
        <TextButton label="Sola" title="Sola sütun ekle" onClick={() => insertBeside(editor, "left")} />
        <TextButton label="Sağa" title="Sağa sütun ekle" onClick={() => insertBeside(editor, "right")} />
        <ToolButton icon={Trash2} label="Sütunu sil" onClick={() => run().deleteColumn().run()} />
        <Divider />
        <ToolButton icon={TableCellsMerge} label="Hücreleri birleştir (önce hücreleri seçin)" disabled={!can.mergeCells()} onClick={() => run().mergeCells().run()} />
        <ToolButton icon={TableCellsSplit} label="Birleşik hücreyi böl" disabled={!can.splitCell()} onClick={() => run().splitCell().run()} />
        <Divider />
        {ALIGNS.map(({ id, label, icon }) => (
          <ToolButton key={id} icon={icon} label={label} active={cell?.verticalAlign === id} onClick={() => setVerticalAlign(editor, id)} />
        ))}
        <Divider />
        {menu("tableSize", Ruler, "Satır yüksekliği ve sütun genişliği")}
        <ToolButton icon={PanelTop} label="Başlık satırı" active={editor.isActive("tableHeader")} onClick={() => run().toggleHeaderRow().run()} />
        {menu("tableMore", Ellipsis, "Seç, sırala, topla, sil")}
      </div>
    </div>
  );
}
