"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowUpDown,
  Asterisk,
  Baseline,
  Bold,
  CaseSensitive,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Ellipsis,
  Eye,
  FilePenLine,
  Highlighter,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  MessageSquarePlus,
  Mic,
  Minus,
  Omega,
  Paintbrush,
  PanelTop,
  Pencil,
  Plus,
  Printer,
  Redo2,
  RemoveFormatting,
  Scale,
  Search,
  SeparatorHorizontal,
  SpellCheck,
  Strikethrough,
  Subscript,
  Superscript,
  Table2,
  Underline,
  Undo2,
} from "lucide-react";
import { cssLengthToPx, ptToPx, pxToPt } from "../../lib/editor/udf/units";
import { normalizeFontFamily } from "../../lib/editor/udf/font-normalization";
import { TEXT_CASES } from "../../lib/editor/text-case";
import { OPEN_STYLE_MENU_EVENT, type StyleActions } from "../../lib/editor/styles/actions";
import { activeStyle, isBold, toggleBold } from "../../lib/editor/styles/apply";
import { HEADING_SIZE_PT } from "../../lib/editor/styles/model";
import { editorSheet } from "../../lib/editor/styles/extension";
import { applyFormat, changeSelectedCase, clearFormatting, copyFormat, insertPlainText, type CopiedFormat } from "../../lib/editor/word-tools";
import { TableBar } from "./table-bar";
import { ColorMenu, ToolButton, ToolGroup } from "./toolbar-button";
import { TableBordersPanel, TableDesignPanel, TableMorePanel, TableSizePanel } from "./table-panels";
import { TABLE_SHADES, setShading } from "../../lib/editor/table/commands";
import { FontPanel, PanelItem, SpacingPanel, SymbolPanel, TablePanel } from "./toolbar-panels";
import { StyleMenu } from "./style-menu";

/** Açılan paneller; araç çubuğu telefonda yana kaydığı için sayfanın üstünde çizilir. */
type MenuId = "style" | "font" | "size" | "case" | "color" | "highlight" | "spacing" | "table" | "symbol" | "zoom" | "paste" | "mode" | "tableBorders" | "tableShade" | "tableSize" | "tableDesign" | "tableMore";
const PANEL_WIDTH: Partial<Record<MenuId, number>> = { style: 320, font: 330, size: 84, case: 236, spacing: 292, zoom: 170, paste: 290, mode: 270, tableBorders: 296, tableShade: 288, tableSize: 286, tableDesign: 300, tableMore: 250 };

export type PasteMode = "full" | "plain" | "merge" | "markdown";
export type EditorMode = "edit" | "suggest" | "read";
const MODES = [
  { id: "edit", label: "Düzenleme", hint: "Belgede değişiklik yapın", icon: Pencil },
  { id: "suggest", label: "Öneri", hint: "Değişiklikler kabul edilene kadar işaretli kalır", icon: FilePenLine },
  { id: "read", label: "Okuma", hint: "Belge yanlışlıkla değişmez", icon: Eye },
] as const;
/** Belge sayfasının verdiği, yazı biçimi dışındaki araçlar. */
export interface ToolbarActions {
  print?: () => void;
  paste: (mode: PasteMode) => void;
  link: () => void;
  comment: () => void;
  /** Verilmezse antet düğmesi pasif görünür. */
  letterhead?: () => void;
  /** Verilmezse kanun düğmesi pasif görünür. */
  laws?: () => void;
  /** Verilmezse dipnot düğmesi pasif görünür. */
  footnote?: () => void;
  /** Hazır ve kişinin kendi stilleri. */
  styles: StyleActions;
  spelling: boolean;
  toggleSpelling: () => void;
  /** Verilmezse sesle yazma düğmesi görünmez. */
  dictation?: { active: boolean; toggle: () => void };
  /** Okumada yanlışlıkla değişiklik yapılamaz; öneride değişiklikler kabul bekler. */
  mode: EditorMode;
  /** İmzalı belgede mod değiştirilemez. */
  setMode?: (mode: EditorMode) => void;
  /** Belgeyi tam ekranda kitap gibi açar. */
  readBook: () => void;
  headerHidden: boolean;
  toggleHeader: () => void;
}
const PASTE_MODES: { id: PasteMode; label: string }[] = [
  { id: "full", label: "Yapıştır" },
  { id: "merge", label: "Biçimi birleştirerek yapıştır" },
  { id: "plain", label: "Yalnız metni yapıştır" },
  { id: "markdown", label: "Markdown’dan yapıştır" },
];

