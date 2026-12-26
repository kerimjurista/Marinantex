"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { EditorContent, type Editor } from "@tiptap/react";
import { Minus, Plus } from "lucide-react";
import { renderUyapCompatibleHtml } from "../../lib/editor/clipboard";
import { selectionStats, documentStats } from "../../lib/editor/word-tools";
import type { BlockNode, ParagraphNode } from "../../lib/editor/udf/types";
import { PAGE_GAP_PX, applyFills, createPageBoxes, measureLayout, type PageLayout } from "../../lib/editor/pagination";
import { formatPageNumber, hasContent, pageMarginsPt, ptToPx, resolvePagePart, type DocPage, type UdfPagePart, type UdfSource } from "../../lib/editor/udf";
import { DocumentOutline } from "./document-outline";
import { TableHandles } from "./table-handles";
import { RulerIndents } from "./ruler-indents";

const A4_PX = { short: 794, long: 1123 };
const PX_PER_CM = 96 / 2.54;
const RULER_PX = 20;
/** UDF'de altbilgi sayfanın alt kenarından bu kadar yukarıda biter. */
const FOOTER_OFFSET_PX = ptToPx(20);
export const ZOOM_STEPS = [50, 75, 90, 100, 110, 125, 150, 200];
/** `null`, sayfayı ekrana sığdırır ama büyütmez. */
export type Zoom = number | null;

function partHtml(part: UdfPagePart | null): string {
  if (!hasContent(part)) return "";
  // Kopyalama çıktısı satır arasını geniş tutar; sayfada PDF'teki satır aralığı kullanılır.
  const tighten = (node: ParagraphNode): ParagraphNode => ({ ...node, lineHeight: (node.lineHeight ?? 1) * 1.15, spaceAfter: node.spaceAfter ?? 0 });
  const blocks = part.blocks.map((block): BlockNode => {
    if (block.kind === "paragraph") return tighten(block);
    if (block.kind !== "table") return block;
    return { ...block, rows: block.rows.map((row) => ({ ...row, cells: row.cells.map((cell) => ({ ...cell, paragraphs: cell.paragraphs.map(tighten) })) })) };
  });
  return renderUyapCompatibleHtml({ schemaVersion: 1, blocks, warnings: [] });
}

/** Santimetre cetveli; sıfır noktası metnin başladığı yerdir, kenar boşlukları gri görünür. */
function Ruler({ length, start, end, zoom, vertical = false }: { length: number; start: number; end: number; zoom: number; vertical?: boolean }) {
  const size = length * zoom;
  const cm = PX_PER_CM * zoom;
  const from = -Math.floor((start * zoom) / (cm / 2));
  const until = Math.floor(((length - start) * zoom) / (cm / 2));
  const place = (value: number) => (vertical ? { y: value } : { x: value });
  return (
    <svg
      aria-hidden
      width={vertical ? RULER_PX : size}
      height={vertical ? size : RULER_PX}
      className="block select-none text-[9px]"
      style={{ fill: "var(--secondary)", stroke: "none" }}
    >
      <rect width="100%" height="100%" fill="var(--border)" opacity={0.6} />
      <rect
        {...place(start * zoom)}
        width={vertical ? RULER_PX : Math.max(0, size - (start + end) * zoom)}
        height={vertical ? Math.max(0, size - (start + end) * zoom) : RULER_PX}
        fill="var(--surface)"
      />
      {Array.from({ length: until - from + 1 }, (_, index) => {
        const half = from + index;
        const position = start * zoom + (half * cm) / 2;
        if (half === 0 || position < 4 || position > size - 4) return null;
        if (half % 2)
          return <rect key={half} {...(vertical ? { x: 8, y: position } : { x: position, y: 8 })} width={vertical ? 4 : 1} height={vertical ? 1 : 4} opacity={0.7} />;
        return (
          <text
            key={half}
            x={vertical ? RULER_PX / 2 : position}
            y={vertical ? position : RULER_PX / 2}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {Math.abs(half / 2)}
          </text>
        );
      })}
    </svg>
  );
}

