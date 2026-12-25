import { ptToPx } from "../udf/units";
import { isTextStyle, levelOf, resolveProps, type ListKind, type PropKey, type StyleBorder, type StyleDef, type StyleProps, type StyleSheet, type StyleType } from "./model";
import type { TableDesign } from "../table/commands";

export const TYPE_LABELS: Record<StyleType, string> = { paragraph: "Paragraf", character: "Karakter", linked: "Bağlı", table: "Tablo", list: "Liste" };
export const ALIGN_LABELS = { left: "Sola", center: "Ortaya", right: "Sağa", justify: "İki yana yaslı" } as const;
export const BORDER_LABELS: Record<StyleBorder, string> = { box: "Çerçeve", top: "Üst çizgi", bottom: "Alt çizgi", left: "Sol çizgi" };
export const LIST_LABELS: Record<ListKind, string> = { bullet: "• Madde imi", decimal: "1. 2. 3.", "lower-alpha": "a. b. c.", "upper-roman": "I. II. III.", multilevel: "1. 1.1. 1.1.1. (çok düzeyli)" };
export const TABLE_LABELS: Record<TableDesign, string> = { grid: "Bütün çizgiler", header: "Gri başlık satırı", banded: "Şeritli satırlar", lines: "Yalnız yatay çizgiler", outline: "Yalnız dış çerçeve", none: "Çizgisiz" };
export const PROP_LABELS: Record<PropKey, string> = {
  fontFamily: "Yazı tipi",
  fontSize: "Boyut",
  bold: "Kalın",
  italic: "İtalik",
  underline: "Altı çizili",
  color: "Renk",
  textAlign: "Hizalama",
  lineHeight: "Satır aralığı",
  spaceBefore: "Önceki boşluk",
  spaceAfter: "Sonraki boşluk",
  indentLeft: "Sol girinti",
  indentRight: "Sağ girinti",
  firstLine: "İlk satır",
  tabStops: "Sekme durakları",
  border: "Kenarlık",
  shading: "Zemin rengi",
};
const number = (value: unknown) => String(Math.round(Number(value) * 100) / 100).replace(".", ",");

/** Özelliğin değeri, kişinin okuyacağı biçimde. */
export function valueLabel(key: PropKey, value: unknown): string {
  if (typeof value === "boolean") return value ? "açık" : "kapalı";
  if (key === "color") return value ? String(value) : "otomatik";
  if (value === null || value === undefined) return "yok";
  if (key === "fontSize" || key === "spaceBefore" || key === "spaceAfter") return `${number(value)} nk`;
  if (key === "indentLeft" || key === "indentRight" || key === "firstLine") return `${number(value)} cm`;
  if (key === "lineHeight") return `${number(value)} kat`;
  if (key === "textAlign") return ALIGN_LABELS[value as keyof typeof ALIGN_LABELS].toLocaleLowerCase("tr");
  if (key === "border") return BORDER_LABELS[value as StyleBorder].toLocaleLowerCase("tr");
  if (key === "tabStops") return "özel";
  return String(value);
}

/** İpucunda görünen özet: yazı tipi, punto, hizalama, boşluk. */
export function describeStyle(sheet: StyleSheet, style: StyleDef): string[] {
  const props = resolveProps(sheet, style);
  if (style.type === "table") return [TABLE_LABELS[props.table ?? "grid"]];
  if (style.type === "list") return [LIST_LABELS[props.list ?? "bullet"]];
  const flags = (["bold", "italic", "underline"] as const).filter((key) => props[key]).map((key) => PROP_LABELS[key].toLocaleLowerCase("tr"));
  const look = [props.fontFamily ?? (isTextStyle(style) ? "Belgedeki yazı tipi" : null), props.fontSize ? `${number(props.fontSize)} punto` : null, ...flags, props.color ? `renk ${props.color}` : null].filter(Boolean).join(", ");
  const lines = [look || "Yazı biçimi değişmez"];
  if (isTextStyle(style)) {
    lines.push(`Hizalama: ${props.textAlign ? valueLabel("textAlign", props.textAlign) : "paragrafta nasılsa"}`);
    lines.push(`Satır aralığı ${number(props.lineHeight ?? 1)}, önce ${number(props.spaceBefore ?? 0)} nk, sonra ${number(props.spaceAfter ?? 0)} nk`);
    if (props.indentLeft || props.indentRight || props.firstLine) lines.push(`Girinti: sol ${number(props.indentLeft ?? 0)}, sağ ${number(props.indentRight ?? 0)}, ilk satır ${number(props.firstLine ?? 0)} cm`);
    if (props.border || props.shading) lines.push([props.border && BORDER_LABELS[props.border], props.shading && `zemin ${props.shading}`].filter(Boolean).join(", "));
    const level = levelOf(sheet, style);
    if (level) lines.push(`Anahatta ${level}. düzey`);
  }
  return lines;
}

/** Stil adının kendi yazısıyla görünüşü; menüde satır büyümesin diye boyut sınırlanır. */
export function previewCss(props: StyleProps, limit = 24) {
  const size = ptToPx(props.fontSize ?? 12);
  return {
    fontFamily: `"${props.fontFamily ?? "Times New Roman"}", "Times New Roman", serif`,
    fontSize: Math.min(limit, Math.max(13, size)),
    fontWeight: props.bold ? 700 : 400,
    fontStyle: props.italic ? "italic" : "normal",
    textDecoration: props.underline ? "underline" : "none",
    ...(props.color ? { color: props.color } : {}),
  } as const;
}

const MAC = typeof navigator !== "undefined" && /Mac|iP(hone|ad)/.test(navigator.platform);
export const shortcutLabel = (shortcut: string, mac = MAC) =>
  mac
    ? shortcut.replace("Mod-", "⌘").replace("Alt-", "⌥").replace("Shift-", "⇧")
    : shortcut.replace("Mod-", "Ctrl+").replace("Alt-", "Alt+").replace("Shift-", "Shift+");

/** Basılan tuşların kayıt biçimi. Harfin yeri değil tuşun kendisi okunur; Mac'te ⌥ harfi değiştirir. */
export function shortcutOf(event: { ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; code: string; getModifierState?: (key: string) => boolean }, mac = MAC): string | null {
  // AltGr, Windows'ta Ctrl+Alt gibi gelir; @ veya € yazarken stil değişmesin.
  if (!mac && event.getModifierState?.("AltGraph")) return null;
  if (!event.altKey || (mac ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey)) return null;
  const key = /^(?:Key([A-Z])|Digit([0-9])|Numpad([0-9]))$/.exec(event.code);
  const char = key?.[1] ?? key?.[2] ?? key?.[3];
  return char ? `Mod-Alt-${event.shiftKey ? "Shift-" : ""}${char}` : null;
}
/** Editörün başka işlerde kullandığı birleşimler. */
export const TAKEN_SHORTCUTS: Record<string, string> = { "Mod-Alt-M": "Yorum yap", "Mod-Alt-F": "Dipnot ekle", "Mod-Alt-C": "Tarayıcının incelemesi", "Mod-Alt-I": "Tarayıcının araçları", "Mod-Alt-J": "Tarayıcının araçları", "Mod-Alt-Shift-S": "Stil paneli" };
