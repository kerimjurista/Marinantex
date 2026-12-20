const SCRIPT_STYLE_REGEX = /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi;
const BLOCK_TAG_REGEX = /<\/?(p|div|section|article|header|footer|li|ul|ol|h[1-6]|blockquote|tr|table)\b[^>]*>/gi;
const BREAK_TAG_REGEX = /<br\s*\/?>/gi;
const HTML_TAG_REGEX = /<[^>]+>/g;
const MULTI_NEWLINE_REGEX = /\n{3,}/g;
const NAMED_ENTITY_REGEX = /&(?:nbsp|amp|lt|gt|quot|#39);/gi;

const ENTITY_MAP: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

export function htmlToSafeText(input: string): string {
  if (!input) {
    return '';
  }

  const withoutScripts = input.replace(SCRIPT_STYLE_REGEX, '');
  const withLineBreaks = withoutScripts
    .replace(BREAK_TAG_REGEX, '\n')
    .replace(BLOCK_TAG_REGEX, '\n')
    .replace(HTML_TAG_REGEX, '');

  const decoded = withLineBreaks.replace(NAMED_ENTITY_REGEX, (entity) => ENTITY_MAP[entity.toLowerCase()] ?? entity);

  return decoded.replace(/\r\n/g, '\n').replace(MULTI_NEWLINE_REGEX, '\n\n').trim();
}