const NUMBER = new Intl.NumberFormat("tr-TR");

/** Durum çubuğundaki sözcük sayısı; tıklanınca karakter ve paragraf sayıları açılır. */
function WordCount({ editor, pages }: { editor: Editor; pages: number | null }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);
  const { doc } = editor.state;
  const selected = selectionStats(editor.state);
  const total = useMemo(() => documentStats(doc), [doc]);
  const all = open ? total : null;
  const rows = all
    ? ([
        ["Sözcük", "words"],
        ["Karakter", "characters"],
        ["Karakter (boşluksuz)", "charactersWithoutSpaces"],
        ["Paragraf", "paragraphs"],
      ] as const)
    : [];
  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        title="Sözcük ve karakter sayısı"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((value) => !value)}
        className="!h-6 !min-h-0 !rounded !px-1.5 !py-0 tabular-nums hover:bg-[color-mix(in_srgb,var(--text)_9%,transparent)]"
      >
        {selected?.words ? `${NUMBER.format(selected.words)} / ` : ""}
        {NUMBER.format(total.words)} sözcük
      </button>
      {all ? (
        <dl className="absolute bottom-8 left-0 z-10 grid w-72 grid-cols-[1fr_auto_auto] gap-x-5 gap-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text)] shadow-lg [&_dd]:text-right [&_dd]:tabular-nums">
          {selected ? (
            <>
              <dt />
              <dd className="text-xs text-[var(--secondary)]">Seçim</dd>
              <dd className="text-xs text-[var(--secondary)]">Belge</dd>
            </>
          ) : null}
          {pages ? (
            <>
              <dt>Sayfa</dt>
              <dd className="col-span-2">{pages}</dd>
            </>
          ) : null}
          {rows.map(([label, key]) => (
            <Fragment key={key}>
              <dt>{label}</dt>
              {selected ? <dd>{NUMBER.format(selected[key])}</dd> : null}
              <dd className={selected ? "" : "col-span-2"}>{NUMBER.format(all[key])}</dd>
            </Fragment>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

/** Metin alanı ayrı A4 sayfalar, cetvel ve durum çubuğuyla. Dar ekranda sayfasız, akan görünüme geçer. */
export function DocumentCanvas({
  editor,
  page,
  source,
  zoom,
  onZoom,
  showRuler,
  outline,
  readOnly,
  onCloseOutline,
  onEmptyClick,
  statusActions,
  sidePanel,
}: {
  editor: Editor | null;
  page: DocPage;
  /** Açılan UDF'nin biçimli anteti, altbilgisi ve tam kenar boşlukları. */
  source?: UdfSource;
  zoom: Zoom;
  onZoom: (zoom: Zoom) => void;
  showRuler: boolean;
  /** Solda başlık listesi açık. */
  outline: boolean;
  readOnly: boolean;
  onCloseOutline: () => void;
  /** Metnin altındaki boşluğa tıklandı. */
  onEmptyClick: () => void;
  /** Durum çubuğunda sözcük sayısının yanındaki düğmeler. */
  statusActions?: ReactNode;
  /** Sayfanın sağında açılan bölme. */
  sidePanel?: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<HTMLDivElement>(null);
  const gapsRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(0);
  const [partHeights, setPartHeights] = useState({ header: 0, footer: 0 });
  const [pages, setPages] = useState(1);
  const [current, setCurrent] = useState(1);

  const landscape = page.orientation === "landscape";
  const width = landscape ? A4_PX.long : A4_PX.short;
  const height = landscape ? A4_PX.short : A4_PX.long;
  const paged = available >= 560;
  const scale = paged ? (zoom ?? Math.min(100, Math.floor(((available - 2 * RULER_PX - 24) / width) * 100))) / 100 : 1;

  const parts = useMemo(() => {
    const model = { schemaVersion: 1 as const, blocks: [], warnings: [], page, source };
    const edges = pageMarginsPt(model);
    const header = resolvePagePart(model, "header");
    const footer = resolvePagePart(model, "footer");
    return {
      margins: { top: ptToPx(edges.top), right: ptToPx(edges.right), bottom: ptToPx(edges.bottom), left: ptToPx(edges.left) },
      header: partHtml(header),
      headerFrom: Number(header?.attrs.startPage) || 1,
      headerUntil: Number(header?.attrs.stopPage) || Infinity,
      headerSpace: source ? 0 : ptToPx(12),
      footer: partHtml(footer),
      footerAttrs: footer?.attrs ?? {},
    };
  }, [page, source]);
  const { margins } = parts;

  const boxOf = useMemo(() => {
    const footerSpace = parts.footer || page.showPageNumbers ? Math.max(ptToPx(48), FOOTER_OFFSET_PX + partHeights.footer + ptToPx(6)) : 0;
    return createPageBoxes(height, (index) => ({
      top: margins.top + (parts.header && index + 1 >= parts.headerFrom && index + 1 <= parts.headerUntil ? partHeights.header + parts.headerSpace : 0),
      bottom: Math.max(margins.bottom, footerSpace),
    }));
  }, [height, margins, page.showPageNumbers, partHeights, parts]);

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    setAvailable(scroller.clientWidth);
    const observer = new ResizeObserver(() => {
      setAvailable(scroller.clientWidth);
      // Antet görseli yüklenince yükseklik değişir.
      const next = { header: headerRef.current?.offsetHeight ?? 0, footer: footerRef.current?.offsetHeight ?? 0 };
      setPartHeights((old) => (old.header === next.header && old.footer === next.footer ? old : next));
    });
    observer.observe(scroller);
    for (const part of [headerRef.current, footerRef.current]) if (part) observer.observe(part);
    return () => observer.disconnect();
  }, [parts.header, parts.footer]);

  const appliedRef = useRef("");
  useEffect(() => {
    const flow = flowRef.current;
    const gaps = gapsRef.current;
    if (!editor || !flow || !gaps) return;
    let frame = 0;
    appliedRef.current = "";

    const apply = (layout: PageLayout) => {
      gaps.replaceChildren();
      let from = boxOf(0).top;
      for (let index = 0; index < layout.pages - 1; index += 1) {
        const { bottom } = boxOf(index);
        const next = boxOf(index + 1).top;
        const column = gaps.appendChild(document.createElement("div"));
        column.style.cssText = `float:left;clear:both;width:0;height:${bottom - from}px`;
        const gap = gaps.appendChild(document.createElement("div"));
        gap.style.cssText = `float:left;clear:both;width:${layout.crossed.includes(index) ? 0 : "100%"};height:${next - bottom}px`;
        from = next;
      }
      applyFills(editor.view, layout.fills);
    };

    const layoutNow = () => {
      if (editor.isDestroyed || editor.view.composing) return;
      if (!paged) {
        if (appliedRef.current) apply({ pages: 1, crossed: [], fills: [] });
        appliedRef.current = "";
        return;
      }
      const ratio = flow.getBoundingClientRect().width / width;
      if (!ratio) return;
      let layout: PageLayout | null = null;
      // Her ekleme altındakileri kaydırır; genellikle iki üç tur yeter.
      for (let turn = 0; turn < 40; turn += 1) {
        layout = measureLayout(editor.view, flow.getBoundingClientRect().top, ratio, boxOf);
        const signature = JSON.stringify(layout);
        if (signature === appliedRef.current) break;
        apply(layout);
        appliedRef.current = signature;
      }
      if (layout) setPages(layout.pages);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(layoutNow);
    };
    layoutNow();
    editor.on("update", schedule);
    // Yazı tipi veya görsel sonradan yüklenince satırlar değişir.
    const observer = new ResizeObserver(schedule);
    observer.observe(editor.view.dom);
    editor.view.dom.addEventListener("compositionend", schedule);
    const { dom } = editor.view;
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      editor.off("update", schedule);
      dom.removeEventListener("compositionend", schedule);
    };
  }, [boxOf, editor, paged, width]);

  const trackPage = useCallback(() => {
    const scroller = scrollRef.current;
    const flow = flowRef.current;
    if (!scroller || !flow) return;
    const middle = scroller.getBoundingClientRect().top + scroller.clientHeight / 2 - flow.getBoundingClientRect().top;
    setCurrent(Math.max(1, Math.floor(middle / ((height + PAGE_GAP_PX) * scale)) + 1));
  }, [height, scale]);
  useEffect(trackPage, [pages, trackPage]);

  // Yakınlaştırınca bakılan yer ekranda kalsın.
  const scaleRef = useRef(scale);
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop *= scale / scaleRef.current;
    scaleRef.current = scale;
  }, [scale]);

  const clickPaper = (event: MouseEvent<HTMLDivElement>) => {
    if (!editor || event.button !== 0 || editor.view.dom.contains(event.target as Node)) return;
    event.preventDefault();
    const { bottom, left, right } = editor.view.dom.getBoundingClientRect();
    if (event.clientY > bottom) {
      onEmptyClick();
      return;
    }
    // Kenar boşluğuna tıklayınca imleç o satırın başına veya sonuna gider.
    const at = editor.view.posAtCoords({ left: Math.min(Math.max(event.clientX, left + 1), right - 1), top: event.clientY });
    if (at) editor.chain().setTextSelection(at.pos).focus().run();
  };

  const showsHeader = (index: number) => parts.header && index + 1 >= parts.headerFrom && index + 1 <= parts.headerUntil;
  const total = pages * height + (pages - 1) * PAGE_GAP_PX;
  const percent = Math.round(scale * 100);
  const stepZoom = (direction: 1 | -1) => {
    const steps = direction > 0 ? ZOOM_STEPS : [...ZOOM_STEPS].reverse();
    onZoom(steps.find((step) => (step - percent) * direction > 0) ?? percent);
  };
  const partClass = "pointer-events-none absolute [&_p]:my-0";
  const inset: CSSProperties = { left: margins.left, right: margins.right };
  const zoomButton =
    "inline-flex !h-6 !min-h-0 !w-6 items-center justify-center rounded-full !p-0 text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--text)_9%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring,var(--primary))]";

  return (
    <>
      <div className="relative flex min-h-0 flex-1 max-md:flex-col">
      {outline && editor ? <DocumentOutline editor={editor} close={onCloseOutline} /> : null}
      <div ref={scrollRef} data-document-scroll onScroll={trackPage} className="relative min-w-0 flex-1 overflow-auto [background:color-mix(in_srgb,var(--text)_5%,var(--bg))]">
        {/* Antet ve altbilginin yüksekliği burada ölçülür; sayfadaki yerleri buna göre ayrılır. */}
        <div aria-hidden className="invisible absolute left-0 top-0 h-0 overflow-hidden" style={{ width: width - margins.left - margins.right }}>
          <div ref={headerRef} className="flow-root [&_p]:my-0" dangerouslySetInnerHTML={{ __html: parts.header }} />
          <div ref={footerRef} className="flow-root [&_p]:my-0" dangerouslySetInnerHTML={{ __html: parts.footer }} />
        </div>
        {paged ? (
          <div className="flex w-fit min-w-full flex-col items-center" style={{ paddingInline: RULER_PX + 12 }}>
            {showRuler && (
              <div className="sticky top-0 z-[6] flex justify-center self-stretch border-b border-[var(--border)] [background:color-mix(in_srgb,var(--text)_5%,var(--bg))]" style={{ marginInline: -(RULER_PX + 12) }}>
                <div className="relative">
                  <Ruler length={width} start={margins.left} end={margins.right} zoom={scale} />
                  {editor && !readOnly ? <RulerIndents editor={editor} width={width} start={margins.left} end={margins.right} zoom={scale} /> : null}
                </div>
              </div>
            )}
            {showRuler && (
              <div className="sticky left-0 z-[5] h-0 w-0 self-start" style={{ marginLeft: -(RULER_PX + 12) }}>
                {Array.from({ length: pages }, (_, index) => (
                  <div key={index} className="absolute left-0" style={{ top: 20 + index * (height + PAGE_GAP_PX) * scale }}>
                    <Ruler vertical length={height} start={margins.top} end={margins.bottom} zoom={scale} />
                  </div>
                ))}
              </div>
            )}
            <div className="py-5" style={{ zoom: scale }}>
              <div data-simple-page data-paged className="relative cursor-text" style={{ width, height: total }} onMouseDown={clickPaper}>
                {Array.from({ length: pages }, (_, index) => (
                  <div key={index} data-sheet className="absolute inset-x-0 shadow-[0_1px_3px_rgba(15,23,42,0.22)]" style={{ top: index * (height + PAGE_GAP_PX), height, background: "#fff", color: "#0f172a" }}>
                    {showsHeader(index) ? <div className={partClass} style={{ ...inset, top: margins.top }} dangerouslySetInnerHTML={{ __html: parts.header }} /> : null}
                    {parts.footer ? <div className={partClass} style={{ ...inset, bottom: FOOTER_OFFSET_PX }} dangerouslySetInnerHTML={{ __html: parts.footer }} /> : null}
                    {page.showPageNumbers ? (
                      <p className="pointer-events-none absolute inset-x-0 text-center text-[12px]" style={{ bottom: FOOTER_OFFSET_PX, fontFamily: "Arial, sans-serif" }}>
                        {formatPageNumber(parts.footerAttrs, index + 1, pages)}
                      </p>
                    ) : null}
                  </div>
                ))}
                <div
                  ref={flowRef}
                  className="relative"
                  style={{ height: total, overflow: "clip", paddingLeft: margins.left, paddingRight: margins.right, paddingTop: boxOf(0).top }}
                >
                  <div ref={gapsRef} aria-hidden />
                  <EditorContent editor={editor} />
                </div>
                {editor && !readOnly ? <TableHandles editor={editor} scale={scale} /> : null}
              </div>
            </div>
          </div>
        ) : (
          <div
            data-simple-page
            className="m-3 min-h-[70vh] cursor-text px-4 py-6 shadow-[0_1px_3px_rgba(15,23,42,0.22)]"
            style={{ background: "#fff", color: "#0f172a" }}
            onMouseDown={clickPaper}
          >
            {parts.header ? <div className="mb-4 overflow-x-auto [&_p]:my-0" dangerouslySetInnerHTML={{ __html: parts.header }} /> : null}
            <div ref={flowRef}>
              <div ref={gapsRef} aria-hidden />
              <EditorContent editor={editor} />
            </div>
            {parts.footer ? <div className="mt-10 overflow-x-auto [&_p]:my-0" dangerouslySetInnerHTML={{ __html: parts.footer }} /> : null}
          </div>
        )}
      </div>
      {sidePanel}
      </div>
      <div data-document-status className="flex h-8 shrink-0 items-center gap-4 border-t border-[var(--border)] bg-[var(--surface)] pl-3 pr-28 text-xs text-[var(--secondary)]">
        {paged ? (
          <span>
            Sayfa {Math.min(current, pages)} / {pages}
          </span>
        ) : null}
        {editor ? <WordCount editor={editor} pages={paged ? pages : null} /> : null}
        {statusActions}
        {paged ? (
          <div className="ml-auto flex items-center gap-1">
            <button type="button" aria-label="Uzaklaştır" title="Uzaklaştır" className={zoomButton} onClick={() => stepZoom(-1)}>
              <Minus className="h-3.5 w-3.5" aria-hidden />
            </button>
            <button type="button" title="Sayfayı ekrana sığdır" className="!h-6 !min-h-0 min-w-12 rounded-full !px-2 !py-0 tabular-nums hover:bg-[color-mix(in_srgb,var(--text)_9%,transparent)]" onClick={() => onZoom(null)}>
              %{percent}
            </button>
            <button type="button" aria-label="Yakınlaştır" title="Yakınlaştır" className={zoomButton} onClick={() => stepZoom(1)}>
              <Plus className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}
