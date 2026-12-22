// Gömülü yazı tipinin (Liberation Sans Regular ve Bold) çizebildiği karakterler. Listede olmayan
// karakter PDF'te boş kutu olarak çıkar; bu yüzden işlem başlamadan kullanıcıya söylenir.
// Liste yazı tipi dosyasından üretildi; dosyayla aynı kaldığı testle denetlenir.
const RANGES =
  '20-7e a0-17f 192 1fa-1ff 218-21b 2c6-2c7 2c9 2d8-2dd 37e 384-38a 38c 38e-3a1 3a3-3ce 400-45f 472-473 490-491 1e80-1e85 1ef2-1ef3 2010-2011 2013-2015 2017-201e 2020-2022 2026 2030 2032-2033 2039-203a 203c 203e 2044 207f 20a3-20a4 20a7 20ac 2105 2113 2116 2122 2126 212e 215b-215e 2190-2195 21a8 2202 2206 220f 2211-2212 2215 2219-221a 221e-221f 2229 222b 2248 2260-2261 2264-2265 2302 2310 2320-2321 2500 2502 250c 2510 2514 2518 251c 2524 252c 2534 253c 2550-256c 2580 2584 2588 258c 2590-2593 25a0-25a1 25aa-25ac 25b2 25ba 25bc 25c4 25ca-25cb 25cf 25d8-25d9 25e6 263a-263c 2640 2642 2660 2663 2665-2666 266a-266c';

const ranges = RANGES.split(' ').map((part) => {
  const [from, to = from] = part.split('-').map((value) => Number.parseInt(value, 16));
  return [from, to] as const;
});

export function isSupportedCodePoint(code: number): boolean {
  return ranges.some(([from, to]) => code >= from && code <= to);
}

/** Yazı tipinde olmayan karakterler (tekrarsız, metindeki sırayla). Satır sonu sayılmaz. */
export function findUnsupportedCharacters(text: string): string[] {
  const missing = new Set<string>();
  for (const char of text) {
    if (char !== '\n' && !isSupportedCodePoint(char.codePointAt(0) ?? 0)) missing.add(char);
  }
  return [...missing];
}
