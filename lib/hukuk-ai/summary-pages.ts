// Özetin her paragrafında kaynakta gerçekten geçen, tek sayfaya özgü bir ifade ara.
// Eşleşme bir arama ipucudur, paragraftaki her iddianın doğrulandığı anlamına gelmez.
const words = (line: string) => line.toLocaleLowerCase('tr-TR').match(/[\p{L}\d]+/gu) ?? [];
const marker = /^\[Sayfa ([1-9]\d?)\][ \t]*/gm;

export function summaryPages(answer: string, doc: string) {
  const pages = [...doc.matchAll(marker)];
  if (!pages.length || pages.some((m, i) => +m[1] > 60 || (i && +m[1] <= +pages[i - 1][1]))) return answer;
  const index = new Map<string, number>();
  for (const [i, match] of pages.entries()) {
    const body = doc.slice(match.index + match[0].length, pages[i + 1]?.index);
    for (const fragment of body.split(/\[[^\]\n]+\]|[.!?;]/)) {
      const tokens = words(fragment);
      for (let j = 0; j + 2 < tokens.length; j++) {
        const phrase = tokens.slice(j, j + 3).join(' ');
        if (phrase.length < 13) continue;
        const n = +match[1];
        index.set(phrase, index.has(phrase) && index.get(phrase) !== n ? 0 : n);
      }
    }
  }
  const missing = /^Okunamayan PDF sayfaları: [\d, ]+\./.exec(doc)?.[0];
  const lines = answer.replace(/[ \t]*[\[（(](?:PDF\s*)?(?:sayfa|s\.)\s*[\d, –-]+[\]）)]/giu, '').split('\n');
  const result = lines.map(line => {
    if (!line.trim() || line.trimStart().startsWith('#')) return line;
    const tokens = words(line);
    const hits = new Map<number, number>();
    for (let i = 0; i + 2 < tokens.length; i++) {
      const page = index.get(tokens.slice(i, i + 3).join(' '));
      if (page) hits.set(page, (hits.get(page) ?? 0) + 1);
    }
    const refs = [...hits].sort((a,b) => b[1] - a[1]).slice(0, 3).map(([n]) => n);
    return refs.length ? line.trimEnd() + ' (PDF s. ' + refs.join(', ') + ')' : line;
  });
  return (missing ? missing + ' Özet yalnızca okunabilen sayfaları kapsar.\n\n' : '') + result.join('\n');
}
