import type { Inline, Paragraph, TabStop, TextStyle } from './flow';
import { FONT_METRICS } from './document-fonts';
import { bottomOf, segmentText, topOf, type Piece, type Segment } from './page-content';

// Yerleri bilinen satırları paragraflara toplar. PDF'te paragraf bilgisi yoktur; bir satırın sağ kenara
// kadar dolu olup olmadığına, girintisine, satır aralığına ve madde imine bakılır.

export interface Row {
  segments: Segment[];
  /** Birleştirilmeden önceki parçalar: tablo hücrelerine bunlar dağıtılır. */
  sources: Segment[];
  left: number;
  right: number;
  baseline: number;
  size: number;
  top: number;
  bottom: number;
}

export interface Bounds {
  left: number;
  right: number;
}

/** Paragraf ve onu sonraki sayfadaki devamına bağlayabilmek için gereken ölçüler. */
export interface Built {
  paragraph: Paragraph;
  top: number;
  bottom: number;
  /** Satır aralığıyla birlikte kutunun üstü ve altı: komşularla arasındaki boşluk bundan hesaplanır. */
  boxTop: number;
  boxBottom: number;
  /** 1,0 aralıklı satırın yüksekliği. */
  natural: number;
  /** Son satır dolu: metin sonraki satırda (ya da sayfada) sürüyor olabilir. `room`: kalan yer. */
  room: number;
  rows: number;
  firstWord: number;
  marked: boolean;
}

/** Madde imi: "1.", "a)", "IV.", "1.2.", "-", "•" … Kişi adı kısaltması ("A. Yılmaz") sayılmaz. */
const MARKER = /^(?:\(?(?:\d{1,3}(?:\.\d{1,2}){0,3}|[a-zçğıöşü]|[ivx]{1,5})\)|\d{1,3}\.|(?:\d{1,2}\.){1,3}\d{1,2}\.?|(?:[IVX]{1,5})\.|\d{1,2}[-–]|[•▪●○■□◦‣►➢✓·–—-])$/;

