import type { ParagraphNode, UdfListItem } from "./types";
import { isTabStops, ptToPx } from "./units";

const DEFAULT_LEFT_INDENT = "25.0";
/** Madde iminin, metnin solunda kapladığı yer. */
const MARKER_WIDTH_PX = 18;
const NUMBER = /^\d+(\.\d+)?$/;
const TYPE_NAME = /^[A-Z_]{1,60}$/;

const RULES: Record<string, (value: string) => boolean> = {
  NumberType: (value) => TYPE_NAME.test(value),
  BulletType: (value) => TYPE_NAME.test(value),
  SecListTypeLevel1: (value) => TYPE_NAME.test(value),
  LeftIndent: (value) => NUMBER.test(value),
  Hanging: (value) => NUMBER.test(value),
  FirstLineIndent: (value) => NUMBER.test(value),
  TabSet: isTabStops,
};

/** Yalnızca listeyle ilgili ve geçerli öznitelikleri bırakır. */
export function pickListAttrs(attrs: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(attrs).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string" && RULES[entry[0]]?.(entry[1]) === true,
    ),
  );
}

/** Editör, UYAP'tan gelen liste biçimini JSON metni olarak taşır. */
export function parseListAttrs(raw: unknown): Record<string, string> {
  if (typeof raw !== "string") return {};
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" ? pickListAttrs(value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function hasParenthesis(numberType: string | undefined): boolean {
  return /PAR[AE]NTHESE/i.test(numberType ?? "");
}

export function numberTypeStyle(numberType: string | undefined): string {
  const type = (numberType ?? "").toUpperCase();
  if (type.includes("ROMAN")) return type.includes("SMALL") ? "lower-roman" : "upper-roman";
  if (type.includes("CHAR")) return type.includes("SMALL") ? "lower-alpha" : "upper-alpha";
  return "decimal";
}

export function defaultListAttrs(kind: UdfListItem["kind"], parenthesis = false): Record<string, string> {
  return {
    LeftIndent: DEFAULT_LEFT_INDENT,
    ...(kind === "bullet"
      ? { BulletType: "BULLET_TYPE_ELLIPSE" }
      : { NumberType: parenthesis ? "NUMBER_TYPE_NUMBER_PARANTHESE" : "NUMBER_TYPE_NUMBER_DOT" }),
  };
}

/** PDF ve pano çıktısında madde imi, metnin solundaki boşlukta durur. */
export function listLayout(attrs: Record<string, string>): Pick<ParagraphNode, "indentLeft" | "firstLineIndent"> {
  const px = (name: string) => ptToPx(Number(attrs[name] ?? 0));
  const hanging = px("Hanging");
  return {
    indentLeft: Math.round((px("LeftIndent") + hanging) * 100) / 100,
    firstLineIndent: Math.round((px("FirstLineIndent") - hanging) * 100) / 100 || -MARKER_WIDTH_PX,
  };
}
