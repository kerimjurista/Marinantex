import { messages } from '../messages';

const texts: Record<string, string> = messages.options.documentNotes;
const FONTS = 'fonts:';

/** Motorun bildirdiği fark kodlarını kullanıcı metnine çevirir. */
export function describeNotes(codes: readonly string[]): string[] {
  return codes.flatMap((code) => {
    if (code.startsWith(FONTS)) return [messages.options.missingFonts(code.slice(FONTS.length).split('|').join(', '))];
    return texts[code] ? [texts[code]] : [];
  });
}
