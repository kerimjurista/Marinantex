"use client";

import { useMemo } from "react";
import type { Editor } from "@tiptap/react";
import { X } from "lucide-react";
import { documentOutline } from "../../lib/editor/word-tools";

/** Belgedeki başlıklar; tıklanınca o başlığa gidilir. Telefonda sayfanın üstünde açılır. */
export function DocumentOutline({ editor, close }: { editor: Editor; close: () => void }) {
  const { doc } = editor.state;
  const entries = useMemo(() => documentOutline(doc), [doc]);
  const at = editor.state.selection.from;
  const active = entries.findLast((entry) => entry.pos <= at);

  const go = (pos: number) => {
    editor.chain().setTextSelection(pos + 1).focus(undefined, { scrollIntoView: false }).run();
    const target = editor.view.nodeDOM(pos);
    if (target instanceof HTMLElement) target.scrollIntoView({ block: "center" });
    if (window.innerWidth < 768) close();
  };

  return (
    <nav aria-label="Belge ana hattı" className="flex w-60 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)] text-[var(--text)] max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-[8] max-md:shadow-xl">
      <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-3">
        <h2 className="text-sm font-semibold">Ana hat</h2>
        <button type="button" aria-label="Ana hattı kapat" title="Kapat" onClick={close} className="inline-flex !h-7 !min-h-0 !w-7 items-center justify-center !rounded-full !p-0 hover:bg-[color-mix(in_srgb,var(--text)_9%,transparent)]">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      {entries.length ? (
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          {entries.map((entry) => (
            <li key={entry.pos}>
              <button
                type="button"
                aria-current={entry === active ? "location" : undefined}
                onClick={() => go(entry.pos)}
                className={`w-full truncate !rounded-md !px-2 !py-1.5 text-left text-sm hover:bg-[color-mix(in_srgb,var(--text)_7%,transparent)] ${entry === active ? "bg-[color-mix(in_srgb,var(--ink-accent,#1a4447)_14%,var(--surface))] font-medium" : ""}`}
                style={{ paddingLeft: `${0.5 + (entry.level - 1) * 0.9}rem` }}
                title={entry.text}
              >
                {entry.text}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-2 text-sm text-[var(--secondary)]">Başlık yok. Metin türünden başlık seçtiğiniz veya bütününü kalın yazdığınız kısa satırlar burada görünür.</p>
      )}
    </nav>
  );
}
