export type TextCase = "upper" | "lower" | "title" | "sentence";

export const TEXT_CASES: Array<{ id: TextCase; label: string }> = [
  { id: "sentence", label: "Cümle düzeni" },
  { id: "lower", label: "küçük harf" },
  { id: "upper", label: "BÜYÜK HARF" },
  { id: "title", label: "Her Sözcük Büyük Harfle" },
];

const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}'’]*/gu;
const SENTENCE_START = /(^|[.!?…:]["”’»)]*\s+|\n\s*)(\P{L}*?)(\p{L})/gu;

/** Karakter sayısı değişirse biçimlerin yeri kayar; tek harfe karşılık gelmeyen dönüşüm (ß) yapılmaz. */
function convert(text: string, change: (char: string) => string): string {
  return Array.from(text, (char) => {
    const next = change(char);
    return next.length === char.length ? next : char;
  }).join("");
}
const upper = (text: string) => convert(text, (char) => char.toLocaleUpperCase("tr"));
const lower = (text: string) => convert(text, (char) => char.toLocaleLowerCase("tr"));

/** Metnin harf düzenini Türkçe kurallarla değiştirir (i/İ, ı/I); uzunluğu aynı kalır. */
export function changeTextCase(text: string, to: TextCase): string {
  if (to === "upper") return upper(text);
  const small = lower(text);
  if (to === "lower") return small;
  if (to === "title") return small.replace(WORD, (word) => upper(word.slice(0, 1)) + word.slice(1));
  return small.replace(SENTENCE_START, (_match, before: string, gap: string, letter: string) => before + gap + upper(letter));
}

/** Word'deki Shift+F3 sırası: küçük, Her Sözcük, BÜYÜK. */
export function nextTextCase(text: string): TextCase {
  if (text === upper(text)) return "lower";
  return text === lower(text) ? "title" : "upper";
}
