import type { ParagraphNode, UdfListItem } from "./types";
import { isTabStops, ptToPx } from "./units";

const LEVEL_INDENT_PT = 25;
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

const NUMBER_TYPES: Record<string, string> = {
  decimal: "NUMBER_TYPE_NUMBER",
  "lower-alpha": "NUMBER_TYPE_CHAR_SMALL",
  "upper-alpha": "NUMBER_TYPE_CHAR_BIG",
  "lower-roman": "NUMBER_TYPE_ROMAN_SMALL",
  "upper-roman": "NUMBER_TYPE_ROMAN_BIG",
};
/** UYAP Türk alfabesiyle sayar: üçüncü harften sonra "ç" gelir, editörde ve Word'de "d". */
const SHARED_LETTERS = 3;

/** UYAP'ın aynı numarayı kendiliğinden yazıp yazmayacağı. */
export function matchesUyapNumbers(styleType: string, lastValue: number): boolean {
  return styleType in NUMBER_TYPES && (!styleType.endsWith("alpha") || lastValue <= SHARED_LETTERS);
}

export function defaultListAttrs(kind: UdfListItem["kind"], parenthesis = false, level = 1, styleType = "decimal"): Record<string, string> {
  return {
    LeftIndent: (LEVEL_INDENT_PT * level).toFixed(1),
    ...(kind === "bullet"
      ? { BulletType: "BULLET_TYPE_ELLIPSE" }
      : { NumberType: `${NUMBER_TYPES[styleType] ?? NUMBER_TYPES.decimal}_${parenthesis ? "PARANTHESE" : "DOT"}` }),
  };
}

const LEVEL_TYPES = ["NUMBER_TYPE_NUMBER_DOT", "NUMBER_TYPE_CHAR_SMALL_DOT", "NUMBER_TYPE_ROMAN_SMALL_DOT", "NUMBER_TYPE_NUMBER_D_PARANTHESE", "NUMBER_TYPE_CHAR_SMALL_D_PARANTHESE", "NUMBER_TYPE_ROMAN_SMALL_D_PARANTHESE"];

/** Alt düzeyin numara biçimi kendi özniteliğindedir; yazılmamışsa UYAP düzeyin alışılmış biçimini kullanır. */
export function levelNumberType(attrs: Record<string, string>, level: number): string {
  const own = attrs[`SecListTypeLevel${level}`];
  if (level === 1) return attrs.NumberType ?? own ?? "NUMBER_TYPE_NUMBER_DOT";
  const written = attrs.NumberType === "NUMBER_TYPE_NUMBER_DOT" ? undefined : attrs.NumberType;
  return own ?? written ?? LEVEL_TYPES[level - 1] ?? "NUMBER_TYPE_NUMBER_DOT";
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
