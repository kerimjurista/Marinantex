"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import { Check } from "lucide-react";
import { pageBreakBefore, togglePageBreakBefore } from "../../lib/editor/page-break";
import { blockPx, formatBlocks } from "../../lib/editor/word-tools";
import { normalizeFontFamily } from "../../lib/editor/udf/font-normalization";
import { SHARED_FONTS } from "../../lib/editor/udf/shared-fonts";
import { ptToPx, pxToPt } from "../../lib/editor/udf/units";

const keepSelection = (event: { preventDefault: () => void }) => event.preventDefault();

export function PanelItem({ children, checked, disabled, onClick }: { children: ReactNode; checked?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      disabled={disabled}
      onMouseDown={keepSelection}
      onClick={onClick}
      className="flex !min-h-8 w-full items-center gap-2 !rounded-md !border-0 !px-2 !py-1 text-left text-sm text-slate-800 hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {checked === undefined ? null : <Check className={`h-4 w-4 shrink-0 ${checked ? "" : "invisible"}`} aria-hidden />}
      <span className="min-w-0 flex-1">{children}</span>
    </button>
  );
}

export function PanelTitle({ children }: { children: string }) {
  return <p className="px-2 pb-1 pt-2 text-xs font-medium text-slate-500 first:pt-0">{children}</p>;
}

/** Yalnız yüklü olduğu bilgisayarda kendi biçimiyle görünenler. */
const LOCAL_FONTS = [
  "Arial Narrow",
  "Book Antiqua",
  "Bookman Old Style",
  "Candara",
  "Century Gothic",
  "Consolas",
  "Constantia",
  "Corbel",
  "Garamond",
  "Palatino Linotype",
  "Segoe UI",
  "Tahoma",
  "Trebuchet MS",
  "Verdana",
];

/** Yazı tipi yüklü değilse metin, arkasına yazılan genel yazı tipinin genişliğinde çizilir. */
function installedFonts(): Set<string> {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return new Set(LOCAL_FONTS);
  const width = (font: string) => {
    context.font = `40px ${font}`;
    return context.measureText("Mahkemesi ĞÜŞİÖÇ 0123 www").width;
  };
  return new Set(LOCAL_FONTS.filter((font) => ["serif", "monospace"].some((generic) => width(`"${font}", ${generic}`) !== width(generic))));
}

export function FontPanel({ family, onPick }: { family: string; onPick: (font: string) => void }) {
  const [installed, setInstalled] = useState<Set<string>>(() => new Set(LOCAL_FONTS));
  useEffect(() => setInstalled(installedFonts()), []);
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLocaleLowerCase("tr");
  const matches = (font: string) => !wanted || font.toLowerCase().includes(wanted) || font.toLocaleLowerCase("tr").includes(wanted);
  const known = SHARED_FONTS.some((font) => font.name === family) || LOCAL_FONTS.includes(family);
  const local = LOCAL_FONTS.filter(matches);
  const groups = [...new Set(SHARED_FONTS.map((font) => font.group))]
    .map((group) => ({ group, fonts: SHARED_FONTS.filter((font) => font.group === group && matches(font.name)) }))
    .filter(({ fonts }) => fonts.length > 0);
  const item = (font: string, here = true) => (
    <PanelItem key={font} checked={font === family} onClick={() => onPick(font)}>
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[15px]" style={{ fontFamily: normalizeFontFamily(font).normalized }}>
          {font}
        </span>
        {here ? null : <span className="shrink-0 text-xs text-slate-500">bu cihazda yok</span>}
      </span>
    </PanelItem>
  );
  return (
    <>
      <input
        type="search"
        aria-label="Yazı tipi ara"
        placeholder="Yazı tipi ara"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="mb-2 !h-9 w-full !rounded-md !border !border-slate-300 !bg-white !px-2.5 !text-sm !text-slate-800"
      />
      {known || wanted ? null : (
        <>
          <PanelTitle>Bu metinde</PanelTitle>
          {item(family)}
        </>
      )}
      {groups.map(({ group, fonts }) => (
        <Fragment key={group}>
          <PanelTitle>{group}</PanelTitle>
          {fonts.map((font) => item(font.name))}
        </Fragment>
      ))}
      {local.length > 0 && <PanelTitle>Yüklü bilgisayarda görünür, PDF’te benzeri kullanılır</PanelTitle>}
      {local.map((font) => item(font, installed.has(font)))}
      {groups.length === 0 && local.length === 0 ? <p className="px-2 py-1 text-sm text-slate-600">Bu adda yazı tipi yok.</p> : null}
      <p className="mt-2 border-t border-slate-200 px-2 pt-2 text-xs leading-5 text-slate-500">
        UDF dosyası yazı tipinin yalnız adını taşır. UYAP’ta kendi biçimiyle görünmesi için o bilgisayarda yüklü olması gerekir. Times New Roman ve Arial en güvenli seçimdir.
      </p>
    </>
  );
}

