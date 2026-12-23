"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronRight, type LucideIcon } from "lucide-react";

export type MenuItem =
  | "divider"
  | {
      label: string;
      icon?: LucideIcon;
      /** Yalnız gösterilir; tuşu editör dinler. */
      shortcut?: string;
      /** Seçilebilen ayarlarda işaretli olup olmadığı. */
      checked?: boolean;
      disabled?: boolean;
      onSelect: () => void;
    };
/** Üzerine gelince veya tıklanınca yanında kendi satırları açılır. Yalnız sağ tık menüsünde vardır. */
export type Submenu = { label: string; icon?: LucideIcon; disabled?: boolean; items: Array<MenuItem | Submenu | false> };
export type Menu = { label: string; items: Array<MenuItem | false> };

const MENU_WIDTH = 272;
const ROW_CLASS =
  "flex min-h-[var(--menu-row,2.25rem)] w-full items-center gap-3 px-3 py-1 text-left text-sm hover:bg-[color-mix(in_srgb,var(--text)_7%,transparent)] focus:outline-none focus-visible:bg-[color-mix(in_srgb,var(--text)_10%,transparent)] disabled:cursor-not-allowed disabled:opacity-45";

/** Menü satırları; üst menü ile sağ tık menüsü aynı görünür. */
export function MenuRows({ items, onPick, open, onOpen, onHover }: {
  items: Submenu["items"];
  onPick: (item: Exclude<MenuItem, "divider">) => void;
  /** Açık alt menünün adı. */
  open?: string;
  onOpen?: (item: Submenu, row: HTMLElement, byKeyboard: boolean) => void;
  onHover?: (item: Submenu | null, row: HTMLElement) => void;
}) {
  return (
    <>
      {items.map((item, index) => {
        if (!item) return null;
        if (item === "divider") return <div key={index} role="separator" className="my-1.5 border-t border-[var(--border)]" />;
        if ("items" in item) {
          const { icon: SubIcon } = item;
          return (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={open === item.label}
              tabIndex={-1}
              disabled={item.disabled}
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => onOpen?.(item, event.currentTarget, event.detail === 0)}
              onPointerEnter={(event) => event.pointerType === "mouse" && onHover?.(item, event.currentTarget)}
              className={`${ROW_CLASS} ${open === item.label ? "bg-[color-mix(in_srgb,var(--text)_10%,transparent)]" : ""}`}
            >
              <span className="inline-flex w-4 shrink-0 justify-center text-[var(--secondary)]">{SubIcon ? <SubIcon className="h-4 w-4" aria-hidden /> : null}</span>
              <span className="min-w-0 flex-1">{item.label}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--secondary)]" aria-hidden />
            </button>
          );
        }
        const Icon = item.checked === undefined ? item.icon : item.checked ? Check : undefined;
        return (
          <button
            key={item.label}
            type="button"
            role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={item.checked}
            tabIndex={-1}
            disabled={item.disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onPick(item)}
            onPointerEnter={(event) => event.pointerType === "mouse" && onHover?.(null, event.currentTarget)}
            className={ROW_CLASS}
          >
            <span className="inline-flex w-4 shrink-0 justify-center text-[var(--secondary)]">{Icon ? <Icon className="h-4 w-4" aria-hidden /> : null}</span>
            <span className="min-w-0 flex-1">{item.label}</span>
            {item.shortcut ? <kbd className="shrink-0 font-sans text-xs text-[var(--secondary)]">{item.shortcut}</kbd> : null}
          </button>
        );
      })}
    </>
  );
}

/** Word ve Google Dokümanlar'daki gibi üst menü. Ok tuşlarıyla gezilir, Escape kapatır. */
export function MenuBar({ menus, onClose }: { menus: Menu[]; onClose?: () => void }) {
  const [open, setOpen] = useState<{ index: number; top: number; left: number; byKeyboard: boolean } | null>(null);
  const [focusable, setFocusable] = useState(0);
  const barRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const triggers = () => Array.from(barRef.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]") ?? []);
  const show = (index: number, byKeyboard = false) => {
    const wrapped = (index + menus.length) % menus.length;
    const trigger = triggers()[wrapped];
    if (!trigger) return;
    trigger.scrollIntoView({ block: "nearest", inline: "nearest" });
    const box = trigger.getBoundingClientRect();
    setFocusable(wrapped);
    setOpen({ index: wrapped, top: box.bottom + 4, left: Math.max(8, Math.min(box.left, window.innerWidth - MENU_WIDTH - 8)), byKeyboard });
  };

  useEffect(() => {
    if (!open) return;
    if (open.byKeyboard) panelRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    const close = () => setOpen(null);
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !barRef.current?.contains(target)) close();
    };
    // Fareyle açılan menüde odak yazıda kalır; Escape'i menü kendisi göremez.
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const handleBarKey = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step) {
      event.preventDefault();
      const next = (focusable + step + menus.length) % menus.length;
      setFocusable(next);
      triggers()[next]?.focus();
      if (open) show(next);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      show(focusable, true);
    } else if (event.key === "Escape" && open) {
      setOpen(null);
    }
  };

  const handlePanelKey = (event: KeyboardEvent) => {
    if (!open) return;
    const buttons = Array.from(panelRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const focusAt = (index: number) => buttons[(index + buttons.length) % buttons.length]?.focus();
    if (event.key === "ArrowDown") focusAt(at + 1);
    else if (event.key === "ArrowUp") focusAt(at < 0 ? -1 : at - 1);
    else if (event.key === "Home") focusAt(0);
    else if (event.key === "End") focusAt(-1);
    else if (event.key === "ArrowRight") show(open.index + 1, true);
    else if (event.key === "ArrowLeft") show(open.index - 1, true);
    else if (event.key === "Escape") {
      setOpen(null);
      triggers()[open.index]?.focus();
    } else if (event.key === "Tab") {
      setOpen(null);
      return;
    } else return;
    event.preventDefault();
  };

  const menu = open ? menus[open.index] : undefined;
  return (
    <div ref={barRef} role="menubar" aria-label="Menü" className="flex items-center overflow-x-auto [scrollbar-width:none] max-lg:pr-6 max-lg:[mask-image:linear-gradient(to_right,#000_calc(100%-1.75rem),transparent)]" onKeyDown={handleBarKey}>
      {menus.map((item, index) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={open?.index === index}
          tabIndex={index === focusable ? 0 : -1}
          // Tıklama metindeki seçimi bozmasın.
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => (open?.index === index ? setOpen(null) : show(index, event.detail === 0))}
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse" && open && open.index !== index) show(index);
          }}
          className={`!h-7 !min-h-0 shrink-0 !rounded-md !px-1.5 !py-0 text-sm lg:!px-2 text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring,var(--primary))] ${
            open?.index === index ? "bg-[color-mix(in_srgb,var(--text)_12%,transparent)]" : "hover:bg-[color-mix(in_srgb,var(--text)_7%,transparent)]"
          }`}
        >
          {item.label}
        </button>
      ))}
      {open && menu
        ? createPortal(
            <div
              ref={panelRef}
              role="menu"
              aria-label={menu.label}
              onKeyDown={handlePanelKey}
              className="fixed z-[320] overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] py-1.5 text-[var(--text)] shadow-[0_8px_28px_rgba(15,23,42,0.22)]"
              style={{ top: open.top, left: open.left, width: MENU_WIDTH, maxHeight: `calc(100dvh - ${open.top + 12}px)` }}
            >
              <MenuRows
                items={menu.items}
                onPick={(item) => {
                  setOpen(null);
                  onClose?.();
                  item.onSelect();
                }}
              />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
