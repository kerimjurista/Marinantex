export type Tool = { label: string; place: string; shortcut?: string; disabled?: boolean; checked?: boolean; onSelect: () => void };

const EXTRA: [RegExp, string][] = [
  [/kalın/, 'bold koyu'],
  [/görsel/, 'resim fotoğraf'],
  [/yazdır/, 'print çıktı'],
  [/bul ve değiştir/, 'ara'],
  [/antet/, 'üstbilgi altbilgi başlık numara'],
  [/kenar boşlu/, 'margin'],
  [/noblerai|ai/, 'yapay zeka'],
  [/yorum/, 'açıklama not'],
  [/bağlantı/, 'link adres'],
  [/sesle yaz/, 'dikte mikrofon'],
  [/bilgi gizle/, 'maskele kvkk'],
];

/** "ı" ve "i", "ş" ve "s" aynı sayılır; Türkçe klavyesi olmayan da bulur. */
const fold = (text: string) => text.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/[’'“”]/g, '');

/** Yazılan bütün sözcükleri taşıyan araçlar; adı aramayla başlayanlar önce gelir. */
export function findTools(tools: Tool[], query: string): Tool[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const unique = tools.filter(({ label }) => !seen.has(label) && seen.add(label));
  if (!words.length) return unique;
  return unique
    .map((tool) => {
      const label = fold(tool.label);
      const extra = EXTRA.filter(([pattern]) => pattern.test(tool.label.toLocaleLowerCase('tr-TR'))).map(([, text]) => fold(text)).join(' ');
      const text = `${label} ${fold(tool.place)} ${extra}`;
      const score = !words.every((word) => text.includes(word)) ? -1 : label.startsWith(words[0]!) ? 2 : words.every((word) => label.includes(word)) ? 1 : 0;
      return { tool, score };
    })
    .filter(({ score }) => score >= 0)
    .sort((a, b) => b.score - a.score)
    .map(({ tool }) => tool);
}