const LINE_HEIGHTS = ["1", "1.15", "1.5", "2", "2.5", "3"];
/** Word'ün "boşluk ekle" komutundaki ölçü. */
const PARAGRAPH_GAP_PT = 12;

export function SpacingPanel({ editor, attrs, close, onParagraph }: { editor: Editor; attrs: Record<string, unknown>; close: () => void; onParagraph?: () => void }) {
  const current = String(attrs.lineHeight || "1");
  const values = LINE_HEIGHTS.includes(current) ? LINE_HEIGHTS : [current, ...LINE_HEIGHTS];
  const gap = (name: "marginTop" | "marginBottom", place: string) => {
    const has = blockPx(attrs[name]) > 0;
    return (
      <PanelItem
        onClick={() => {
          formatBlocks(editor, { [name]: has ? null : `${ptToPx(PARAGRAPH_GAP_PT)}px` });
          close();
        }}
      >
        {has ? `Paragraftan ${place}ki boşluğu kaldır (${Math.round(pxToPt(blockPx(attrs[name])))} nk)` : `Paragraftan ${place} boşluk ekle`}
      </PanelItem>
    );
  };
  const pick = (apply: () => void) => () => {
    apply();
    close();
  };
  const hasBreak = pageBreakBefore(editor.state);
  return (
    <>
      <PanelTitle>Satır aralığı</PanelTitle>
      <div className="grid grid-cols-2">
        {values.map((value) => (
          <PanelItem
            key={value}
            checked={value === current}
            onClick={() => {
              // Tek aralık UDF'de varsayılandır, ayrıca yazılmaz.
              formatBlocks(editor, { lineHeight: value === "1" ? null : value });
              close();
            }}
          >
            {value.replace(".", ",")}
          </PanelItem>
        ))}
      </div>
      <div className="mt-1 border-t border-slate-200 pt-1">
        {gap("marginTop", "önce")}
        {gap("marginBottom", "sonra")}
      </div>
      <div className="mt-1 border-t border-slate-200 pt-1">
        {hasBreak === null ? null : (
          <PanelItem checked={hasBreak} onClick={pick(() => togglePageBreakBefore(editor))}>
            Önüne sayfa sonu ekle
          </PanelItem>
        )}
        <PanelItem checked={Boolean(attrs.keepNext)} onClick={pick(() => formatBlocks(editor, { keepNext: attrs.keepNext ? null : true }))}>
          Sonrakiyle bir arada tut
        </PanelItem>
        <PanelItem checked={Boolean(attrs.keepLines)} onClick={pick(() => formatBlocks(editor, { keepLines: attrs.keepLines ? null : true }))}>
          Satırları bir arada tut
        </PanelItem>
        <PanelItem checked={!attrs.singleLines} onClick={pick(() => formatBlocks(editor, { singleLines: attrs.singleLines ? null : true }))}>
          Tek satırları engelle
        </PanelItem>
        <p className="px-2 pb-1 text-xs text-slate-500">Son üç kural PDF ve Word’de geçerlidir, UDF dosyası taşımaz.</p>
      </div>
      {onParagraph ? (
        <div className="mt-1 border-t border-slate-200 pt-1">
          <PanelItem
            onClick={() => {
              close();
              onParagraph();
            }}
          >
            Paragraf ayarları...
          </PanelItem>
        </div>
      ) : null}
    </>
  );
}

