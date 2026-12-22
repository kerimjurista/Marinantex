export const SCAN_FILES = '.pdf,.jpg,.jpeg,.png';

export function isScanFile(name: string): boolean {
  return /\.(pdf|jpe?g|png)$/i.test(name);
}
