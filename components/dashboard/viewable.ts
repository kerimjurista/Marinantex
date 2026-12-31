const VIEWABLE = ['application/pdf', 'image/jpeg', 'image/png', 'text/plain'];
export const canView = (mimeType: string) => VIEWABLE.includes(mimeType.split(';')[0].trim().toLowerCase());

/** Düz metin UTF-8 değilse Windows'un eski Türkçe kodlamasıyla okunur. */
export function readText(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1254').decode(bytes);
  }
}
