// Excel sayı biçimleri ("#.##0,00 ₺", "gg.aa.yyyy") → ekranda görünen metin. Türkçe Excel'in gösterdiği gibi.

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const SHORT_DAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

/** Dosyada yazılı olmayan, numarasıyla anılan biçimler; bölgeye bağlı olanlar Türkçe karşılığıyla. */
export const BUILTIN_FORMATS: Record<number, string> = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00',
  5: '#,##0 "₺";-#,##0 "₺"', 6: '#,##0 "₺";[Red]-#,##0 "₺"', 7: '#,##0.00 "₺";-#,##0.00 "₺"', 8: '#,##0.00 "₺";[Red]-#,##0.00 "₺"',
  9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??',
  14: 'dd.mm.yyyy', 15: 'd.mmm.yy', 16: 'd.mmm', 17: 'mmm.yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'dd.mm.yyyy h:mm',
  37: '#,##0;-#,##0', 38: '#,##0;[Red]-#,##0', 39: '#,##0.00;-#,##0.00', 40: '#,##0.00;[Red]-#,##0.00',
  41: '#,##0;-#,##0;"-"', 42: '#,##0 "₺";-#,##0 "₺";"-" "₺"', 43: '#,##0.00;-#,##0.00;"-"', 44: '#,##0.00 "₺";-#,##0.00 "₺";"-" "₺"',
  45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 48: '##0.0E+0', 49: '@',
};

const COLORS: Record<string, string> = { black: '#000000', blue: '#0000ff', cyan: '#00ffff', green: '#00ff00', magenta: '#ff00ff', red: '#ff0000', white: '#ffffff', yellow: '#ffff00' };

type Token = { kind: 'text'; text: string } | { kind: 'code'; text: string } | { kind: 'elapsed'; text: string };

interface Section {
  tokens: Token[];
  color: string | null;
  condition: ((value: number) => boolean) | null;
}

function parseSection(source: string): Section {
  const section: Section = { tokens: [], color: null, condition: null };
  const literal = (text: string) => section.tokens.push({ kind: 'text', text });
  for (const [match, quoted, escaped, padded, , bracket] of source.matchAll(/"([^"]*)"|\\(.)|_(.)|(\*.)|\[([^\]]*)\]|General|AM\/PM|A\/P|[eE][+-]|([a-zA-Z])\6*|./gs)) {
    if (quoted !== undefined) literal(quoted);
    else if (escaped !== undefined) literal(escaped);
    else if (padded !== undefined) literal(' ');
    else if (match[0] === '*') continue;
    else if (bracket !== undefined) {
      const condition = /^(<=|>=|<>|<|>|=)(-?[\d.]+)$/.exec(bracket);
      if (/^(h+|m+|s+)$/i.test(bracket)) section.tokens.push({ kind: 'elapsed', text: bracket.toLowerCase() });
      else if (bracket[0] === '$') literal(bracket.slice(1).split('-')[0]);
      else if (condition) {
        const limit = Number(condition[2]);
        const tests: Record<string, (value: number) => boolean> = { '<': (v) => v < limit, '>': (v) => v > limit, '<=': (v) => v <= limit, '>=': (v) => v >= limit, '=': (v) => v === limit, '<>': (v) => v !== limit };
        section.condition = tests[condition[1]];
      } else section.color = COLORS[bracket.toLowerCase()] ?? section.color;
    } else section.tokens.push({ kind: 'code', text: match });
  }
  return section;
}