const natural = (style: TextStyle) => {
  const { ascent, descent, gap } = FONT_METRICS[style.family];
  return (ascent + descent + gap) * style.size;
};
/** Harflerin yaklaşık genişliği (em): bir parçanın içindeki sözcüğün yeri oranla bulunur. */
const widthOf = (text: string) => [...text].reduce((sum, letter) => sum + (/[\s.,;:'’()|iıjltfr!\-İI]/.test(letter) ? 0.29 : /[A-ZÇĞÖŞÜmw]/.test(letter) ? 0.7 : 0.48), 0);
const under = (family: TextStyle['family']) => FONT_METRICS[family].descent + FONT_METRICS[family].gap;
const near = (a: number, b: number, limit: number) => Math.abs(a - b) <= limit;

/** Parçaları aynı sütunlarda başlayan ya da biten satırlar: çizgisiz tablo. */
const isAligned = (a: readonly Segment[], b: readonly Segment[]) => a.length === b.length && a.every((segment, index) => near(segment.left, b[index].left, 1.5) || near(segment.right, b[index].right, 1.5));

/** Aynı satırdaki parçaları bir araya getirir; kelime araları açılmış satırı yeniden birleştirir. */
export function toRows(segments: readonly Segment[]): Row[] {
  const rows: Row[] = [];
  for (const segment of [...segments].sort((a, b) => a.baseline - b.baseline || a.left - b.left)) {
    let row: Row | undefined;
    for (let i = rows.length - 1; i >= 0 && i >= rows.length - 4; i--) {
      if (near(rows[i].baseline, segment.baseline, Math.min(rows[i].size, segment.size) * 0.3) && rows[i].segments.every((other) => segment.left >= other.right - 1 || segment.right <= other.left + 1)) {
        row = rows[i];
        break;
      }
    }
    if (row) row.segments.push(segment);
    else rows.push((row = { segments: [segment], sources: [], left: 0, right: 0, baseline: segment.baseline, size: segment.size, top: 0, bottom: 0 }));
  }
  for (const row of rows) row.sources = [...row.segments].sort((a, b) => a.left - b.left);
  for (const row of rows) {
    row.segments = row.sources;
    const widest = Math.max(...row.segments.map((segment) => segment.gap));
    // Tek tek sözcüklere ayrılmış satır: bütün boşluklar birbirine eşitse ve
    // başka bir satırla aynı hizada değilse sütun değil, açılmış satırdır.
    const gaps = row.segments.slice(1).map((segment, index) => segment.left - row.segments[index].right);
    const stretched = gaps.length > 1 && gaps.every((gap) => gap > 0 && gap < row.size * 8 && near(gap, gaps[0], 0.8)) && !rows.some((other) => other !== row && isAligned(other.sources, row.sources));
    const joined: Segment[] = [];
    for (const segment of row.segments) {
      const last = joined[joined.length - 1];
      const gap = last ? segment.left - last.right : 0;
      // İki yana yaslanmış seyrek satır: aradaki boşluk öteki sözcük boşluklarından farklı değil.
      if (last && (stretched || (widest > 0 && gap < row.size * 3 && gap <= widest * 1.5)) && !MARKER.test(segmentText(last).trim())) {
        const [first, ...others] = segment.pieces;
        joined[joined.length - 1] = { ...last, pieces: [...last.pieces, { ...first, text: ` ${first.text}` }, ...others], right: segment.right, gap: Math.max(last.gap, segment.gap, gap) };
      } else joined.push(segment);
    }
    row.segments = joined;
    row.left = joined[0].left;
    row.right = Math.max(...joined.map((segment) => segment.right));
    row.size = Math.max(...joined.map((segment) => segment.size));
    row.top = Math.min(...joined.map(topOf));
    row.bottom = Math.max(...joined.map(bottomOf));
  }
  return rows.sort((a, b) => a.baseline - b.baseline);
}

/** Satır başındaki madde imini ayrı parça yapar. */
function splitMarker(row: Row): { row: Row; marked: boolean } {
  const [first, ...others] = row.segments;
  const text = segmentText(first);
  if (MARKER.test(text.trim())) return { row, marked: others.length === 1 };
  const [piece, ...pieces] = first.pieces;
  const match = /^(\s*\S+)(\s+)(?=\S)/.exec(piece.text);
  let head: Piece;
  let rest: Piece[];
  if (match && MARKER.test(match[1].trim())) {
    const at = piece.from + (piece.to - piece.from) * (widthOf(match[0]) / widthOf(piece.text));
    head = { ...piece, text: match[1], to: piece.from + (piece.to - piece.from) * (widthOf(match[1]) / widthOf(piece.text)) };
    rest = [{ ...piece, text: piece.text.slice(match[0].length), from: at }, ...pieces];
  } else if (pieces.length > 0 && MARKER.test(piece.text.trim()) && (/\s$/.test(piece.text) || /^\s/.test(pieces[0].text))) {
    head = { ...piece, text: piece.text.trim() };
    rest = [{ ...pieces[0], text: pieces[0].text.trimStart() }, ...pieces.slice(1)];
  } else return { row, marked: false };
  if (others.length > 0) return { row, marked: false };
  const body: Segment = { ...first, pieces: rest, left: rest[0].from };
  return { row: { ...row, segments: [{ ...first, pieces: [head], right: head.to }, body] }, marked: true };
}

/** Yalnızca madde imi ve metninden oluşan satır; tablo satırı sayılmaz. */
export const isListRow = (row: Row) => row.segments.length === 2 && MARKER.test(segmentText(row.segments[0]).trim());

function firstWordWidth(row: Row): number {
  const [segment] = row.segments;
  const text = segmentText(segment).trim();
  const word = /^\S+/.exec(text)?.[0] ?? '';
  return ((segment.right - segment.left) * widthOf(word)) / Math.max(0.1, widthOf(text));
}

interface Draft {
  rows: Row[];
  marked: boolean;
  align: Paragraph['align'];
  /** İkinci ve sonraki satırların sol kenarı. */
  body: number | null;
  leading: number | null;
  edge: number | null;
}

const spaceOf = (row: Row) => row.size * 0.25;

export function buildParagraphs(rows: readonly Row[], bounds: Bounds, options: { cell?: boolean } = {}): Built[] {
  const width = bounds.right - bounds.left;
  const slack = options.cell ? 4 : Math.max(12, width * 0.05);
  const isCentered = (row: Row) => near((row.left + row.right) / 2, (bounds.left + bounds.right) / 2, Math.max(2, width * 0.008)) && row.left - bounds.left > slack && row.segments.length === 1;
  const isRight = (row: Row) => near(row.right, bounds.right, 2) && row.left - bounds.left > (options.cell ? 4 : width * 0.35) && row.segments.length === 1;
  const steps = rows.slice(1).flatMap((row, index) => (near(row.size, rows[index].size, 0.6) ? [(row.baseline - rows[index].baseline) / row.size] : [])).filter((step) => step > 0.8 && step < 2.7);
  // Belgenin olağan satır aralığı: en sık görülen, eşitlikte küçük olan.
  const counts = new Map<number, number>();
  for (const step of steps) counts.set(Math.round(step * 20) / 20, (counts.get(Math.round(step * 20) / 20) ?? 0) + 1);
  const common = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;

  const drafts: Draft[] = [];
  rows.forEach((source, index) => {
    const { row, marked } = splitMarker(source);
    const draft = drafts[drafts.length - 1];
    const previous = rows[index - 1];
    const joins = () => {
      if (!draft || marked || source.segments.length > 1 || !near(source.size, previous.size, source.size * 0.1)) return false;
      const step = source.baseline - previous.baseline;
      if (draft.leading !== null ? !near(step, draft.leading, draft.leading * 0.12) : step > source.size * Math.min(2.7, (common ?? 1.6) * 1.2)) return false;
      const last = draft.rows[draft.rows.length - 1];
      const lead = last.segments[last.segments.length - 1];
      const need = spaceOf(source) + firstWordWidth(source);
      if (isCentered(source) && (draft.align === 'center' || (draft.rows.length === 1 && isCentered(previous)))) return lead.right - lead.left + need > width - 1;
      if (draft.align === 'center' || (draft.rows.length === 1 && isRight(previous) && isRight(source))) return false;
      // Sağ kenar: sayfa kenarı ya da bu paragrafın satırlarının ortak bittiği yer.
      const edge = draft.edge ?? (near(previous.right, source.right, 1.2) && near(previous.left, source.left, 80) && source.right - source.left > width * 0.3 ? previous.right : bounds.right);
      const reaches = lead.right + need > Math.min(edge, bounds.right) - 0.5;
      const start = draft.body;
      const hang = lead.left;
      const aligned = start !== null ? near(source.left, start, 2) : last.segments.length > 1 ? near(source.left, hang, draft.marked ? source.size * 1.5 : 3) || near(source.left, last.left, 2) : source.left <= last.left + 3 && last.left - source.left < 90;
      if (!aligned || !reaches) return false;
      draft.edge = edge;
      return true;
    };
    if (joins()) {
      draft.leading ??= source.baseline - previous.baseline;
      draft.body ??= source.left;
      if (draft.rows.length === 1 && isCentered(source) && isCentered(previous)) draft.align = 'center';
      draft.rows.push(row);
    } else drafts.push({ rows: [row], marked, align: 'left', body: null, leading: null, edge: null });
  });

  // Çok satırlı paragraflarda en sık görülen ilk satır girintisi; tek satırlık paragrafın girintisi de odur.
  const indents = drafts.filter((draft) => draft.rows.length > 1 && !draft.marked && draft.align === 'left').map((draft) => Math.round(draft.rows[0].left - (draft.body ?? 0))).filter((value) => value > 5);
  const usual = indents.sort((a, b) => indents.filter((x) => x === b).length - indents.filter((x) => x === a).length)[0] ?? 0;
  // İmden sonraki metnin yeri tahminidir; ikinci satır ya da aynı hizadaki başka madde gerçek yeri söyler.
  const bodies = drafts.filter((draft) => draft.marked && draft.body !== null && draft.body > draft.rows[0].left + 3);
  for (const draft of drafts) {
    if (!draft.marked || draft.rows[0].segments.length < 2) continue;
    const [{ segments, left, size }] = draft.rows;
    const body = segments[1];
    const source = draft.body !== null ? draft : bodies.find((other) => near(other.rows[0].left, left, 1));
    if (source?.body && source.body > segments[0].right && near(source.body, body.left, size * 1.5)) body.left = source.body;
  }
  const tabRows = rows.filter((row) => row.segments.length > 1);

  let above: Row | null = null;
  return drafts.map((draft): Built => {
    const { rows: own, marked } = draft;
    const [first] = own;
    const last = own[own.length - 1];
    const single = own.length === 1;
    let align = draft.align;
    if (single) align = isCentered(first) ? 'center' : isRight(first) && !marked ? 'right' : 'left';
    else if (align === 'left') {
      const edge = draft.edge ?? bounds.right;
      const flush = own.slice(0, -1).every((row) => near(row.right, edge, 1.5));
      if (flush && own.slice(1).every((row) => near(row.left, draft.body ?? row.left, 2))) align = 'justify';
    }
    const lead = first.segments[first.segments.length - 1];
    const wrapsToMarker = draft.body !== null && first.segments.length > 1 && near(draft.body, first.left, 3) && !near(draft.body, lead.left, 3);
    let left = align === 'center' || align === 'right' ? bounds.left : (draft.body ?? (first.segments.length > 1 && marked ? lead.left : first.left));
    let firstLine = align === 'center' || align === 'right' ? 0 : first.left - left;
    if (single && !marked && align === 'left' && first.segments.length === 1 && usual > 0 && near(first.left - bounds.left, usual, 2)) {
      left = bounds.left;
      firstLine = first.left - left;
    }
    if (near(left, bounds.left, 1)) left = bounds.left;
    if (Math.abs(firstLine) < 1) firstLine = 0;

    const inlines: Inline[] = [];
    const tabs: TabStop[] = [];
    const text = (pieces: readonly Piece[]) => {
      for (const piece of pieces) if (piece.text) inlines.push({ kind: 'text', text: piece.text, style: piece.style, ...(piece.field ? { field: piece.field } : {}) });
    };
    first.segments.forEach((segment, index) => {
      if (index > 0) {
        const { style } = segment.pieces[0];
        const plain = { ...style, underline: false, strike: false, highlight: null };
        if (marked && wrapsToMarker) inlines.push({ kind: 'text', text: ' ', style: plain });
        else {
          // Asılı girintinin kendisi de sekme durağıdır.
          if (!(firstLine < 0 && near(segment.left, left, 1.5))) tabs.push(tabFor(segment, first, tabRows, bounds));
          inlines.push({ kind: 'tab', style: plain });
        }
      }
      text(segment.pieces);
    });
    for (const row of own.slice(1)) {
      const tail = inlines[inlines.length - 1];
      const next = segmentText(row.segments[0]);
      if (tail?.kind === 'text') {
        // Satır sonunda tireyle bölünmüş sözcük birleşir: "mahke-" + "mesi".
        if (/\p{Ll}{2}-$/u.test(tail.text) && /^\p{Ll}{2}/u.test(next)) tail.text = tail.text.slice(0, -1);
        else if (!/\s$/.test(tail.text)) tail.text += ' ';
      }
      text(row.segments[0].pieces);
    }
    const mark = last.segments[last.segments.length - 1].pieces[0].style;
    const base = natural({ ...mark, size: first.size });
    const step: number | null = draft.leading ?? (above && above.bottom < first.top + first.size && first.baseline - above.baseline < first.size * (common ?? 0) * 1.08 ? first.baseline - above.baseline : null);
    const usualLine = common !== null ? common * first.size : base;
    const height = step ?? usualLine;
    const value = Math.min(4, Math.max(0.7, Math.round((height / base) * 50) / 50));
    const before = above ? first.baseline - above.baseline - value * base : 0;
    above = last;
    const end = last.segments[last.segments.length - 1];
    return {
      paragraph: {
        kind: 'paragraph',
        inlines,
        align,
        left: left - bounds.left,
        right: align === 'justify' && draft.edge !== null && bounds.right - draft.edge > 3 ? bounds.right - draft.edge : 0,
        firstLine,
        before: before > 0.75 ? Math.min(400, before) : 0,
        after: 0,
        line: { rule: 'auto', value },
        tabs,
        pageBreakBefore: false,
        keepNext: false,
        shade: null,
        borders: null,
        mark: { ...mark, underline: false, strike: false, highlight: null, raise: null },
      },
      top: first.top,
      bottom: last.bottom,
      natural: base,
      boxTop: first.baseline - value * base + under(mark.family) * first.size,
      boxBottom: last.baseline + under(mark.family) * last.size,
      room: align === 'center' || align === 'right' ? width - (end.right - end.left) : (draft.edge ?? bounds.right) - end.right,
      rows: own.length,
      firstWord: firstWordWidth(first),
      marked,
    };
  });
}

/** Aynı hizadaki komşu satırlara bakarak durağın sola mı, sağa mı, ortaya mı hizalı olduğunu bulur. */
function tabFor(segment: Segment, row: Row, rows: readonly Row[], bounds: Bounds): TabStop {
  const others = rows.filter((other) => other !== row && Math.abs(other.baseline - row.baseline) < row.size * 12).flatMap((other) => other.segments.slice(1));
  const matches = (value: (item: Segment) => number) => others.filter((other) => near(value(other), value(segment), 1.5)).length;
  const left = matches((item) => item.left);
  const right = matches((item) => item.right);
  const center = matches((item) => (item.left + item.right) / 2);
  if ((right > left && right >= center) || (left === 0 && center === 0 && near(segment.right, bounds.right, 2))) return { position: segment.right - bounds.left, align: 'right', leader: null };
  if (center > left && center > right) return { position: (segment.left + segment.right) / 2 - bounds.left, align: 'center', leader: null };
  return { position: segment.left - bounds.left, align: 'left', leader: null };
}
