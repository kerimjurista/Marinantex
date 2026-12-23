// Görsel türünü ilk baytlardan anlar; uzantıya ve tarayıcının bildirdiği türe güvenilmez.

export type ImageType = 'jpg' | 'png' | 'webp';
export const IMAGE_HEADER_BYTES = 64;

const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));

const HEIF_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs', 'mif1', 'msf1']);

export function sniffImage(bytes: Uint8Array): ImageType | 'heic' | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes[0] === 0x89 && ascii(bytes, 1, 4) === 'PNG') return 'png';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'webp';
  if (ascii(bytes, 4, 8) === 'ftyp') {
    // AVIF de "mif1" uyumluluğunu bildirebilir; ana marka "avif" ise HEIC sayılmaz.
    const major = ascii(bytes, 8, 12);
    if (major === 'avif' || major === 'avis') return null;
    for (let i = 8; i + 4 <= Math.min(bytes.length, IMAGE_HEADER_BYTES); i += 4) {
      if (HEIF_BRANDS.has(ascii(bytes, i, i + 4))) return 'heic';
    }
  }
  return null;
}

export const IMAGE_MIME: Record<ImageType, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
