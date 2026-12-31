export const IMAGE_SIZES = {
  photo: { width: 320, height: 320 },
  cover: { width: 1600, height: 400 },
  /** Web sitem ekranındaki büyük fotoğraf; profil fotoğrafı sitede tam boy açılınca bulanık kalır. */
  site: { width: 800, height: 1000 },
} as const;
export type ImageKind = keyof typeof IMAGE_SIZES;
export const MAX_AVATAR_BYTES = 200_000;

/**
 * Yalnızca bizim ürettiğimiz türden küçük bir JPEG kabul edilir. Konum ve cihaz bilgisi
 * taşıyabilen EXIF bölümü ve büyük boyutlar reddedilir.
 */
export function checkAvatar(bytes: Uint8Array, kind: ImageKind = 'photo'): boolean {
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
      return width === IMAGE_SIZES[kind].width && height === IMAGE_SIZES[kind].height;
    }
    if (marker === 0xda) return false;
    at += 2 + length;
  }
  return false;
}

export type Crop = { zoom: number; x: number; y: number };

/** Seçilen alanın kaynak görseldeki yeri; aspect en/boy oranıdır. x ve y -1 ile 1 arasındadır, 0 ortadır. */
export function cropRect(width: number, height: number, { zoom, x, y }: Crop, aspect = 1) {
  const side = Math.min(width, height * aspect) / zoom;
  const tall = side / aspect;
  return { side, tall, left: ((width - side) * (x + 1)) / 2, top: ((height - tall) * (y + 1)) / 2 };
}
