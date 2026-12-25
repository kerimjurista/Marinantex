"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import { Check, ChevronRight } from "lucide-react";
import type { StyleActions } from "../../lib/editor/styles/actions";
import { activeStyle, countStyles, galleryStyles, inspect } from "../../lib/editor/styles/apply";
import { previewCss, shortcutLabel } from "../../lib/editor/styles/describe";
import { editorSheet } from "../../lib/editor/styles/extension";
import { isReady, resolveProps, type StyleDef } from "../../lib/editor/styles/model";

const keepSelection = (event: { preventDefault: () => void }) => event.preventDefault();
const lower = (text: string) => text.toLocaleLowerCase("tr").normalize("NFC");
/** Türkçe klavyesi olmayan da bulsun: "baslik" yazınca Başlık çıkar. */
const plain = (text: string) => lower(text).replaceAll("ı", "i").normalize("NFD").replace(/\p{M}/gu, "");
/** Word'deki adlarıyla arayanlar için. */
const ALIASES: Record<string, string> = { title: "unvan title", subtitle: "alt yazı subtitle", normal: "normal", noSpacing: "no spacing", quote: "quote" };
export function searchStyles(sheet: readonly StyleDef[], query: string): StyleDef[] {
  const wanted = plain(query.trim());
  if (!wanted) return [];
  const names = sheet.map((style) => ({ style, name: plain(style.name), all: plain(`${style.name} ${ALIASES[style.id] ?? ""}`) }));
  const rank = ({ name }: { name: string }) => (name === wanted ? 0 : name.startsWith(wanted) ? 1 : 2);
  return names.filter(({ all }) => all.includes(wanted)).sort((a, b) => rank(a) - rank(b)).map(({ style }) => style);
}

const ITEM =
  "flex !min-h-8 w-full items-center gap-2 !rounded-md !border-0 !px-2 !py-1 text-left text-sm text-slate-800 hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 disabled:cursor-not-allowed disabled:opacity-40";

function Command({ children, hint, checked, disabled, onClick }: { children: ReactNode; hint?: ReactNode; checked?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" disabled={disabled} aria-pressed={checked} onMouseDown={keepSelection} onClick={onClick} className={ITEM}>
      <span className="min-w-0 flex-1">{children}</span>
      {hint ? <span className="shrink-0 text-xs text-slate-500">{hint}</span> : null}
      {checked ? <Check className="h-4 w-4 shrink-0" aria-hidden /> : null}
    </button>
  );
}

/** Bir stilin komutları; menünün yan alt menüsünde ve stil panelinde aynıdır. */
export function StyleCommands({ style, count, overridden, actions, run }: { style: StyleDef; count: number; overridden: boolean; actions: StyleActions; run: (action: () => void) => void }) {
  const text = style.type !== "table" && style.type !== "list";
  const changed = actions.isChanged(style);
  return (
    <>
      <Command hint={style.shortcuts[0] ? shortcutLabel(style.shortcuts[0]) : undefined} onClick={() => run(() => actions.apply(style.id))}>
        “{style.name}” uygula
      </Command>
      {text ? (
        <Command hint={overridden ? <Dot /> : undefined} onClick={() => run(() => actions.update(style.id))}>
          Seçimle eşleşecek şekilde güncelle
        </Command>
      ) : null}
      <Command disabled={!count} onClick={() => run(() => actions.select(style.id))}>
        Tüm örnekleri seç ({count})
      </Command>
      <Command onClick={() => run(() => actions.edit(style.id))}>Stili düzenle...</Command>
      {text ? (
        <div className="mt-1 border-t border-slate-200 pt-1">
          <Command checked={style.hideUntilUsed && style.galleryVisible} onClick={() => run(() => actions.setVisibility(style.id, { galleryVisible: true, hideUntilUsed: !(style.hideUntilUsed && style.galleryVisible) }))}>
            Kullanılana kadar gizle
          </Command>
          <Command onClick={() => run(() => actions.setVisibility(style.id, { galleryVisible: !style.galleryVisible }))}>{style.galleryVisible ? "Galeriden kaldır" : "Galeriye ekle"}</Command>
        </div>
      ) : null}
      {changed || !isReady(style.id) ? <Command onClick={() => run(() => actions.remove(style.id))}>{isReady(style.id) ? "Özgün hâline döndür" : "Stili sil"}</Command> : null}
    </>
  );
}