function splitSections(code: string): string[] {
  return code.match(/(?:"[^"]*"|\\.|\[[^\]]*\]|[^;])*(?:;|$)/gs)?.slice(0, 4).map((part) => part.replace(/;$/, '')) ?? [code];
}

const cache = new Map<string, Section[]>();
function sections(code: string): Section[] {
  let parsed = cache.get(code);
  if (!parsed) {
    if (cache.size > 500) cache.clear();
    const parts = splitSections(code);
    // Son bölümden sonra gelen boş eşleşme biçimin parçası değildir.
    if (parts.length > 1 && parts[parts.length - 1] === '' && !code.endsWith(';')) parts.pop();
    parsed = parts.map(parseSection);
    cache.set(code, parsed);
  }
  return parsed;
}

const isDate = (section: Section) => section.tokens.some((token) => token.kind === 'elapsed' || (token.kind === 'code' && /^[ymdhs]+$/i.test(token.text)));

/** "Genel" biçim: en çok 11 karakter. */
export function formatGeneral(value: number): string {
  if (value === 0) return '0';
  const size = Math.abs(value);
  if (size >= 1e11 || size < 1e-9) return value.toExponential(5).replace(/\.?0+e/, 'e').replace('e', 'E').replace(/([+-])(\d)$/, '$10$2').replace('.', ',');
  const digits = Math.max(0, 10 - Math.max(1, Math.floor(Math.log10(size)) + 1));
  return String(Number(value.toFixed(Math.min(10, digits)))).replace('.', ',');
}

function formatFraction(value: number, tokens: readonly Token[]): string {
  const code = tokens.map((token) => token.text).join('');
  const size = /\/([?#0]+)/.exec(code)?.[1].length ?? 1;
  const max = 10 ** Math.min(3, size) - 1;
  const fixed = Number(/\/(\d*[1-9]\d*)/.exec(code)?.[1]);
  const whole = /[#0?]\s+[#0?]/.test(code) ? Math.floor(value) : 0;
  const rest = value - whole;
  let best = [0, 1];
  for (let den = fixed || 1; den <= (fixed || max); den++) {
    const top = Math.round(rest * den);
    if (Math.abs(rest - top / den) < Math.abs(rest - best[0] / best[1]) - 1e-9 || fixed) best = [top, den];
  }
  if (best[0] === best[1]) return String(whole + 1);
  if (best[0] === 0) return String(whole);
  return `${whole ? `${whole} ` : ''}${best[0]}/${best[1]}`;
}

function formatNumeric(input: number, tokens: readonly Token[]): string {
  if (tokens.some((token) => token.text === '/') && tokens.some((token) => token.text === '?')) return formatFraction(input, tokens);
  const code = (token: Token, pattern: RegExp) => token.kind === 'code' && pattern.test(token.text);
  const exponent = tokens.findIndex((token) => code(token, /^e[+-]$/i));
  const point = tokens.findIndex((token) => code(token, /^\.$/));
  const digitAt = tokens.flatMap((token, index) => (code(token, /^[0#?]$/) ? [index] : []));
  const lastWhole = digitAt.filter((index) => (point < 0 || index < point) && (exponent < 0 || index < exponent)).pop() ?? -1;
  let grouping = false;
  let value = input;
  tokens.forEach((token, index) => {
    if (code(token, /^%$/)) value *= 100;
    if (!code(token, /^,$/)) return;
    if (index < lastWhole) grouping = true;
    else if (point < 0 || index < point) value /= 1000;
  });
  const decimals = Math.min(20, digitAt.filter((index) => point >= 0 && index > point && (exponent < 0 || index < exponent)).length);
  let power = '';
  if (exponent >= 0) {
    const [mantissa, raw] = value.toExponential(decimals).split('e');
    value = Number(mantissa);
    const width = digitAt.filter((index) => index > exponent).length;
    const sign = raw[0] === '-' ? '-' : tokens[exponent].text[1] === '+' ? '+' : '';
    power = `E${sign}${raw.slice(1).padStart(width, '0')}`;
  }
  // 1,005 gibi ikilik tabanda tam yazılamayan sayılar da Excel'deki gibi yuvarlansın.
  const [wholeText, fraction = ''] = Number(value.toPrecision(15)).toFixed(decimals).split('.');
  let whole = wholeText === '0' ? '' : wholeText;
  const out: string[] = [];
  let count = 0;
  const firstWhole = digitAt[0];
  const start = point >= 0 ? point : exponent >= 0 ? exponent : tokens.length;
  for (let i = start - 1; i >= 0; i--) {
    const token = tokens[i];
    if (token.kind === 'text') out.unshift(token.text);
    else if (code(token, /^[0#?]$/)) {
      do {
        const digit = whole.slice(-1) || (token.text === '0' ? '0' : token.text === '?' ? ' ' : '');
        whole = whole.slice(0, -1);
        if (digit) out.unshift(grouping && count > 0 && count % 3 === 0 && digit !== ' ' ? `${digit}.` : digit);
        count++;
      } while (i === firstWhole && whole);
    } else if (!code(token, /^,$/)) out.unshift(token.text);
  }
  let tail = '';
  let at = 0;
  for (let i = start; i < tokens.length; i++) {
    const token = tokens[i];
    if (exponent >= 0 && i > exponent && code(token, /^[0#?]$/)) continue;
    if (i === exponent) tail += power;
    else if (i === point) tail += ',';
    else if (token.kind === 'text') tail += token.text;
    else if (code(token, /^[0#?]$/)) {
      const digit = fraction[at];
      const rest = fraction.slice(at++);
      tail += token.text !== '0' && /^0*$/.test(rest) ? (token.text === '?' ? ' ' : '') : digit;
    } else if (!code(token, /^,$/)) tail += token.text;
  }
  // Yüzde ve bilimsel gösterimde sayının tamamı noktanın solunda kalmayabilir.
  return out.join('') + (digitAt.length > 0 && point === 0 && whole ? whole : '') + tail;
}

function formatDate(serial: number, tokens: readonly Token[], date1904: boolean): string {
  const codes = tokens.map((token) => (token.kind === 'text' ? '' : token.text.toLowerCase()));
  const precise = tokens.some((token, index) => token.text === '.' && tokens[index + 1]?.text === '0');
  // Excel 1900'ü artık yıl sayar; 1 Mart 1900'den önceki günler bir kayıktır.
  const day = date1904 ? serial + 1462 : serial < 60 ? serial + 1 : serial;
  const ms = Math.round((day - 25569) * 86_400_000 / (precise ? 1 : 1000)) * (precise ? 1 : 1000);
  const date = new Date(ms);
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  const noon = codes.some((item) => item === 'am/pm' || item === 'a/p');
  const hour = date.getUTCHours();
  const near = (from: number, step: number) => {
    for (let i = from + step; i >= 0 && i < codes.length; i += step) if (/^[hmsdy]+$/.test(codes[i])) return codes[i];
    return '';
  };
  const total = Math.round(serial * 86400);
  return tokens
    .map((token, index) => {
      if (token.kind === 'text') return token.text;
      const code = codes[index];
      if (token.kind === 'elapsed') return pad(Math.floor(total / (code[0] === 'h' ? 3600 : code[0] === 'm' ? 60 : 1)), code.length);
      switch (code[0]) {
        case 'y':
          return code.length <= 2 ? pad(date.getUTCFullYear() % 100) : String(date.getUTCFullYear());
        case 'd':
          return code.length === 1 ? String(date.getUTCDate()) : code.length === 2 ? pad(date.getUTCDate()) : (code.length === 3 ? SHORT_DAYS : DAYS)[date.getUTCDay()];
        case 'h': {
          const value = noon ? hour % 12 || 12 : hour;
          return code.length === 1 ? String(value) : pad(value);
        }
        case 's':
          return code.length === 1 ? String(date.getUTCSeconds()) : pad(date.getUTCSeconds());
        case 'm': {
          if (near(index, -1)[0] === 'h' || near(index, 1)[0] === 's') return code.length === 1 ? String(date.getUTCMinutes()) : pad(date.getUTCMinutes());
          const month = date.getUTCMonth();
          return code.length === 1 ? String(month + 1) : code.length === 2 ? pad(month + 1) : code.length === 3 ? MONTHS[month].slice(0, 3) : code.length === 5 ? MONTHS[month][0] : MONTHS[month];
        }
        case 'a':
          return hour < 12 ? 'ÖÖ' : 'ÖS';
        case '0':
          return String(Math.floor(date.getUTCMilliseconds() / 100));
        // Tarih ayracı bilgisayarın bölgesinden gelir; Türkçede noktadır.
        case '/':
          return '.';
        case '.':
          return precise && tokens[index + 1]?.text === '0' ? ',' : '.';
        default:
          return token.text;
      }
    })
    .join('');
}

export interface FormattedValue {
  text: string;
  color: string | null;
}

export function formatNumber(value: number, code: string, date1904 = false): FormattedValue {
  if (!Number.isFinite(value)) return { text: '', color: null };
  const list = sections(code);
  const conditional = list.some((section) => section.condition);
  let index = 0;
  if (conditional) {
    index = list.findIndex((section) => !section.condition || section.condition(value));
    if (index < 0) index = list.length - 1;
  } else if (value < 0 && list.length > 1) index = 1;
  else if (value === 0 && list.length > 2) index = 2;
  const section = list[index];
  const { tokens, color } = section;
  if (tokens.length === 0) return { text: '', color };
  if (tokens.some((token) => token.kind === 'code' && token.text === '@')) return { text: formatGeneral(value), color };
  if (isDate(section)) return { text: value < 0 ? formatGeneral(value) : formatDate(value, tokens, date1904), color };
  // Eksi değer için ayrı bölüm varsa işaret o bölümün kendisinde yazılıdır.
  const signed = value < 0 && (index === 0 || conditional);
  const size = Math.abs(value);
  const general = tokens.findIndex((token) => token.kind === 'code' && token.text === 'General');
  const text = general >= 0 ? tokens.map((token, at) => (at === general ? formatGeneral(size) : token.text)).join('') : formatNumeric(size, tokens);
  return { text: signed && /[1-9]/.test(text) ? `-${text}` : text, color };
}

export function formatText(value: string, code: string): FormattedValue {
  const list = sections(code);
  const section = list[3] ?? (list.length < 4 ? list.find((item) => item.tokens.some((token) => token.kind === 'code' && token.text === '@')) : undefined);
  if (!section) return { text: value, color: null };
  return { text: section.tokens.map((token) => (token.kind === 'code' && token.text === '@' ? value : token.text)).join(''), color: section.color };
}
