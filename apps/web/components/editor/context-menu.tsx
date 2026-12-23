"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { MenuRows, type MenuItem, type Submenu } from "./menu-bar";

const WIDTH = 288;
const EDGE = 8;
/** Fare alt menüye çapraz giderken başka satırın üstünden geçebilir. */
const HOVER_DELAY_MS = 180;

const inMenu = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest("[data-context-menu]"));
const usable = (panel: HTMLElement | null) => Array.from(panel?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);

interface OpenSubmenu {
  item: Submenu;
  row: DOMRect;
  byKeyboard: boolean;
}

function Panel({ label, items, width, place, focusFirst, onPick, onBack, keepOpen }: {
  label: string;
  items: Submenu["items"];
  width: number;
  /** Panelin yeri; alt menü satırının yanına, yer yoksa soluna açılır. */
  place: { x: number; y: number; flipTo?: number };
  focusFirst: boolean;
  onPick: (item: Exclude<MenuItem, "divider">) => void;
  onBack?: () => void;
  /** Fare alt menüye girince üst menünün kapatma sayacı durur. */
  keepOpen?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [submenu, setSubmenu] = useState<OpenSubmenu | null>(null);
  const [position, setPosition] = useState({ left: place.x, top: place.y });

  useLayoutEffect(() => {
    const height = ref.current?.offsetHeight ?? 0;
    const fits = place.x + width + EDGE <= window.innerWidth;
    const left = !fits && place.flipTo !== undefined ? place.flipTo - width : place.x;
    setPosition({
      left: Math.max(EDGE, Math.min(left, window.innerWidth - width - EDGE)),
      top: Math.max(EDGE, Math.min(place.y, window.innerHeight - height - EDGE)),
    });
  }, [place.x, place.y, place.flipTo, width]);
  useEffect(() => {
    if (focusFirst) usable(ref.current)[0]?.focus();
    return () => window.clearTimeout(timer.current);
  }, [focusFirst]);

  const open = (item: Submenu, row: HTMLElement, byKeyboard: boolean) => {
    window.clearTimeout(timer.current);
    setSubmenu({ item, row: row.getBoundingClientRect(), byKeyboard });
  };
  const closeSubmenu = () => {
    setSubmenu(null);
    Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("[aria-expanded=true]") ?? [])[0]?.focus();
  };

  const handleKey = (event: KeyboardEvent) => {
    // Alt menü bu panelin içinde sayılır; tuşu yalnız odağın olduğu panel işler.
    if (!ref.current?.contains(event.target as Node)) return;
    const buttons = usable(ref.current);
    const active = document.activeElement as HTMLButtonElement;
    const at = buttons.indexOf(active);
    const focusAt = (index: number) => buttons[(index + buttons.length) % buttons.length]?.focus();
    if (event.key === "ArrowDown") focusAt(at + 1);
    else if (event.key === "ArrowUp") focusAt(at < 0 ? -1 : at - 1);
    else if (event.key === "Home") focusAt(0);
    else if (event.key === "End") focusAt(-1);
    else if (event.key === "ArrowRight" && active?.getAttribute("aria-haspopup")) active.click();
    else if (event.key === "ArrowLeft" && onBack) onBack();
    else return;
    event.preventDefault();
  };

  return (
    <>
      {createPortal(
        <div
          ref={ref}
          role="menu"
          aria-label={label}
          data-context-menu=""
          onKeyDown={handleKey}
          onPointerEnter={keepOpen}
          onContextMenu={(event) => event.preventDefault()}
          className="fixed z-[330] overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] py-1.5 text-[var(--text)] shadow-[0_8px_28px_rgba(15,23,42,0.22)]"
          style={{ ...position, width, maxHeight: `calc(100dvh - ${EDGE * 2}px)`, "--menu-row": "2rem" } as CSSProperties}
        >
          <MenuRows
            items={items}
            onPick={onPick}
            open={submenu?.item.label}
            onOpen={open}
            onHover={(item, row) => {
              window.clearTimeout(timer.current);
              if (item?.label === submenu?.item.label) return;
              timer.current = window.setTimeout(() => (item ? open(item, row, false) : setSubmenu(null)), HOVER_DELAY_MS);
            }}
          />
        </div>,
        document.body,
      )}
      {submenu ? (
        <Panel
          key={submenu.item.label}
          label={submenu.item.label}
          items={submenu.item.items}
          width={WIDTH}
          place={{ x: submenu.row.right - 2, y: submenu.row.top - 7, flipTo: submenu.row.left + 2 }}
          focusFirst={submenu.byKeyboard}
          onPick={onPick}
          onBack={closeSubmenu}
          keepOpen={() => window.clearTimeout(timer.current)}
        />
      ) : null}
    </>
  );
}

/** Sağ tıklanan yerde açılan menü. Metindeki seçim ve odak yerinde kalır. */
export function ContextMenu({ x, y, items, close, onEscape }: { x: number; y: number; items: Submenu["items"]; close: () => void; /** Odak yazıya döner. */ onEscape: () => void }) {
  useEffect(() => {
    const closeOutside = (event: Event) => {
      if (!inMenu(event.target)) close();
    };
    const handleKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
        onEscape();
      } else if (event.key === "Tab") close();
      else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !inMenu(document.activeElement)) {
        // Odak yazıdayken ok tuşu imleci değil menüyü yürütür.
        event.preventDefault();
        event.stopPropagation();
        const panels = document.querySelectorAll<HTMLElement>("[data-context-menu]");
        const buttons = usable(panels[panels.length - 1] ?? null);
        buttons[event.key === "ArrowDown" ? 0 : buttons.length - 1]?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("scroll", closeOutside, true);
    document.addEventListener("keydown", handleKey, true);
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("scroll", closeOutside, true);
      document.removeEventListener("keydown", handleKey, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
    };
  }, [close, onEscape]);

  const pick = useCallback(
    (item: Exclude<MenuItem, "divider">) => {
      close();
      item.onSelect();
    },
    [close],
  );
  return <Panel key={`${x}:${y}`} label="Sağ tık menüsü" items={items} width={176} place={{ x, y }} focusFirst={false} onPick={pick} />;
}