export function Dot() {
  return (
    <span className="inline-flex items-center" title="Seçimde stilin dışında elle biçimlendirme var">
      <span className="h-2 w-2 rounded-full bg-amber-600" aria-hidden />
      <span className="sr-only">Elle biçimlendirme var</span>
    </span>
  );
}

const FLYOUT_WIDTH = 292;
const HOVER_MS = 220;

/** Satırın sağında, yer yoksa solunda açılan alt menü. Dar ekranda satırın altında açılır. */
function Flyout({ anchor, label, back, children }: { anchor: HTMLElement; label: string; back: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    const row = anchor.getBoundingClientRect();
    const panel = (anchor.closest("[data-style-menu]") ?? anchor).getBoundingClientRect();
    const height = ref.current?.offsetHeight ?? 0;
    const right = panel.right + 14;
    setPlace({ top: Math.max(8, Math.min(row.top - 6, window.innerHeight - height - 8)), left: right + FLYOUT_WIDTH <= window.innerWidth - 8 ? right : Math.max(8, panel.left - FLYOUT_WIDTH - 14) });
  }, [anchor]);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step) buttons[(at + step + buttons.length) % buttons.length]?.focus();
    else if (event.key === "ArrowLeft" || event.key === "Escape") back();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      data-flyout
      onKeyDown={onKeyDown}
      className="fixed z-[330] rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
      style={{ width: FLYOUT_WIDTH, top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? "visible" : "hidden" }}
    >
      {children}
    </div>
  );
}

