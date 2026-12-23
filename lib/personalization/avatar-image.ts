export const AVATAR_SIZE = 320;
export const MAX_AVATAR_BYTES = 200_000;

/**
 * Yalnızca bizim ürettiğimiz türden küçük bir JPEG kabul edilir. Konum ve cihaz bilgisi
 * taşıyabilen EXIF bölümü ve büyük boyutlar reddedilir.
 */
export function checkAvatar(bytes: Uint8Array): boolean {
  if (bytes.length < 100 || bytes.length > MAX_AVATAR_BYTES) return false;
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return false;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return false;
    const marker = bytes[at + 1];
    const length = bytes[at + 2] * 256 + bytes[at + 3];
    if (length < 2 || marker === 0xe1) return false;
    // SOF0–SOF2: görselin boyutu burada yazar.
    if (marker >= 0xc0 && marker <= 0xc2) {
      const height = bytes[at + 5] * 256 + bytes[at + 6];
      const width = bytes[at + 7] * 256 + bytes[at + 8];
      return width === height && width >= 64 && width <= 512;
    }
    if (marker === 0xda) return false;
    at += 2 + length;
  }
  return false;
}

export type Crop = { zoom: number; x: number; y: number };

/** Seçilen karenin kaynak görseldeki yeri. x ve y -1 ile 1 arasındadır, 0 ortadır. */
export function cropRect(width: number, height: number, { zoom, x, y }: Crop) {
  const side = Math.min(width, height) / zoom;
  return { side, left: ((width - side) * (x + 1)) / 2, top: ((height - side) * (y + 1)) / 2 };
}
