"use client";

import type { ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";

export function ToolButton({
  icon: Icon,
  label,
  text,
  active,
  disabled,
  menu,
  desktopOnly,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  /** Simgesinin anlamı açık olmayan düğmede simgenin yanına yazılır. */
  text?: string;
  active?: boolean;
  disabled?: boolean;
  /** Düğme bir panel açıyorsa panelin açık olup olmadığı. */
  menu?: boolean;
  /** Telefonda gizlenir; araç üst menülerde de vardır. */
  desktopOnly?: boolean;
  onClick: (button: HTMLButtonElement, clicks: number) => void;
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
      onClick={(event) => onClick(event.currentTarget, event.detail)}
      // Pasif düğmelere verilen genel kesik çerçeve, dar araç çubuğunda kalabalık yapar.
      className={`inline-flex !h-8 !min-h-0 !min-w-[30px] shrink-0 items-center justify-center !rounded-md !border-0 !px-1 !py-1.5 text-[var(--text)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring,var(--primary))] disabled:cursor-not-allowed disabled:!bg-transparent disabled:!opacity-40 ${desktopOnly ? "max-sm:!hidden" : ""} ${
        active || menu
          ? // Koyu temada vurgu rengi zeminle birleşir; yazı rengi payı seçili düğmeyi her temada ayırır.
            "bg-[color-mix(in_srgb,var(--text)_12%,color-mix(in_srgb,var(--ink-accent,#1a4447)_20%,var(--surface)))]"
          : "bg-transparent hover:bg-[color-mix(in_srgb,var(--text)_8%,transparent)]"
      }`}
    >
      <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} aria-hidden />
      {text ? <span className="ml-1 mr-0.5 text-xs font-medium">{text}</span> : null}
      {menu === undefined ? null : <ChevronDown className="h-3 w-3 shrink-0" aria-hidden />}
    </button>
  );
}

/** Birlikte duran araçlar; satır yetmezse grup bölünmeden alta iner. Telefonda gruplar satıra sığmadığı için araçlar tek tek dizilir. */
export function ToolGroup({ last, loose, children }: { last?: boolean; /** Grup dar alanda da bölünebilir. */ loose?: boolean; children: ReactNode }) {
  return (
    <div className={loose ? "contents" : "contents sm:flex sm:items-center sm:gap-x-px"}>
      {children}
      {last ? null : <Divider />}
    </div>
  );
}

export function Divider() {
  return <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-[color-mix(in_srgb,var(--text)_20%,transparent)]" />;
}

export function ColorMenu({
  colors,
  custom,
  onPick,
  onPreview,
  onClear,
}: {
  colors: readonly string[];
  /** Başka renk kutusunun ilk rengi. */
  custom: string;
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
          <input type="color" defaultValue={custom} onChange={(event) => onPreview(event.target.value)} />
        </label>
        <button type="button" className="underline" onMouseDown={(event) => event.preventDefault()} onClick={onClear}>
          Rengi kaldır
        </button>
      </div>
    </div>
  );
}
