import type { DocModel } from "../udf/types";
import { documentLines } from "./documentText";
import { IBAN_PATTERN, isValidIban, isValidTcNumber } from "./identifiers";

export interface DocumentIssue {
  code: "EMPTY" | "BLANK" | "CASE_NUMBER" | "DATE_MISSING" | "DATE_INVALID" | "ATTACHMENT" | "TC" | "IBAN";
  message: string;
}

const BLANK = /\{\{[^}]*\}\}|\.{4,}|…{2,}|_{3,}|\[\s*(?:\.{2,}|…+)?\s*\]|(?<![\p{L}\d])X{3,}(?![\p{L}\d])/u;
const CASE_NUMBER = /(?<!\d)(?:19|20)\d{2}\s*\/\s*\d+/;
const DATE = /(?<!\d)(\d{1,2})[./](\d{1,2})[./]((?:19|20)\d{2})(?!\d)/g;
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const MONTH_NAMES = MONTHS.map((month) => month.toLocaleUpperCase("tr"));
/** "12 Mart 2026"; büyük harfe çevrilmiş metinde aranır. */
const WRITTEN_DATE = new RegExp(`(?<!\\d)(\\d{1,2})\\s+(${MONTH_NAMES.join("|")})\\s+((?:19|20)\\d{2})(?!\\d)`, "g");
const COURT = /(MAHKEMESİ|HÂKİMLİĞİ|HAKİMLİĞİ|BAŞKANLIĞI|MÜDÜRLÜĞÜ|SAVCILIĞI)['’]?N[EA](?!\p{L})/u;
const ATTACHMENT = /(?<![\p{L}\d])EK\s*[-:.]?\s*(\d{1,2})(?![\d/.]\d)(?!\d)/gu;
const ATTACHMENT_HEADING = /^\s*(?:EKLER|EKLERİ|EK LİSTESİ|EKİ|EK)\s*:?\s*/u;
const MAX_EXAMPLES = 3;

function excerpt(line: string, match: RegExpExecArray): string {
  const start = Math.max(0, match.index - 25);
  const text = line.slice(start, match.index + Math.min(match[0].length, 12) + 15).replaceAll(/\s+/g, " ").trim();
  return `“${start > 0 ? "…" : ""}${text}”`;
}

function attachmentIssues(lines: string[]): DocumentIssue[] {
  const heading = lines.findIndex((line) => {
    const rest = line.replace(ATTACHMENT_HEADING, "");
    // "EK-1" ile başlayan bir cümle başlık değildir; "EKLER:" veya "EKİ : 1- ..." başlıktır.
    return rest !== line && (!rest.trim() || /^\s*EK[^:]*:/.test(line));
  });
  const numbersIn = (part: string[]) =>
    new Set(part.flatMap((line) => [...line.matchAll(ATTACHMENT)].map((match) => Number(match[1]))));
  const mentioned = numbersIn(heading < 0 ? lines : lines.slice(0, heading));
  if (!mentioned.size) return [];
  const names = (numbers: number[]) => numbers.sort((a, b) => a - b).map((number) => `EK-${number}`).join(", ");
  if (heading < 0) {
    return [{ code: "ATTACHMENT", message: `Metinde ${names([...mentioned])} geçiyor, ama belgede “EKLER” listesi yok.` }];
  }
  const list = lines.slice(heading).map((line) => line.replace(ATTACHMENT_HEADING, ""));
  const listed = numbersIn(lines.slice(heading));
  for (const line of list) {
    const number = /^\s*(\d{1,2})\s*[-.)–]/.exec(line)?.[1];
    if (number) listed.add(Number(number));
  }
  const missing = [...mentioned].filter((number) => !listed.has(number));
  return missing.length
    ? [{ code: "ATTACHMENT", message: `Metinde geçen ${names(missing)}, ek listesinde bulunamadı.` }]
    : [];
}

/** İndirmeden veya göndermeden önce gözden kaçabilecek eksikleri bulur. */
export function checkDocument(model: DocModel): DocumentIssue[] {
  const lines = documentLines(model);
  const upper = lines.map((line) => line.toLocaleUpperCase("tr"));
  if (!lines.some((line) => line.trim())) return [{ code: "EMPTY", message: "Belge boş." }];
  const issues: DocumentIssue[] = [];

  const blanks = lines.flatMap((line, index) => {
    const match = BLANK.exec(line) ?? (/X{3}/.test(upper[index] ?? "") ? BLANK.exec(upper[index]!) : null);
    return match ? [excerpt(line, match)] : [];
  });
  if (blanks.length) {
    const more = blanks.length > MAX_EXAMPLES ? ` ve ${blanks.length - MAX_EXAMPLES} yer daha` : "";
    issues.push({ code: "BLANK", message: `Doldurulmamış yer olabilir: ${blanks.slice(0, MAX_EXAMPLES).join(", ")}${more}.` });
  }

  const petition = upper.slice(0, 12).some((line) => COURT.test(line));
  const text = lines.join("\n");
  if (upper.some((line, index) => /ESAS\s*(NO|NUMARASI)\s*[:.]*\s*$/.test(line) && !CASE_NUMBER.test(lines[index + 1] ?? ""))) {
    issues.push({ code: "CASE_NUMBER", message: "“Esas No” satırı boş." });
  } else if (petition && !CASE_NUMBER.test(text)) {
    issues.push({ code: "CASE_NUMBER", message: "Belgede esas numarası yok. Yeni açılacak bir davaysa sorun değildir." });
  }

  const dates = [
    ...[...text.matchAll(DATE)].map(([label, day, month, year]) => ({ label, day: Number(day), month: Number(month) - 1, year: Number(year) })),
    ...[...upper.join("\n").matchAll(WRITTEN_DATE)].map(([, day, name, year]) => {
      const month = MONTH_NAMES.indexOf(name ?? "");
      return { label: `${day} ${MONTHS[month]} ${year}`, day: Number(day), month, year: Number(year) };
    }),
  ];
  const invalid = dates.filter(({ day, month, year }) => {
    const date = new Date(Date.UTC(year, month, day));
    return date.getUTCMonth() !== month || date.getUTCDate() !== day;
  });
  if (invalid.length) {
    issues.push({ code: "DATE_INVALID", message: `Takvimde olmayan tarih: ${[...new Set(invalid.map(({ label }) => label))].join(", ")}.` });
  }
  if (petition && !dates.length) issues.push({ code: "DATE_MISSING", message: "Belgede tarih yok." });

  issues.push(...attachmentIssues(upper));

  for (const [index, line] of upper.entries()) {
    // "T.C. İSTANBUL" gibi başlıklar değil, yalnızca numara yazılan satırlar denetlenir.
    if (!/T\.?\s?C\.?|KİMLİK/.test(line)) continue;
    for (const [number] of line.matchAll(/(?<!\d)\d{9,13}(?!\d)/g)) {
      if (/VERGİ|VKN/.test(line) && number.length === 10) continue;
      if (!isValidTcNumber(number)) {
        issues.push({ code: "TC", message: `T.C. kimlik numarası hatalı görünüyor: ${lines[index]!.trim().slice(0, 60)}` });
      }
    }
  }
  for (const [iban] of text.matchAll(IBAN_PATTERN)) {
    if (!isValidIban(iban)) issues.push({ code: "IBAN", message: `IBAN hatalı görünüyor: ${iban}` });
  }
  return issues;
}