const SYMBOLS = [
  { title: "Hukuk ve para", items: ["§", "₺", "€", "$", "£", "№", "%", "‰", "°"] },
  { title: "Kutu ve işaret", items: ["☐", "☑", "☒", "✓", "✗", "•", "■", "□", "●"] },
  { title: "Tırnak ve çizgi", items: ["“", "”", "‘", "’", "«", "»", "–", "—", "…"] },
  { title: "Matematik", items: ["×", "÷", "±", "≠", "≤", "≥", "½", "¼", "¾"] },
  { title: "Şapkalı harfler", items: ["â", "î", "û", "Â", "Î", "Û", "²", "³", "→"] },
];

export function SymbolPanel({ onPick }: { onPick: (symbol: string) => void }) {
  return (
    <>
      {SYMBOLS.map((group) => (
        <div key={group.title}>
          <PanelTitle>{group.title}</PanelTitle>
          <div className="grid grid-cols-9 px-1">
            {group.items.map((symbol) => (
              <button
                key={symbol}
                type="button"
                aria-label={`${symbol} ekle`}
                onMouseDown={keepSelection}
                onClick={() => onPick(symbol)}
                className="inline-flex !h-7 !min-h-0 !min-w-0 items-center justify-center !rounded !border-0 !p-0 text-base text-slate-800 hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500"
              >
                {symbol}
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

const GRID = { rows: 8, cols: 10 };
const MAX_TABLE = { rows: 100, cols: 20 };

function TableSizePicker({ onInsert }: { onInsert: (rows: number, cols: number, header: boolean) => void }) {
  const [size, setSize] = useState({ rows: 3, cols: 3 });
  const [header, setHeader] = useState(true);
  const insert = () => {
    const limit = (value: number, max: number) => Math.min(max, Math.max(1, Math.round(value) || 1));
    onInsert(limit(size.rows, MAX_TABLE.rows), limit(size.cols, MAX_TABLE.cols), header);
  };
  const field = (name: "rows" | "cols", label: string) => (
    <label className="flex items-center gap-1.5">
      {label}
      <input
        type="number"
        min={1}
        max={MAX_TABLE[name]}
        value={size[name] || ""}
        onChange={(event) => setSize({ ...size, [name]: Number(event.target.value) })}
        onKeyDown={(event) => {
          if (event.key === "Enter") insert();
        }}
        className="!h-8 !min-h-0 w-14 rounded-md border border-slate-300 bg-white !px-2 !py-0 text-slate-800"
      />
    </label>
  );
  return (
    <div className="space-y-3 text-sm text-slate-700">
      {/* Klavyeyle aynı iş alttaki kutulardan yapılır. */}
      <div aria-hidden className="grid w-fit gap-0.5" style={{ gridTemplateColumns: `repeat(${GRID.cols}, 1.45rem)` }}>
        {Array.from({ length: GRID.rows * GRID.cols }, (_, index) => {
          const row = Math.floor(index / GRID.cols) + 1;
          const col = (index % GRID.cols) + 1;
          return (
            <span
              key={index}
              onPointerEnter={() => setSize({ rows: row, cols: col })}
              onMouseDown={keepSelection}
              onClick={() => onInsert(row, col, header)}
              className={`h-[1.1rem] cursor-pointer !rounded-[2px] border ${row <= size.rows && col <= size.cols ? "border-teal-700 bg-[color-mix(in_srgb,#14b8a6_30%,var(--surface))]" : "border-slate-300 bg-white"}`}
            />
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-2">
        {field("rows", "Satır")}
        {field("cols", "Sütun")}
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={header} onChange={(event) => setHeader(event.target.checked)} />
        İlk satır başlık olsun
      </label>
      <button type="button" onMouseDown={keepSelection} onClick={insert} className="!min-h-9 w-full !rounded-md bg-slate-800 !px-3 !py-1.5 text-sm font-medium text-white hover:bg-slate-900">
        {size.rows || 1} × {size.cols || 1} tablo ekle
      </button>
    </div>
  );
}

/** Eklenecek tablonun boyutu. Tablonun içindeki işlemler tablo çubuğundadır. */
export function TablePanel({ editor, close }: { editor: Editor; close: () => void }) {
  return (
    <TableSizePicker
      onInsert={(rows, cols, withHeaderRow) => {
        editor.chain().focus().insertTable({ rows, cols, withHeaderRow }).run();
        close();
      }}
    />
  );
}
