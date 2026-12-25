const SENSITIVE_RULES: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\b[1-9]\d{10}\b/g, replacement: '[TCKN-MASKELI]' },
  {
    pattern: /\bTR\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/gi,
    replacement: '[IBAN-MASKELI]',
  },
  {
    pattern: /\b(?:\+?90|0)?5\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/g,
    replacement: '[TELEFON-MASKELI]',
  },
  {
    pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    replacement: '[EPOSTA-MASKELI]',
  },
];

export function maskSensitiveText(text: string): string {
  return SENSITIVE_RULES.reduce((masked, rule) => masked.replace(rule.pattern, rule.replacement), text);
}