export interface SimpleToolbarProps {
  actions?: ToolbarActions;
  zoom: number | null;
  zoomSteps: readonly number[];
  onZoom: (zoom: number | null) => void;
  editor: Editor | null;
  readOnly: boolean;
  colors: readonly string[];
  /** İmleçteki paragrafın biçim öznitelikleri. */
  blockAttrs: Record<string, unknown>;
  listStyle: string;
  findOpen: boolean;
  findBar: ReactNode;
  /** Paragraf penceresini açar. */
  onParagraph?: () => void;
  onListStyle: (value: string) => void;
  /** Listede madde düzeyini, düz metinde paragraf girintisini değiştirir. */
  onIndent: (direction: 1 | -1) => void;
  onImage: () => void;
  onPageBreak: () => void;
  onFind: () => void;
}

/** Yazının altında okunur kalan açık renkler. */
const HIGHLIGHTS = ["#ffff00", "#fff2cc", "#ffe0b2", "#ffcdd2", "#f8bbd0", "#e1bee7", "#d1c4e9", "#bbdefb", "#b2ebf2", "#c8e6c9", "#dcedc8", "#00ff00", "#d9d9d9", "#ffffff"];
const SIZES_PT = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
const SIZE_LIMITS_PT = { min: 6, max: 96 };
const DEFAULT_SIZE_PT = 12;
/** Araç satırı bundan darsa telefon ve tablet düzeni kullanılır. */
const NARROW_PX = 640;
const IS_MAC = typeof navigator !== "undefined" && /Mac|iP(hone|ad)/.test(navigator.platform);
const MOD = IS_MAC ? "⌘" : "Ctrl+";
const LIST_STYLES = [
  { value: "decimal", label: "1. 2. 3." },
  { value: "lower-alpha", label: "a. b. c." },
  { value: "upper-alpha", label: "A. B. C." },
  { value: "lower-roman", label: "i. ii. iii." },
  { value: "upper-roman", label: "I. II. III." },
];
const SELECT_CLASS =
  "!h-8 !min-h-0 shrink-0 cursor-pointer !rounded-md !border-transparent !bg-transparent !px-1.5 !py-0 text-sm text-[var(--text)] hover:!bg-[color-mix(in_srgb,var(--text)_8%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring,var(--primary))] disabled:cursor-not-allowed disabled:opacity-45";

/** Seçili değeri yazan, tıklanınca listesini açan kutu. */
function PickerButton({ label, title = label, buttonRef, open, disabled, className, children, onClick }: { label: string; title?: string; buttonRef?: RefObject<HTMLButtonElement | null>; open: boolean; disabled: boolean; className: string; children: ReactNode; onClick: (button: HTMLButtonElement, clicks: number) => void }) {
  return (
    <button
      ref={buttonRef}
      type="button"
      title={title}
      aria-label={label}
      aria-expanded={open}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => onClick(event.currentTarget, event.detail)}
      className={`inline-flex items-center gap-1 text-left ${SELECT_CLASS} ${className}`}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <ChevronDown className="h-3 w-3 shrink-0" aria-hidden />
    </button>
  );
}

/** Listeden seçilen veya elle yazılan punto; UYAP tam sayı kullandığı için küsurat yuvarlanır. */
function SizeInput({ size, disabled, onOpen, onCommit }: { size: number; disabled: boolean; onOpen: (input: HTMLElement) => void; onCommit: (points: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      aria-label="Yazı boyutu"
      title="Yazı boyutu"
      inputMode="numeric"
      disabled={disabled}
      value={draft ?? String(size).replace(".", ",")}
      onFocus={(event) => event.target.select()}
      onClick={(event) => onOpen(event.currentTarget)}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => setDraft(null)}
      onKeyDown={(event) => {
        if (event.key === "Escape") setDraft(null);
        if (event.key !== "Enter") return;
        event.preventDefault();
        const points = Math.round(Number(event.currentTarget.value.replace(",", ".")));
        setDraft(null);
        if (points) onCommit(Math.min(SIZE_LIMITS_PT.max, Math.max(SIZE_LIMITS_PT.min, points)));
      }}
      className={`w-10 text-center ${SELECT_CLASS} !cursor-text !border !border-[color-mix(in_srgb,var(--text)_35%,transparent)]`}
    />
  );
}

