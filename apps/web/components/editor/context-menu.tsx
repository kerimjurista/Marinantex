"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { MenuRows, type Menu } from "./menu-bar";

const WIDTH = 288;
const EDGE = 8;

/** Sağ tıklanan yerde açılan menü. Metindeki seçim ve odak yerinde kalır. */
export function ContextMenu({ x, y, items, close, onEscape }: { x: number; y: number; items: Menu["items"]; close: () => void; /** Odak yazıya döner. */ onEscape: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const height = ref.current?.offsetHeight ?? 0;
    setPlace({
      left: Math.max(EDGE, Math.min(x, window.innerWidth - WIDTH - EDGE)),
      top: Math.max(EDGE, Math.min(y, window.innerHeight - height - EDGE)),
    });
  }, [x, y]);

  useEffect(() => {
    const closeOutside = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const handleKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
        onEscape();
      } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !ref.current?.contains(document.activeElement)) {
        // Odak yazıdayken ok tuşu imleci değil menüyü yürütür.
        event.preventDefault();
        event.stopPropagation();
        const buttons = ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
        buttons?.[event.key === "ArrowDown" ? 0 : buttons.length - 1]?.focus();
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

  const move = (event: KeyboardEvent) => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (event.key === "Tab") close();
    if (!step) return;
    event.preventDefault();
    const buttons = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(at + step + buttons.length) % buttons.length]?.focus();
  };

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label="Sağ tık menüsü"
      onKeyDown={move}
      onContextMenu={(event) => event.preventDefault()}
      className="fixed z-[330] overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] py-1.5 text-[var(--text)] shadow-[0_8px_28px_rgba(15,23,42,0.22)]"
      style={{ ...place, width: WIDTH, maxHeight: `calc(100dvh - ${EDGE * 2}px)` }}
    >
      <MenuRows
        items={items}
        onPick={(item) => {
          close();
          item.onSelect();
        }}
      />
    </div>,
    document.body,
  );
}
