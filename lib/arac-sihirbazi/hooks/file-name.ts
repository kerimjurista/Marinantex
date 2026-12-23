// K8: çıktı adı <islem>-<tarih>-<saat>.<uzantı>, ASCII'ye sadeleştirilmiş.

const TURKISH: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', İ: 'i', Ö: 'o', Ş: 's', Ü: 'u' };

export function toAsciiSlug(value: string): string {
  return value
    .replace(/[çğıöşüÇĞİÖŞÜ]/g, (char) => TURKISH[char] ?? char)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'cikti';
}

export function outputFileName(operation: string, extension: string, now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `${toAsciiSlug(operation)}-${date}-${time}.${toAsciiSlug(extension)}`;
}
