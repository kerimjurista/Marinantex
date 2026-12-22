"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  ChevronDown,
  Ellipsis,
  Highlighter,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  Minus,
  Plus,
  Redo2,
  Search,
  SeparatorHorizontal,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { cssLengthToPx, ptToPx, pxToPt } from "../../lib/editor/udf/units";

/** Açılan paneller; araç çubuğu telefonda yana kaydığı için sayfanın üstünde çizilir. */
type MenuId = "color" | "highlight" | "table";

export interface SimpleToolbarProps {
  editor: Editor | null;
  readOnly: boolean;
  colors: readonly string[];
  lineHeight: string;
  listStyle: string;
  findOpen: boolean;
  tableMenu: ReactNode;
  findBar: ReactNode;
  onLineHeight: (value: string) => void;
  onListStyle: (value: string) => void;
  /** Listede madde düzeyini, düz metinde paragraf girintisini değiştirir. */
  onIndent: (direction: 1 | -1) => void;
  onImage: () => void;
  onPageBreak: () => void;
  onFind: () => void;
}

const FONTS = ["Times New Roman", "Arial", "Calibri", "Cambria", "Georgia", "Tahoma", "Verdana", "Courier New"];
const SIZES_PT = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28];
const DEFAULT_SIZE_PT = 12;
const HEADING_SIZE_PT: Record<number, number> = { 1: 16, 2: 14, 3: 13 };
const LINE_HEIGHTS = ["1", "1.15", "1.5", "2"];
const LIST_STYLES = [
  { value: "decimal", label: "1. 2. 3." },
  { value: "lower-alpha", label: "a. b. c." },
  { value: "upper-alpha", label: "A. B. C." },
  { value: "lower-roman", label: "i. ii. iii." },
  { value: "upper-roman", label: "I. II. III." },
];
const SELECT_CLASS =
  "!h-8 !min-h-0 shrink-0 cursor-pointer !rounded-md !border-transparent !bg-transparent !px-1.5 !py-0 text-sm text-[var(--text)] hover:!bg-[color-mix(in_srgb,var(--text)_8%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring,var(--primary))] disabled:cursor-not-allowed disabled:opacity-45";

function ToolButton({
  icon: Icon,
  label,
  active,
  disabled,
  menu,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  disabled?: boolean;
  /** Düğme bir panel açıyorsa panelin açık olup olmadığı. */
  menu?: boolean;
  onClick: (button: HTMLButtonElement) => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={menu === undefined ? active : undefined}
      aria-expanded={menu}
      disabled={disabled}
      // Tıklama metindeki seçimi bozmasın.
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => onClick(event.currentTarget)}
      // Pasif düğmelere verilen genel kesik çerçeve, dar araç çubuğunda kalabalık yapar.
      className={`inline-flex !h-8 !min-h-0 !min-w-[30px] shrink-0 items-center justify-center !rounded-md !border-0 !px-1 !py-1.5 text-[var(--text)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring,var(--primary))] disabled:cursor-not-allowed disabled:!bg-transparent disabled:!opacity-40 ${
        active || menu
          ? "bg-[color-mix(in_srgb,var(--ink-accent,#1a4447)_20%,var(--surface))]"
          : "bg-transparent hover:bg-[color-mix(in_srgb,var(--text)_8%,transparent)]"
      }`}
    >
      <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} aria-hidden />
      {menu === undefined ? null : <ChevronDown className="h-3 w-3 shrink-0" aria-hidden />}
    </button>
  );
}

function Divider() {
  return <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-[color-mix(in_srgb,var(--text)_20%,transparent)]" />;
}

