import { messages } from '../messages';

const texts: Record<string, string> = messages.options.documentNotes;

/** Motorun bildirdiği fark kodlarını kullanıcı metnine çevirir. */
export function describeNotes(codes: readonly string[]): string[] {
  return codes.flatMap((code) => (texts[code] ? [texts[code]] : []));
}