/** Dilekçe yazarken gereken araçlar. UDF dosyasına geçmeyen özellikler burada yoktur. */
export function SimpleToolbar(props: SimpleToolbarProps) {
  const { editor, readOnly, actions } = props;
  const [menu, setMenu] = useState<{ id: MenuId; top: number; left: number; byKeyboard: boolean } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  // "locked": çift tıklanınca biçim, Escape'e basılana kadar üst üste uygulanır.
  const [painter, setPainter] = useState<{ format: CopiedFormat; locked: boolean } | null>(null);

  useEffect(() => {
    if (!menu) return;
    // Stil menüsü odağı kendi arama kutusuna verir.
    if (menu.byKeyboard && menu.id !== "style") {
      const buttons = panelRef.current;
      (buttons?.querySelector<HTMLElement>("[aria-pressed=true]") ?? buttons?.querySelector<HTMLElement>("button:not(:disabled), input"))?.focus();
    }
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

  useEffect(() => {
    if (!painter || !editor) return;
    const { dom } = editor.view;
    const stop = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPainter(null);
    };
    const paint = () =>
      // Seçim, fare bırakıldıktan sonra kesinleşir.
      window.setTimeout(() => {
        if (applyFormat(editor, painter.format) && !painter.locked) setPainter(null);
      }, 0);
    dom.addEventListener("mouseup", paint);
    document.addEventListener("keydown", stop);
    return () => {
      dom.removeEventListener("mouseup", paint);
      document.removeEventListener("keydown", stop);
    };
  }, [editor, painter]);

  const closeMenu = useCallback(() => setMenu(null), []);
  const pickColor = (apply: () => void) => {
    apply();
    setMenu(null);
  };

  const openMenu = (id: MenuId, trigger: HTMLElement, byKeyboard = false) => {
    triggerRef.current = trigger;
    const box = trigger.getBoundingClientRect();
    const left = Math.max(8, Math.min(box.left, window.innerWidth - (PANEL_WIDTH[id] ?? 280) - 8));
    setMenu({ id, top: box.bottom + 6, left, byKeyboard });
  };
  const toggleMenu = (id: MenuId) => (button: HTMLButtonElement, clicks: number) => {
    if (menu?.id === id) setMenu(null);
    else openMenu(id, button, clicks === 0);
  };
  const handlePanelKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!step || event.target instanceof HTMLInputElement) return;
    event.preventDefault();
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(at + step + buttons.length) % buttons.length]?.focus();
  };

  const styleButtonRef = useRef<HTMLButtonElement>(null);
  const openMenuRef = useRef(openMenu);
  openMenuRef.current = openMenu;
  useEffect(() => {
    const open = () => {
      const button = styleButtonRef.current;
      if (button && !button.disabled) openMenuRef.current("style", button);
    };
    window.addEventListener(OPEN_STYLE_MENU_EVENT, open);
    return () => window.removeEventListener(OPEN_STYLE_MENU_EVENT, open);
  }, []);

  // Sığmayan araçlar alt satıra iner; o satır "Diğer araçlar" düğmesiyle açılır.
  const toolsRef = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const [narrow, setNarrow] = useState(false);
  // Geniş ekranda bütün araçlar baştan açıktır; telefonda sayfaya yer kalsın diye tek satır görünür.
  const [expanded, setExpanded] = useState(() => typeof window !== "undefined" && window.innerWidth >= 1024 && window.innerHeight >= 640);
  const ready = Boolean(editor);
  useEffect(() => {
    const tools = toolsRef.current;
    if (!tools) return;
    const check = () => {
      setNarrow(tools.clientWidth < NARROW_PX);
      const buttons = tools.querySelectorAll<HTMLElement>("button");
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      setOverflowing(Boolean(first && last && last.offsetTop > first.offsetTop + 16));
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(tools);
    // Listede çıkan numara biçimi kutusu da satırı doldurabilir.
    const changes = new MutationObserver(check);
    changes.observe(tools, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      changes.disconnect();
    };
  }, [ready]);

  if (!editor) return null;
  const mode = MODES.find((item) => item.id === actions?.mode);
  const run = () => editor.chain().focus();
  const disabled = readOnly;

  const textStyle = editor.getAttributes("textStyle") as { fontFamily?: string | null; fontSize?: string | null };
  const family = (textStyle.fontFamily ?? "").split(",")[0]?.replaceAll(/['"]/g, "").trim() || "Times New Roman";
  const headingLevel = [1, 2, 3, 4, 5, 6].find((level) => editor.isActive("heading", { level }));
  const sizePx = cssLengthToPx(textStyle.fontSize ?? undefined);
  const size = sizePx ? Math.round(pxToPt(sizePx) * 10) / 10 : headingLevel ? (HEADING_SIZE_PT[headingLevel] ?? DEFAULT_SIZE_PT) : DEFAULT_SIZE_PT;
  const setSize = (points: number) => run().setMark("textStyle", { fontSize: `${ptToPx(points)}px` }).run();
  const inList = editor.isActive("listItem");
  const currentStyle = activeStyle(editor.state, editorSheet(editor));
  // Açılan dosyadaki listede olmayan boyut da doğru gösterilir.
  const sizes = SIZES_PT.includes(size) ? SIZES_PT : [...SIZES_PT, size].sort((a, b) => a - b);

  const pick = (apply: () => void) => () => {
    apply();
    setMenu(null);
  };

  const panels: Record<MenuId, ReactNode> = {
    style: actions ? <StyleMenu editor={editor} actions={actions.styles} close={closeMenu} /> : null,
    font: <FontPanel family={family} onPick={(font) => pick(() => run().setFontFamily(normalizeFontFamily(font).normalized).run())()} />,
    size: sizes.map((value) => (
      <PanelItem key={value} onClick={pick(() => setSize(value))}>
        {String(value).replace(".", ",")}
      </PanelItem>
    )),
    case: TEXT_CASES.map((item) => (
      <PanelItem key={item.id} onClick={pick(() => changeSelectedCase(editor, item.id))}>
        {item.label}
      </PanelItem>
    )),
    spacing: <SpacingPanel editor={editor} attrs={props.blockAttrs} close={closeMenu} onParagraph={props.onParagraph} />,
    symbol: <SymbolPanel onPick={(symbol) => insertPlainText(editor, symbol)} />,
    color: (
      <ColorMenu
        custom="#000000"
        colors={props.colors}
        onPick={(color) => pickColor(() => run().setColor(color).run())}
        onPreview={(color) => editor.commands.setColor(color)}
        onClear={() => pickColor(() => run().unsetColor().run())}
      />
    ),
    highlight: (
      <ColorMenu
        custom="#ffff00"
        colors={HIGHLIGHTS}
        onPick={(color) => pickColor(() => run().setHighlight({ color }).run())}
        onPreview={(color) => editor.commands.setHighlight({ color })}
        onClear={() => pickColor(() => run().unsetHighlight().run())}
      />
    ),
    table: <TablePanel editor={editor} close={closeMenu} />,
    tableBorders: <TableBordersPanel editor={editor} />,
    tableShade: (
      <ColorMenu
        custom="#d9d9d9"
        colors={TABLE_SHADES}
        onPick={(color) => pickColor(() => setShading(editor, color))}
        onPreview={(color) => setShading(editor, color)}
        onClear={() => pickColor(() => setShading(editor, null))}
      />
    ),
    tableSize: <TableSizePanel editor={editor} />,
    tableDesign: <TableDesignPanel editor={editor} close={closeMenu} />,
    tableMore: <TableMorePanel editor={editor} />,
    zoom: [null, ...props.zoomSteps].map((step) => (
      <PanelItem key={step ?? "fit"} checked={step === props.zoom} onClick={pick(() => props.onZoom(step))}>
        {step ? `%${step}` : "Ekrana sığdır"}
      </PanelItem>
    )),
    paste: PASTE_MODES.map((mode) => (
      <PanelItem key={mode.id} onClick={pick(() => actions?.paste(mode.id))}>
        {mode.label}
      </PanelItem>
    )),
    mode: (
      <>
        {MODES.map(({ id, label, hint }) => (
          <PanelItem key={id} checked={id === actions?.mode} onClick={pick(() => actions?.setMode?.(id))}>
            {label}
            <span className="block text-xs text-slate-500">{hint}</span>
          </PanelItem>
        ))}
        <PanelItem onClick={pick(() => actions?.readBook())}>
          Kitap gibi oku
          <span className="block text-xs text-slate-500">Tam ekran, sayfa çevirerek</span>
        </PanelItem>
      </>
    ),
  };

  // Dar alanda ilk satıra en çok kullanılan araçlar sığsın diye kalın, italik ve altı çizili öne alınır.
  const basics = (
    <>
      <ToolButton icon={Bold} label="Kalın" active={isBold(editor)} disabled={disabled} onClick={() => toggleBold(editor)} />
      <ToolButton icon={Italic} label="İtalik" active={editor.isActive("italic")} disabled={disabled} onClick={() => run().toggleItalic().run()} />
      <ToolButton icon={Underline} label="Altı çizili" active={editor.isActive("underline")} disabled={disabled} onClick={() => run().toggleUnderline().run()} />
    </>
  );
  const painterTools = (
    <ToolGroup>
      <ToolButton
        icon={Paintbrush}
        label="Biçim boyacısı: seçili biçimi kopyalar, sonra seçtiğiniz metne uygular. Çift tıklarsanız açık kalır."
        active={Boolean(painter)}
        disabled={disabled}
        onClick={(_button, clicks) => {
          if (clicks > 1 && painter) setPainter({ ...painter, locked: true });
          else setPainter(painter ? null : { format: copyFormat(editor.state), locked: false });
        }}
      />
      <ToolButton icon={RemoveFormatting} label={`Biçimi temizle (${IS_MAC ? "⌘\\" : "Ctrl+Boşluk"})`} disabled={disabled} onClick={() => clearFormatting(editor)} />
      <PickerButton label="Yakınlaştırma" open={menu?.id === "zoom"} disabled={false} className="w-[4.6rem] max-sm:!hidden" onClick={toggleMenu("zoom")}>
        {props.zoom ? `%${props.zoom}` : "Sığdır"}
      </PickerButton>
    </ToolGroup>
  );

  return (
    <div data-simple-toolbar className="shrink-0 px-2 pb-2 sm:px-3">
      <div className="flex items-start gap-1 rounded-[20px] px-2 py-1 [background:color-mix(in_srgb,var(--ink-accent,#1a4447)_8%,var(--surface))]">
      <div
        ref={toolsRef}
        role="toolbar"
        aria-label="Yazı biçimi"
        // Klavyeyle gizli satıra geçilince o satır açılır.
        onFocus={(event) => {
          const first = event.currentTarget.querySelector("button");
          if (first && event.target.offsetTop > first.offsetTop + 16) setExpanded(true);
        }}
        className={`relative flex min-w-0 flex-1 flex-wrap items-center gap-x-px gap-y-1 ${expanded ? "" : "h-8 overflow-hidden"}`}
      >
        <ToolGroup>
          <ToolButton icon={Undo2} label="Geri al" disabled={disabled || !editor.can().undo()} onClick={() => run().undo().run()} />
          <ToolButton icon={Redo2} label="Yinele" disabled={disabled || !editor.can().redo()} onClick={() => run().redo().run()} />
          {actions ? <ToolButton desktopOnly icon={Printer} label={`Yazdır (${MOD}P)`} disabled={!actions.print} onClick={() => actions.print?.()} /> : null}
          {actions ? <ToolButton desktopOnly icon={SpellCheck} label={actions.spelling ? "Yazım denetimini kapat" : "Yazım denetimini aç"} active={actions.spelling} disabled={disabled} onClick={actions.toggleSpelling} /> : null}
          {actions ? <ToolButton desktopOnly icon={ClipboardPaste} label="Yapıştır" menu={menu?.id === "paste"} disabled={disabled} onClick={toggleMenu("paste")} /> : null}
        </ToolGroup>
        {narrow ? <ToolGroup>{basics}</ToolGroup> : painterTools}
        <ToolGroup loose={narrow}>
          <PickerButton label="Stil" title={`Stil (${IS_MAC ? "⌘⇧S" : "Ctrl+Shift+S"})`} buttonRef={styleButtonRef} open={menu?.id === "style"} disabled={disabled || !actions} className="w-[8.4rem] max-sm:!w-[7.2rem]" onClick={toggleMenu("style")}>
            {currentStyle.name}
          </PickerButton>
          <PickerButton label="Yazı tipi" open={menu?.id === "font"} disabled={disabled} className="w-[9.6rem]" onClick={toggleMenu("font")}>
            {family}
          </PickerButton>
          <ToolButton icon={Minus} label="Yazıyı küçült" disabled={disabled || size <= SIZE_LIMITS_PT.min} onClick={() => setSize(size - 1)} />
          <SizeInput
            size={size}
            disabled={disabled}
            onOpen={(input) => openMenu("size", input)}
            onCommit={(points) => {
              editor.view.focus();
              setSize(points);
              setMenu(null);
            }}
          />
          <ToolButton icon={Plus} label="Yazıyı büyüt" disabled={disabled || size >= SIZE_LIMITS_PT.max} onClick={() => setSize(size + 1)} />
        </ToolGroup>
        {narrow ? painterTools : null}
        <ToolGroup>
          {narrow ? null : basics}
          <ToolButton icon={Strikethrough} label={`Üstü çizili (${IS_MAC ? "⌘⇧X" : "Alt+Shift+5"})`} active={editor.isActive("strike")} disabled={disabled} onClick={() => run().toggleStrike().run()} />
          <ToolButton icon={Superscript} label={`Üst simge (${MOD}.)`} active={editor.isActive("superscript")} disabled={disabled} onClick={() => run().unsetSubscript().toggleSuperscript().run()} />
          <ToolButton icon={Subscript} label={`Alt simge (${MOD},)`} active={editor.isActive("subscript")} disabled={disabled} onClick={() => run().unsetSuperscript().toggleSubscript().run()} />
          <ToolButton icon={CaseSensitive} label="Büyük/küçük harf (Shift+F3)" menu={menu?.id === "case"} disabled={disabled} onClick={toggleMenu("case")} />
          <ToolButton icon={Baseline} label="Yazı rengi" menu={menu?.id === "color"} disabled={disabled} onClick={toggleMenu("color")} />
          <ToolButton icon={Highlighter} label="Vurgu rengi" menu={menu?.id === "highlight"} disabled={disabled} onClick={toggleMenu("highlight")} />
        </ToolGroup>
        <ToolGroup>
          <ToolButton icon={AlignLeft} label="Sola hizala" active={editor.isActive({ textAlign: "left" })} disabled={disabled} onClick={() => run().setTextAlign("left").run()} />
          <ToolButton icon={AlignCenter} label="Ortala" active={editor.isActive({ textAlign: "center" })} disabled={disabled} onClick={() => run().setTextAlign("center").run()} />
          <ToolButton icon={AlignRight} label="Sağa hizala" active={editor.isActive({ textAlign: "right" })} disabled={disabled} onClick={() => run().setTextAlign("right").run()} />
          <ToolButton icon={AlignJustify} label="İki yana yasla" active={editor.isActive({ textAlign: "justify" })} disabled={disabled} onClick={() => run().setTextAlign("justify").run()} />
          <ToolButton icon={ArrowUpDown} label="Satır ve paragraf aralığı" menu={menu?.id === "spacing"} disabled={disabled} onClick={toggleMenu("spacing")} />
        </ToolGroup>
        <ToolGroup>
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
          <ToolButton icon={ListChecks} label="Onay listesi" active={editor.isActive("taskList")} disabled={disabled} onClick={() => run().toggleTaskList().run()} />
          <ToolButton icon={IndentDecrease} label={inList ? "Maddeyi üst düzeye al" : "Girintiyi azalt"} disabled={disabled} onClick={() => props.onIndent(-1)} />
          <ToolButton icon={IndentIncrease} label={inList ? "Maddeyi alt düzeye al" : "Girintiyi artır"} disabled={disabled} onClick={() => props.onIndent(1)} />
        </ToolGroup>
        <ToolGroup last>
          {actions ? <ToolButton icon={Link2} label={`Bağlantı (${MOD}K)`} active={editor.isActive("link")} disabled={disabled} onClick={actions.link} /> : null}
          {actions ? <ToolButton icon={MessageSquarePlus} label={`Yorum yap (${IS_MAC ? "⌘⌥M" : "Ctrl+Alt+M"})`} disabled={disabled} onClick={actions.comment} /> : null}
          <ToolButton icon={Table2} label="Tablo" menu={menu?.id === "table"} disabled={disabled} onClick={toggleMenu("table")} />
          <ToolButton icon={ImagePlus} label="Görsel ekle" disabled={disabled} onClick={props.onImage} />
          <ToolButton icon={Omega} label="Simge ekle" menu={menu?.id === "symbol"} disabled={disabled} onClick={toggleMenu("symbol")} />
          {actions ? <ToolButton icon={PanelTop} text="Antet" label="Antet, altbilgi ve sayfa numarası" disabled={!actions.letterhead} onClick={() => actions.letterhead?.()} /> : null}
          {actions ? <ToolButton icon={Scale} text="Kanun" label="Kanun maddesi ekle" disabled={!actions.laws} onClick={() => actions.laws?.()} /> : null}
          {actions ? <ToolButton icon={Asterisk} text="Dipnot" label={`Dipnot ekle (${IS_MAC ? "⌘⌥F" : "Ctrl+Alt+F"})`} disabled={!actions.footnote} onClick={() => actions.footnote?.()} /> : null}
          <ToolButton icon={SeparatorHorizontal} label="Yeni sayfaya geç" disabled={disabled} onClick={props.onPageBreak} />
          <ToolButton icon={Search} label="Bul ve değiştir" active={props.findOpen} onClick={props.onFind} />
          {actions?.dictation ? <ToolButton icon={Mic} label="Sesle yaz" active={actions.dictation.active} disabled={disabled} onClick={actions.dictation.toggle} /> : null}
        </ToolGroup>
      </div>
      {overflowing ? (
        <ToolButton icon={Ellipsis} label={expanded ? "Diğer araçları gizle" : "Diğer araçlar"} active={expanded} onClick={() => setExpanded((open) => !open)} />
      ) : null}
      {actions?.setMode && mode ? <ToolButton desktopOnly={mode.id === "edit"} icon={mode.icon} label={`${mode.label} modu`} active={mode.id === "suggest"} menu={menu?.id === "mode"} onClick={toggleMenu("mode")} /> : null}
      {actions ? <ToolButton icon={actions.headerHidden ? ChevronDown : ChevronUp} label={actions.headerHidden ? "Menüleri göster" : "Menüleri gizle"} onClick={actions.toggleHeader} /> : null}
      </div>
      {inTable && !disabled ? <TableBar editor={editor} open={menu?.id ?? null} onMenu={(id, button, clicks) => toggleMenu(id)(button, clicks)} /> : null}
      {painter ? <style>{"[data-simple-page] .ProseMirror { cursor: copy; }"}</style> : null}
      {props.findBar}
      {menu &&
        createPortal(
          <div
            ref={panelRef}
            onKeyDown={handlePanelKey}
            className={`fixed z-[320] rounded-xl border border-slate-200 bg-white p-2.5 text-slate-800 shadow-lg ${menu.id === "style" ? "flex flex-col" : "overflow-y-auto"}`}
            style={{ top: menu.top, left: menu.left, width: PANEL_WIDTH[menu.id] ?? 280, maxHeight: `min(${menu.id === "style" ? "36rem" : "30rem"}, calc(100dvh - ${menu.top + 12}px))` }}
          >
            {panels[menu.id]}
          </div>,
          document.body,
        )}
    </div>
  );
}
