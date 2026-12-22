import type { JSONContent } from '@tiptap/react';

export type ScanWord = { text: string; left: number; right: number };
export type ScanLine = { left: number; right: number; top: number; bottom: number; words: ScanWord[] };
export type ScanPage = { width: number; lines: ScanLine[] };

type Align = 'justify' | 'center' | 'right';
type Paragraph = { align: Align; text: string };

const LIST_MARKER = /^(\(?\d{1,2}[.)-]|\(?[a-zçğıöşü]\)|[-•–])\s/i;
const SENTENCE_END = /[.:;!?…]["”’')]*$/;
const PAGE_NUMBER = /^[-–\s]*(sayfa\s*)?\d{1,3}(\s*[/-]\s*\d{1,3})?[-–\s]*$/i;

const height = (line: ScanLine) => line.bottom - line.top;

/** "DAVACI   : Ad Soyad" gibi aynı hizadaki parçaları tek satırda toplar. */
function joinSideBySide(lines: ScanLine[]): ScanLine[] {
  const joined: ScanLine[] = [];
  for (const line of [...lines].filter((item) => item.words.length).sort((a, b) => a.top - b.top || a.left - b.left)) {
    const mate = joined.findLast((other) => {
      const overlap = Math.min(other.bottom, line.bottom) - Math.max(other.top, line.top);
      return overlap > 0.6 * Math.min(height(other), height(line)) && (line.left >= other.right || line.right <= other.left);
    });
    if (!mate) {
      joined.push({ ...line, words: [...line.words] });
      continue;
    }
    mate.words = [...mate.words, ...line.words].sort((a, b) => a.left - b.left);
    mate.left = Math.min(mate.left, line.left);
    mate.right = Math.max(mate.right, line.right);
    mate.top = Math.min(mate.top, line.top);
    mate.bottom = Math.max(mate.bottom, line.bottom);
  }
  return joined.sort((a, b) => a.top - b.top);
}

/** Sayfa numarası; tanıma "1/2" yazısını "LZ" gibi okuyabildiği için yerine de bakılır. */
function endsWithPageNumber(lines: ScanLine[], pageWidth: number): boolean {
  const last = lines.at(-1)!;
  const before = lines.at(-2);
  if (!before) return false;
  const text = lineText(last);
  const middle = Math.abs((last.left + last.right) / 2 - pageWidth / 2) < pageWidth * 0.05;
  return PAGE_NUMBER.test(text) || (text.length <= 5 && middle && last.top - before.bottom > 2.5 * height(before));
}

/** Kelimeler arasındaki geniş boşluk sekme olur. */
function lineText(line: ScanLine): string {
  return line.words
    .map((word, index) => {
      const previous = line.words[index - 1];
      if (!previous) return word.text;
      return (word.left - previous.right > 2.5 * height(line) ? '\t' : ' ') + word.text;
    })
    .join('')
    .replace(/ {2,}/g, ' ')
    .trim();
}

function append(paragraph: Paragraph, text: string) {
  // Satır sonunda tireyle bölünen kelime birleştirilir; "2024-2025" gibi yazımlara dokunulmaz.
  if (/\p{L}[-‐]$/u.test(paragraph.text) && /^\p{Ll}/u.test(text)) paragraph.text = paragraph.text.slice(0, -1) + text;
  else paragraph.text += ` ${text}`;
}

/** Sayfadaki satırları yerlerine bakarak paragraflara ayırır. */
export function scanToContent(pages: ScanPage[]): JSONContent {
  const paragraphs: Paragraph[] = [];
  for (const page of pages) {
    const lines = joinSideBySide(page.lines);
    if (pages.length > 1 && endsWithPageNumber(lines, page.width)) lines.pop();
    if (!lines.length) continue;
    const wide = lines.filter((line) => line.right - line.left > page.width * 0.5);
    const body = wide.length ? wide : lines;
    const left = Math.min(...body.map((line) => line.left));
    const right = Math.max(...body.map((line) => line.right));
    const width = Math.max(right - left, page.width * 0.5);
    const heights = lines.map(height).sort((a, b) => a - b);
    const usualHeight = heights[Math.floor(heights.length / 2)]!;

    const alignOf = (line: ScanLine): Align => {
      const before = line.left - left;
      const after = right - line.right;
      if (before < width * 0.08) return 'justify';
      if (Math.abs(before - after) < width * 0.08) return 'center';
      return after < width * 0.08 && before > width * 0.4 ? 'right' : 'justify';
    };

    let previous: ScanLine | null = null;
    for (const line of lines) {
      const text = lineText(line);
      const align = alignOf(line);
      const last = paragraphs.at(-1);
      let continues = false;
      if (last && last.align === 'justify' && align === 'justify') {
        const ended = SENTENCE_END.test(last.text);
        if (!previous) continues = !ended && /^\p{Ll}/u.test(text);
        else {
          const gap = line.top - previous.bottom;
          const indented = line.left - previous.left > width * 0.025 && line.left - left > width * 0.025;
          continues =
            gap < usualHeight * 1.6 &&
            right - previous.right < width * 0.12 &&
            !indented &&
            !(ended && LIST_MARKER.test(text)) &&
            !text.includes('\t');
        }
      }
      if (continues) append(last!, text);
      else paragraphs.push({ align, text });
      previous = line;
    }
  }
  return {
    type: 'doc',
    content: paragraphs.map(({ align, text }) => ({
      type: 'paragraph',
      attrs: { textAlign: align },
      content: [{ type: 'text', text }],
    })),
  };
}
