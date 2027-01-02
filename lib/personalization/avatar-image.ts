export const IMAGE_SIZES = {
  photo: { width: 320, height: 320 },
  cover: { width: 1600, height: 400 },
  /** Web sitem ekranındaki büyük fotoğraf; profil fotoğrafı sitede tam boy açılınca bulanık kalır. */
  site: { width: 800, height: 1000 },
  /** Sitenin girişindeki geniş fotoğraf. */
  scene: { width: 1600, height: 1000 },
  /** Sitedeki yazının kapağı. */
  post: { width: 1200, height: 750 },
} as const;
export type ImageKind = keyof typeof IMAGE_SIZES;
export const MAX_AVATAR_BYTES = 200_000;
export const maxImageBytes = (kind: ImageKind) => (kind === 'scene' ? 400_000 : MAX_AVATAR_BYTES);

/** JPEG'in piksel boyutu. Konum ve cihaz bilgisi taşıyabilen EXIF bölümü varsa ya da dosya JPEG değilse null döner. */
export function plainJpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 100) return null;
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    const length = bytes[at + 2] * 256 + bytes[at + 3];
    if (length < 2 || marker === 0xe1) return null;
    // SOF0–SOF2: görselin boyutu burada yazar.
    if (marker >= 0xc0 && marker <= 0xc2) {
      const height = bytes[at + 5] * 256 + bytes[at + 6];
      const width = bytes[at + 7] * 256 + bytes[at + 8];
      return { width, height };
    }
    if (marker === 0xda) return null;
    at += 2 + length;
  }
  return null;
}

/** Yalnızca bizim ürettiğimiz türden küçük bir JPEG kabul edilir. */
export function checkAvatar(bytes: Uint8Array, kind: ImageKind = 'photo'): boolean {
  const size = bytes.length <= maxImageBytes(kind) ? plainJpegSize(bytes) : null;
  return size?.width === IMAGE_SIZES[kind].width && size.height === IMAGE_SIZES[kind].height;
}

/** Yazının içindeki görsel; oranı serbesttir. */
export const PICTURE = { width: 1600, height: 2400 } as const;
export const MAX_PICTURE_BYTES = 400_000;
export function checkPicture(bytes: Uint8Array): boolean {
  const size = bytes.length <= MAX_PICTURE_BYTES ? plainJpegSize(bytes) : null;
  return size !== null && size.width > 0 && size.height > 0 && size.width <= PICTURE.width && size.height <= PICTURE.height;
}

export type Crop = { zoom: number; x: number; y: number };

/** Seçilen alanın kaynak görseldeki yeri; aspect en/boy oranıdır. x ve y -1 ile 1 arasındadır, 0 ortadır. */
export function cropRect(width: number, height: number, { zoom, x, y }: Crop, aspect = 1) {
  const side = Math.min(width, height * aspect) / zoom;
  const tall = side / aspect;
  return { side, tall, left: ((width - side) * (x + 1)) / 2, top: ((height - tall) * (y + 1)) / 2 };
}
