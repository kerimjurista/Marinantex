/** UDF ölçüleri punto (pt), editör ölçüleri piksel (px) kullanır. */
export const PX_PER_PT = 96 / 72;

export function pxToPt(px: number): number {
  return px / PX_PER_PT;
}

export function ptToPx(pt: number): number {
  return Math.round(pt * PX_PER_PT * 100) / 100;
}

const UNIT_TO_PX: Record<string, number> = {
  "": 1,
  px: 1,
  pt: PX_PER_PT,
  pc: 16,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
};

/** "12pt", "0.5cm" veya 16 gibi değerleri piksele çevirir; em ve % desteklenmez. */
export function cssLengthToPx(raw: unknown): number | undefined {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : undefined;
  }
  if (typeof raw !== "string") {
    return undefined;
  }
  const match = /^\s*(-?\d*\.?\d+)\s*([a-z]*)\s*$/i.exec(raw);
  const factor = match ? UNIT_TO_PX[(match[2] ?? "").toLowerCase()] : undefined;
  if (!match || factor === undefined) {
    return undefined;
  }
  return Math.round(Number.parseFloat(match[1] ?? "") * factor * 100) / 100;
}

/** Satır aralığını çarpana çevirir: "1.5" -> 1.5, "115%" -> 1.15. */
export function parseLineHeight(raw: unknown): number | undefined {
  if (typeof raw !== "string" && typeof raw !== "number") {
    return undefined;
  }
  const match = /^\s*(\d*\.?\d+)\s*(%?)\s*$/.exec(String(raw));
  if (!match) {
    return undefined;
  }
  const value = Number.parseFloat(match[1] ?? "") / (match[2] ? 100 : 1);
  return value > 0 && value <= 5 ? Math.round(value * 100) / 100 : undefined;
}

function toHexPair(value: number): string {
  return value.toString(16).padStart(2, "0");
}

/** Java renk tam sayısını (ARGB, işaretli 32 bit) #rrggbb biçimine çevirir. */
export function javaColorToHex(raw: string | undefined): string | undefined {
  if (!raw || !/^-?\d+$/.test(raw)) {
    return undefined;
  }
  const value = Number.parseInt(raw, 10) >>> 0;
  return `#${toHexPair((value >>> 16) & 0xff)}${toHexPair((value >>> 8) & 0xff)}${toHexPair(value & 0xff)}`;
}

/** #rgb, #rrggbb ve rgb(...) renklerini #rrggbb biçimine getirir. */
export function cssColorToHex(raw: unknown): string | undefined {
  if (typeof raw !== "string") {
    return undefined;
  }
  const value = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(value)) {
    return value;
  }
  if (/^#[0-9a-f]{3}$/.test(value)) {
    return `#${[...value.slice(1)].map((char) => char + char).join("")}`;
  }
  const rgb = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/.exec(value);
  if (!rgb) {
    return undefined;
  }
  return `#${[rgb[1], rgb[2], rgb[3]]
    .map((part) => toHexPair(Math.min(255, Number.parseInt(part ?? "0", 10))))
    .join("")}`;
}

export function hexToJavaColor(hex: string): number {
  return (0xff000000 | Number.parseInt(hex.slice(1), 16)) | 0;
}

export function isTabStops(raw: unknown): raw is string {
  return typeof raw === "string" && /^\d+(\.\d+)?:\d:\d(,\d+(\.\d+)?:\d:\d)*$/.test(raw);
}

/** İlk sekme durağının punto cinsinden yeri. */
export function firstTabStopPt(tabStops: string | undefined): number | undefined {
  return isTabStops(tabStops) ? Number.parseFloat(tabStops) || undefined : undefined;
}