/** Araç çubuğundaki stil menüsü: arama, canlı önizlemeli liste, yan alt menüler. */
export function StyleMenu({ editor, actions, close }: { editor: Editor; actions: StyleActions; close: () => void }) {
  const { state } = editor;
  const sheet = editorSheet(editor);
  const counts = countStyles(state.doc, sheet);
  const active = activeStyle(state, sheet);
  const found = useMemo(() => inspect(state, sheet), [state, sheet]);
  const overridden = Boolean(found && found.block.length + found.run.length);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<{ id: string; anchor: HTMLElement } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const searchRef = useRef<HTMLInputElement>(null);
  const narrow = typeof window !== "undefined" && window.innerWidth < 720;

  useEffect(() => {
    // Dokunmatik ekranda klavye açılıp listeyi örtmesin.
    if (!window.matchMedia("(pointer: coarse)").matches) searchRef.current?.focus();
    return () => window.clearTimeout(timer.current);
  }, []);

  const gallery = galleryStyles(sheet, counts);
  // İmleçteki stil galeride olmasa da görünür.
  const shown = query.trim() ? searchStyles(sheet, query) : gallery.some((style) => style.id === active.id) ? gallery : [...gallery, active];
  const run = (action: () => void) => {
    close();
    action();
  };
  const show = (id: string, anchor: HTMLElement, focus = false) => {
    window.clearTimeout(timer.current);
    setOpen({ id, anchor });
    if (focus) window.requestAnimationFrame(() => anchor.closest("[data-style-menu]")?.querySelector<HTMLElement>("[data-flyout] button:not(:disabled)")?.focus());
  };
  const hover = (id: string, anchor: HTMLElement) => {
    if (narrow || window.matchMedia("(hover: none)").matches) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen({ id, anchor }), HOVER_MS);
  };
  const flyout = (id: string, label: string, children: ReactNode) => {
    if (open?.id !== id) return null;
    if (narrow) return <div className="mb-1 ml-6 border-l-2 border-slate-200 pl-1">{children}</div>;
    const { anchor } = open;
    return (
      <Flyout
        key={id}
        anchor={anchor}
        label={label}
        back={() => {
          setOpen(null);
          anchor.querySelector<HTMLElement>("button")?.focus();
        }}
      >
        {children}
      </Flyout>
    );
  };
  const arrow = (id: string, label: string) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={open?.id === id}
      onMouseDown={keepSelection}
      onClick={(event) => {
        const row = event.currentTarget.parentElement!;
        if (open?.id === id && (narrow || event.detail === 0)) setOpen(null);
        else show(id, row, event.detail === 0);
      }}
      className="inline-flex !h-8 !min-h-0 !w-8 shrink-0 items-center justify-center !rounded-md !border-0 !p-0 text-slate-500 hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500"
    >
      <ChevronRight className={`h-4 w-4 ${narrow && open?.id === id ? "rotate-90" : ""}`} aria-hidden />
    </button>
  );
  const openByKey = (id: string) => (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "ArrowRight" || (event.target as HTMLElement).closest("[data-flyout]")) return;
    event.preventDefault();
    show(id, event.currentTarget, true);
  };

  return (
    <div data-style-menu className="flex min-h-0 flex-1 flex-col">
      <input
        ref={searchRef}
        type="search"
        aria-label="Stil ara"
        placeholder="Stil ara, Enter ile uygula"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && shown[0] && query.trim()) {
            event.preventDefault();
            const { id } = shown[0];
            run(() => actions.apply(id));
          }
          if (event.key === "ArrowDown") {
            event.preventDefault();
            event.currentTarget.parentElement?.querySelector<HTMLElement>("[data-style-row] button")?.focus();
          }
        }}
        className="mb-1.5 !h-9 w-full shrink-0 !rounded-md !border !border-slate-300 !bg-white !px-2.5 !text-sm !text-slate-800"
      />
      <div role="group" aria-label="Stiller" className="min-h-0 flex-1 overflow-y-auto">
        {shown.map((style) => (
          <div key={style.id}>
            <div
              data-style-row
              className={`flex items-center rounded-md ${open?.id === style.id ? "bg-slate-100" : ""}`}
              onPointerEnter={(event) => hover(style.id, event.currentTarget)}
              onKeyDown={openByKey(style.id)}
            >
              <button type="button" aria-pressed={style.id === active.id} onMouseDown={keepSelection} onClick={() => run(() => actions.apply(style.id))} className={ITEM}>
                <Check className={`h-4 w-4 shrink-0 ${style.id === active.id ? "" : "invisible"}`} aria-hidden />
                <span className="min-w-0 flex-1 truncate leading-tight" style={previewCss(resolveProps(sheet, style))}>
                  {style.name}
                </span>
                {style.id === active.id && overridden ? <Dot /> : null}
              </button>
              {arrow(style.id, `${style.name}: stil komutları`)}
            </div>
            {flyout(style.id, `${style.name} komutları`, <StyleCommands style={style} count={counts.get(style.id) ?? 0} overridden={overridden} actions={actions} run={run} />)}
          </div>
        ))}
        {shown.length ? null : <p className="px-2 py-3 text-sm text-slate-600">Bu adda stil yok.</p>}
      </div>
      <div className="mt-1 shrink-0 border-t border-slate-200 pt-1 [&_button]:!min-h-7 [&_button]:!py-0.5" onPointerEnter={() => window.clearTimeout(timer.current)}>
        <Command onClick={() => run(actions.clear)}>Biçimlendirmeyi Temizle</Command>
        <Command onClick={() => run(() => actions.edit(null))}>+ Yeni Stil Oluştur</Command>
        <Command hint={shortcutLabel("Mod-Alt-Shift-S")} onClick={() => run(actions.togglePanel)}>
          {actions.panelOpen ? "Stil Panelini Kapat" : "Stil Panelini Aç"}
        </Command>
        <div className={`flex items-center rounded-md ${open?.id === "options" ? "bg-slate-100" : ""}`} onPointerEnter={(event) => hover("options", event.currentTarget)} onKeyDown={openByKey("options")}>
          <button
            type="button"
            aria-expanded={open?.id === "options"}
            onMouseDown={keepSelection}
            onClick={(event) => (open?.id === "options" && narrow ? setOpen(null) : show("options", event.currentTarget.parentElement!, event.detail === 0))}
            className={ITEM}
          >
            <span className="flex-1">Seçenekler</span>
            <ChevronRight className="h-4 w-4 text-slate-500" aria-hidden />
          </button>
        </div>
        {flyout(
          "options",
          "Stil seçenekleri",
          <>
            <Command onClick={() => run(actions.saveAsDefaults)}>Varsayılan stillerim olarak kaydet</Command>
            <Command onClick={() => run(actions.useDefaults)}>Varsayılan stillerimi kullan</Command>
            <Command onClick={() => run(actions.resetAll)}>Stilleri sıfırla</Command>
          </>,
        )}
      </div>
    </div>
  );
}
