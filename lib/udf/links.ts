/** Yazılan adresi tam bağlantıya çevirir; web adresi veya e-posta değilse `null` döner. */
export function normalizeLink(input: string): string | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  if (/^(?:mailto:)?[^@/:]+@[^@/:]+\.[^@/:]+$/i.test(text)) return `mailto:${text.replace(/^mailto:/i, '')}`;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') && (/^https?:\/\//i.test(text) || !/^[a-z][a-z\d+-]*:/i.test(text)) ? url.href : null;
  } catch {
    return null;
  }
}

/** TDK'nin güncel sözlüğünde sözcüğü arayan sayfa. */
export const dictionaryLink = (word: string) => `https://sozluk.gov.tr/?ara=${encodeURIComponent(word.toLocaleLowerCase('tr-TR'))}`;