function ColorMenu({
  colors,
  onPick,
  onPreview,
  onClear,
}: {
  colors: readonly string[];
  onPick: (color: string) => void;
  /** Renk penceresinde gezinirken çağrılır; panel açık kalır. */
  onPreview: (color: string) => void;
  onClear: () => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {colors.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={`Renk ${color}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onPick(color)}
            className="!h-7 !min-h-0 !w-7 rounded-full border border-slate-300 !p-0"
            style={{ backgroundColor: color }}
          />
        ))}
      </div>
      <div className="flex items-center justify-between gap-3 text-xs text-slate-700">
        <label className="flex items-center gap-2">
          Başka renk
          <input type="color" onChange={(event) => onPreview(event.target.value)} />
        </label>
        <button type="button" className="underline" onMouseDown={(event) => event.preventDefault()} onClick={onClear}>
          Rengi kaldır
        </button>
      </div>
    </div>
  );
}

/** Dilekçe yazarken gereken araçlar tek satırda. UDF dosyasına geçmeyen özellikler burada yoktur. */
export function SimpleToolbar(props: SimpleToolbarProps) {
  const { editor, readOnly } = props;
  const [menu, setMenu] = useState<{ id: MenuId; top: number; left: number } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) close();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      // Yazmaya kalınan yerden devam edilsin.
      editor?.commands.focus();
    };
    const closeOnScroll = (event: Event) => {
      if (!panelRef.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [editor, menu]);

  // Tablo eklenince panel kapanır; satır ve sütun eklerken açık kalır.
  const inTable = Boolean(editor?.isActive("table"));
  useEffect(() => setMenu(null), [inTable]);

  const pickColor = (apply: () => void) => {
    apply();
    setMenu(null);
  };

  const toggleMenu = (id: MenuId) => (button: HTMLButtonElement) => {
    triggerRef.current = button;
    const box = button.getBoundingClientRect();
    const left = Math.max(8, Math.min(box.left, window.innerWidth - 288));
    setMenu((current) => (current?.id === id ? null : { id, top: box.bottom + 6, left }));
  };

  // Sığmayan araçlar alt satıra iner; o satır "Diğer araçlar" düğmesiyle açılır.
  const toolsRef = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const ready = Boolean(editor);
  useEffect(() => {
    const tools = toolsRef.current;
    if (!tools) return;
    const check = () => {
      const first = tools.firstElementChild as HTMLElement | null;
      const last = tools.lastElementChild as HTMLElement | null;
      setOverflowing(Boolean(first && last && last.offsetTop > first.offsetTop + 8));
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(tools);
    // Listede çıkan numara biçimi kutusu da satırı doldurabilir.
    const changes = new MutationObserver(check);
    changes.observe(tools, { childList: true });
    return () => {
      observer.disconnect();
      changes.disconnect();
    };
  }, [ready]);

  if (!editor) return null;
  const run = () => editor.chain().focus();
  const disabled = readOnly;

  const textStyle = editor.getAttributes("textStyle") as { fontFamily?: string | null; fontSize?: string | null };
  const family = (textStyle.fontFamily ?? "").split(",")[0]?.replaceAll(/['"]/g, "").trim() || "Times New Roman";
  const headingLevel = [1, 2, 3].find((level) => editor.isActive("heading", { level }));
  const sizePx = cssLengthToPx(textStyle.fontSize ?? undefined);
  const size = sizePx ? Math.round(pxToPt(sizePx) * 10) / 10 : headingLevel ? (HEADING_SIZE_PT[headingLevel] ?? DEFAULT_SIZE_PT) : DEFAULT_SIZE_PT;
  const setSize = (points: number) => run().setMark("textStyle", { fontSize: `${ptToPx(points)}px` }).run();
  const inList = editor.isActive("listItem");
  // Açılan dosyadaki listede olmayan yazı tipi ve boyut da doğru gösterilir.
  const fonts = FONTS.includes(family) ? FONTS : [family, ...FONTS];
  const sizes = SIZES_PT.includes(size) ? SIZES_PT : [...SIZES_PT, size].sort((a, b) => a - b);
  const lineHeights = LINE_HEIGHTS.includes(props.lineHeight) ? LINE_HEIGHTS : [props.lineHeight, ...LINE_HEIGHTS];

  const panels: Record<MenuId, ReactNode> = {
    color: (
      <ColorMenu
        colors={props.colors}
        onPick={(color) => pickColor(() => run().setColor(color).run())}
        onPreview={(color) => editor.commands.setColor(color)}
        onClear={() => pickColor(() => run().unsetColor().run())}
      />
    ),
    highlight: (
      <ColorMenu
        colors={props.colors}
        onPick={(color) => pickColor(() => run().setHighlight({ color }).run())}
        onPreview={(color) => editor.commands.setHighlight({ color })}
        onClear={() => pickColor(() => run().unsetHighlight().run())}
      />
    ),
    table: props.tableMenu,
  };

  return (
    <div data-simple-toolbar className="shrink-0 px-2 pb-2 sm:px-3">
      <div className="flex items-start gap-1 rounded-[20px] px-2 py-1 [background:color-mix(in_srgb,var(--ink-accent,#1a4447)_8%,var(--surface))]">
      <div
        ref={toolsRef}
        role="toolbar"
        aria-label="Yazı biçimi"
        // Klavyeyle gizli satıra geçilince o satır açılır.
        onFocus={(event) => {
          const first = event.currentTarget.firstElementChild as HTMLElement | null;
          if (first && event.target.offsetTop > first.offsetTop + 8) setExpanded(true);
        }}
        className={`relative flex min-w-0 flex-1 flex-wrap items-center gap-x-px gap-y-1 ${expanded ? "" : "h-8 overflow-hidden"}`}
      >
        <ToolButton icon={Undo2} label="Geri al" disabled={disabled || !editor.can().undo()} onClick={() => run().undo().run()} />
        <ToolButton icon={Redo2} label="Yinele" disabled={disabled || !editor.can().redo()} onClick={() => run().redo().run()} />
        <Divider />
        <select
          aria-label="Metin türü"
          className={`w-[5.4rem] ${SELECT_CLASS}`}
          disabled={disabled}
          value={headingLevel ?? 0}
          onChange={(event) => {
            const level = Number(event.target.value);
            if (level) run().setHeading({ level: level as 1 | 2 | 3 }).run();
            else run().setParagraph().run();
          }}
        >
          <option value={0}>Normal</option>
          <option value={1}>Başlık 1</option>
          <option value={2}>Başlık 2</option>
          <option value={3}>Başlık 3</option>
        </select>
        <select
          aria-label="Yazı tipi"
          className={`w-[9.8rem] ${SELECT_CLASS}`}
          disabled={disabled}
          value={family}
          onChange={(event) => run().setFontFamily(event.target.value).run()}
        >
          {fonts.map((font) => (
            <option key={font} value={font}>
              {font}
            </option>
          ))}
        </select>
        <ToolButton icon={Minus} label="Yazıyı küçült" disabled={disabled || size <= 6} onClick={() => setSize(size - 1)} />
        <select
          aria-label="Yazı boyutu"
          className={`${SELECT_CLASS} !border !border-[color-mix(in_srgb,var(--text)_35%,transparent)]`}
          disabled={disabled}
          value={size}
          onChange={(event) => setSize(Number(event.target.value))}
        >
          {sizes.map((value) => (
            <option key={value} value={value}>
              {String(value).replace(".", ",")}
            </option>
          ))}
        </select>
        <ToolButton icon={Plus} label="Yazıyı büyüt" disabled={disabled || size >= 96} onClick={() => setSize(size + 1)} />
        <Divider />
        <ToolButton icon={Bold} label="Kalın" active={editor.isActive("bold")} disabled={disabled} onClick={() => run().toggleBold().run()} />
        <ToolButton icon={Italic} label="İtalik" active={editor.isActive("italic")} disabled={disabled} onClick={() => run().toggleItalic().run()} />
        <ToolButton icon={Underline} label="Altı çizili" active={editor.isActive("underline")} disabled={disabled} onClick={() => run().toggleUnderline().run()} />
        <ToolButton icon={Strikethrough} label="Üstü çizili" active={editor.isActive("strike")} disabled={disabled} onClick={() => run().toggleStrike().run()} />
        <ToolButton icon={Baseline} label="Yazı rengi" menu={menu?.id === "color"} disabled={disabled} onClick={toggleMenu("color")} />
        <ToolButton icon={Highlighter} label="Vurgu rengi" menu={menu?.id === "highlight"} disabled={disabled} onClick={toggleMenu("highlight")} />
        <Divider />
        <ToolButton icon={AlignLeft} label="Sola hizala" active={editor.isActive({ textAlign: "left" })} disabled={disabled} onClick={() => run().setTextAlign("left").run()} />
        <ToolButton icon={AlignCenter} label="Ortala" active={editor.isActive({ textAlign: "center" })} disabled={disabled} onClick={() => run().setTextAlign("center").run()} />
        <ToolButton icon={AlignRight} label="Sağa hizala" active={editor.isActive({ textAlign: "right" })} disabled={disabled} onClick={() => run().setTextAlign("right").run()} />
        <ToolButton icon={AlignJustify} label="İki yana yasla" active={editor.isActive({ textAlign: "justify" })} disabled={disabled} onClick={() => run().setTextAlign("justify").run()} />
        <select
          aria-label="Satır aralığı"
          title="Satır aralığı"
          className={`w-[3.25rem] ${SELECT_CLASS}`}
          disabled={disabled}
          value={props.lineHeight}
          onChange={(event) => props.onLineHeight(event.target.value)}
        >
          {lineHeights.map((value) => (
            <option key={value} value={value}>
              {value.replace(".", ",")}
            </option>
          ))}
        </select>
        <Divider />
        <ToolButton icon={List} label="Madde imli liste" active={editor.isActive("bulletList")} disabled={disabled} onClick={() => run().toggleBulletList().run()} />
        <ToolButton icon={ListOrdered} label="Numaralı liste" active={editor.isActive("orderedList")} disabled={disabled} onClick={() => run().toggleOrderedList().run()} />
        {editor.isActive("orderedList") && (
          <select
            aria-label="Numara biçimi"
            className={SELECT_CLASS}
            disabled={disabled}
            value={props.listStyle}
            onChange={(event) => props.onListStyle(event.target.value)}
          >
            {LIST_STYLES.map((style) => (
              <option key={style.value} value={style.value}>
                {style.label}
              </option>
            ))}
          </select>
        )}
        <ToolButton icon={IndentDecrease} label={inList ? "Maddeyi üst düzeye al" : "Girintiyi azalt"} disabled={disabled} onClick={() => props.onIndent(-1)} />
        <ToolButton icon={IndentIncrease} label={inList ? "Maddeyi alt düzeye al" : "Girintiyi artır"} disabled={disabled} onClick={() => props.onIndent(1)} />
        <Divider />
        <ToolButton icon={Table2} label="Tablo" menu={menu?.id === "table"} disabled={disabled} onClick={toggleMenu("table")} />
        <ToolButton icon={ImagePlus} label="Görsel ekle" disabled={disabled} onClick={props.onImage} />
        <ToolButton icon={SeparatorHorizontal} label="Yeni sayfaya geç" disabled={disabled} onClick={props.onPageBreak} />
        <ToolButton icon={Search} label="Bul ve değiştir" active={props.findOpen} onClick={props.onFind} />
      </div>
      {overflowing ? (
        <ToolButton icon={Ellipsis} label={expanded ? "Diğer araçları gizle" : "Diğer araçlar"} active={expanded} onClick={() => setExpanded((open) => !open)} />
      ) : null}
      </div>
      {props.findBar}
      {menu &&
        createPortal(
          <div
            ref={panelRef}
            className="fixed z-[320] max-h-[60vh] w-[280px] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 text-slate-800 shadow-lg"
            style={{ top: menu.top, left: menu.left }}
          >
            {panels[menu.id]}
          </div>,
          document.body,
        )}
    </div>
  );
}
