/**
 * Girişten sonra dönülecek site içi adres; güvenli değilse null.
 * Tarayıcı adresteki sekme ve satır sonunu yok sayar: "/<sekme>/site.com" başka bir siteye gider.
 */
export function safeNext(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/api')) return null;
  return /[\\\u0000-\u001f\u007f]/.test(value) ? null : value;
}

/** Adreste aynı ad iki kez geçerse değer dizi olarak gelir. */
export const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
